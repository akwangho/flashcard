/** Explicit special-source selection and large per-round count preview. */
var testSetup = require('./setup');
var app;

function normal(id) {
  return {
    id: id, english: 'normal' + id, chinese: '一般', difficultyLevel: 0,
    lastReviewDate: '', mustSpell: 0, tags: [], sheetName: 'Vocabulary', originalRowIndex: id + 1
  };
}
function grammar(id) {
  return {
    id: id, english: 'I am happy. (轉成疑問句) ' + id, chinese: 'Am I happy?',
    difficultyLevel: 0, lastReviewDate: '', mustSpell: 0, tags: ['文法轉換'],
    sheetName: '文法句型轉換', originalRowIndex: id + 1
  };
}
function listening(id) {
  return {
    id: id, english: 'Listening sentence ' + id, chinese: '聽力句子', difficultyLevel: 0,
    lastReviewDate: '', mustSpell: 0, tags: ['聽力測驗'], audioUrl: id + '.webm',
    sheetName: '聽力1', originalRowIndex: id + 1
  };
}

beforeEach(function() {
  app = testSetup.createApp();
  jest.useFakeTimers();
  app.difficultyFilter = 0;
  app.reviewFilter = 'all';
  app.mustSpellFilter = false;
  app.typeFilter = ['word', 'phrase', 'sentence'];
  app.tagFilter = [];
  app.srsData = {};
  app.removedWords = [];
  app.currentWords = [];
  app.currentIndex = 0;
  app.settings.grammarReviewRatio = 5;
});

afterEach(function() {
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('starts immediately without a preview when no special source is selected', function() {
  app.sheetSettings.selectedSheets = ['Vocabulary'];
  app.currentWords = [normal(1)];
  var complete = jest.fn();
  expect(app.showSpecialReviewCountBeforeFirstWord(complete)).toBe(false);
  expect(complete).toHaveBeenCalledTimes(1);
  expect(document.getElementById('special-review-count-overlay').style.display).toBe('none');
});

test('shows actual grammar and listening counts before calling the first-card callback', function() {
  app.sheetSettings.selectedSheets = ['Vocabulary', '文法句型轉換', '聽力1'];
  app.currentWords = [normal(1), grammar(2), grammar(3), grammar(4), listening(5), listening(6)];
  var complete = jest.fn();
  expect(app.showSpecialReviewCountBeforeFirstWord(complete)).toBe(true);

  var overlay = document.getElementById('special-review-count-overlay');
  expect(overlay.style.display).toBe('flex');
  expect(overlay.getAttribute('aria-hidden')).toBe('false');
  expect(document.getElementById('special-review-grammar-count').textContent).toBe('3');
  expect(document.getElementById('special-review-listening-count').textContent).toBe('2');
  expect(document.getElementById('special-review-kk-review-item').style.display).toBe('flex');
  expect(document.getElementById('special-review-phonetic-only-item').style.display).toBe('flex');
  expect(document.getElementById('special-review-kk-review-count').textContent).toBe('0');
  expect(document.getElementById('special-review-phonetic-only-count').textContent).toBe('0');
  expect(complete).not.toHaveBeenCalled();

  jest.advanceTimersByTime(APP_CONSTANTS.SPECIAL_REVIEW_COUNT_DISPLAY_MS - 1);
  expect(complete).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(complete).toHaveBeenCalledTimes(1);
  expect(overlay.style.display).toBe('none');
  expect(overlay.getAttribute('aria-hidden')).toBe('true');
});

test('pause button freezes the remaining preview time and resumes from it', function() {
  app.sheetSettings.selectedSheets = ['Vocabulary', '聽力1'];
  app.currentWords = [normal(1), listening(2)];
  app.setupListeningReviewListeners();
  var complete = jest.fn();
  app.showSpecialReviewCountBeforeFirstWord(complete);
  var pauseButton = document.getElementById('special-review-count-pause');

  jest.advanceTimersByTime(1000);
  pauseButton.click();
  expect(app._specialReviewCountPaused).toBe(true);
  expect(app._specialReviewCountRemainingMs).toBe(2000);
  expect(pauseButton.textContent).toBe('▶ 繼續');
  expect(document.getElementById('special-review-count-start').textContent).toBe('已暫停');

  jest.advanceTimersByTime(10000);
  expect(complete).not.toHaveBeenCalled();
  expect(document.getElementById('special-review-count-overlay').style.display).toBe('flex');

  pauseButton.click();
  jest.advanceTimersByTime(1999);
  expect(complete).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(complete).toHaveBeenCalledTimes(1);
  expect(document.getElementById('special-review-count-overlay').style.display).toBe('none');
});

test('B pauses and resumes the preview without changing the card pause state', function() {
  app.sheetSettings.selectedSheets = ['Vocabulary', '聽力1'];
  app.currentWords = [normal(1), listening(2)];
  var complete = jest.fn();
  app.showSpecialReviewCountBeforeFirstWord(complete);

  app.togglePause();
  expect(app._specialReviewCountPaused).toBe(true);
  expect(app.userPaused).toBe(false);
  jest.advanceTimersByTime(APP_CONSTANTS.SPECIAL_REVIEW_COUNT_DISPLAY_MS);
  expect(complete).not.toHaveBeenCalled();

  app.togglePause();
  expect(app._specialReviewCountPaused).toBe(false);
  expect(app.userPaused).toBe(false);
  jest.advanceTimersByTime(APP_CONSTANTS.SPECIAL_REVIEW_COUNT_DISPLAY_MS);
  expect(complete).toHaveBeenCalledTimes(1);
});

test('skip button starts immediately while paused and never calls completion twice', function() {
  app.sheetSettings.selectedSheets = ['Vocabulary', '聽力1'];
  app.currentWords = [normal(1), listening(2)];
  app.setupListeningReviewListeners();
  var complete = jest.fn();
  app.showSpecialReviewCountBeforeFirstWord(complete);
  app.togglePause();

  document.getElementById('special-review-count-skip').click();
  expect(complete).toHaveBeenCalledTimes(1);
  expect(app._specialReviewCountActive).toBe(false);
  expect(document.getElementById('special-review-count-overlay').style.display).toBe('none');

  document.getElementById('special-review-count-skip').click();
  jest.advanceTimersByTime(APP_CONSTANTS.SPECIAL_REVIEW_COUNT_DISPLAY_MS);
  expect(complete).toHaveBeenCalledTimes(1);
});

test('omits unselected types and still announces a selected type with zero cards', function() {
  app.sheetSettings.selectedSheets = ['Vocabulary', '聽力1'];
  app.currentWords = [normal(1)];
  app.showSpecialReviewCountBeforeFirstWord(function() {});
  expect(document.getElementById('special-review-grammar-item').style.display).toBe('none');
  expect(document.getElementById('special-review-listening-item').style.display).toBe('flex');
  expect(document.getElementById('special-review-listening-count').textContent).toBe('0');
});

test('new-round preview uses the quota-selected pool and delays first display', function() {
  app.sheetSettings.selectedSheets = ['Vocabulary', '文法句型轉換', '聽力1'];
  app.words = [];
  for (var i = 0; i < 100; i++) app.words.push(normal(i));
  for (var g = 100; g < 105; g++) app.words.push(grammar(g));
  for (var l = 105; l < 110; l++) app.words.push(listening(l));
  app.displayCurrentWord = jest.fn();
  jest.spyOn(Math, 'random').mockReturnValue(0.1);

  app.startNewRound();
  expect(document.getElementById('special-review-count-overlay').style.display).toBe('flex');
  expect(document.getElementById('special-review-grammar-count').textContent).toBe('3');
  expect(document.getElementById('special-review-listening-count').textContent).toBe('2');
  expect(app.displayCurrentWord).not.toHaveBeenCalled();
  jest.advanceTimersByTime(APP_CONSTANTS.SPECIAL_REVIEW_COUNT_DISPLAY_MS);
  expect(app.displayCurrentWord).toHaveBeenCalledTimes(1);
});

test('quick review uses the same count preview before its first card', function() {
  app.sheetSettings.selectedSheets = ['Vocabulary', '文法句型轉換', '聽力1'];
  var reviewWords = [normal(1), grammar(2), grammar(3), grammar(4), listening(5), listening(6)];
  app.getFilteredWordsExcludingRemoved = jest.fn(function() { return reviewWords; });
  app._selectSrsReviewWords = jest.fn(function() { return reviewWords; });
  app.displayCurrentWord = jest.fn();
  app.showNotification = jest.fn();

  app.startSrsReview(1);
  expect(document.getElementById('special-review-grammar-count').textContent).toBe('3');
  expect(document.getElementById('special-review-listening-count').textContent).toBe('2');
  expect(app.displayCurrentWord).not.toHaveBeenCalled();
  jest.advanceTimersByTime(APP_CONSTANTS.SPECIAL_REVIEW_COUNT_DISPLAY_MS);
  expect(app.displayCurrentWord).toHaveBeenCalledTimes(1);
});

test('counts KK review and phonetic-only cards and triggers a preview without grammar or listening', function() {
  var kkReview = {
    id: 20, english: '/m/', chinese: '音標', difficultyLevel: 100,
    sheetName: APP_CONSTANTS.KK_PHONETIC_FLASHCARD_SHEET_NAME, tags: []
  };
  var familiar = {
    id: 21, english: '/p/', chinese: '音標', difficultyLevel: -100,
    sheetName: APP_CONSTANTS.KK_PHONETIC_FLASHCARD_SHEET_NAME, tags: []
  };
  var phoneticOnly = normal(1);
  app.sheetSettings.selectedSheets = ['Vocabulary'];
  app.currentWords = [kkReview, familiar, phoneticOnly];
  app._kkPhoneticLearningIds = { 1: true };
  var complete = jest.fn();

  expect(app.getSpecialReviewRoundCounts(app.currentWords)).toEqual({
    grammar: 0, listening: 0, kkReview: 1, phoneticOnly: 1
  });
  expect(app.showSpecialReviewCountBeforeFirstWord(complete)).toBe(true);
  expect(document.getElementById('special-review-grammar-item').style.display).toBe('none');
  expect(document.getElementById('special-review-listening-item').style.display).toBe('none');
  expect(document.getElementById('special-review-kk-review-count').textContent).toBe('1');
  expect(document.getElementById('special-review-phonetic-only-count').textContent).toBe('1');
  expect(complete).not.toHaveBeenCalled();
});

test('uses three-fifths of the former special-count numeral sizes', function() {
  var fs = require('fs');
  var path = require('path');
  var css = fs.readFileSync(path.join(__dirname, '..', 'style-base.html'), 'utf8');
  expect(css).toContain('font-size: clamp(57.6px, 12vw, 144px)');
  expect(css).toContain('font-size: clamp(48px, 15vh, 90px)');
});

test('uses a different high-contrast colour for every special-count numeral', function() {
  var fs = require('fs');
  var path = require('path');
  var css = fs.readFileSync(path.join(__dirname, '..', 'style-base.html'), 'utf8');
  var ids = [
    'special-review-grammar-count',
    'special-review-listening-count',
    'special-review-kk-review-count',
    'special-review-phonetic-only-count'
  ];
  var colors = ids.map(function(id) {
    var match = css.match(new RegExp('#' + id + '\\s*\\{\\s*color:\\s*(#[0-9a-f]{6})', 'i'));
    expect(match).not.toBeNull();
    return match[1].toLowerCase();
  });
  expect(new Set(colors).size).toBe(4);
  expect(colors).toEqual(['#ffd166', '#4fc3f7', '#81c784', '#f48fb1']);
});
