/** Master switch, direct forced counts, migration, and final-total preview. */
var testSetup = require('./setup');
var app;

function word(id, overrides) {
  return Object.assign({
    id: id, english: 'word' + id, chinese: '一般', difficultyLevel: 0,
    lastReviewDate: '', mustSpell: 0, tags: [], sheetName: 'Vocabulary',
    originalRowIndex: id + 1, kkPhonetic: ''
  }, overrides || {});
}
function normal(id) { return word(id); }
function forced(id) { return word(id, { difficultyLevel: 100 }); }
function grammar(id) {
  return word(id, {
    english: 'He is happy. (改成過去式)', chinese: 'He was happy.',
    sheetName: APP_CONSTANTS.GRAMMAR_TRANSFORMATION_SHEET_NAME, tags: ['文法轉換']
  });
}
function listening(id) {
  return word(id, { sheetName: '聽力1', tags: ['聽力測驗'], audioUrl: id + '.webm' });
}
function kk(id, difficulty) {
  return word(id, {
    english: '/p/', chinese: '音標', difficultyLevel: difficulty,
    sheetName: APP_CONSTANTS.KK_PHONETIC_FLASHCARD_SHEET_NAME
  });
}

beforeEach(function() {
  app = testSetup.createApp();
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

test('master switch excludes forced, grammar, listening, dedicated KK, and phonetic-first cards', function() {
  app.words = [normal(1), forced(2), grammar(3), listening(4), kk(5, 0), kk(6, 100)];
  app._kkPhoneticLearningIds = { 1: true };
  app.settings.specialReviewEnabled = false;

  var result = app.applyAllFilters(app.words);

  expect(result).toEqual([normal(1)]);
  expect(app._kkPhoneticLearningIds).toEqual({});
  expect(app.selectForcedReviewWords([forced(7)], 0)).toEqual([]);
  expect(app.selectSpecialReviewWords([grammar(8)], [listening(9)], 1)).toEqual([]);
  expect(app._isKKPhoneticLearningWord(normal(1))).toBe(false);
});

test('quick review also keeps only ordinary cards when the master switch is off', function() {
  app.words = [normal(1), normal(2), forced(3), grammar(4), listening(5), kk(6, 0)];
  app.settings.specialReviewEnabled = false;
  var result = app._selectSrsReviewWords(app.words, 2);
  expect(result.map(function(item) { return item.id; })).toEqual([1, 2]);
});

test('disabled master switch skips the special-count overlay', function() {
  app.settings.specialReviewEnabled = false;
  app.sheetSettings.selectedSheets = ['文法句型轉換', '聽力1'];
  app.currentWords = [normal(1)];
  var complete = jest.fn();
  expect(app.showSpecialReviewCountBeforeFirstWord(complete)).toBe(false);
  expect(complete).toHaveBeenCalledTimes(1);
});

test('settings preview uses availability caps and highlights only actual extra cards', function() {
  var ordinary = [normal(1), normal(2)];
  app.currentWords = ordinary.concat([kk(3, 0)]);
  app.words = app.currentWords.concat([forced(4), forced(5), grammar(6)]);
  app.applySettings();

  expect(document.getElementById('special-review-final-total').textContent).toBe('6');
  expect(document.getElementById('special-review-extra-total').textContent).toBe('額外 +3 題');
  expect(document.getElementById('special-review-breakdown').textContent).toContain('內含 🔤 5 題（不增加總數）');
  expect(document.getElementById('special-review-breakdown').textContent).toContain('額外 ⭐ 2 ＋ 📝 1 ＋ 🎧 0');
  expect(app.applyAllFilters(app.words).length).toBe(6);

  var toggle = document.getElementById('special-review-enabled-setting');
  toggle.checked = false;
  app._setupSettingsModalListeners();
  toggle.dispatchEvent(new Event('change', { bubbles: true }));
  expect(document.getElementById('special-review-final-total').textContent).toBe('2');
  expect(document.getElementById('special-review-extra-total').textContent).toBe('額外 +0 題');
  expect(document.getElementById('forced-review-count-setting').disabled).toBe(true);
  expect(document.getElementById('special-review-phonetic-count-setting').disabled).toBe(true);
});

test('preview uses the original filtered totals before temporary removals for ordinary and special cards', function() {
  app.words = [normal(1), normal(2), forced(3), grammar(4), listening(5), kk(6, 0)];
  app.currentWords = [normal(1)];
  app.removedWords = [normal(2), forced(3), grammar(4), listening(5), kk(6, 0)];
  app.applySettings();

  expect(document.getElementById('special-review-reference-count').textContent).toBe('2');
  expect(document.getElementById('special-review-final-total').textContent).toBe('6');
  expect(document.getElementById('special-review-extra-total').textContent).toBe('額外 +3 題');
  expect(document.getElementById('special-review-breakdown').textContent).toContain('額外 ⭐ 1 ＋ 📝 1 ＋ 🎧 1');
  expect(document.getElementById('special-review-breakdown').textContent).toContain('另有內含 KK 複習 1 題');
});

test('preview fallback applies filters before counting when no round pool exists', function() {
  app.words = [normal(1), normal(2), word(3, { difficultyLevel: -999 })];
  app.currentWords = [];
  app.removedWords = [];
  app.settings.specialReviewEnabled = false;

  app.applySettings();

  expect(document.getElementById('special-review-reference-count').textContent).toBe('2');
  expect(document.getElementById('special-review-final-total').textContent).toBe('2');
});

test('an ordinary empty pool shows a notification instead of recursively starting another round', function() {
  app.words = [forced(1), grammar(2), listening(3), kk(4, 0)];
  app.settings.specialReviewEnabled = false;
  app.showNotification = jest.fn();
  app.updateProgress = jest.fn();
  app.updateActiveFilterDisplay = jest.fn();
  app.displayCurrentWord = jest.fn();

  app.startNewRound();

  expect(app.currentWords).toEqual([]);
  expect(app.showNotification).toHaveBeenCalledWith('目前沒有可複習的單字', 'info');
  expect(app.displayCurrentWord).not.toHaveBeenCalled();
});

test('saving the master switch preserves every count and reloads the pool', function() {
  app.currentWords = [normal(1), normal(2)];
  app.words = app.currentWords.slice();
  app.applySettings();
  document.getElementById('special-review-enabled-setting').checked = false;

  app.saveSettingsAndClose();

  expect(app.settings.specialReviewEnabled).toBe(false);
  expect(app.settings.forcedReviewCount).toBe(10);
  expect(app.settings.specialReviewPhoneticCount).toBe(5);
  expect(app.settings.specialReviewGrammarCount).toBe(3);
  expect(app.settings.specialReviewListeningCount).toBe(2);
  expect(app.settings.specialReviewTotal).toBe(20);
  expect(app.restart).toHaveBeenCalledTimes(1);
  var stored = JSON.parse(localStorage.getItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS));
  expect(stored.specialReviewEnabled).toBe(false);
});

test('legacy forced percentage migrates to the equivalent direct count on save', function() {
  for (var i = 0; i < 8; i++) app.currentWords.push(normal(i));
  localStorage.setItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS, JSON.stringify({
    specialReviewCountsVersion: 1,
    specialReviewPhoneticCount: 5,
    specialReviewGrammarCount: 3,
    specialReviewListeningCount: 2,
    forcedReviewRatio: 25
  }));
  app.loadSettings();
  expect(app.getForcedReviewCount(8)).toBe(2);
  app.applySettings();
  expect(document.getElementById('forced-review-count-setting').value).toBe('2');

  app.saveSettingsAndClose();
  var stored = JSON.parse(localStorage.getItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS));
  expect(stored.forcedReviewCount).toBe(2);
  expect(stored.forcedReviewRatio).toBeUndefined();
});
