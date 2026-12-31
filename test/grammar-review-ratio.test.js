/**
 * Tests for the configurable grammar-review ratio.
 * Grammar cards are selected from the dedicated worksheet, bypass normal filters,
 * and use a quota calculated independently from the original normal-word count.
 * Spec: openspec/specs/grammar-transformation/spec.md, settings/spec.md
 */
var fs = require('fs');
var path = require('path');

var app;

beforeEach(function() {
  var originalInit = FlashcardApp.prototype.init;
  FlashcardApp.prototype.init = function() {};
  app = new FlashcardApp();
  FlashcardApp.prototype.init = originalInit;
  app.difficultyFilter = 0;
  app.reviewFilter = 'all';
  app.mustSpellFilter = false;
  app.typeFilter = ['word', 'phrase', 'sentence'];
  app.tagFilter = [];
  app.srsData = {};
  app.removedWords = [];
  app.currentWords = [];
  app.currentIndex = 0;
  app.restart = jest.fn();
});

function makeNormalWord(id) {
  return {
    id: id,
    english: 'normal' + id,
    chinese: '一般卡',
    difficultyLevel: 0,
    lastReviewDate: '',
    mustSpell: 0,
    tags: ['normal'],
    sheetName: 'S1',
    originalRowIndex: id + 1
  };
}

function makeForcedWord(id) {
  return {
    id: id,
    english: 'forced' + id,
    chinese: '強制複習卡',
    difficultyLevel: 100,
    lastReviewDate: '',
    mustSpell: 0,
    tags: ['normal'],
    sheetName: 'S1',
    originalRowIndex: id + 1
  };
}

function makeGrammarWord(id, difficultyLevel, lastReviewDate, english) {
  return {
    id: id,
    english: english || ('I am happy. (轉成疑問句) #' + id),
    chinese: 'Am I happy?',
    difficultyLevel: difficultyLevel === undefined ? 0 : difficultyLevel,
    lastReviewDate: lastReviewDate === undefined ? '' : lastReviewDate,
    mustSpell: 0,
    tags: ['文法轉換'],
    sheetName: '文法句型轉換',
    originalRowIndex: id + 1
  };
}

function countGrammar(words) {
  return words.filter(function(word) {
    return app.isGrammarTransformationWord(word);
  }).length;
}

describe('special-review question-count configuration', function() {
  test('defaults to twenty configured questions across forced, phonetic, grammar, and listening', function() {
    expect(app.settings.specialReviewCountsVersion).toBe(1);
    expect(app.settings.specialReviewTotal).toBe(20);
    expect(app.getSpecialReviewCounts(100)).toEqual({
      phonetic: 5, grammar: 3, listening: 2, total: 10
    });
  });

  test('repairs invalid saved counts and always derives the total', function() {
    app.settings.specialReviewPhoneticCount = -1;
    app.settings.specialReviewGrammarCount = 'broken';
    app.settings.specialReviewListeningCount = 4.6;
    expect(app.getSpecialReviewCounts(100)).toEqual({
      phonetic: 5, grammar: 3, listening: 5, total: 13
    });
  });

  function selectedGrammarCount(normalWordCount, availableCount) {
    var grammar = [];
    for (var i = 0; i < availableCount; i++) grammar.push(makeGrammarWord(1000 + i));
    return app.selectSpecialReviewWords(grammar, [], normalWordCount).length;
  }

  test('uses an exact grammar count regardless of the normal-word count', function() {
    app.settings.specialReviewListeningCount = 0;
    app.settings.specialReviewGrammarCount = 10;
    expect(selectedGrammarCount(1, 200)).toBe(10);
    expect(selectedGrammarCount(1000, 200)).toBe(10);
    app.settings.specialReviewGrammarCount = 0;
    expect(selectedGrammarCount(100, 200)).toBe(0);
  });

  test('never requests more grammar cards than are available', function() {
    app.settings.specialReviewListeningCount = 0;
    app.settings.specialReviewGrammarCount = 50;
    expect(selectedGrammarCount(100, 3)).toBe(3);
    expect(selectedGrammarCount(100, 0)).toBe(0);
  });
});

describe('grammar-review pool construction', function() {
  test('includes grammar cards even when normal filters exclude them', function() {
    var words = [];
    for (var i = 0; i < 100; i++) words.push(makeNormalWord(i));
    for (var g = 0; g < 20; g++) words.push(makeGrammarWord(1000 + g));

    app.tagFilter = ['normal'];
    app.difficultyFilter = 0;

    var result = app.applyAllFilters(words);
    expect(countGrammar(result)).toBe(5);
    expect(result.length).toBe(105);
  });

  test('zero grammar and listening counts remove special cards from the review pool', function() {
    var words = [makeNormalWord(0), makeGrammarWord(1)];
    app.settings.specialReviewGrammarCount = 0;
    app.settings.specialReviewListeningCount = 0;
    var result = app.applyAllFilters(words);
    expect(result.length).toBe(1);
    expect(countGrammar(result)).toBe(0);
  });

  test('an exact one-card grammar setting adds one special card', function() {
    var words = [makeNormalWord(0), makeGrammarWord(1), makeGrammarWord(2)];
    app.settings.specialReviewGrammarCount = 1;
    app.settings.specialReviewListeningCount = 0;
    var result = app.applyAllFilters(words);
    expect(result.length).toBe(2);
    expect(countGrammar(result)).toBe(1);
  });

  test('keeps normal cards when no grammar source is available', function() {
    app.settings.specialReviewGrammarCount = 3;
    app.settings.specialReviewListeningCount = 2;
    var result = app.applyAllFilters([makeNormalWord(0)]);
    expect(result.length).toBe(1);
    expect(countGrammar(result)).toBe(0);
  });

  test('quick review adds grammar cards without consuming the normal N slots', function() {
    var source = [];
    for (var i = 0; i < 10; i++) source.push(makeNormalWord(i));
    for (var g = 0; g < 20; g++) source.push(makeGrammarWord(100 + g));

    var result = app._selectSrsReviewWords(source, 10);
    expect(result.filter(function(word) {
      return !app.isGrammarTransformationWord(word);
    }).length).toBe(10);
    expect(countGrammar(result)).toBe(5);
  });

  test('forced-review and grammar quotas both use the original 100 normal cards', function() {
    var source = [];
    for (var i = 0; i < 100; i++) source.push(makeNormalWord(i));
    for (var f = 0; f < 20; f++) source.push(makeForcedWord(1000 + f));
    for (var g = 0; g < 20; g++) source.push(makeGrammarWord(2000 + g));

    app.settings.forcedReviewCount = 10;
    app.settings.specialReviewGrammarCount = 3;
    app.settings.specialReviewListeningCount = 2;

    var result = app._selectSrsReviewWords(source, 100);
    var forcedCount = result.filter(function(word) {
      return word.difficultyLevel === 100;
    }).length;

    expect(result.length).toBe(115);
    expect(forcedCount).toBe(10);
    expect(countGrammar(result)).toBe(5);
  });

  test('normal carousel also totals 100 + 10 + 5 = 115', function() {
    var words = [];
    for (var i = 0; i < 100; i++) words.push(makeNormalWord(i));
    for (var f = 0; f < 20; f++) words.push(makeForcedWord(1000 + f));
    for (var g = 0; g < 20; g++) words.push(makeGrammarWord(2000 + g));

    app.settings.forcedReviewCount = 10;
    app.settings.specialReviewGrammarCount = 3;
    app.settings.specialReviewListeningCount = 2;

    var result = app.applyAllFilters(words);
    var forcedCount = result.filter(function(word) {
      return word.difficultyLevel === 100;
    }).length;

    expect(result.length).toBe(115);
    expect(forcedCount).toBe(10);
    expect(countGrammar(result)).toBe(5);
  });

  test('quiz and listening pools exclude the dedicated grammar-review cards', function() {
    var words = [makeNormalWord(0), makeGrammarWord(1), makeGrammarWord(2)];
    app.words = words;

    var quizPool = app.getFilteredWordsExcludingRemoved();
    expect(quizPool.length).toBe(1);
    expect(countGrammar(quizPool)).toBe(0);

    var reviewPool = app.getFilteredWordsExcludingRemoved(true);
    expect(countGrammar(reviewPool)).toBe(2);
  });

  test('grammar cards are interleaved instead of forming one leading block', function() {
    var words = [];
    for (var i = 0; i < 100; i++) words.push(makeNormalWord(i));
    for (var g = 0; g < 20; g++) words.push(makeGrammarWord(1000 + g));

    var randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.2);
    var result;
    try {
      result = app.applyAllFilters(words);
    } finally {
      randomSpy.mockRestore();
    }

    var grammarPositions = [];
    for (var p = 0; p < result.length; p++) {
      if (app.isGrammarTransformationWord(result[p])) grammarPositions.push(p);
    }
    expect(grammarPositions.length).toBe(5);
    expect(grammarPositions[grammarPositions.length - 1]).toBeGreaterThan(50);
  });
});

describe('grammar-review priority selection', function() {
  test('picks the least familiar cards instead of sampling randomly', function() {
    app.settings.specialReviewGrammarCount = 2;
    app.settings.specialReviewListeningCount = 0; // 10 normal cards → quota 2

    var grammar = [
      makeGrammarWord(1, 0, '2026-01-01', 'A is here. (轉成疑問句)'),
      makeGrammarWord(2, 9, '', 'B is here. (轉成疑問句)'),
      makeGrammarWord(3, 5, '2025-01-01', 'C is here. (轉成疑問句)'),
      makeGrammarWord(4, 9, '2026-12-01', 'D is here. (轉成疑問句)')
    ];

    var randomSpy = jest.spyOn(Math, 'random');
    var selected;
    try {
      selected = app.selectSpecialReviewWords(grammar, [], 10);
    } finally {
      randomSpy.mockRestore();
    }

    expect(selected.map(function(word) { return word.id; })).toEqual([2, 3]);
    expect(randomSpy).not.toHaveBeenCalled();
  });

  test('uses the older last-review date when difficulty is equal', function() {
    app.settings.specialReviewGrammarCount = 2;
    app.settings.specialReviewListeningCount = 0;

    var grammar = [
      makeGrammarWord(1, 1, '2026-12-05', 'Newest is here. (轉成疑問句)'),
      makeGrammarWord(2, 1, '2026-11-01', 'Oldest is here. (轉成疑問句)'),
      makeGrammarWord(3, 1, '2026-12-01', 'Middle is here. (轉成疑問句)')
    ];

    var selected = app.selectSpecialReviewWords(grammar, [], 10);
    expect(selected.map(function(word) { return word.id; })).toEqual([2, 3]);
  });

  test('is deterministic across repeated reloads', function() {
    app.settings.specialReviewGrammarCount = 2;
    app.settings.specialReviewListeningCount = 0;

    var grammar = [];
    for (var i = 0; i < 10; i++) {
      grammar.push(makeGrammarWord(i, i % 3, '2026-01-0' + (i % 9 + 1)));
    }

    var first = app.selectSpecialReviewWords(grammar, [], 10).map(function(w) { return w.id; });
    var second = app.selectSpecialReviewWords(grammar, [], 10).map(function(w) { return w.id; });
    expect(second).toEqual(first);
  });
});

describe('review-date sync before reloading the worksheet', function() {
  test('waits for the in-flight sync before running the reload callback', function() {
    var successHandlers = [];
    var originalRun = google.script.run;
    var runner = {
      withSuccessHandler: function(fn) { successHandlers.push(fn); return runner; },
      withFailureHandler: function() { return runner; },
      batchUpdateReviewDates: function() { return runner; }
    };

    try {
      google.script.run = runner;
      app.sheetSettings.sheetId = 'sheet-id';
      app.reviewedInSession = { '文法句型轉換:1': '2026-12-06' };

      app.syncReviewDates();
      expect(app.reviewSyncPending).toBe(true);

      var done = jest.fn();
      app.syncReviewDates(done);
      expect(done).not.toHaveBeenCalled();

      successHandlers[0]({ success: true });
      expect(done).toHaveBeenCalledTimes(1);
      expect(app.reviewSyncPending).toBe(false);
    } finally {
      google.script.run = originalRun;
    }
  });

  test('a rejected batch is kept for a later retry instead of being resent immediately', function() {
    var successHandler;
    var originalRun = google.script.run;
    var runner = {
      withSuccessHandler: function(fn) { successHandler = fn; return runner; },
      withFailureHandler: function() { return runner; },
      batchUpdateReviewDates: jest.fn()
    };

    try {
      google.script.run = runner;
      app.sheetSettings.sheetId = 'sheet-id';
      app.reviewedInSession = { 'Vocabulary:999': '2026-12-06' };

      var done = jest.fn();
      app.syncReviewDates(done);
      successHandler({ success: false, failedCount: 1 });

      expect(runner.batchUpdateReviewDates).toHaveBeenCalledTimes(1);
      expect(done).toHaveBeenCalledTimes(1);
      expect(app.reviewSyncPending).toBe(false);
      expect(app.reviewedInSession).toEqual({ 'Vocabulary:999': '2026-12-06' });
    } finally {
      google.script.run = originalRun;
    }
  });

  test('loadWords fetches the worksheet only after pending review dates are flushed', function() {
    app.sheetSettings.sheetId = 'sheet-id';
    app.sheetSettings.selectedSheets = ['Vocabulary'];

    var order = [];
    var finishSync;
    app.syncReviewDates = jest.fn(function(done) {
      order.push('sync');
      finishSync = done;
    });
    app.loadWordsProgressively = jest.fn(function(callback) {
      order.push('load');
      callback(false);
    });

    app.loadWords(true, jest.fn());

    expect(order).toEqual(['sync']);
    expect(app.loadWordsProgressively).not.toHaveBeenCalled();

    finishSync();

    expect(order).toEqual(['sync', 'load']);
    expect(app.loadWordsProgressively).toHaveBeenCalledTimes(1);
  });
});

describe('grammar-review settings persistence and source loading', function() {
  test('reads and persists all three direct counts and their derived total', function() {
    app.applySettings();
    document.getElementById('special-review-phonetic-count-setting').value = '8';
    document.getElementById('special-review-grammar-count-setting').value = '4';
    document.getElementById('special-review-listening-count-setting').value = '1';
    app.saveSettingsAndClose();
    expect(app.settings.specialReviewTotal).toBe(23);
    expect(app.restart).toHaveBeenCalledTimes(1);

    var stored = JSON.parse(localStorage.getItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS));
    expect(stored.specialReviewPhoneticCount).toBe(8);
    expect(stored.specialReviewGrammarCount).toBe(4);
    expect(stored.specialReviewListeningCount).toBe(1);
    expect(stored.grammarReviewRatio).toBeUndefined();
    expect(stored.grammarSpecialShare).toBeUndefined();
    expect(stored.kkPhoneticLearningRatio).toBeUndefined();
  });

  test('links the three controls to a read-only derived total and reload hint', function() {
    for (var i = 0; i < 20; i++) app.currentWords.push(makeNormalWord(i));
    app.applySettings();
    app._setupSettingsModalListeners();
    var hint = document.getElementById('special-review-reload-hint');
    var grammarSlider = document.getElementById('special-review-grammar-count-slider');
    expect(document.getElementById('special-review-total-setting')).toBeNull();
    expect(document.getElementById('special-review-total-slider')).toBeNull();
    expect(grammarSlider.type).toBe('range');
    expect(grammarSlider.max).toBe('20');
    expect(hint.style.display).toBe('none');

    grammarSlider.value = '10';
    grammarSlider.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.getElementById('special-review-breakdown').textContent).toContain('內含 🔤 5 題（不增加總數）；額外 ⭐ 0 ＋ 📝 0 ＋ 🎧 0');
    expect(grammarSlider.getAttribute('aria-valuetext')).toBe('10 題');
    expect(hint.style.display).toBe('inline-flex');

    var phoneticInput = document.getElementById('special-review-phonetic-count-setting');
    phoneticInput.value = '8';
    phoneticInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.getElementById('special-review-breakdown').textContent).toContain('內含 🔤 8 題（不增加總數）');

    app.saveSettingsAndClose();
    expect(hint.style.display).toBe('none');
    expect(app.settings.specialReviewTotal).toBe(30);
    expect(app.settings.specialReviewGrammarCount).toBe(10);
    expect(app.restart).toHaveBeenCalledTimes(1);
  });

  test('migrates legacy percentages against the currently loaded normal-word count', function() {
    for (var i = 0; i < 100; i++) app.currentWords.push(makeNormalWord(i));
    localStorage.setItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS, JSON.stringify({
      kkPhoneticLearningRatio: 5,
      grammarReviewRatio: 5,
      grammarSpecialShare: 50
    }));
    app.loadSettings();
    app.applySettings();
    expect(app.getSpecialReviewCounts(100)).toEqual({ phonetic: 5, grammar: 3, listening: 2, total: 10 });
    expect(document.getElementById('special-review-phonetic-count-setting').value).toBe('5');

    app.saveSettingsAndClose();
    var stored = JSON.parse(localStorage.getItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS));
    expect(stored.specialReviewCountsVersion).toBe(1);
    expect(stored.grammarReviewRatio).toBeUndefined();
  });

  test('preserves the earlier default migration and a user-selected legacy value', function() {
    localStorage.setItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS, JSON.stringify({ grammarReviewRatio: 10 }));
    app.loadSettings();
    expect(app.getSpecialReviewCounts(100).grammar + app.getSpecialReviewCounts(100).listening).toBe(5);

    localStorage.setItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS, JSON.stringify({
      grammarReviewRatio: 10,
      grammarReviewRatioVersion: 2,
      grammarSpecialShare: 50
    }));
    app.loadSettings();
    expect(app.getSpecialReviewCounts(100).grammar + app.getSpecialReviewCounts(100).listening).toBe(10);
  });

  test('settings markup uses icons and count controls without legacy percentage fields', function() {
    // index.html 為純 shell；檢查最終 DOM 內容請用 include 組合後的 markup
    var markup = require('./markup-sources.js').combinedMarkup();
    expect(markup).not.toContain('id="grammar-review-ratio-setting"');
    expect(markup).not.toContain('id="grammar-special-share-setting"');
    expect(markup).not.toContain('id="kk-phonetic-learning-ratio-setting"');
    expect(markup).not.toContain('id="special-review-total-setting"');
    expect(markup).not.toContain('id="special-review-total-slider"');
    expect(markup).toContain('id="special-review-formula"');
    expect(markup).toContain('最終測驗總數');
    expect(markup).toContain('id="special-review-extra-total"');
    expect(markup).toContain('id="special-review-reference-count"');
    expect(markup).toContain('>🔤</span>音標測驗');
    expect(markup).toContain('>📝</span>文法測驗');
    expect(markup).toContain('>🎧</span>聽力測驗');
    expect(markup).toContain('內含特殊題');
    expect(markup).toContain('額外特殊題');
    expect(markup).toContain('id="special-review-enabled-setting"');
    expect(markup).not.toContain('forced-review-ratio-setting');
    expect(markup).toContain('id="review-count-settings"');
    expect(markup.indexOf('id="appearance-settings"')).toBeLessThan(markup.indexOf('id="functional-settings"'));
    expect(markup.indexOf('id="functional-settings"')).toBeLessThan(markup.indexOf('id="review-count-settings"'));
  });

  test('direct entry can exceed the loaded-word slider reference', function() {
    for (var i = 0; i < 5; i++) app.currentWords.push(makeNormalWord(i));
    app.applySettings();
    app._setupSettingsModalListeners();
    var grammarInput = document.getElementById('special-review-grammar-count-setting');
    grammarInput.value = '20';
    grammarInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.getElementById('special-review-reference-count').textContent).toBe('5');
    expect(document.getElementById('special-review-grammar-count-slider').max).toBe('20');
    expect(document.getElementById('special-review-breakdown').textContent).toContain('內含 🔤 5 題（不增加總數）');
    app.saveSettingsAndClose();
    expect(app.settings.specialReviewTotal).toBe(37);
  });

  test('loads the grammar worksheet only when explicitly selected', function() {
    app.sheetSettings.sheetId = 'another-sheet';
    app.sheetSettings.selectedSheets = ['Vocabulary'];
    var effective = app.getEffectiveSelectedSheetsForReview();
    expect(effective).toContain('Vocabulary');
    expect(effective).not.toContain('文法句型轉換');

    app.sheetSettings.selectedSheets.push('文法句型轉換');
    effective = app.getEffectiveSelectedSheetsForReview();
    expect(effective.filter(function(name) {
      return name === '文法句型轉換';
    }).length).toBe(1);
  });

  test('backend routes grammar reads and writes to the dedicated source spreadsheet', function() {
    var utils = fs.readFileSync(path.join(__dirname, '..', 'sheet-utils.gs'), 'utf8');
    var data = fs.readFileSync(path.join(__dirname, '..', 'sheet-data.gs'), 'utf8');
    expect(utils).toContain('resolveSpreadsheetIdForSheetName');
    expect(utils).toContain('GRAMMAR_ROUTING_SPREADSHEET_ID');
    expect(data).toContain('resolveSpreadsheetIdForSheetName(cleanSheetId, sheetName)');
  });
});
