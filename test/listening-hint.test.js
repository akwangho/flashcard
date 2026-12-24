/** 聽力複習卡 H 鍵填空提示（cloze hint）與數字鍵揭示測試。 */
const setup = require('./setup');

const SENTENCE = 'The quick brown fox jumps over the lazy dog today';

describe('listening review H-key cloze hint', () => {
  let app;
  let originalAudio;

  function makeListening(overrides) {
    return Object.assign({
      id: 1,
      english: SENTENCE,
      chinese: '敏捷的棕色狐狸',
      difficultyLevel: 0,
      lastReviewDate: '',
      mustSpell: 0,
      tags: ['聽力測驗'],
      sheetName: '聽力1',
      audioUrl: 'https://example.com/a.webm',
      originalRowIndex: 2
    }, overrides || {});
  }

  function pressKey(code, key) {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      code: code,
      key: key || code,
      bubbles: true,
      cancelable: true
    }));
  }

  function blankNumbers() {
    return Array.from(document.querySelectorAll('.listening-blank-num')).map(el => Number(el.textContent));
  }

  beforeEach(() => {
    document.body.innerHTML = '';
    setup.createDOMElements();
    setup.setupMocks();
    app = setup.createApp();
    originalAudio = global.Audio;
    global.Audio = jest.fn(function() {
      return {
        src: '', duration: 10, currentTime: 0, playbackRate: 1, defaultPlaybackRate: 1,
        volume: 1, paused: true, ended: false,
        play: jest.fn(function() { this.paused = false; this.ended = false; return Promise.resolve(); }),
        pause: jest.fn(function() { this.paused = true; }),
        onerror: null, onended: null, onplaying: null, onpause: null,
        onloadedmetadata: null, ontimeupdate: null
      };
    });
    app.currentWords = [makeListening()];
    app.currentIndex = 0;
    app.showingChinese = false;
    app._listeningHint = null;
  });

  afterEach(() => {
    if (app._keyboardKeyHandler) document.removeEventListener('keydown', app._keyboardKeyHandler);
    global.Audio = originalAudio;
    jest.restoreAllMocks();
  });

  test('第一次按 H：部分單字顯示、其餘以編號空格顯示', () => {
    app.setupKeyboardListeners();
    pressKey('KeyH', 'h');
    const blanks = document.querySelectorAll('.listening-blank');
    expect(blanks.length).toBeGreaterThan(0);
    expect(blankNumbers()).toEqual([...Array(blanks.length)].map((_, i) => i + 1));
    expect(document.getElementById('listening-hint-status').textContent).toContain('聽力提示');
    // 英文區至少顯示了一些原文字
    expect(document.getElementById('english-word').textContent.length).toBeGreaterThan(0);
  });

  test('反覆按 H：揭示的單字越來越多，未揭示空格的編號順序不變', () => {
    app.revealListeningHint();
    const before = blankNumbers();
    expect(before.length).toBeGreaterThan(2);
    app.revealListeningHint();
    const after = blankNumbers();
    expect(after.length).toBeLessThan(before.length);
    // after 必須是 before 的子序列（編號不因揭示而改變）
    let i = 0;
    for (const n of before) {
      if (i < after.length && n === after[i]) i++;
    }
    expect(i).toBe(after.length);
  });

  test('按數字鍵只揭示對應編號的空格，其餘編號不變', () => {
    app.setupKeyboardListeners();
    app.revealListeningHint();
    const before = blankNumbers();
    const target = before[0];
    pressKey('Digit' + target, String(target));
    const after = blankNumbers();
    expect(after).not.toContain(target);
    expect(after.length).toBe(before.length - 1);
    // 其餘空格編號保持原順序
    expect(after).toEqual(before.filter(n => n !== target));
  });

  test('數字鍵在建立提示前不作用、也不報錯', () => {
    app.setupKeyboardListeners();
    expect(() => pressKey('Digit1', '1')).not.toThrow();
    expect(document.querySelectorAll('.listening-blank').length).toBe(0);
  });

  test('持續按 H 直到全部揭示後，再按 H 不再改變內容', () => {
    app.setupKeyboardListeners();
    for (let i = 0; i < 30; i++) pressKey('KeyH', 'h');
    expect(document.querySelectorAll('.listening-blank').length).toBe(0);
    const html = document.getElementById('english-word').innerHTML;
    pressKey('KeyH', 'h');
    expect(document.getElementById('english-word').innerHTML).toBe(html);
    expect(document.getElementById('english-word').textContent).toContain('quick');
  });

  test('揭曉第二階段後重設提示並顯示完整句子', () => {
    app.revealListeningHint();
    expect(document.querySelectorAll('.listening-blank').length).toBeGreaterThan(0);
    app._revealSecondPart(app.currentWords[0]);
    expect(document.getElementById('english-word').textContent).toBe(SENTENCE);
    expect(app._listeningHint).toBeNull();
    expect(document.getElementById('listening-hint-status').textContent).toBe('');
  });

  test('滑鼠點擊空格等同按下對應數字鍵，且不觸發翻卡', () => {
    app.setupKeyboardListeners();
    app.revealListeningHint();
    const firstBlank = document.querySelector('.listening-blank');
    expect(firstBlank).toBeTruthy();
    const targetNumber = Number(firstBlank.getAttribute('data-blank-number'));
    const flashcard = document.getElementById('flashcard');
    const cardSpy = jest.fn();
    flashcard.addEventListener('click', cardSpy);
    const before = blankNumbers().length;
    firstBlank.click();
    expect(blankNumbers().length).toBe(before - 1);
    expect(blankNumbers()).not.toContain(targetNumber);
    expect(cardSpy).not.toHaveBeenCalled();
  });

  test('非聽力卡不啟用聽力提示', () => {
    app.currentWords = [{
      id: 2, english: 'ordinary card sentence for testing purposes only today',
      chinese: '一般卡片', difficultyLevel: 0, sheetName: 'Vocabulary', originalRowIndex: 3
    }];
    expect(app.revealListeningHint()).toBe(false);
    expect(document.querySelectorAll('.listening-blank').length).toBe(0);
  });

  test('聽力卡上數字鍵由 handleListeningReviewKeyDown 接管', () => {
    app.setupKeyboardListeners();
    app.revealListeningHint();
    const first = blankNumbers()[0];
    const spy = jest.spyOn(app, 'revealListeningHintBlank');
    pressKey('Digit' + first, String(first));
    expect(spy).toHaveBeenCalledWith(first);
  });

  test('聽力卡第二階段後 H 鍵不再改變畫面', () => {
    app.revealListeningHint();
    app.showingChinese = true;
    const before = document.getElementById('english-word').innerHTML;
    expect(app.revealListeningHint()).toBe(true);
    expect(document.getElementById('english-word').innerHTML).toBe(before);
  });
});
