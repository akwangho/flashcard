/**
 * Focus-acquiring click protection for the word card.
 * Spec: openspec/specs/flashcard-core/spec.md
 */

var app;
var flashcard;

function clickCard(button) {
  flashcard.dispatchEvent(new MouseEvent('click', {
    bubbles: true,
    button: typeof button === 'number' ? button : 0,
    clientY: 100
  }));
}

beforeAll(function() {
  var origInit = FlashcardApp.prototype.init;
  FlashcardApp.prototype.init = function() {};
  app = new FlashcardApp();
  FlashcardApp.prototype.init = origInit;

  flashcard = document.getElementById('flashcard');
  jest.spyOn(flashcard, 'getBoundingClientRect').mockReturnValue({ bottom: 1000 });
  app.setupCoreListeners();
});

beforeEach(function() {
  app._focusClickGuardUntil = 0;
  app.onWordClick = jest.fn();
  app.showNotification = jest.fn();
});

afterEach(function() {
  window.dispatchEvent(new Event('blur'));
});

test('an ordinary click in an already-focused window keeps normal behavior', function() {
  clickCard();

  expect(app.onWordClick).toHaveBeenCalledTimes(1);
  expect(app.showNotification).not.toHaveBeenCalled();
});

test('the click that regains focus does not remove the word and shows a hint', function() {
  window.dispatchEvent(new Event('blur'));
  window.dispatchEvent(new Event('focus'));

  clickCard();

  expect(app.onWordClick).not.toHaveBeenCalled();
  expect(app.showNotification).toHaveBeenCalledTimes(1);
  expect(app.showNotification).toHaveBeenCalledWith(
    expect.stringContaining('已取得焦點，這次點擊未刪除單字'),
    'info'
  );
});

test('only the first card click after focus is protected', function() {
  window.dispatchEvent(new Event('focus'));

  clickCard();
  clickCard();

  expect(app.onWordClick).toHaveBeenCalledTimes(1);
  expect(app.showNotification).toHaveBeenCalledTimes(1);
});

test('an expired focus guard does not suppress a later deliberate click', function() {
  window.dispatchEvent(new Event('focus'));
  app._focusClickGuardUntil = Date.now() - 1;

  clickCard();

  expect(app.onWordClick).toHaveBeenCalledTimes(1);
  expect(app.showNotification).not.toHaveBeenCalled();
});

test('a click elsewhere consumes the one-shot focus guard', function() {
  window.dispatchEvent(new Event('focus'));
  document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));

  clickCard();

  expect(app.onWordClick).toHaveBeenCalledTimes(1);
  expect(app.showNotification).not.toHaveBeenCalled();
});
