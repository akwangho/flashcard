/**
 * Keyboard shortcuts use standard KeyboardEvent.code / key values.
 * Spec: openspec/specs/keyboard-shortcuts/spec.md
 */
const setup = require('./setup');

describe('modern keyboard shortcuts', () => {
  let app;

  beforeEach(() => {
    setup.bootstrapApp();
    app = setup.createApp();
    app._closeTopmostModal = () => false;
    app._anyModalOpen = () => false;
    app.setupKeyboardListeners();
  });

  afterEach(() => {
    if (app._keyboardKeyHandler) {
      document.removeEventListener('keydown', app._keyboardKeyHandler);
    }
    jest.useRealTimers();
  });

  it('maps ArrowRight through event.code', () => {
    const nextWord = jest.spyOn(app, 'nextWord').mockImplementation(() => {});

    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'ArrowRight',
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true
    }));

    expect(nextWord).toHaveBeenCalledTimes(1);
  });

  it('maps the pause shortcut through event.code', () => {
    const togglePause = jest.spyOn(app, 'togglePause').mockImplementation(() => {});

    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'KeyB',
      key: 'b',
      bubbles: true,
      cancelable: true
    }));

    expect(togglePause).toHaveBeenCalledTimes(1);
  });

  it('maps H to the card-text visibility toggle', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'KeyH',
      key: 'h',
      bubbles: true,
      cancelable: true
    }));

    var flashcard = document.getElementById('flashcard');
    expect(flashcard.classList.contains('card-text-hidden')).toBe(true);
    expect(flashcard.getAttribute('data-card-text-hidden')).toBe('true');

    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'KeyH',
      key: 'h',
      bubbles: true,
      cancelable: true
    }));

    expect(flashcard.classList.contains('card-text-hidden')).toBe(false);
    expect(flashcard.getAttribute('data-card-text-hidden')).toBe('false');
    expect(document.getElementById('card-text-visibility-status').textContent).toBe('卡片文字已顯示');
  });

  it('ignores repeated H keydown events', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'KeyH',
      key: 'h',
      repeat: true,
      bubbles: true,
      cancelable: true
    }));

    expect(document.getElementById('flashcard').classList.contains('card-text-hidden')).toBe(false);
  });

  it('allows H while paused', () => {
    app.isPaused = true;

    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'KeyH',
      key: 'h',
      bubbles: true,
      cancelable: true
    }));

    expect(document.getElementById('flashcard').classList.contains('card-text-hidden')).toBe(true);
  });

  it('keeps an enabled timer progress bar visible in image-viewing mode', () => {
    const fs = require('fs');
    const path = require('path');
    const css = fs.readFileSync(path.join(__dirname, '..', 'style-flashcard.html'), 'utf8');
    app.settings.showTimerProgressBar = true;
    app.applySettings();
    app.startProgressBar(1);
    const bar = document.getElementById('timer-progress-bar');
    const width = bar.style.width;
    const transition = bar.style.transition;

    app.toggleCardTextVisibility();

    expect(bar.classList.contains('timer-bar-hidden')).toBe(false);
    expect(bar.style.width).toBe(width);
    expect(bar.style.transition).toBe(transition);
    expect(css).not.toContain('#flashcard.card-text-hidden #timer-progress-bar');
    expect(css).toContain('#flashcard.card-text-hidden .progress');
  });

  it('ignores H while a modal is open', () => {
    app._anyModalOpen = () => true;

    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'KeyH',
      key: 'h',
      bubbles: true,
      cancelable: true
    }));

    expect(document.getElementById('flashcard').classList.contains('card-text-hidden')).toBe(false);
  });

  it('restores text automatically when a new question is displayed', () => {
    jest.useFakeTimers();
    app.currentWords = [
      {
        id: 1,
        english: 'apple',
        chinese: '蘋果',
        difficultyLevel: 0,
        mustSpell: 0,
        image: 'https://example.com/apple.jpg',
        sheetName: 'Sheet1',
        originalRowIndex: 1
      },
      {
        id: 2,
        english: 'banana',
        chinese: '香蕉',
        difficultyLevel: 0,
        mustSpell: 0,
        image: 'https://example.com/banana.jpg',
        sheetName: 'Sheet1',
        originalRowIndex: 2
      }
    ];
    app.currentIndex = 0;
    app.showingChinese = true;
    app.toggleCardTextVisibility();
    expect(document.getElementById('flashcard').classList.contains('card-text-hidden')).toBe(true);

    app.nextWord();
    jest.advanceTimersByTime(APP_CONSTANTS.TRANSITION_DELAY_MS + APP_CONSTANTS.UI_ANIMATION_DELAY_MS + 10);

    expect(app.currentIndex).toBe(1);
    expect(document.getElementById('flashcard').classList.contains('card-text-hidden')).toBe(false);
    expect(document.getElementById('flashcard').getAttribute('data-card-text-hidden')).toBe('false');

    app.toggleCardTextVisibility();
    app.previousWord();
    jest.advanceTimersByTime(APP_CONSTANTS.TRANSITION_DELAY_MS + APP_CONSTANTS.UI_ANIMATION_DELAY_MS + 10);

    expect(app.currentIndex).toBe(0);
    expect(document.getElementById('flashcard').classList.contains('card-text-hidden')).toBe(false);
    jest.useRealTimers();
  });

  it('keeps text hidden when Next only reveals phase 2 of the same question', () => {
    jest.useFakeTimers();
    app.currentWords = [{
      id: 1,
      english: 'apple',
      chinese: '蘋果',
      difficultyLevel: 0,
      mustSpell: 0,
      image: 'https://example.com/apple.jpg',
      sheetName: 'Sheet1',
      originalRowIndex: 1
    }];
    app.currentIndex = 0;
    app.showingChinese = false;
    app.toggleCardTextVisibility();

    app.nextWord();

    expect(app.currentIndex).toBe(0);
    expect(document.getElementById('flashcard').classList.contains('card-text-hidden')).toBe(true);
  });

  it('preserves hidden state during a same-card redisplay', () => {
    jest.useFakeTimers();
    app.currentWords = [{
      id: 1,
      english: 'apple',
      chinese: '蘋果',
      difficultyLevel: 0,
      mustSpell: 0,
      image: 'https://example.com/apple.jpg',
      sheetName: 'Sheet1',
      originalRowIndex: 1
    }];
    app.currentIndex = 0;
    app.toggleCardTextVisibility();

    app.redisplayCurrentWord();

    expect(document.getElementById('flashcard').classList.contains('card-text-hidden')).toBe(true);
  });

  it('does not change card text or the background image when hiding', () => {
    var english = document.getElementById('english-word');
    var chinese = document.getElementById('chinese-word');
    var flashcard = document.getElementById('flashcard');
    english.textContent = 'apple';
    chinese.textContent = '蘋果';
    flashcard.style.backgroundImage = 'url("https://example.com/apple.jpg")';
    var imageBefore = flashcard.style.backgroundImage;

    app.toggleCardTextVisibility();

    expect(english.textContent).toBe('apple');
    expect(chinese.textContent).toBe('蘋果');
    expect(flashcard.style.backgroundImage).toBe(imageBefore);
  });

  it('does not intercept shortcuts while a text input has focus', () => {
    const input = document.getElementById('search-word-input');
    const nextWord = jest.spyOn(app, 'nextWord').mockImplementation(() => {});
    input.focus();

    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'ArrowRight',
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true
    }));

    expect(nextWord).not.toHaveBeenCalled();
  });

  it('does not toggle text visibility while a text input has focus', () => {
    const input = document.getElementById('search-word-input');
    input.focus();

    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'KeyH',
      key: 'h',
      bubbles: true,
      cancelable: true
    }));

    expect(document.getElementById('flashcard').classList.contains('card-text-hidden')).toBe(false);
  });
});
