/**
 * Settings apply / persist behaviour
 * Spec: openspec/specs/settings/spec.md
 */
var setup = require('./setup');

describe('applySettings', function() {
  var app;

  beforeEach(function() {
    app = new FlashcardApp();
    app.settings = {
      delayTime: 4.5,
      fontSize: 96,
      displayMode: 'english-first',
      fontFamily: 'system-default',
      delaySpeechInNormalMode: false,
      mustSpellChineseFirst: true,
      showTimerProgressBar: true,
      timerProgressBarOffset: 0,
      smartTimerEnabled: false,
      specialReviewEnabled: true,
      forcedReviewCount: 10
    };
  });

  test('applies font size to english-word element', function() {
    app.settings.fontSize = 72;
    app.applySettings();
    var el = document.getElementById('english-word');
    expect(el.style.fontSize).toBe('72px');
  });

  test('applies font size to chinese-word element', function() {
    app.settings.fontSize = 80;
    app.applySettings();
    var el = document.getElementById('chinese-word');
    expect(el.style.fontSize).toBe('80px');
  });

  test('applies font size to kk-phonetic-display element', function() {
    app.settings.fontSize = 64;
    app.applySettings();
    var el = document.getElementById('kk-phonetic-display');
    expect(el.style.fontSize).toBe('64px');
  });

  test('sets delay slider value', function() {
    app.settings.delayTime = 6;
    app.applySettings();
    var slider = document.getElementById('delay-setting');
    expect(slider.value).toBe('6');
  });

  test('sets font size slider value', function() {
    app.settings.fontSize = 48;
    app.applySettings();
    var slider = document.getElementById('font-size-setting');
    expect(slider.value).toBe('48');
  });

  test('checks correct display mode radio button', function() {
    app.settings.displayMode = 'chinese-first';
    app.applySettings();
    var radios = document.querySelectorAll('input[name="display-mode"]');
    var checked = null;
    for (var i = 0; i < radios.length; i++) {
      if (radios[i].checked) checked = radios[i].value;
    }
    expect(checked).toBe('chinese-first');
  });

  test('shows timer progress bar when enabled', function() {
    app.settings.showTimerProgressBar = true;
    app.applySettings();
    var bar = document.getElementById('timer-progress-bar');
    expect(bar.className.indexOf('timer-bar-hidden')).toBe(-1);
  });

  test('hides timer progress bar when disabled', function() {
    app.settings.showTimerProgressBar = false;
    app.applySettings();
    var bar = document.getElementById('timer-progress-bar');
    expect(bar.className.indexOf('timer-bar-hidden')).not.toBe(-1);
  });

  test('applies timer progress bar offset', function() {
    app.settings.showTimerProgressBar = true;
    app.settings.timerProgressBarOffset = 15;
    app.applySettings();
    var bar = document.getElementById('timer-progress-bar');
    expect(bar.style.top).toBe('15px');
  });

  test('calls applyFontFamily', function() {
    var spy = jest.spyOn(app, 'applyFontFamily');
    app.applySettings();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  test('calls updateFontPreview', function() {
    var spy = jest.spyOn(app, 'updateFontPreview');
    app.applySettings();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  test('calls applyImageFitMode', function() {
    var spy = jest.spyOn(app, 'applyImageFitMode');
    app.applySettings();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  test('sets smart timer toggle state', function() {
    app.settings.smartTimerEnabled = true;
    app.applySettings();
    var toggle = document.getElementById('smart-timer-setting');
    expect(toggle.checked).toBe(true);
  });

  test('sets forced-review count input', function() {
    app.settings.forcedReviewCount = 25;
    app.applySettings();
    var input = document.getElementById('forced-review-count-setting');
    expect(input.value).toBe('25');
  });
});

describe('applyFontFamily', function() {
  var app;

  beforeAll(function() {
    setup.bootstrapApp();
  });

  beforeEach(function() {
    app = new FlashcardApp();
  });

  test('applies system-default font', function() {
    app.settings.fontFamily = 'system-default';
    app.applyFontFamily();
    var el = document.getElementById('english-word');
    expect(el.style.fontFamily).toContain('Microsoft JhengHei');
  });

  test('applies arial font', function() {
    app.settings.fontFamily = 'arial';
    app.applyFontFamily();
    var el = document.getElementById('english-word');
    expect(el.style.fontFamily).toContain('Arial');
  });

  test('falls back to system-default for unknown font', function() {
    app.settings.fontFamily = 'nonexistent-font';
    app.applyFontFamily();
    var el = document.getElementById('english-word');
    expect(el.style.fontFamily).toContain('Microsoft JhengHei');
  });
});

describe('saveSettingsAndClose', function() {
  var app;

  beforeAll(function() {
    setup.bootstrapApp();
  });

  beforeEach(function() {
    app = new FlashcardApp();
    app.settings.displayMode = 'english-first';
    app.settings.fontFamily = 'system-default';
    app.redisplayCurrentWord = jest.fn();
    app.restart = jest.fn();
  });

  test('reads delay from slider', function() {
    var slider = document.getElementById('delay-setting');
    slider.value = '7';
    app.saveSettingsAndClose();
    expect(app.settings.delayTime).toBe(7);
  });

  test('reads font size from slider', function() {
    var slider = document.getElementById('font-size-setting');
    slider.value = '64';
    app.saveSettingsAndClose();
    expect(app.settings.fontSize).toBe(64);
  });

  test('persists settings to localStorage', function() {
    app.saveSettingsAndClose();
    var stored = localStorage.getItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS);
    expect(stored).not.toBeNull();
    var parsed = JSON.parse(stored);
    expect(parsed.fontSize).toBeDefined();
  });

  test('reads and persists the forced-review count', function() {
    var input = document.getElementById('forced-review-count-setting');
    input.value = '20';
    app.saveSettingsAndClose();
    expect(app.settings.forcedReviewCount).toBe(20);

    var stored = JSON.parse(localStorage.getItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS));
    expect(stored.forcedReviewCount).toBe(20);
    expect(stored.forcedReviewRatio).toBeUndefined();
  });

  test('clamps the forced-review count to the direct-entry safety limit', function() {
    var input = document.getElementById('forced-review-count-setting');
    input.value = '100001';
    app.saveSettingsAndClose();
    expect(app.settings.forcedReviewCount).toBe(100000);
  });

  test('redisplays word when displayMode changes', function() {
    app.settings.displayMode = 'english-first';
    var radio = document.querySelector('input[name="display-mode"][value="chinese-first"]');
    if (radio) radio.checked = true;
    app.saveSettingsAndClose();
    expect(app.redisplayCurrentWord).toHaveBeenCalled();
  });
});

describe('resetSettings', function() {
  var app;

  beforeAll(function() {
    setup.bootstrapApp();
  });

  beforeEach(function() {
    app = new FlashcardApp();
    app.applySettings = jest.fn();
    app.saveSettings = jest.fn();
    app.closeSettings = jest.fn();
  });

  test('restores default settings and voiceSettings', function() {
    app.settings.delayTime = 99;
    app.settings.displayMode = 'chinese-first';
    app.settings.listeningMode = true;
    app.settings.carouselMemoryMode = true;
    app.settings.showTimerProgressBar = false;
    app.voiceSettings.chineseEnabled = true;
    app.voiceSettings.spellOutLetters = true;

    app.resetSettings();

    // resetSettings 的預設值必須與 script-settings.html 的工廠預設一致（4.5 秒）
    expect(app.settings.delayTime).toBe(4.5);
    expect(app.settings.displayMode).toBe('english-first');
    expect(app.settings.listeningMode).toBe(false);
    expect(app.settings.carouselMemoryMode).toBe(false);
    expect(app.settings.showTimerProgressBar).toBe(true);
    expect(app.settings.fontSize).toBe(96);
    expect(app.settings.smartTimerEnabled).toBe(false);
    expect(app.settings.specialReviewEnabled).toBe(true);
    expect(app.settings.forcedReviewCount).toBe(10);
    expect(app.settings.specialReviewTotal).toBe(20);
    expect(app.settings.specialReviewPhoneticCount).toBe(5);
    expect(app.settings.specialReviewGrammarCount).toBe(3);
    expect(app.settings.specialReviewListeningCount).toBe(2);
    expect(app.voiceSettings.chineseEnabled).toBe(false);
    expect(app.voiceSettings.spellOutLetters).toBe(false);
  });
});
