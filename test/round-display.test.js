/**
 * displayCurrentWord, startNewRound
 * Spec: openspec/specs/flashcard-core/spec.md
 */
describe('displayCurrentWord and startNewRound', function() {
  var app;

  beforeEach(function() {
    app = new FlashcardApp();
    jest.useFakeTimers();

    app.words = [
      { id: 0, english: 'apple', chinese: '蘋果', difficultyLevel: 0, image: '' },
      { id: 1, english: 'banana', chinese: '香蕉', difficultyLevel: 3, image: 'http://img.test/banana.jpg' },
      { id: 2, english: 'cat', chinese: '貓', difficultyLevel: 0, mustSpell: true, image: '' }
    ];
    app.currentWords = app.words.slice();
    app.currentIndex = 0;
    app.isPaused = false;
    app.userPaused = false;
    app.showingChinese = false;
    app.isTransitioning = false;
    app.settings.displayMode = 'english-first';
    app.settings.delayTime = 4.5;
    app.settings.fontSize = 96;
    app.settings.showTimerProgressBar = true;
    app.srsData = {};
    app.srsReviewActive = false;

    app.speakWord = jest.fn();
    app.speakChineseWord = jest.fn();
    app.waitForSpeechThenExecute = jest.fn(function(cb) { cb(); });
    app.clearSpeechWait = jest.fn();
    app.updateActiveFilterDisplay = jest.fn();
    app.updateDifficultyFilterButtonText = jest.fn();
    app.updateReviewFilterButtonText = jest.fn();
    app.syncReviewDates = jest.fn();
  });

  afterEach(function() {
    jest.useRealTimers();
  });

  // ===========================================
  // displayCurrentWord
  // ===========================================
  describe('displayCurrentWord', function() {
    test('sets english text on english-word element', function() {
      app.displayCurrentWord();
      jest.advanceTimersByTime(APP_CONSTANTS.UI_ANIMATION_DELAY_MS);
      var el = document.getElementById('english-word');
      expect(el.textContent).toBe('apple');
    });

    test('resets showingChinese to false', function() {
      app.showingChinese = true;
      app.displayCurrentWord();
      expect(app.showingChinese).toBe(false);
    });

    test('clears chinese text initially', function() {
      var chineseEl = document.getElementById('chinese-word');
      chineseEl.textContent = '舊文字';
      app.displayCurrentWord();
      expect(chineseEl.textContent).toBe('');
    });

    test('shows chinese-first text in reversed mode', function() {
      app.settings.displayMode = 'chinese-first';
      app.displayCurrentWord();
      jest.advanceTimersByTime(APP_CONSTANTS.UI_ANIMATION_DELAY_MS);
      var el = document.getElementById('english-word');
      expect(el.textContent).toBe('蘋果');
    });

    test('updates progress text', function() {
      app.currentIndex = 1;
      app.displayCurrentWord();
      var progressText = document.getElementById('progress-text');
      expect(progressText.textContent).toBe('2/3');
    });

    test('updates difficulty display', function() {
      app.currentWords[app.currentIndex].difficultyLevel = 5;
      app.displayCurrentWord();
      var display = document.getElementById('difficulty-display');
      expect(display.classList.contains('difficulty-display')).toBe(true);
    });

    test('updates must-spell indicator', function() {
      app.currentWords[app.currentIndex].mustSpell = true;
      app.displayCurrentWord();
      var indicator = document.getElementById('must-spell-indicator');
      expect(indicator.style.display).not.toBe('none');
    });

    test('starts new round when currentWords is empty', function() {
      app.currentWords = [];
      var spy = jest.spyOn(app, 'startNewRound');
      app.displayCurrentWord();
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    test('clears pending removal state', function() {
      app.pendingRemoval = { word: app.words[0] };
      app.displayCurrentWord();
      expect(app.pendingRemoval).toBeNull();
    });

    test('preloads current word image', function() {
      app.currentIndex = 1; // banana has image
      var spy = jest.spyOn(app, 'preloadImage');
      app.displayCurrentWord();
      jest.advanceTimersByTime(APP_CONSTANTS.UI_ANIMATION_DELAY_MS);
      expect(spy).toHaveBeenCalledWith('http://img.test/banana.jpg');
      spy.mockRestore();
    });
  });

  // ===========================================
  // 混合模式 + 要會拼強制先中文（等級 1 強制、等級 0.5 隨機）
  // ===========================================
  describe('mixed-mode must-spell display order', function() {
    beforeEach(function() {
      app.settings.displayMode = 'mixed';
      app.settings.mustSpellChineseFirst = true;
    });

    afterEach(function() {
      if (Math.random.mockRestore) Math.random.mockRestore();
    });

    test('mustSpell level 1 is forced reversed even when random would be false', function() {
      jest.spyOn(Math, 'random').mockReturnValue(0.9);
      app.currentWords[app.currentIndex].mustSpell = 1;
      app.displayCurrentWord();
      expect(app.currentWordReversed).toBe(true);
    });

    test('mustSpell level 0.5 follows random (not forced) - false branch', function() {
      jest.spyOn(Math, 'random').mockReturnValue(0.9);
      app.currentWords[app.currentIndex].mustSpell = 0.5;
      app.displayCurrentWord();
      expect(app.currentWordReversed).toBe(false);
    });

    test('mustSpell level 0.5 follows random (not forced) - true branch', function() {
      jest.spyOn(Math, 'random').mockReturnValue(0.1);
      app.currentWords[app.currentIndex].mustSpell = 0.5;
      app.displayCurrentWord();
      expect(app.currentWordReversed).toBe(true);
    });

    test('mustSpell level 0 follows random', function() {
      jest.spyOn(Math, 'random').mockReturnValue(0.9);
      app.currentWords[app.currentIndex].mustSpell = 0;
      app.displayCurrentWord();
      expect(app.currentWordReversed).toBe(false);
    });

    test('level 1 not forced when mustSpellChineseFirst is off', function() {
      app.settings.mustSpellChineseFirst = false;
      jest.spyOn(Math, 'random').mockReturnValue(0.9);
      app.currentWords[app.currentIndex].mustSpell = 1;
      app.displayCurrentWord();
      expect(app.currentWordReversed).toBe(false);
    });
  });

  // ===========================================
  // 混合模式：回合內固定先顯示面（返回上一張不重抽，新回合才重新安排）
  // ===========================================
  describe('mixed-mode round-stable direction', function() {
    beforeEach(function() {
      app.settings.displayMode = 'mixed';
      app.settings.mustSpellChineseFirst = false;
    });

    afterEach(function() {
      if (Math.random.mockRestore) Math.random.mockRestore();
    });

    test('reuses the round assignment when the same card is re-displayed', function() {
      jest.spyOn(Math, 'random').mockReturnValue(0.9); // → 先英文 (false)
      app.displayCurrentWord();
      expect(app.currentWordReversed).toBe(false);
      expect(app._roundWordDirections['id:0']).toBe(false);

      Math.random.mockReturnValue(0.1); // 若重抽會變成先中文 (true)
      app.displayCurrentWord();
      // 同一回合內重新顯示同一張卡（返回上一張再前進）不得改變先顯示面
      expect(app.currentWordReversed).toBe(false);
    });

    test('re-draws the assignment after the round cache is cleared', function() {
      jest.spyOn(Math, 'random').mockReturnValue(0.9);
      app.displayCurrentWord();
      expect(app.currentWordReversed).toBe(false);

      Math.random.mockReturnValue(0.1);
      app._clearRoundWordDirections();
      app.displayCurrentWord();
      // 新回合：重新隨機安排
      expect(app.currentWordReversed).toBe(true);
    });

    test('startNewRound clears the round assignment', function() {
      jest.spyOn(Math, 'random').mockReturnValue(0.9);
      app.displayCurrentWord();
      expect(app._roundWordDirections['id:0']).toBe(false);

      app.startNewRound();
      // 舊回合的安排已清除；新回合第一張顯示的卡（洗牌後可能是任一張）
      // 會立即記錄自己的新安排，但絕不會殘留舊回合的 id:0
      expect(app._roundWordDirections['id:0']).toBeUndefined();
    });
  });

  // ===========================================
  // startNewRound
  // ===========================================
  describe('startNewRound', function() {
    test('resets currentIndex to 0', function() {
      app.currentIndex = 5;
      app.startNewRound();
      expect(app.currentIndex).toBe(0);
    });

    test('clears removedWords', function() {
      app.removedWords = [{ id: 0 }];
      app.startNewRound();
      expect(app.removedWords).toEqual([]);
    });

    test('clears navigationHistory', function() {
      app.navigationHistory = [1, 2, 3];
      app.startNewRound();
      expect(app.navigationHistory).toEqual([]);
    });

    test('resets pause state', function() {
      app.userPaused = true;
      app.isPaused = true;
      app.startNewRound();
      expect(app.userPaused).toBe(false);
      expect(app.isPaused).toBe(false);
    });

    test('applies filters to words', function() {
      app.difficultyFilter = 0;
      app.reviewFilter = 'all';
      app.startNewRound();
      expect(app.currentWords.length).toBe(3);
    });

    test('handles empty filtered results by resetting filters', function() {
      app.difficultyFilter = 10;
      app.words.forEach(function(w) { w.difficultyLevel = 0; });
      app.startNewRound();
      expect(app.difficultyFilter).toBe(0);
      expect(app.currentWords.length).toBe(3);
    });

    test('deactivates SRS review mode', function() {
      app.srsReviewActive = true;
      app.startNewRound();
      expect(app.srsReviewActive).toBe(false);
    });

    test('displays a word after starting', function() {
      app.startNewRound();
      jest.advanceTimersByTime(APP_CONSTANTS.UI_ANIMATION_DELAY_MS);
      var el = document.getElementById('english-word');
      expect(el.textContent).not.toBe('');
    });

    test('clears pendingRemoval', function() {
      app.pendingRemoval = { word: app.words[0] };
      app.startNewRound();
      expect(app.pendingRemoval).toBeNull();
    });
  });
});
