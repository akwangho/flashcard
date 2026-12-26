/** Real-audio listening worksheet review cards. */
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var ROOT = path.join(__dirname, '..');
var app;
var originalAudio;

// 後端自 refactor 起拆分為多個 .gs（同一 GAS 全域命名空間）；
// 測試要執行後端函式時，用共用 helper 載入完整後端組合。
var backendSources = require('./backend-sources.js').backendSources;

function makeNormal(id) {
  return {
    id: id, english: 'normal' + id, chinese: '一般', difficultyLevel: 0,
    lastReviewDate: '', mustSpell: 0, tags: [], sheetName: 'Vocabulary', originalRowIndex: id + 1
  };
}
function makeGrammar(id) {
  return {
    id: id, english: 'I am happy. (轉成疑問句) ' + id, chinese: 'Am I happy?',
    difficultyLevel: 0, lastReviewDate: '', mustSpell: 0, tags: ['文法轉換'],
    sheetName: '文法句型轉換', originalRowIndex: id + 1
  };
}
function makeListening(id) {
  return {
    id: id, english: 'Yes, we need vegetables. ' + id, chinese: '是的，我們需要蔬菜。',
    difficultyLevel: 0, lastReviewDate: '', mustSpell: 0, tags: ['聽力測驗'],
    image: 'https://example.com/' + id + '.webp',
    audioUrl: 'https://example.com/' + id + '.webm',
    sheetName: id % 2 ? '聽力1' : '聽力2', originalRowIndex: id + 1
  };
}
function countSpecial(words, type) {
  return words.filter(function(word) {
    return type === 'listening' ? app.isListeningReviewWord(word) : app.isGrammarTransformationWord(word);
  }).length;
}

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
  originalAudio = global.Audio;
  global.Audio = jest.fn(function() {
    return {
      src: '', playbackRate: 1, defaultPlaybackRate: 1, paused: true, ended: false,
      play: jest.fn(function() {
        this.paused = false;
        this.ended = false;
        return Promise.resolve();
      }),
      pause: jest.fn(function() { this.paused = true; }),
      onerror: null, onended: null, onplaying: null
    };
  });
});

afterEach(function() {
  global.Audio = originalAudio;
  jest.useRealTimers();
});

describe('listening worksheet identification and loading', function() {
  test('only names beginning with 聽力 are listening worksheets', function() {
    expect(app.isListeningReviewWord(makeListening(1))).toBe(true);
    expect(app.isListeningReviewWord({ sheetName: '聽力' })).toBe(true);
    expect(app.isListeningReviewWord({ sheetName: '聽力ABC' })).toBe(true);
    expect(app.isListeningReviewWord({ sheetName: '我的聽力1' })).toBe(false);
    expect(app.isListeningReviewWord({ sheetName: 'Vocabulary', audioUrl: 'x.webm' })).toBe(false);
  });

  test('effective load list keeps only explicitly selected listening worksheets', function() {
    app.sheetSettings.selectedSheets = ['Vocabulary', '聽力1', '聽力1'];
    var result = app.getEffectiveSelectedSheetsForReview();
    expect(result).toContain('Vocabulary');
    expect(result.filter(function(name) { return name === '聽力1'; })).toHaveLength(1);
    expect(result).not.toContain('聽力2');
    expect(result).not.toContain(APP_CONSTANTS.LISTENING_REVIEW_ALL_SHEETS);
  });

  test('effective load list adds no listening source when none is selected', function() {
    app.sheetSettings.selectedSheets = ['Vocabulary'];
    var result = app.getEffectiveSelectedSheetsForReview();
    expect(result).toEqual(['Vocabulary', APP_CONSTANTS.KK_PHONETIC_FLASHCARD_SHEET_NAME]);
    expect(result.some(function(name) { return app.isListeningReviewWord({ sheetName: name }); })).toBe(false);
  });

  test('listening cards never enter ordinary duplicate merge groups', function() {
    var listening = makeListening(1);
    var normal = makeNormal(2);
    normal.english = listening.english;
    normal.chinese = listening.chinese;
    expect(app.findDuplicateGroupsInMemory([listening, normal])).toHaveLength(0);
  });

  test('backend discovers every prefix worksheet, skips incomplete rows, and preserves audio/source rows', function() {
    function sheet(name, rows) {
      return {
        getName: function() { return name; },
        getDataRange: function() { return { getValues: function() { return rows; } }; }
      };
    }
    var header = ['', '單字', '翻譯', '', '', '', '', '', '音檔URL'];
    var first = [0, 'First sentence.', '第一句', '', '', '', '', '聽力測驗', 'first.webm'];
    var incomplete = [0, 'No audio.', '無音檔', '', '', '', '', '聽力測驗', ''];
    var second = [0, 'Second sentence.', '第二句', '', '', '', '', '聽力測驗', 'second.webm'];
    var sheets = [
      sheet('聽力1', [header, first, incomplete]),
      sheet('Vocabulary', [header, first]),
      sheet('聽力2', [header, second])
    ];
    var sandbox = {
      console: { log: function() {}, error: function() {}, warn: function() {} },
      SpreadsheetApp: { openById: function(id) {
        sandbox.openedId = id;
        return { getSheets: function() { return sheets; } };
      } }
    };
    vm.createContext(sandbox);
    var source = backendSources();
    vm.runInContext(source + '\nthis.result = getWordsFromAllListeningReviewSheets_();', sandbox);
    expect(sandbox.openedId).toBe('1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM');
    expect(sandbox.result.success).toBe(true);
    expect(sandbox.result.loadedSheetNames).toEqual(['聽力1', '聽力2']);
    expect(sandbox.result.words).toHaveLength(2);
    expect(sandbox.result.words[0].audioUrl).toBe('first.webm');
    expect(sandbox.result.words[0].kkPhonetic).toBe('');
    expect(sandbox.result.words[1].sheetName).toBe('聽力2');
    expect(sandbox.result.words[1].originalRowIndex).toBe(1);
  });

  test('backend routes any listening prefix worksheet to WordGo', function() {
    var source = backendSources();
    var backend = new Function(source + '\nreturn resolveSpreadsheetIdForSheetName;')();
    expect(backend('another-sheet', '聽力99')).toBe('1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM');
    expect(backend('another-sheet', '我的聽力99')).toBe('another-sheet');
  });
});

describe('combined grammar/listening quota', function() {
  test('five cards use the default three grammar and two listening counts', function() {
    var grammar = [1, 2, 3, 4, 5].map(makeGrammar);
    var listening = [11, 12, 13, 14, 15].map(makeListening);
    var result = app.selectSpecialReviewWords(grammar, listening, 100);
    expect(result).toHaveLength(5);
    expect(countSpecial(result, 'grammar')).toBe(3);
    expect(countSpecial(result, 'listening')).toBe(2);
  });

  test('direct counts redistribute the same five-card quota', function() {
    var grammar = [1, 2, 3, 4, 5].map(makeGrammar);
    var listening = [11, 12, 13, 14, 15].map(makeListening);
    var expectations = [
      { grammar: 0, listening: 5 },
      { grammar: 1, listening: 4 },
      { grammar: 4, listening: 1 },
      { grammar: 5, listening: 0 }
    ];
    expectations.forEach(function(expectation) {
      app.settings.specialReviewGrammarCount = expectation.grammar;
      app.settings.specialReviewListeningCount = expectation.listening;
      var result = app.selectSpecialReviewWords(grammar, listening, 100);
      expect(result).toHaveLength(5);
      expect(countSpecial(result, 'grammar')).toBe(expectation.grammar);
      expect(countSpecial(result, 'listening')).toBe(expectation.listening);
    });
  });

  test('one type fills the quota when the other source is insufficient', function() {
    app.settings.specialReviewGrammarCount = 4;
    app.settings.specialReviewListeningCount = 1;
    var result = app.selectSpecialReviewWords([makeGrammar(1)], [11, 12, 13, 14, 15].map(makeListening), 100);
    expect(result).toHaveLength(5);
    expect(countSpecial(result, 'grammar')).toBe(1);
    expect(countSpecial(result, 'listening')).toBe(4);
  });

  test('no listening candidates preserves the old all-grammar behaviour', function() {
    var result = app.selectSpecialReviewWords([1, 2, 3, 4, 5].map(makeGrammar), [], 100);
    expect(result).toHaveLength(5);
    expect(countSpecial(result, 'grammar')).toBe(5);
  });

  test('ordinary filter and SRS statistics exclude both special types', function() {
    app.words = [makeNormal(1), makeGrammar(2), makeListening(3)];
    expect(app.countWordsForFilter('all')).toBe(1);
    expect(app.countWordsForDifficultyFilter(0)).toBe(1);
    expect(app.calculateSrsStats().total).toBe(1);
  });

  test('normal pool keeps its original count plus five mixed special cards', function() {
    var words = [];
    for (var i = 0; i < 100; i++) words.push(makeNormal(i));
    for (var g = 0; g < 5; g++) words.push(makeGrammar(1000 + g));
    for (var l = 0; l < 5; l++) words.push(makeListening(2000 + l));
    var result = app.applyAllFilters(words);
    expect(result).toHaveLength(105);
    expect(countSpecial(result, 'grammar') + countSpecial(result, 'listening')).toBe(5);
  });
});

describe('special review selection randomness and type diversity', function() {
  function makeTypedGrammar(id, category, lastReviewDate) {
    var word = makeGrammar(id);
    word.tags = ['文法轉換', category];
    word.lastReviewDate = lastReviewDate || '';
    return word;
  }

  function dateDaysAgo(days) {
    var d = new Date();
    d.setDate(d.getDate() - days);
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  beforeEach(function() {
    app.settings.specialReviewEnabled = true;
    app.settings.specialReviewGrammarCount = 4;
    app.settings.specialReviewListeningCount = 0;
  });

  test('round-robin picks one card per transformation type first', function() {
    var categories = ['BE現在式→過去式', 'BE現在式→未來式', 'BE現在式→WH疑問', '動詞形式填空'];
    var pool = [];
    var id = 1;
    categories.forEach(function(category) {
      for (var k = 0; k < 5; k++) pool.push(makeTypedGrammar(id++, category));
    });
    var result = app.selectSpecialReviewWords(pool, [], 100);
    expect(result).toHaveLength(4);
    var pickedTypes = result.map(function(word) { return app._specialReviewWordTypeKey(word); });
    expect(new Set(pickedTypes).size).toBe(4);
  });

  test('staler cards stay ahead within their transformation type', function() {
    var older = makeTypedGrammar(1, 'BE現在式→過去式', dateDaysAgo(30));
    var recent = makeTypedGrammar(2, 'BE現在式→過去式', dateDaysAgo(1));
    var otherType = [
      makeTypedGrammar(4, 'BE現在式→未來式', dateDaysAgo(2)),
      makeTypedGrammar(5, 'BE現在式→未來式', dateDaysAgo(2))
    ];
    var result = app.selectSpecialReviewWords([older, recent].concat(otherType), [], 100);
    expect(result).toHaveLength(4);
    expect(result).toContain(older);
    // 同類型內維持優先度順序：30 天前複習的卡片排在 1 天前複習的卡片之前。
    expect(result.indexOf(older)).toBeLessThan(result.indexOf(recent));
  });

  test('equal-priority picks are randomised instead of fixed alphabetical order', function() {
    app.settings.specialReviewGrammarCount = 3;
    var pool = [];
    for (var i = 1; i <= 10; i++) pool.push(makeTypedGrammar(i, 'BE現在式→過去式'));
    var seen = {};
    for (var trial = 0; trial < 40; trial++) {
      var result = app.selectSpecialReviewWords(pool, [], 100);
      expect(result).toHaveLength(3);
      seen[result.map(function(word) { return word.id; }).join(',')] = true;
    }
    expect(Object.keys(seen).length).toBeGreaterThan(1);
  });

  test('all candidates are returned when the quota exceeds the pool', function() {
    var pool = [makeTypedGrammar(1, 'BE現在式→過去式'), makeTypedGrammar(2, 'BE現在式→未來式')];
    var result = app.selectSpecialReviewWords(pool, [], 100);
    expect(result).toHaveLength(2);
  });
});

describe('real-audio card display and controls', function() {
  beforeEach(function() {
    jest.useFakeTimers();
    app.words = [makeListening(1)];
    app.currentWords = app.words.slice();
    app.currentIndex = 0;
    app.settings.displayMode = 'chinese-first';
    app.settings.carouselMemoryMode = true;
    app.settings.listeningMode = true;
    app._setDisplayTimer = jest.fn();
    app.startProgressBar = jest.fn();
    app.waitForSpeechThenExecute = jest.fn(function(callback) { callback(); });
  });

  /** 開場先停頓 0.5 秒才自動播放，測試需先推進這段延遲。 */
  function advanceAutoPlayDelay() {
    jest.advanceTimersByTime(APP_CONSTANTS.LISTENING_REVIEW_AUTOPLAY_DELAY_MS);
  }

  test('phase 1 hides both languages, shows controls, and plays real audio despite other modes', function() {
    app.displayCurrentWord();
    jest.advanceTimersByTime(APP_CONSTANTS.UI_ANIMATION_DELAY_MS);
    expect(document.getElementById('english-word').textContent).toBe('');
    expect(document.getElementById('chinese-word').textContent).toBe('');
    expect(document.getElementById('listening-review-controls').style.display).toBe('flex');
    advanceAutoPlayDelay();
    expect(app._listeningAudioPlayer.src).toContain('.webm');
    expect(app._listeningAudioPlayer.play).toHaveBeenCalled();
  });

  test('listening card waits 0.5 seconds before auto-playing at normal speed', function() {
    app._displayListeningReviewWord(app.currentWords[0]);

    expect(app._listeningAudioPlayer).toBeNull();
    expect(app._listeningPlaybackRate).toBe(1);

    jest.advanceTimersByTime(APP_CONSTANTS.LISTENING_REVIEW_AUTOPLAY_DELAY_MS - 1);
    expect(app._listeningAudioPlayer).toBeNull();

    jest.advanceTimersByTime(1);
    expect(app._listeningAudioPlayer.play).toHaveBeenCalledTimes(1);
    expect(app._listeningAudioPlayer.playbackRate).toBe(1);
  });

  test('switching cards cancels the pending 0.5-second auto-play', function() {
    app._displayListeningReviewWord(app.currentWords[0]);
    app.currentWords.push(makeListening(2));
    app.currentIndex = 1;
    app._displayListeningReviewWord(app.currentWords[1]);

    advanceAutoPlayDelay();
    expect(app._listeningAudioPlayer.play).toHaveBeenCalledTimes(1);
    expect(app._listeningAudioPlayer.src).toContain('2.webm');
  });

  test('every new listening card starts at normal speed and selects the normal-speed control', function() {
    app.setupListeningReviewListeners();
    var large = document.getElementById('listening-review-turtle-large');
    var speaker = document.getElementById('listening-review-speaker');

    app._displayListeningReviewWord(app.currentWords[0]);
    large.click();
    expect(app._listeningAudioPlayer.playbackRate).toBe(0.5);
    expect(large.getAttribute('aria-pressed')).toBe('true');
    expect(speaker.getAttribute('aria-pressed')).toBe('false');

    app.currentWords.push(makeListening(2));
    app.currentIndex = 1;
    app._displayListeningReviewWord(app.currentWords[1]);
    advanceAutoPlayDelay();

    expect(app._listeningAudioPlayer.playbackRate).toBe(1);
    expect(app._listeningPlaybackRate).toBe(1);
    expect(speaker.getAttribute('aria-pressed')).toBe('true');
    expect(speaker.classList.contains('active')).toBe(true);
    expect(large.getAttribute('aria-pressed')).toBe('false');
    expect(large.classList.contains('active')).toBe(false);
  });

  test('phase 2 reveals English above and Chinese below with image', function() {
    app._displayListeningReviewWord(app.currentWords[0]);
    app._revealSecondPart(app.currentWords[0]);
    expect(document.getElementById('english-word').textContent).toBe(app.currentWords[0].english);
    expect(document.getElementById('chinese-word').textContent).toBe(app.currentWords[0].chinese);
    expect(app.showingChinese).toBe(true);
    expect(document.getElementById('flashcard').style.backgroundImage).toContain('.webp');
  });

  test('halfway reveal preserves the same-card slow selection, then the next card resets to normal', function() {
    app._displayListeningReviewWord(app.currentWords[0]);
    advanceAutoPlayDelay();
    var audio = app._listeningAudioPlayer;
    expect(audio.playbackRate).toBe(1);
    expect(audio.play).toHaveBeenCalledTimes(1);

    // 使用者在同一張卡手動選慢速；過半重播仍固定正常速度，但保留本卡選速供 P 使用。
    app._listeningPlaybackRate = APP_CONSTANTS.LISTENING_REVIEW_RATES.LARGE_TURTLE;
    app._updateListeningPlaybackButtons();
    app._revealSecondPart(app.currentWords[0]);

    expect(document.getElementById('listening-review-controls').style.display).toBe('none');
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(app._listeningHalfwayReplay.word).toBe(app.currentWords[0]);
    expect(app._listeningHalfwayReplay.generation).toBe(app._listeningAudioGeneration);

    audio.paused = true;
    audio.ended = true;
    audio.onended();

    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(audio.playbackRate).toBe(1);
    expect(app._listeningPlaybackRate).toBe(0.5);
    expect(document.getElementById('listening-review-turtle-large').getAttribute('aria-pressed')).toBe('true');
    expect(app._listeningHalfwayReplay).toBeNull();
    expect(document.getElementById('listening-review-controls').style.display).toBe('none');

    app.replayCurrentWordAudio();
    expect(audio.play).toHaveBeenCalledTimes(3);
    expect(audio.playbackRate).toBe(0.5);
    expect(app._listeningPlaybackRate).toBe(0.5);

    app.currentWords.push(makeListening(2));
    app.currentIndex = 1;
    app.showingChinese = false;
    app._displayListeningReviewWord(app.currentWords[1]);
    advanceAutoPlayDelay();
    expect(audio.play).toHaveBeenCalledTimes(4);
    expect(audio.playbackRate).toBe(1);
    expect(app._listeningPlaybackRate).toBe(1);
    expect(document.getElementById('listening-review-speaker').getAttribute('aria-pressed')).toBe('true');
    expect(document.getElementById('listening-review-turtle-large').getAttribute('aria-pressed')).toBe('false');
  });

  test('phase 2 timer waits for both the current recording and queued normal replay before advancing', function() {
    app.waitForSpeechThenExecute = FlashcardApp.prototype.waitForSpeechThenExecute;
    app.voiceSettings.enabled = false;
    app.voiceSettings.chineseEnabled = false;
    app.nextWord = jest.fn();
    app._displayListeningReviewWord(app.currentWords[0]);
    advanceAutoPlayDelay();
    var audio = app._listeningAudioPlayer;

    app.showSecondPartAndScheduleNext();
    var phase2Callback = app._setDisplayTimer.mock.calls[app._setDisplayTimer.mock.calls.length - 1][0];
    phase2Callback();
    expect(app.nextWord).not.toHaveBeenCalled();

    audio.paused = true;
    audio.ended = true;
    audio.onended();
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(audio.playbackRate).toBe(1);
    jest.advanceTimersByTime(APP_CONSTANTS.SPEECH_WAIT_POLL_MS);
    expect(app.nextWord).not.toHaveBeenCalled();

    audio.paused = true;
    audio.ended = true;
    audio.onended();
    jest.advanceTimersByTime(APP_CONSTANTS.SPEECH_WAIT_POLL_MS + APP_CONSTANTS.TRANSITION_DELAY_MS);
    expect(app.nextWord).toHaveBeenCalledTimes(1);
  });

  test('halfway reveal immediately replays at normal speed when the first recording already ended', function() {
    app._displayListeningReviewWord(app.currentWords[0]);
    advanceAutoPlayDelay();
    var audio = app._listeningAudioPlayer;
    audio.paused = true;
    audio.ended = true;

    app._revealSecondPart(app.currentWords[0]);

    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(audio.playbackRate).toBe(1);
    expect(app._listeningHalfwayReplay).toBeNull();
    expect(document.getElementById('listening-review-controls').style.display).toBe('none');
  });

  test('B pause temporarily restores hidden halfway controls and resume hides them without stopping audio', function() {
    app._displayListeningReviewWord(app.currentWords[0]);
    advanceAutoPlayDelay();
    var audio = app._listeningAudioPlayer;
    app._revealSecondPart(app.currentWords[0]);
    expect(document.getElementById('listening-review-controls').style.display).toBe('none');

    app.togglePause();
    expect(app.userPaused).toBe(true);
    expect(document.getElementById('listening-review-controls').style.display).toBe('flex');
    expect(audio.pause).not.toHaveBeenCalled();

    app.togglePause();
    expect(app.userPaused).toBe(false);
    expect(document.getElementById('listening-review-controls').style.display).toBe('none');
    expect(audio.pause).not.toHaveBeenCalled();
  });

  test('manual replay cancels a queued halfway replay', function() {
    app._displayListeningReviewWord(app.currentWords[0]);
    advanceAutoPlayDelay();
    var audio = app._listeningAudioPlayer;
    app._revealSecondPart(app.currentWords[0]);
    expect(app._listeningHalfwayReplay).not.toBeNull();

    app.replayCurrentWordAudio();

    expect(app._listeningHalfwayReplay).toBeNull();
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(audio.pause).toHaveBeenCalledTimes(1);
  });

  test('P replays at the last selected speed without ordinary TTS alternation', function() {
    app.speakEnglishWordOnly = jest.fn();
    app._listeningPlaybackRate = APP_CONSTANTS.LISTENING_REVIEW_RATES.LARGE_TURTLE;
    app.replayCurrentWordAudio();
    expect(app._listeningAudioPlayer.playbackRate).toBe(0.5);
    expect(app._listeningPlaybackRate).toBe(0.5);
    expect(document.getElementById('listening-review-turtle-large').getAttribute('aria-pressed')).toBe('true');
    expect(app._listeningAudioPlayer.play).toHaveBeenCalledTimes(1);
    expect(app._pKeyPressCount).toBe(0);
    expect(app.speakEnglishWordOnly).not.toHaveBeenCalled();
  });

  test('larger turtles select slower rates without toggling', function() {
    app.setupListeningReviewListeners();
    var large = document.getElementById('listening-review-turtle-large');
    var medium = document.getElementById('listening-review-turtle-medium');
    var small = document.getElementById('listening-review-turtle-small');
    var speaker = document.getElementById('listening-review-speaker');

    large.click();
    expect(app._listeningAudioPlayer.playbackRate).toBe(0.5);
    expect(large.getAttribute('aria-pressed')).toBe('true');
    large.click();
    expect(app._listeningAudioPlayer.playbackRate).toBe(0.5);
    expect(app._listeningAudioPlayer.play).toHaveBeenCalledTimes(2);

    medium.click();
    expect(app._listeningAudioPlayer.playbackRate).toBe(0.675);
    expect(medium.getAttribute('aria-pressed')).toBe('true');
    expect(large.getAttribute('aria-pressed')).toBe('false');
    small.click();
    expect(app._listeningAudioPlayer.playbackRate).toBe(0.85);
    expect(small.getAttribute('aria-pressed')).toBe('true');

    speaker.click();
    expect(app._listeningAudioPlayer.playbackRate).toBe(1);
    expect(small.getAttribute('aria-pressed')).toBe('false');
    expect(app._listeningAudioPlayer.play).toHaveBeenCalledTimes(5);
  });

  test('orders controls from speaker to small medium and large turtles', function() {
    // index.html 為純 shell；DOM 順序要依 include 組合後的內容判斷
    var markup = require('./markup-sources.js').combinedMarkup();
    var speaker = markup.indexOf('id="listening-review-speaker"');
    var small = markup.indexOf('id="listening-review-turtle-small"');
    var medium = markup.indexOf('id="listening-review-turtle-medium"');
    var large = markup.indexOf('id="listening-review-turtle-large"');
    expect(speaker).toBeGreaterThanOrEqual(0);
    expect(speaker).toBeLessThan(small);
    expect(small).toBeLessThan(medium);
    expect(medium).toBeLessThan(large);
  });

  test('WebM failure retries sibling M4A without TTS fallback', function() {
    app.speakEnglishWordOnly = jest.fn();
    app.playListeningReviewAudio(app.currentWords[0]);
    app._listeningAudioPlayer.onerror();
    expect(app._listeningAudioPlayer.src).toContain('.m4a');
    expect(app.speakEnglishWordOnly).not.toHaveBeenCalled();
  });

  test('editing hides KK controls and never sends column-I phonetic patch', function() {
    app.openEditWordModal();
    expect(document.getElementById('edit-word-kk-group').style.display).toBe('none');
    var spy = jest.spyOn(google.script.run, 'updateWordProperties');
    app.saveEditWord();
    expect(app.currentWords[0].audioUrl).toContain('.webm');
    var properties = spy.mock.calls[0][3];
    expect(properties).not.toHaveProperty('kkPhonetic');
  });
});

describe('canonical listening dataset', function() {
  test('contains exactly 100 bilingual cards with matching webm and webp URLs', function() {
    var cards = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/listening-review-cards.json'), 'utf8'));
    expect(cards).toHaveLength(100);
    var english = new Set();
    cards.forEach(function(card, index) {
      var suffix = String(index + 1).padStart(3, '0');
      expect(card.id).toBe(index + 1);
      expect(card.english.trim()).not.toBe('');
      expect(card.chinese.trim()).not.toBe('');
      expect(card.audioUrl).toBe('https://akwangho.github.io/assets/eat-more-vegetables/audio/' + suffix + '.webm');
      expect(card.imageUrl).toBe('https://akwangho.github.io/images/listening-' + suffix + '.webp');
      english.add(card.english);
    });
    expect(english.size).toBe(100);
  });

  test('every card has a specific reviewed visual scene', function() {
    var scenes = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/listening-image-scenes.json'), 'utf8'));
    expect(Object.keys(scenes)).toHaveLength(100);
    for (var id = 1; id <= 100; id++) {
      expect(scenes[String(id)].length).toBeGreaterThan(40);
    }
    expect(scenes['1']).toContain('greet');
    expect(scenes['85']).toContain('tears');
  });

  test('generated seeder contains the same 100 cards and status validation', function() {
    var source = fs.readFileSync(path.join(ROOT, 'listeningFlashcards.gs'), 'utf8');
    var sandbox = { console: { log: function() {}, error: function() {} }, SpreadsheetApp: {} };
    vm.createContext(sandbox);
    vm.runInContext(source + '\nthis.rows = buildListeningReviewRows_({}); this.count = LISTENING_REVIEW_CARDS.length;', sandbox);
    expect(sandbox.count).toBe(100);
    expect(sandbox.rows).toHaveLength(100);
    expect(sandbox.rows[0][8]).toContain('/001.webm');
    expect(sandbox.rows[99][4]).toContain('/listening-100.webp');
    expect(source).toContain('getListeningReviewSheetStatus_');
  });
});
