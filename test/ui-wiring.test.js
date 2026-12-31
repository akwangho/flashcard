/**
 * ui-wiring.test.js — 按鈕／背景點擊／滑桿的綁定合約。
 * 以真實 markup 觸發事件，確認每個控制項呼叫到正確的方法。
 */
var createApp = require('./setup').createApp;
var createDOMElements = require('./setup').createDOMElements;

var app;
var globalListeners;
var addSpies;

beforeEach(function() {
  // document／window 跨測試共用：記下本次綁定的監聽器並於結束時移除，
  // 否則前一個測試的 app 會繼續回應後續測試的點擊。
  globalListeners = [];
  addSpies = [document, window].map(function(target) {
    var original = target.addEventListener;
    return jest.spyOn(target, 'addEventListener').mockImplementation(function(type, fn, opts) {
      globalListeners.push([target, type, fn, opts]);
      return original.call(target, type, fn, opts);
    });
  });
  createDOMElements();
  app = createApp();
});

afterEach(function() {
  addSpies.forEach(function(spy) { spy.mockRestore(); });
  globalListeners.forEach(function(entry) { entry[0].removeEventListener(entry[1], entry[2], entry[3]); });
});

function click(target) {
  var el = typeof target === 'string' ? document.getElementById(target) : target;
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

function fire(id, type, value) {
  var el = document.getElementById(id);
  if (value !== undefined) el.value = value;
  el.dispatchEvent(new Event(type, { bubbles: true }));
}

describe('button wiring', function() {
  test.each([
    ['_setupSettingsModalListeners', 'close-settings', 'closeSettings'],
    ['_setupSettingsModalListeners', 'cancel-settings', 'closeSettings'],
    ['_setupSettingsModalListeners', 'save-settings', 'saveSettingsAndClose'],
    ['_setupSheetSettingsModalListeners', 'close-sheet-settings', 'closeSheetSettings'],
    ['_setupSheetSettingsModalListeners', 'cancel-sheet-settings', 'closeSheetSettings'],
    ['_setupSheetSettingsModalListeners', 'save-sheet-settings', 'saveSheetSettingsAndClose'],
    ['_setupSheetSettingsModalListeners', 'load-sheets-btn', 'loadSheetsList'],
    ['_setupSheetSettingsModalListeners', 'toggle-select-all-btn', 'toggleSelectAll'],
    ['_setupSheetSettingsModalListeners', 'clear-all-btn', 'clearAllSelection'],
    ['_setupVoiceSettingsModalListeners', 'close-voice-settings', 'closeVoiceSettings'],
    ['_setupVoiceSettingsModalListeners', 'cancel-voice-settings', 'closeVoiceSettings'],
    ['_setupVoiceSettingsModalListeners', 'save-voice-settings', 'saveVoiceSettingsAndClose'],
    ['_setupSrsModalListeners', 'close-srs-modal', 'closeSrsReviewModal'],
    ['setupProgressAndExportListeners', 'close-export-modal', 'closeExportModal'],
    ['setupProgressAndExportListeners', 'cancel-export', 'closeExportModal'],
    ['setupProgressAndExportListeners', 'confirm-export', 'confirmExport'],
    ['setupProgressAndExportListeners', 'clear-filters-btn', 'clearAllFilters'],
    ['setupReviewFilterListeners', 'close-review-filter', 'closeReviewFilterModal'],
    ['setupReviewFilterListeners', 'cancel-review-filter', 'closeReviewFilterModal'],
    ['setupReviewFilterListeners', 'apply-review-filter', 'applyReviewFilterFromModal'],
    ['setupDifficultyFilterListeners', 'close-difficulty-filter', 'closeDifficultyFilterModal'],
    ['setupDifficultyFilterListeners', 'cancel-difficulty-filter', 'closeDifficultyFilterModal'],
    ['setupDifficultyFilterListeners', 'apply-difficulty-filter', 'applyDifficultyFilterFromModal'],
    ['setupTypeFilterListeners', 'close-type-filter', 'closeTypeFilterModal'],
    ['setupTypeFilterListeners', 'cancel-type-filter', 'closeTypeFilterModal'],
    ['setupTypeFilterListeners', 'apply-type-filter', 'applyTypeFilterFromModal'],
    ['setupTagFilterListeners', 'close-tag-filter', 'closeTagFilterModal'],
    ['setupTagFilterListeners', 'cancel-tag-filter', 'closeTagFilterModal'],
    ['setupTagFilterListeners', 'apply-tag-filter', 'applyTagFilterFromModal'],
    ['setupEditWordListeners', 'close-edit-word', 'closeEditWordModal'],
    ['setupEditWordListeners', 'cancel-edit-word', 'closeEditWordModal'],
    ['setupEditWordListeners', 'save-edit-word', 'saveEditWord'],
    ['setupEditWordListeners', 'edit-word-kk-refetch', 'refetchKKPhoneticForEdit'],
    ['setupSearchWordListeners', 'close-search-word', 'closeSearchWordModal'],
    ['setupSearchWordListeners', 'close-search-word-footer', 'closeSearchWordModal'],
    ['setupCoreListeners', 'next-btn', 'nextWord'],
    ['setupCoreListeners', 'prev-btn', 'previousWord'],
    ['setupCoreListeners', 'voice-toggle-btn', 'toggleVoice'],
    ['setupCoreListeners', 'pause-btn', 'togglePause'],
    ['setupCoreListeners', 'restore-btn', 'cancelRemoval'],
    ['setupCoreListeners', 'muted-indicator', 'toggleVoice']
  ])('%s: #%s calls %s once without arguments', function(setup, id, method) {
    app[method] = jest.fn();
    app[setup]();
    click(id);
    expect(app[method]).toHaveBeenCalledTimes(1);
    // 事件物件不得被當成參數傳入（closeSettings(shouldRedisplay) 等會誤判為真）
    expect(app[method].mock.calls[0]).toHaveLength(0);
  });
});

describe('modal background click', function() {
  test.each([
    ['_setupSettingsModalListeners', 'settings-modal', 'closeSettings'],
    ['_setupSheetSettingsModalListeners', 'sheet-settings-modal', 'closeSheetSettings'],
    ['_setupVoiceSettingsModalListeners', 'voice-settings-modal', 'closeVoiceSettings'],
    ['_setupExportModalListeners', 'export-modal', 'closeExportModal'],
    ['_setupOverwriteModalListeners', 'overwrite-confirm-modal', 'closeOverwriteConfirmModal'],
    ['_setupSrsModalListeners', 'srs-review-modal', 'closeSrsReviewModal'],
    ['setupReviewFilterListeners', 'review-filter-modal', 'closeReviewFilterModal'],
    ['setupDifficultyFilterListeners', 'difficulty-filter-modal', 'closeDifficultyFilterModal'],
    ['setupTypeFilterListeners', 'type-filter-modal', 'closeTypeFilterModal'],
    ['setupTagFilterListeners', 'tag-filter-modal', 'closeTagFilterModal'],
    ['setupEditWordListeners', 'edit-word-modal', 'closeEditWordModal'],
    ['setupSearchWordListeners', 'search-word-modal', 'closeSearchWordModal']
  ])('%s: only the backdrop of #%s calls %s', function(setup, id, method) {
    app[method] = jest.fn();
    app[setup]();
    var modal = document.getElementById(id);
    click(modal.firstElementChild);
    expect(app[method]).not.toHaveBeenCalled();
    click(modal);
    expect(app[method]).toHaveBeenCalledTimes(1);
    expect(app[method].mock.calls[0]).toHaveLength(0);
  });
});

describe('SRS start button', function() {
  test('starts even when the selected count is 0 (forced words only)', function() {
    app.startSrsReview = jest.fn();
    app._setupSrsModalListeners();
    app._srsSelectedCount = 0;
    click('srs-start-btn');
    expect(app.startSrsReview).toHaveBeenCalledWith(0);
  });

  test('does nothing when no count is selected', function() {
    app.startSrsReview = jest.fn();
    app._setupSrsModalListeners();
    app._srsSelectedCount = null;
    click('srs-start-btn');
    expect(app.startSrsReview).not.toHaveBeenCalled();
  });
});

describe('settings live preview', function() {
  beforeEach(function() { app._setupSettingsModalListeners(); });

  test('delay slider shows the value without trailing zeros', function() {
    fire('delay-setting', 'input', '5.5');
    expect(document.getElementById('delay-value').textContent).toBe('5.5');
    fire('delay-setting', 'input', '6');
    expect(document.getElementById('delay-value').textContent).toBe('6');
  });

  test('font size slider updates the card, the phonetic and the preview', function() {
    fire('font-size-setting', 'input', '100');
    expect(document.getElementById('font-size-value').textContent).toBe('100px');
    ['english-word', 'chinese-word', 'kk-phonetic-display'].forEach(function(id) {
      expect(document.getElementById(id).style.fontSize).toBe('100px');
    });
    expect(document.querySelector('.preview-english').style.fontSize).toBe('20px');
    expect(document.querySelector('.preview-chinese').style.fontSize).toBe('18px');
  });

  test('font family select updates the card and the preview', function() {
    fire('font-family-setting', 'change', 'arial');
    ['#english-word', '#chinese-word', '.preview-english', '.preview-chinese'].forEach(function(sel) {
      expect(document.querySelector(sel).style.fontFamily).toContain('Arial');
    });
  });

  test('must-spell option is only visible in mixed mode', function() {
    var group = document.getElementById('must-spell-chinese-first-group');
    var mixed = document.querySelector('input[name="display-mode"][value="mixed"]');
    var english = document.querySelector('input[name="display-mode"][value="english-first"]');
    mixed.dispatchEvent(new Event('change'));
    expect(group.style.display).toBe('');
    english.dispatchEvent(new Event('change'));
    expect(group.style.display).toBe('none');
  });

  test('timer offset follows the progress bar toggle', function() {
    var toggle = document.getElementById('show-timer-progress-setting');
    var group = document.getElementById('timer-offset-group');
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    expect(group.style.display).toBe('none');
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    expect(group.style.display).toBe('');
  });
});

describe('voice settings live preview', function() {
  test('rate slider shows the value and previews the chosen voice on release', function() {
    app.previewVoice = jest.fn();
    app._setupVoiceSettingsModalListeners();
    fire('voice-rate-setting', 'input', '0.7');
    expect(document.getElementById('voice-rate-value').textContent).toBe('0.7');
    fire('voice-rate-setting', 'change');
    expect(app.previewVoice).not.toHaveBeenCalled();

    var select = document.getElementById('voice-select-setting');
    select.innerHTML = '<option value="v1">v1</option>';
    select.value = 'v1';
    fire('voice-rate-setting', 'change');
    expect(app.previewVoice).toHaveBeenCalledWith('v1', expect.any(String));
  });

  test('spell-out toggle refreshes the scope visibility', function() {
    app.updateSpellOutScopeVisibility = jest.fn();
    app._setupVoiceSettingsModalListeners();
    fire('spell-out-letters-setting', 'change');
    expect(app.updateSpellOutScopeVisibility).toHaveBeenCalledTimes(1);
  });
});

describe('quick timer dock', function() {
  var originalMatchMedia = window.matchMedia;
  var dock;

  function setupDock(isTouch) {
    window.matchMedia = function() { return { matches: isTouch }; };
    app.saveSettings = jest.fn();
    app.applySettings = jest.fn();
    app.setupQuickTimerDock();
    dock = document.getElementById('quick-timer-dock');
  }

  function expanded() { return dock.classList.contains('quick-timer-dock--expanded'); }

  afterEach(function() { window.matchMedia = originalMatchMedia; });

  test('touch: the button toggles the panel and an outside click closes it', function() {
    setupDock(true);
    expect(dock.classList.contains('quick-timer-dock--touch')).toBe(true);
    click('quick-timer-touch-toggle');
    expect(expanded()).toBe(true);
    click(dock.querySelector('.quick-timer-dock-inner'));
    expect(expanded()).toBe(true);
    click(document.body);
    expect(expanded()).toBe(false);
    click('quick-timer-touch-toggle');
    click('quick-timer-touch-toggle');
    expect(expanded()).toBe(false);
  });

  test('clicks inside the dock do not reach the card', function() {
    setupDock(true);
    var onDocument = jest.fn();
    document.addEventListener('click', onDocument);
    click(dock.querySelector('.quick-timer-dock-inner'));
    click('quick-timer-touch-toggle');
    document.removeEventListener('click', onDocument);
    expect(onDocument).not.toHaveBeenCalled();
  });

  test('hover: opens on enter and closes shortly after leave unless re-entered', function() {
    // jsdom 的 window 宣告了 ontouchstart；移除後才會走滑鼠路徑
    var touchOwner = window;
    while (touchOwner && !Object.prototype.hasOwnProperty.call(touchOwner, 'ontouchstart')) {
      touchOwner = Object.getPrototypeOf(touchOwner);
    }
    var touchDescriptor = touchOwner && Object.getOwnPropertyDescriptor(touchOwner, 'ontouchstart');
    if (touchOwner) delete touchOwner.ontouchstart;
    expect('ontouchstart' in window).toBe(false);
    jest.useFakeTimers();
    try {
      setupDock(false);
      expect(dock.classList.contains('quick-timer-dock--touch')).toBe(false);
      var inner = dock.querySelector('.quick-timer-dock-inner');
      inner.dispatchEvent(new MouseEvent('mouseenter'));
      expect(expanded()).toBe(true);
      inner.dispatchEvent(new MouseEvent('mouseleave'));
      jest.advanceTimersByTime(200);
      inner.dispatchEvent(new MouseEvent('mouseenter'));
      jest.advanceTimersByTime(1000);
      expect(expanded()).toBe(true);
      inner.dispatchEvent(new MouseEvent('mouseleave'));
      jest.advanceTimersByTime(320);
      expect(expanded()).toBe(false);
    } finally {
      jest.useRealTimers();
      if (touchOwner) Object.defineProperty(touchOwner, 'ontouchstart', touchDescriptor);
    }
  });

  test('delay slider previews on input and saves on change', function() {
    setupDock(true);
    fire('quick-delay-setting', 'input', '7.5');
    expect(app.settings.delayTime).toBe(7.5);
    expect(document.getElementById('quick-delay-value').textContent).toBe('7.5');
    expect(app.saveSettings).not.toHaveBeenCalled();
    fire('quick-delay-setting', 'change');
    expect(app.saveSettings).toHaveBeenCalledTimes(1);
    expect(app.applySettings).toHaveBeenCalledTimes(1);
  });

  test('smart timer checkbox saves immediately', function() {
    setupDock(true);
    var checkbox = document.getElementById('quick-smart-timer-setting');
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    expect(app.settings.smartTimerEnabled).toBe(true);
    expect(app.saveSettings).toHaveBeenCalledTimes(1);
  });
});

describe('main menu', function() {
  beforeEach(function() {
    app.closeMenu = jest.fn();
    app.setupMenuListeners();
  });

  test.each([
    ['restart-btn', 'confirmRestart', []],
    ['fullscreen-btn', 'toggleFullscreen', []],
    ['sheet-settings-btn', 'openSheetSettings', []],
    ['voice-settings-btn', 'openVoiceSettings', []],
    ['settings-btn', 'openSettings', []],
    ['export-btn', 'openExportModal', []],
    ['difficulty-filter-btn', 'openDifficultyFilterModal', []],
    ['review-filter-btn', 'openReviewFilterModal', []],
    ['must-spell-filter-btn', 'toggleMustSpellFilter', []],
    ['type-filter-btn', 'openTypeFilterModal', []],
    ['tag-filter-btn', 'openTagFilterModal', []],
    ['edit-word-btn', 'openEditWordModal', []],
    ['srs-review-btn', 'openSrsReviewModal', []],
    ['quick-quiz-btn', 'startQuiz', ['quick']],
    ['full-quiz-btn', 'startQuiz', ['full']],
    ['listen-choose-btn', 'startListeningQuiz', ['choose']],
    ['listen-spell-btn', 'startListeningQuiz', ['spell']]
  ])('#%s closes the menu then calls %s', function(id, method, args) {
    app[method] = jest.fn();
    click(id);
    expect(app[method].mock.calls).toEqual([args]);
    expect(app.closeMenu.mock.calls).toEqual([[false]]);
    expect(app.closeMenu.mock.invocationCallOrder[0]).toBeLessThan(app[method].mock.invocationCallOrder[0]);
  });

  test('search keeps the menu pause', function() {
    app.openSearchWordModal = jest.fn();
    click('search-word-btn');
    expect(app.closeMenu).toHaveBeenCalledWith(true);
    expect(app.openSearchWordModal).toHaveBeenCalledTimes(1);
  });

  test.each([1, 2, 3, 4, 5])('quick mode %i leaves closing the menu to applyQuickMode', function(mode) {
    app.applyQuickMode = jest.fn();
    click('quick-mode-' + mode + '-btn');
    expect(app.applyQuickMode.mock.calls).toEqual([[mode]]);
    expect(app.closeMenu).not.toHaveBeenCalled();
  });

  test('the menu button toggles, clicks elsewhere close', function() {
    app.toggleMenu = jest.fn();
    click('menu-btn');
    expect(app.toggleMenu).toHaveBeenCalledTimes(1);
    expect(app.closeMenu).not.toHaveBeenCalled();
    click(document.body);
    expect(app.closeMenu).toHaveBeenCalledTimes(1);
  });
});

describe('confirmDuplicateAction', function() {
  var calls;
  var handlers;

  function dup(english, count) {
    var words = [];
    for (var i = 0; i < count; i++) {
      words.push({ id: english + i, english: english, chinese: '意思' + i, sheetName: 'S' + i });
    }
    return { english: english, words: words, isSameDefinition: false };
  }

  beforeEach(function() {
    jest.useFakeTimers();
    global.alert = jest.fn();
    calls = [];
    handlers = {};
    var run = {
      withSuccessHandler: function(fn) { handlers.success = fn; return run; },
      withFailureHandler: function(fn) { handlers.failure = fn; return run; },
      handleDuplicateWordKeepOne: function() { calls.push(['keep'].concat([].slice.call(arguments))); },
      handleDuplicateWordMerge: function() { calls.push(['merge'].concat([].slice.call(arguments))); }
    };
    google.script.run = run;
    app.pauseTimer = jest.fn();
    app.resumeTimer = jest.fn();
    app.sheetSettings.sheetId = 'sheet-1';
    app.duplicateWords = [dup('apple', 3), dup('banana', 2)];
    app.showDuplicateModal();
    app.processAllDuplicates();
  });

  afterEach(function() { jest.useRealTimers(); });

  function resultText() { return document.getElementById('duplicate-options-container').textContent; }

  test('keep sends the chosen target and the remaining words', function() {
    var words = app.duplicateWords[0].words;
    document.querySelector('input[name="keep-target"][value="1"]').checked = true;
    app.confirmDuplicateAction();
    expect(calls).toEqual([['keep', 'sheet-1', words[1], [words[0], words[2]]]]);
    expect(resultText()).toContain('處理中');
  });

  test('clicking a merge target selects the merge action', function() {
    var words = app.duplicateWords[0].words;
    click(document.querySelectorAll('#merge-target-selection .merge-target-option')[2]);
    app.confirmDuplicateAction();
    expect(calls).toEqual([['merge', 'sheet-1', words[2], [words[0], words[1]]]]);
  });

  test.each([
    [true, 2],
    ['true', 2],
    ['Success', 2],
    [{ success: true, deletedCount: 1 }, 1],
    [{ success: 'true' }, 2],
    [7, 2]
  ])('result %j counts as success', function(result, deletedCount) {
    app.confirmDuplicateAction();
    handlers.success(result);
    expect(resultText()).toBe('成功保留 S0 中的單字，刪除了 ' + deletedCount + ' 個重複項目');
    expect(app.duplicateWords.map(function(d) { return d.english; })).toEqual(['banana']);
    expect(app.duplicateProcessingResults[0]).toMatchObject({
      action: 'keep', success: true, result: { success: true, deletedCount: deletedCount }
    });
  });

  test('merge success names the target sheet', function() {
    click(document.querySelectorAll('#merge-target-selection .merge-target-option')[1]);
    app.confirmDuplicateAction();
    handlers.success(true);
    expect(resultText()).toBe('成功合併到 S1，刪除了 2 個重複項目');
  });

  test.each([
    [{ success: false, error: '列已變動' }, '列已變動'],
    [{ success: false }, '處理結果格式錯誤或未成功'],
    [null, '處理結果格式錯誤或未成功']
  ])('result %j counts as failure and keeps the group', function(result, message) {
    app.confirmDuplicateAction();
    handlers.success(result);
    expect(resultText()).toBe(message);
    expect(app.duplicateWords).toHaveLength(2);
    expect(app.duplicateProcessingResults[0]).toMatchObject({ success: false, error: message });
  });

  test('transport failure is reported', function() {
    app.confirmDuplicateAction();
    handlers.failure(new Error('斷線'));
    expect(resultText()).toBe('處理失敗：斷線');
    expect(app.duplicateProcessingResults).toHaveLength(1);
  });

  test('timeout settles once; a late success is ignored', function() {
    app.confirmDuplicateAction();
    jest.advanceTimersByTime(APP_CONSTANTS.DUPLICATE_TIMEOUT_MS);
    expect(resultText()).toContain('處理超時');
    handlers.success(true);
    expect(app.duplicateWords).toHaveLength(2);
    expect(app.duplicateProcessingResults).toHaveLength(0);
  });

  test('a second confirm while processing is ignored', function() {
    app.confirmDuplicateAction();
    app.confirmDuplicateAction();
    expect(calls).toHaveLength(1);
  });

  test('missing sheet id fails without calling the backend', function() {
    app.sheetSettings.sheetId = '';
    app.confirmDuplicateAction();
    expect(calls).toHaveLength(0);
    expect(resultText()).toBe('處理失敗：Google Sheet ID 未設定');
  });

  test('no selected action asks the user to choose', function() {
    document.querySelectorAll('input[name="duplicate-action"]').forEach(function(r) { r.checked = false; });
    app.confirmDuplicateAction();
    expect(global.alert).toHaveBeenCalledWith('請選擇處理方式');
    expect(calls).toHaveLength(0);
  });
});
