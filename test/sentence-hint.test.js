/**
 * 中翻英長句提示（H 鍵）測試。
 * Spec: openspec/specs/keyboard-shortcuts/spec.md — Sentence Hint requirement.
 */
const setup = require('./setup');

describe('sentence hint (H key)', () => {
  let app;
  const SENTENCE = 'If I had known about the meeting, I would have come earlier; however, nobody told me.';
  const FULL_HINT = '💡 If I had known about the meeting, I would have come earlier; however, nobody told me.';

  const pressH = () => {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'KeyH',
      key: 'h',
      bubbles: true,
      cancelable: true
    }));
  };

  const hintText = () => document.getElementById('chinese-word').textContent;

  beforeEach(() => {
    setup.bootstrapApp();
    app = setup.createApp();
    app._closeTopmostModal = () => false;
    app._anyModalOpen = () => false;
    app.setupKeyboardListeners();
    app.currentWords = [{
      id: 1,
      english: SENTENCE,
      chinese: '如果我早知道有會議，我就會早點到；然而，沒有人告訴我。',
      difficultyLevel: 0,
      mustSpell: 0,
      sheetName: 'Sheet1',
      originalRowIndex: 1
    }];
    app.currentIndex = 0;
    app.settings.displayMode = 'chinese-first';
    app.showingChinese = false;
  });

  afterEach(() => {
    if (app._keyboardKeyHandler) {
      document.removeEventListener('keydown', app._keyboardKeyHandler);
    }
    jest.useRealTimers();
  });

  it('reveals the first word of the answer on the first press', () => {
    expect(app.revealSentenceHint()).toBe(true);
    expect(hintText()).toBe('💡 If ＿ ＿ ＿ ＿ ＿ ＿, …');
  });

  it('reveals the first word after each punctuation mark in order', () => {
    app.revealSentenceHint(); // If
    app.revealSentenceHint(); // I (after 1st punctuation)
    expect(hintText()).toBe('💡 If ＿ ＿ ＿ ＿ ＿ ＿, I ＿ ＿ ＿ ＿; …');
    app.revealSentenceHint(); // however (after 2nd punctuation)
    expect(hintText()).toBe('💡 If ＿ ＿ ＿ ＿ ＿ ＿, I ＿ ＿ ＿ ＿; however, …');
    app.revealSentenceHint(); // nobody (after 3rd punctuation)
    expect(hintText()).toBe('💡 If ＿ ＿ ＿ ＿ ＿ ＿, I ＿ ＿ ＿ ＿; however, nobody ＿ ＿.');
  });

  it('continues with the second word of the sentence when segments run out', () => {
    for (let i = 0; i < 4; i++) app.revealSentenceHint();
    app.revealSentenceHint(); // 整句第 2 個字：I
    expect(hintText()).toBe('💡 If I ＿ ＿ ＿ ＿ ＿, I ＿ ＿ ＿ ＿; however, nobody ＿ ＿.');
    app.revealSentenceHint(); // 第 1 個標點後第 2 個字：would
    expect(hintText()).toContain('I would');
    app.revealSentenceHint(); // however 沒有第 2 個字 → 跳到第 3 段：told
    expect(hintText()).toContain('nobody told');
  });

  it('reveals the complete sentence after all presses', () => {
    for (let i = 0; i < 16; i++) app.revealSentenceHint();
    expect(hintText()).toBe(FULL_HINT);
    app.revealSentenceHint();
    expect(hintText()).toBe(FULL_HINT);
  });

  it('keeps decimal numbers intact', () => {
    app.currentWords = [{
      id: 2,
      english: 'The dress costs 3.5 dollars, but I forgot my wallet.',
      chinese: '這件洋裝要價 3.5 美元，但我忘了帶錢包。',
      difficultyLevel: 0,
      mustSpell: 0,
      sheetName: 'Sheet1',
      originalRowIndex: 2
    }];
    for (let i = 0; i < 10; i++) app.revealSentenceHint();
    expect(hintText()).toBe('💡 The dress costs 3.5 dollars, but I forgot my wallet.');
  });

  it('treats every segment as one word for short segments', () => {
    app.currentWords = [{
      id: 3,
      english: 'First, prepare the ingredients; then, heat the pan.',
      chinese: '首先，備料；接著，熱鍋。',
      difficultyLevel: 0,
      mustSpell: 0,
      sheetName: 'Sheet1',
      originalRowIndex: 3
    }];
    app.revealSentenceHint(); // First
    app.revealSentenceHint(); // prepare（第 1 個標點後第 1 個字）
    app.revealSentenceHint(); // then（第 2 個標點後第 1 個字）
    expect(hintText()).toBe('💡 First, prepare ＿ ＿; then, …');
    app.revealSentenceHint(); // heat（第 3 個標點後第 1 個字）
    expect(hintText()).toBe('💡 First, prepare ＿ ＿; then, heat ＿ ＿.');
  });

  it('works while paused through the keyboard shortcut', () => {
    app.isPaused = true;
    pressH();
    const element = document.getElementById('chinese-word');
    expect(element.classList.contains('sentence-hint')).toBe(true);
    expect(hintText()).toBe('💡 If ＿ ＿ ＿ ＿ ＿ ＿, …');
  });

  it('ignores repeated keydown events', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: 'KeyH',
      key: 'h',
      repeat: true,
      bubbles: true,
      cancelable: true
    }));
    expect(hintText()).toBe('');
    expect(document.getElementById('chinese-word').classList.contains('sentence-hint')).toBe(false);
  });

  it('reveals ordinary words letter by letter from the first letter', () => {
    app.currentWords[0].english = 'apple';
    expect(app.revealSentenceHint()).toBe(true);
    expect(hintText()).toBe('💡 a＿＿＿＿');
    expect(document.getElementById('chinese-word').classList.contains('sentence-hint')).toBe(true);
    app.revealSentenceHint();
    expect(hintText()).toBe('💡 ap＿＿＿');
    for (let i = 0; i < 10; i++) app.revealSentenceHint();
    expect(hintText()).toBe('💡 apple');
    app.revealSentenceHint();
    expect(hintText()).toBe('💡 apple');
  });

  it('reveals phrases letter by letter while preserving spaces and punctuation', () => {
    app.currentWords[0].english = "don't stop";
    app.revealSentenceHint();
    expect(hintText()).toBe('💡 d＿＿\'＿ ＿＿＿＿');
    app.revealSentenceHint();
    expect(hintText()).toBe('💡 do＿\'＿ ＿＿＿＿');
    for (let i = 0; i < 2; i++) app.revealSentenceHint();
    expect(hintText()).toBe("💡 don't ＿＿＿＿");
    app.revealSentenceHint();
    expect(hintText()).toBe("💡 don't s＿＿＿");
    for (let i = 0; i < 10; i++) app.revealSentenceHint();
    expect(hintText()).toBe("💡 don't stop");
  });

  it('uses the sentence word hint for answers at the sentence word threshold', () => {
    app.currentWords[0].english = 'look at the board';
    app.revealSentenceHint();
    expect(hintText()).toBe('💡 look ＿ ＿ ＿');
  });

  it('does nothing for english-first cards', () => {
    app.settings.displayMode = 'english-first';
    expect(app.revealSentenceHint()).toBe(false);
    expect(hintText()).toBe('');
  });

  it('does nothing after the answer has been revealed', () => {
    app.showingChinese = true;
    expect(app.revealSentenceHint()).toBe(false);
    expect(hintText()).toBe('');
  });

  it('does nothing while a modal is open', () => {
    app._anyModalOpen = () => true;
    pressH();
    expect(hintText()).toBe('');
  });

  it('resets the hint when a new question is displayed', () => {
    jest.useFakeTimers();
    app.revealSentenceHint();
    expect(document.getElementById('chinese-word').classList.contains('sentence-hint')).toBe(true);

    app.displayCurrentWord();
    jest.advanceTimersByTime(APP_CONSTANTS.UI_ANIMATION_DELAY_MS + 50);

    const element = document.getElementById('chinese-word');
    expect(element.classList.contains('sentence-hint')).toBe(false);
    expect(element.textContent).toBe('');
    expect(app._sentenceHint).toBe(null);
  });
});
