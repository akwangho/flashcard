/**
 * Phonetic-first learning quotas, learned-symbol eligibility, familiarity level -100,
 * settings persistence, and two-phase card display.
 * Spec: openspec/specs/kk-phonetic/spec.md
 */

var fs = require('fs');
var path = require('path');

var app;
var symbolId = 10000;

function makeWord(id, overrides) {
  var word = {
    id: id,
    english: 'word' + id,
    chinese: '中文' + id,
    difficultyLevel: 0,
    lastReviewDate: '',
    mustSpell: 0,
    tags: [],
    kkPhonetic: '',
    sheetName: 'Vocabulary',
    originalRowIndex: id + 1,
    image: ''
  };
  if (overrides) Object.assign(word, overrides);
  return word;
}

function makeSymbol(symbol, difficulty) {
  return makeWord(symbolId++, {
    english: '/' + symbol + '/',
    chinese: ' ',
    difficultyLevel: difficulty,
    sheetName: APP_CONSTANTS.KK_PHONETIC_FLASHCARD_SHEET_NAME
  });
}

function makeForced(id) {
  return makeWord(id, { difficultyLevel: 100 });
}

function makeGrammar(id) {
  return makeWord(id, {
    english: 'I am happy. (轉成疑問句)',
    chinese: 'Am I happy?',
    tags: ['文法轉換'],
    sheetName: APP_CONSTANTS.GRAMMAR_TRANSFORMATION_SHEET_NAME
  });
}

function learningCards(words) {
  return words.filter(function(word) {
    return app._isKKPhoneticLearningWord(word);
  });
}

beforeEach(function() {
  symbolId = 10000;
  app = new FlashcardApp();
  app.words = [];
  app.currentWords = [];
  app.currentIndex = 0;
  app.removedWords = [];
  app.srsData = {};
  app.difficultyFilter = 0;
  app.reviewFilter = 'all';
  app.mustSpellFilter = false;
  app.typeFilter = ['word', 'phrase', 'sentence'];
  app.tagFilter = [];
  app.settings.specialReviewPhoneticCount = 5;
  app.settings.specialReviewGrammarCount = 3;
  app.settings.specialReviewListeningCount = 2;
  app.settings.specialReviewTotal = 10;
  app.settings.forcedReviewCount = 10;
  app._kkPhoneticLearningIds = {};
});

describe('KK phonetic learning question-count configuration', function() {
  test('defaults to five questions and repairs invalid values', function() {
    expect(APP_CONSTANTS.SPECIAL_REVIEW_PHONETIC_COUNT_DEFAULT).toBe(5);
    expect(app.getSpecialReviewCounts(100).phonetic).toBe(5);
    app.settings.specialReviewPhoneticCount = -1;
    expect(app.getSpecialReviewCounts(100).phonetic).toBe(5);
    app.settings.specialReviewPhoneticCount = 'broken';
    expect(app.getSpecialReviewCounts(100).phonetic).toBe(5);
  });

  test('uses the exact configured count, capped by normal and eligible cards', function() {
    app.settings.specialReviewPhoneticCount = 7;
    expect(app.getKKPhoneticLearningQuota(19, 100)).toBe(7);
    expect(app.getKKPhoneticLearningQuota(3, 100)).toBe(3);
    expect(app.getKKPhoneticLearningQuota(100, 2)).toBe(2);
    app.settings.specialReviewPhoneticCount = 0;
    expect(app.getKKPhoneticLearningQuota(100, 100)).toBe(0);
  });

  test('reads, applies, and persists the count without legacy percentage fields', function() {
    app.restart = jest.fn();
    var input = document.getElementById('special-review-phonetic-count-setting');
    expect(input).not.toBeNull();
    app.applySettings();
    expect(input.value).toBe('5');

    input.value = '7';
    app.saveSettingsAndClose();
    expect(app.settings.specialReviewPhoneticCount).toBe(7);
    expect(app.settings.specialReviewTotal).toBe(22);
    var stored = JSON.parse(localStorage.getItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS));
    expect(stored.specialReviewPhoneticCount).toBe(7);
    expect(stored.kkPhoneticLearningRatio).toBeUndefined();
    expect(app.restart).toHaveBeenCalledTimes(1);
  });

  test('repairs invalid persisted count values on load', function() {
    localStorage.setItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS, JSON.stringify({
      specialReviewCountsVersion: 1,
      specialReviewPhoneticCount: 'invalid',
      specialReviewGrammarCount: 3,
      specialReviewListeningCount: 2
    }));
    app.loadSettings();
    expect(app.settings.specialReviewPhoneticCount).toBe(5);
    expect(app.settings.specialReviewTotal).toBe(20);
  });
});

describe('KK worksheet difficulty -100 and source loading', function() {
  test('treats -100 as relatively familiar only in the dedicated worksheet', function() {
    var familiar = makeSymbol('p', -100);
    var ordinaryFamiliar = makeWord(1, { difficultyLevel: -100 });
    expect(APP_CONSTANTS.DIFFICULTY_KK_PHONETIC_FAMILIAR).toBe(-100);
    expect(isKKPhoneticFamiliarWord(familiar)).toBe(true);
    expect(isKKPhoneticFamiliarWord(ordinaryFamiliar)).toBe(false);
    expect(isForcedReviewWord(familiar)).toBe(false);
    expect(isForcedReviewLevel(-100)).toBe(false);
    expect(isForcedReviewLevel(100)).toBe(true);
    expect(isForcedReviewLevel(200)).toBe(true);
    expect(isForcedReviewLevel(1000)).toBe(true);
  });

  test('excludes -100 from normal and forced pools while retaining 100 as forced review', function() {
    var normal = makeWord(1);
    var familiar = makeSymbol('p', -100);
    var forcedSymbol = makeSymbol('t', 100);
    var notLearned = makeSymbol('æ', -999);
    app.words = [normal, familiar, forcedSymbol, notLearned];

    var result = app.applyAllFilters(app.words);
    expect(result).toContain(normal);
    expect(result).toContain(forcedSymbol);
    expect(result).not.toContain(familiar);
    expect(result).not.toContain(notLearned);
    expect(result.length).toBe(2);
  });

  test('excludes -100 KK cards from quick review but keeps them as learned evidence', function() {
    var normal = makeWord(1, { english: 'tap', kkPhonetic: 'p' });
    var familiar = makeSymbol('p', -100);
    app.words = [normal, familiar];
    app.settings.specialReviewPhoneticCount = 100;

    var result = app._selectSrsReviewWords(app.words, 1);
    expect(result).toEqual([normal]);
    expect(app._getLearnedKKPhoneticSymbols().p).toBe(true);
    expect(app._isKKPhoneticLearningWord(normal)).toBe(true);
  });

  test('always loads the KK worksheet once without implicitly selecting grammar', function() {
    app.sheetSettings.selectedSheets = ['Vocabulary'];
    var effective = app.getEffectiveSelectedSheetsForReview();
    expect(effective).toContain('Vocabulary');
    expect(effective).not.toContain(APP_CONSTANTS.GRAMMAR_TRANSFORMATION_SHEET_NAME);
    expect(effective).toContain(APP_CONSTANTS.KK_PHONETIC_FLASHCARD_SHEET_NAME);
    expect(effective.filter(function(name) {
      return name === APP_CONSTANTS.KK_PHONETIC_FLASHCARD_SHEET_NAME;
    }).length).toBe(1);
  });

  test('editing and saving a KK card preserves difficulty -100 and shows 比較熟', function() {
    var word = makeSymbol('p', -100);
    word.chinese = '音標';
    app.words = [word];
    app.currentWords = [word];
    app.currentIndex = 0;

    app.openEditWordModal();
    expect(document.getElementById('edit-word-difficulty-number').value).toBe('-100');
    expect(document.getElementById('edit-word-difficulty-value').textContent).toContain('比較熟');
    app.saveEditWord();
    expect(app.words[0].difficultyLevel).toBe(-100);
  });

  test('frontend and backend preserve -100, normalise legacy 200, and route KK to WordGo', function() {
    // 後端自 refactor 起拆分：normalizeDifficultyLevel / resolveSpreadsheetIdForSheetName 在 sheet-utils.gs
    var source = require('./backend-sources.js').backendSources();
    var backend = new Function(source + '\nreturn {' +
      'normalizeDifficultyLevel: normalizeDifficultyLevel,' +
      'resolveSpreadsheetIdForSheetName: resolveSpreadsheetIdForSheetName' +
      '};')();
    var kkSheet = APP_CONSTANTS.KK_PHONETIC_FLASHCARD_SHEET_NAME;
    expect(normalizeDifficultyLevel(-100, kkSheet)).toBe(-100);
    expect(normalizeDifficultyLevel(200, kkSheet)).toBe(100);
    expect(backend.normalizeDifficultyLevel(-100, kkSheet)).toBe(-100);
    expect(backend.normalizeDifficultyLevel(-100, 'Vocabulary')).toBe(-100);
    expect(backend.normalizeDifficultyLevel(200, kkSheet)).toBe(100);
    expect(backend.normalizeDifficultyLevel(200, 'Vocabulary')).toBe(100);
    expect(backend.normalizeDifficultyLevel(1000, kkSheet)).toBe(100);
    expect(backend.resolveSpreadsheetIdForSheetName('another-sheet', kkSheet))
      .toBe('1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM');
  });
});

describe('learned-symbol eligibility', function() {
  test('tokenizer inventory covers every phonetic in the KK flashcard dataset', function() {
    var dataset = JSON.parse(fs.readFileSync(
      path.join(__dirname, '..', 'data', 'kk-flashcards.json'), 'utf8'
    ));
    dataset.cards.forEach(function(card) {
      var symbol = card.phonetic.replace(/^\/+|\/+$/g, '');
      expect(APP_CONSTANTS.KK_PHONETIC_SYMBOLS).toContain(symbol);
    });
  });

  test('accepts phonetics whose complete symbols are learned at 100 or -100', function() {
    app.words = [
      makeSymbol('p', 100), makeSymbol('t', 100), makeSymbol('æ', -100),
      makeSymbol('m', 100), makeSymbol('aɪ', -100), makeSymbol('tʃ', 100)
    ];

    expect(app.isKKPhoneticLearningEligible(makeWord(1, {
      english: 'tap', kkPhonetic: 'ˋtæp'
    }))).toBe(true);
    expect(app.isKKPhoneticLearningEligible(makeWord(2, {
      english: 'time', kkPhonetic: 'taɪm'
    }))).toBe(true);
    expect(app.isKKPhoneticLearningEligible(makeWord(3, {
      english: 'chat', kkPhonetic: 'tʃæt'
    }))).toBe(true);
  });

  test('treats every valid KK-symbol difficulty except -999 as learned', function() {
    app.words = [
      makeSymbol('p', -100), makeSymbol('t', 100), makeSymbol('e', 10),
      makeSymbol('m', -998), makeSymbol('æ', -999)
    ];

    var learned = app._getLearnedKKPhoneticSymbols();
    expect(learned.p).toBe(true);
    expect(learned.t).toBe(true);
    expect(learned.e).toBe(true);
    expect(learned.m).toBe(true);
    expect(learned.æ).toBeUndefined();
  });

  test('excludes only difficulty -999 from eligible target-card difficulties', function() {
    app.words = [makeSymbol('p', 100)];

    expect(app.isKKPhoneticLearningEligible(makeWord(1, {
      english: 'tap', kkPhonetic: 'p', difficultyLevel: -999
    }))).toBe(false);
    expect(app.isKKPhoneticLearningEligible(makeWord(2, {
      english: 'tap', kkPhonetic: 'p', difficultyLevel: -998
    }))).toBe(true);
    expect(app.isKKPhoneticLearningEligible(makeWord(3, {
      english: 'tap', kkPhonetic: 'p', difficultyLevel: -100
    }))).toBe(true);
  });

  test('accepts a fully learned phonetic resolved from the local cache', function() {
    app.words = [makeSymbol('p', 100), makeSymbol('t', 100), makeSymbol('æ', -100)];
    var word = makeWord(1, { english: 'tap', kkPhonetic: '' });
    app.kkPhoneticCache.tap = { p: 'ˋtæp', ts: Date.now() };
    expect(app.isKKPhoneticLearningEligible(word)).toBe(true);
  });

  test('does not split an unlearned combination into separately learned symbols', function() {
    app.words = [
      makeSymbol('t', 100), makeSymbol('ʃ', 100), makeSymbol('æ', 100),
      makeSymbol('p', 100), makeSymbol('tʃ', -999)
    ];
    expect(app.isKKPhoneticLearningEligible(makeWord(1, {
      english: 'chap', kkPhonetic: 'tʃæp'
    }))).toBe(false);
  });

  test('rejects unlearned or unknown symbols, missing phonetics, and sentences', function() {
    app.words = [makeSymbol('p', 100), makeSymbol('t', 100), makeSymbol('æ', 100)];
    expect(app.isKKPhoneticLearningEligible(makeWord(1, {
      english: 'thank', kkPhonetic: 'θæŋk'
    }))).toBe(false);
    expect(app.isKKPhoneticLearningEligible(makeWord(2, {
      english: 'xray', kkPhonetic: 'xreɪ'
    }))).toBe(false);
    expect(app.isKKPhoneticLearningEligible(makeWord(3, {
      english: 'tap', kkPhonetic: ''
    }))).toBe(false);
    expect(app.isKKPhoneticLearningEligible(makeWord(4, {
      english: 'Tap it.', kkPhonetic: 'tæp'
    }))).toBe(false);
  });

  test('randomly selects only eligible normal cards without changing their order', function() {
    var normal = [];
    for (var i = 0; i < 20; i++) {
      normal.push(makeWord(i, { kkPhonetic: 'p' }));
    }
    normal[0].kkPhonetic = 'unknown';
    app.words = normal.concat([makeSymbol('p', 100)]);
    app.settings.specialReviewPhoneticCount = 1;
    var originalIds = normal.map(function(word) { return word.id; });

    var selected = app.selectKKPhoneticLearningWords(normal, function() { return 0.2; });
    expect(selected.length).toBe(1);
    expect(selected[0].english).not.toBe('word0');
    expect(normal.map(function(word) { return word.id; })).toEqual(originalIds);
    expect(Object.keys(app._kkPhoneticLearningIds).length).toBe(1);
  });
});

describe('phonetic-first review pool construction', function() {
  function buildSource() {
    var source = [];
    for (var i = 0; i < 100; i++) {
      source.push(makeWord(i, { kkPhonetic: 'p' }));
    }
    for (var f = 0; f < 20; f++) source.push(makeForced(1000 + f));
    for (var g = 0; g < 20; g++) source.push(makeGrammar(2000 + g));
    source.push(makeSymbol('p', 100));
    return source;
  }

  function assertCombinedPool(result) {
    expect(result.length).toBe(115);
    expect(result.filter(function(word) { return word.difficultyLevel === 100; }).length).toBe(10);
    expect(result.filter(function(word) { return app.isGrammarTransformationWord(word); }).length).toBe(5);
    var selected = learningCards(result);
    expect(selected.length).toBe(5);
    selected.forEach(function(word) {
      expect(word.id).toBeGreaterThanOrEqual(0);
      expect(word.id).toBeLessThan(100);
      expect(word.difficultyLevel).not.toBe(100);
      expect(app.isGrammarTransformationWord(word)).toBe(false);
    });
  }

  test('normal carousel converts 5 of 100 normal cards and remains 100 + 10 + 5', function() {
    app.words = buildSource();
    var result = app.applyAllFilters(app.words);
    assertCombinedPool(result);
  });

  test('quick review applies the same conversion after selecting its N normal cards', function() {
    app.words = buildSource();
    var result = app._selectSrsReviewWords(app.words, 100);
    assertCombinedPool(result);
  });

  test('rebuilding pools replaces selection and zero count clears it', function() {
    app.words = buildSource();
    app.applyAllFilters(app.words);
    expect(Object.keys(app._kkPhoneticLearningIds).length).toBe(5);
    app.applyAllFilters(app.words);
    expect(Object.keys(app._kkPhoneticLearningIds).length).toBe(5);

    app.settings.specialReviewPhoneticCount = 0;
    app.applyAllFilters(app.words);
    expect(Object.keys(app._kkPhoneticLearningIds).length).toBe(0);
  });

  test('selection excludes a -999 target but keeps -998 selectable', function() {
    var excluded = makeWord(1, { english: 'tap', kkPhonetic: 'p', difficultyLevel: -999 });
    var included = makeWord(2, { english: 'tip', kkPhonetic: 'p', difficultyLevel: -998 });
    app.words = [excluded, included, makeSymbol('p', 100)];
    app.settings.specialReviewPhoneticCount = 100;

    var selected = app.selectKKPhoneticLearningWords([excluded, included]);
    expect(selected).toEqual([included]);
    expect(app._isKKPhoneticLearningWord(excluded)).toBe(false);
    expect(app._isKKPhoneticLearningWord(included)).toBe(true);
  });

  test('insufficient eligible cards reduce conversion without changing the total', function() {
    app.words = buildSource();
    for (var i = 1; i < 100; i++) app.words[i].kkPhonetic = 'unknown';
    var result = app.applyAllFilters(app.words);
    expect(result.length).toBe(115);
    expect(learningCards(result).length).toBe(1);
  });
});

describe('phonetic-first selection after reloading words', function() {
  beforeEach(function() {
    app.settings.specialReviewPhoneticCount = 100;
    app.sheetSettings = { sheetId: 'sheet-id', selectedSheets: ['Vocabulary'] };
    app.checkForAppUpdate = jest.fn();
    app.displayCurrentWord = jest.fn();
  });

  test('normal reload clears stale IDs and reselects using fresh -999 values', function() {
    var stale = makeWord(50, { english: 'stale', kkPhonetic: 'p' });
    var fresh = makeWord(51, { english: 'fresh', kkPhonetic: 'e' });
    var veryFamiliar = makeWord(52, {
      english: 'mastered', kkPhonetic: 'e', difficultyLevel: -999
    });
    app.words = [stale, makeSymbol('p', -999)];
    app._kkPhoneticLearningIds = { 50: true };

    app.loadWords = jest.fn(function(isInitialLoad, callback) {
      app.words = [fresh, veryFamiliar, makeSymbol('e', -998)];
      callback(false);
    });

    app.restart();

    expect(app._kkPhoneticLearningIds[50]).toBeUndefined();
    expect(app._isKKPhoneticLearningWord(fresh)).toBe(true);
    expect(app._isKKPhoneticLearningWord(veryFamiliar)).toBe(false);
    expect(learningCards(app.currentWords)).toEqual([fresh]);
  });

  test('quick-review reload rebuilds the pool and recalculates the selection', function() {
    var fresh = makeWord(61, { english: 'fresh', kkPhonetic: 'e' });
    var veryFamiliar = makeWord(62, {
      english: 'mastered', kkPhonetic: 'e', difficultyLevel: -999
    });
    app.srsReviewActive = true;
    app._srsSelectedCount = 1;

    app.loadWords = jest.fn(function(isInitialLoad, callback) {
      app.words = [fresh, veryFamiliar, makeSymbol('e', -998)];
      callback(false);
    });

    app.restart();

    expect(app.srsReviewActive).toBe(true);
    expect(app.currentWords).toContain(fresh);
    expect(app.currentWords).not.toContain(veryFamiliar);
    expect(app._isKKPhoneticLearningWord(fresh)).toBe(true);
    expect(learningCards(app.currentWords)).toEqual([fresh]);
  });

  test('very-familiar difficulty filter never produces phonetic-first cards', function() {
    var veryFamiliar = makeWord(71, {
      english: 'mastered', kkPhonetic: 'p', difficultyLevel: -999
    });
    app.words = [veryFamiliar, makeSymbol('p', 100)];
    app.difficultyFilter = -1;

    var result = app.applyAllFilters(app.words);
    expect(result).toContain(veryFamiliar);
    expect(learningCards(result)).toEqual([]);
  });
});

describe('phonetic-first card display', function() {
  beforeEach(function() {
    jest.useFakeTimers();
    app.speakWord = jest.fn();
    app.speakChineseWord = jest.fn();
    app.waitForSpeechThenExecute = jest.fn(function(callback) { callback(); });
    app.preloadUpcomingKKAudio = jest.fn();
    app.preloadUpcomingImages = jest.fn();
    app.precacheUpcomingKKPhonetics = jest.fn();
  });

  afterEach(function() {
    jest.useRealTimers();
  });

  test('shows only KK in phase 1 and both languages in phase 2', function() {
    var word = makeWord(1, {
      english: 'tap', chinese: '水龍頭', kkPhonetic: 'ˋtæp'
    });
    app.words = [word];
    app.currentWords = [word];
    app.currentIndex = 0;
    app._kkPhoneticLearningIds = { 1: true };
    app.settings.displayMode = 'chinese-first';
    app.settings.carouselMemoryMode = true;
    app.settings.listeningMode = true;
    app.settings.showKKPhonetic = false;
    app.settings.delayTime = 4.5;

    app.displayCurrentWord();
    jest.advanceTimersByTime(APP_CONSTANTS.UI_ANIMATION_DELAY_MS);

    var english = document.getElementById('english-word');
    var chinese = document.getElementById('chinese-word');
    var kk = document.getElementById('kk-phonetic-display');
    expect(english.textContent).toBe('');
    expect(chinese.textContent).toBe('');
    expect(english.classList.contains('show')).toBe(false);
    expect(chinese.classList.contains('show')).toBe(false);
    expect(kk.textContent).toBe('/ˋtæp/');
    expect(kk.style.display).toBe('flex');
    expect(app.showingChinese).toBe(false);
    expect(app.speakWord).not.toHaveBeenCalled();

    // K 鍵只切換一般 KK 顯示，不可讓拼音學習卡的第一階段變空白。
    app.settings.showKKPhonetic = true;
    app.toggleKKPhonetic();
    expect(app.settings.showKKPhonetic).toBe(false);
    expect(kk.style.display).toBe('flex');

    jest.advanceTimersByTime(app.settings.delayTime * 1000);
    expect(english.textContent).toBe('tap');
    expect(chinese.textContent).toBe('水龍頭');
    expect(english.classList.contains('show')).toBe(true);
    expect(chinese.classList.contains('show')).toBe(true);
    expect(kk.textContent).toBe('/ˋtæp/');
    expect(kk.style.display).toBe('flex');
    expect(app.showingChinese).toBe(true);
    jest.advanceTimersByTime(APP_CONSTANTS.SPEECH_DELAY_MS);
    expect(app.speakWord).toHaveBeenCalledWith('tap');
  });

  test('ordinary cards keep their existing first-language display', function() {
    var word = makeWord(1, {
      english: 'tap', chinese: '水龍頭', kkPhonetic: 'ˋtæp'
    });
    app.words = [word];
    app.currentWords = [word];
    app.currentIndex = 0;
    app._kkPhoneticLearningIds = {};
    app.settings.displayMode = 'english-first';
    app.settings.carouselMemoryMode = false;
    app.settings.listeningMode = false;
    app.settings.showKKPhonetic = true;

    app.displayCurrentWord();
    jest.advanceTimersByTime(APP_CONSTANTS.UI_ANIMATION_DELAY_MS);
    expect(document.getElementById('english-word').textContent).toBe('tap');
    expect(document.getElementById('chinese-word').textContent).toBe('');
    expect(document.getElementById('kk-phonetic-display').style.display).toBe('none');
  });
});
