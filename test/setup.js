/**
 * Test Setup: Load FlashcardApp from HTML script files and set up mocks
 *
 * This module:
 * 1. Creates minimal DOM elements needed by FlashcardApp
 * 2. Mocks google.script.run, speechSynthesis, etc.
 * 3. Loads script HTML files (strips <script> tags), concatenates and evaluates them
 * 4. Exposes FlashcardApp on global for tests
 */

var fs = require('fs');
var path = require('path');

// ============================================
// DOM Element Creation
// ============================================

/**
 * Creates all DOM elements that FlashcardApp expects to find via getElementById.
 * IDs extracted from index.html.
 */
function createDOMElements() {
  var elementIds = [
    // Main containers
    'app', 'loading', 'error', 'flashcard',
    // Loading progress
    'loading-progress-fill', 'loading-progress-bar', 'loading-status-text',
    'loading-version',
    // Flashcard display
    'paused-indicator', 'muted-indicator',
    'english-section', 'english-word', 'chinese-section', 'chinese-word',
    'grammar-legend', 'card-text-visibility-status',
    'sentence-hint-status', 'listening-hint-status',
    'progress-area', 'progress-text', 'difficulty-display', 'difficulty-level',
    'must-spell-indicator', 'en-zh-indicator',
    // Filters
    'active-filters', 'active-filters-text', 'clear-filters-btn',
    // Restore
    'restore-btn-container', 'restore-btn',
    // Control buttons
    'prev-btn', 'next-btn', 'voice-toggle-btn', 'pause-btn',
    'menu-btn', 'menu-dropdown',
    // Menu items
    'difficulty-filter-btn', 'review-filter-btn', 'must-spell-filter-btn',
    'quick-quiz-btn', 'full-quiz-btn',
    'edit-word-btn', 'search-word-btn', 'export-btn', 'restart-btn',
    'sheet-settings-btn', 'voice-settings-btn', 'settings-btn', 'fullscreen-btn',
    // Sheet settings modal
    'sheet-settings-modal', 'close-sheet-settings',
    'default-sheets-group', 'default-sheets-list',
    'recent-sheets-group', 'recent-sheets-list',
    'sheet-id-group', 'sheet-id-input', 'sheet-id-tooltip',
    'load-sheets-group', 'load-sheets-btn', 'sheets-selection-group', 'selected-count',
    'sheets-list', 'cancel-sheet-settings', 'save-sheet-settings',
    // Settings modal
    'settings-modal', 'close-settings',
    'delay-setting', 'delay-value',
    'font-size-setting', 'font-size-value',
    'font-family-setting', 'font-preview',
    'reverse-setting',
    'cancel-settings', 'save-settings',
    // Voice settings modal
    'voice-settings-modal', 'close-voice-settings',
    'speech-enabled-setting', 'voice-rate-setting', 'voice-rate-value',
    'voice-select-setting', 'japanese-voice-select-setting',
    'delay-speech-setting', 'spell-out-letters-setting',
    'spell-out-scope-setting', 'spell-out-scope-group',
    'chinese-speech-enabled-setting', 'chinese-voice-select-setting',
    'cancel-voice-settings', 'save-voice-settings',
    // Export modal
    'export-modal', 'close-export-modal',
    'export-type-remaining', 'export-type-difficult',
    'export-sheet-name', 'sheet-name-hint',
    'export-progress-container', 'export-progress-fill',
    'export-progress-text', 'export-progress-count',
    'cancel-export', 'confirm-export',
    // Overwrite confirm modal
    'overwrite-confirm-modal', 'close-overwrite-confirm',
    'existing-sheet-name',
    'use-different-name', 'overwrite-confirm',
    // Duplicate words modal
    'duplicate-words-modal', 'close-duplicate-modal',
    'duplicate-summary', 'duplicate-count',
    'duplicate-word-container', 'duplicate-actions',
    'current-duplicate-english', 'duplicate-options-container',
    'skip-duplicates', 'process-all-duplicates',
    'confirm-duplicate-action', 'next-duplicate',
    // Edit word modal
    'edit-word-modal', 'close-edit-word', 'edit-word-title',
    'edit-word-sheet-name', 'edit-word-english', 'edit-word-chinese',
    'edit-word-english-label', 'edit-word-chinese-label',
    'edit-word-difficulty', 'edit-word-difficulty-number', 'edit-word-difficulty-value',
    'edit-word-must-spell', 'edit-word-must-spell-group',
    'edit-word-image', 'edit-word-image-group', 'edit-word-image-preview',
    'edit-word-image-preview-img', 'edit-word-image-preview-error',
    'edit-word-tags',
    'edit-word-kk-group', 'edit-word-kk-value', 'edit-word-kk-refetch',
    'edit-word-kk-input', 'edit-word-kk-status', 'edit-word-kk-candidates',
    'cancel-edit-word', 'save-edit-word',
    // KK phonetic display (centre of screen, inside anchor container)
    'kk-phonetic-anchor',
    'kk-phonetic-display',
    'listening-review-controls', 'listening-review-speaker',
    'listening-review-turtle-large', 'listening-review-turtle-medium', 'listening-review-turtle-small',
    'listening-segment-panel', 'listening-segment-clear', 'listening-segment-track',
    'listening-segment-waveform', 'listening-segment-regions',
    'listening-segment-playhead', 'listening-segment-markers',
    'listening-segment-context-menu', 'listening-segment-delete',
    // KK phonetic setting toggle
    'kk-phonetic-setting',
    // Grammar role annotation setting toggle
    'grammar-annotation-setting',
    // Unified special-review question-count controls
    'special-review-enabled-setting', 'special-review-options',
    'forced-review-count-setting', 'forced-review-count-slider',
    'special-review-phonetic-count-setting', 'special-review-phonetic-count-slider',
    'special-review-grammar-count-setting', 'special-review-grammar-count-slider',
    'special-review-listening-count-setting', 'special-review-listening-count-slider',
    'special-review-reference-count', 'special-review-formula', 'special-review-reload-hint',
    'special-review-final-total', 'special-review-extra-total', 'special-review-breakdown',
    // Search word modal
    'search-word-modal', 'close-search-word', 'search-word-form', 'search-word-input', 'search-word-run',
    'search-word-summary', 'search-word-results', 'close-search-word-footer',
    'search-word-exact-match',
    // Difficulty filter modal
    'difficulty-filter-modal', 'close-difficulty-filter',
    'difficulty-filter-options',
    'diff-count-n1', 'diff-count-0', 'diff-count-1', 'diff-count-3', 'diff-count-5', 'diff-count-7', 'diff-count-10',
    'cancel-difficulty-filter', 'apply-difficulty-filter',
    // Review filter modal
    'review-filter-modal', 'close-review-filter',
    'review-filter-options',
    'review-count-all', 'review-count-never',
    'review-count-2weeks', 'review-count-1month',
    'review-count-3months', 'review-count-6months',
    'cancel-review-filter', 'apply-review-filter',
    // Type filter modal
    'type-filter-modal', 'close-type-filter',
    'type-filter-options', 'type-filter-btn',
    'cancel-type-filter', 'apply-type-filter',
    // Tag filter modal
    'tag-filter-modal', 'close-tag-filter',
    'tag-filter-options', 'tag-filter-btn',
    'cancel-tag-filter', 'apply-tag-filter',
    // Quiz modal
    'quiz-modal', 'quiz-title', 'close-quiz',
    'quiz-start-screen', 'quiz-intro-title', 'quiz-intro-description',
    'quiz-scope-info', 'quiz-question-count',
    'quiz-progress-screen', 'quiz-current-number', 'quiz-total-number',
    'quiz-current-score', 'quiz-progress-fill',
    'quiz-word', 'quiz-options', 'quiz-feedback',
    'quiz-feedback-result', 'quiz-feedback-explanation',
    'quiz-result-screen', 'quiz-result-icon', 'quiz-result-title',
    'quiz-final-score', 'quiz-correct-count', 'quiz-wrong-count',
    'quiz-result-message', 'quiz-wrong-review', 'quiz-wrong-list',
    'quiz-start', 'quiz-next', 'quiz-restart', 'quiz-finish',
    // Listening quiz modal
    'listening-modal', 'listening-title', 'close-listening',
    'listening-start-screen', 'listening-icon',
    'listening-intro-title', 'listening-intro-description',
    'listening-scope-info', 'listening-question-count',
    'listening-progress-screen', 'listening-current-number', 'listening-total-number',
    'listening-current-score', 'listening-progress-fill',
    'listening-audio-area', 'listening-speaker-icon',
    'listening-options', 'listening-spell-area',
    'listening-letter-hint', 'listening-spell-input',
    'listening-feedback', 'listening-feedback-result', 'listening-feedback-explanation',
    'listening-result-screen', 'listening-result-icon', 'listening-result-title',
    'listening-final-score', 'listening-correct-count', 'listening-wrong-count',
    'listening-result-message', 'listening-wrong-review', 'listening-wrong-list',
    'listening-start', 'listening-next', 'listening-restart', 'listening-finish',
    // Listening mode setting
    'listening-mode-setting',
    // SRS review modal
    'srs-review-btn',
    'srs-review-modal', 'close-srs-modal',
    'srs-stats', 'srs-no-due',
    'srs-count-options', 'srs-count-buttons',
    'srs-start-btn',
    // Loading screen word display and sheet list
    'loading-word-english', 'loading-word-chinese',
    'loading-sheet-list',
    // Large special-review round count preview
    'special-review-count-overlay', 'special-review-grammar-item', 'special-review-grammar-count',
    'special-review-listening-item', 'special-review-listening-count',
    'special-review-kk-review-item', 'special-review-kk-review-count',
    'special-review-kk-forced-count', 'special-review-kk-included-count',
    'special-review-phonetic-only-item', 'special-review-phonetic-only-count',
    'special-review-count-pause', 'special-review-count-skip', 'special-review-count-start',
    // Timer progress bar
    'timer-progress-bar',
    // Very familiar toast
    'very-familiar-toast',
    // Smart timer setting
    'smart-timer-setting',
    // Custom confirm modal
    'custom-confirm-modal', 'custom-confirm-title', 'custom-confirm-message',
    'custom-confirm-warning', 'custom-confirm-ok', 'custom-confirm-cancel',
    // Image fit mode
    'image-fit-setting',
    // Select all sheets
    'select-all-sheets-btn'
  ];

  elementIds.forEach(function(id) {
    var el = document.createElement('div');
    el.id = id;
    // Some elements need special types
    if (id.indexOf('-setting') !== -1 && id.indexOf('select') === -1) {
      if (id.indexOf('enabled') !== -1 || id === 'reverse-setting' || id === 'delay-speech-setting' || id === 'spell-out-letters-setting' || id === 'chinese-speech-enabled-setting' || id === 'listening-mode-setting' || id === 'grammar-annotation-setting') {
        el = document.createElement('input');
        el.id = id;
        el.type = 'checkbox';
      } else if (id.indexOf('range') !== -1 || id === 'delay-setting' || id === 'font-size-setting' || id === 'voice-rate-setting' || id === 'edit-word-difficulty') {
        el = document.createElement('input');
        el.id = id;
        el.type = 'range';
        el.value = '5';
      }
    }
    if (id.indexOf('-select-setting') !== -1 || id === 'font-family-setting') {
      el = document.createElement('select');
      el.id = id;
    }
    if (id === 'search-word-form') {
      el = document.createElement('form');
      el.id = id;
    }
    if (id === 'search-word-run') {
      el = document.createElement('button');
      el.id = id;
      el.type = 'submit';
    }
    if (id === 'search-word-exact-match') {
      el = document.createElement('input');
      el.id = id;
      el.type = 'checkbox';
    }
    if (id === 'spell-out-scope-setting') {
      el = document.createElement('select');
      el.id = id;
      ['all', 'must-spell-all', 'must-spell-random', 'must-spell-sprint'].forEach(function(v) {
        var opt = document.createElement('option');
        opt.value = v;
        el.appendChild(opt);
      });
    }
    if (id === 'sheet-id-input' || id === 'export-sheet-name' || id === 'edit-word-english' || id === 'edit-word-chinese' || id === 'edit-word-image' || id === 'edit-word-tags' || id === 'edit-word-kk-input' || id === 'listening-spell-input' || id === 'search-word-input') {
      el = document.createElement('input');
      el.id = id;
      el.type = id === 'search-word-input' ? 'search' : 'text';
    }
    if (id === 'export-type-remaining' || id === 'export-type-difficult') {
      el = document.createElement('input');
      el.id = id;
      el.type = 'radio';
      el.name = 'export-type';
    }
    if (id === 'edit-word-difficulty') {
      el = document.createElement('input');
      el.id = id;
      el.type = 'range';
      el.min = '-1';
      el.max = '10';
      el.value = '0';
    }
    if (id === 'edit-word-difficulty-number') {
      el = document.createElement('input');
      el.id = id;
      el.type = 'number';
      el.min = '-999';
      el.max = '100';
      el.value = '0';
    }
    if (id === 'delay-setting') {
      el = document.createElement('input');
      el.id = id;
      el.type = 'range';
      el.min = '1';
      el.max = '10';
      el.value = '4.5';
      el.step = '0.5';
    }
    if (id === 'font-size-setting') {
      el = document.createElement('input');
      el.id = id;
      el.type = 'range';
      el.min = '20';
      el.max = '120';
      el.value = '96';
      el.step = '4';
    }
    if (id === 'voice-rate-setting') {
      el = document.createElement('input');
      el.id = id;
      el.type = 'range';
      el.min = '0.1';
      el.max = '1';
      el.value = '0.8';
      el.step = '0.1';
    }
    if (id === 'smart-timer-setting' || id === 'image-fit-setting' || id === 'special-review-enabled-setting') {
      el = document.createElement('input');
      el.id = id;
      el.type = 'checkbox';
    }
    if (/^special-review-(?:phonetic-count|grammar-count|listening-count)-setting$/.test(id) ||
        id === 'forced-review-count-setting') {
      el = document.createElement('input');
      el.id = id;
      el.type = 'number';
      el.min = '0';
      el.step = '1';
    }
    if (/^special-review-(?:phonetic-count|grammar-count|listening-count)-slider$/.test(id) ||
        id === 'forced-review-count-slider') {
      el = document.createElement('input');
      el.id = id;
      el.type = 'range';
      el.min = '0';
      el.step = '1';
    }
    if (id === 'edit-word-must-spell') {
      el = document.createElement('select');
      el.id = id;
      ['0', '1', '0.5'].forEach(function(val) {
        var opt = document.createElement('option');
        opt.value = val;
        el.appendChild(opt);
      });
    }
    if (id === 'edit-word-image-preview-img') {
      el = document.createElement('img');
      el.id = id;
    }
    if (id === 'edit-word-kk-refetch' || id === 'listening-review-speaker' || id === 'listening-segment-clear' || id === 'listening-segment-delete' || id.indexOf('listening-review-turtle-') === 0 || id === 'special-review-count-pause' || id === 'special-review-count-skip') {
      el = document.createElement('button');
      el.id = id;
    }
    if (id === 'kk-phonetic-setting') {
      el = document.createElement('input');
      el.id = id;
      el.type = 'checkbox';
    }
    if (id === 'forced-review-count-setting') {
      el.max = '100000';
      el.value = '10';
    }
    if (id === 'special-review-enabled-setting') el.checked = true;
    if (id === 'save-sheet-settings') {
      el = document.createElement('button');
      el.id = id;
      el.disabled = true;
    }
    document.body.appendChild(el);
  });

  // Add display-mode radio buttons
  var settingsModal = document.getElementById('settings-modal');
  if (settingsModal) {
    ['english-first', 'chinese-first', 'mixed'].forEach(function(val) {
      var label = document.createElement('label');
      var radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'display-mode';
      radio.value = val;
      if (val === 'english-first') radio.checked = true;
      label.appendChild(radio);
      settingsModal.appendChild(label);
    });
  }

  // Nest filter option containers inside their modals so querySelectorAll works
  var diffModal = document.getElementById('difficulty-filter-modal');
  var diffOpts = document.getElementById('difficulty-filter-options');
  if (diffModal && diffOpts) {
    diffModal.appendChild(diffOpts);
    [-1, 0, 1, 3, 5, 7, 10].forEach(function(val) {
      var label = document.createElement('label');
      var radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'difficulty-filter';
      radio.value = String(val);
      if (val === 0) radio.checked = true;
      label.appendChild(radio);
      diffOpts.appendChild(label);
    });
  }

  var revModal = document.getElementById('review-filter-modal');
  var revOpts = document.getElementById('review-filter-options');
  if (revModal && revOpts) {
    revModal.appendChild(revOpts);
    ['all', 'never', '2weeks', '1month', '3months', '6months'].forEach(function(val) {
      var label = document.createElement('label');
      var radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'review-filter';
      radio.value = val;
      if (val === 'all') radio.checked = true;
      label.appendChild(radio);
      revOpts.appendChild(label);
    });
  }

  var typeModal = document.getElementById('type-filter-modal');
  var typeOpts = document.getElementById('type-filter-options');
  if (typeModal && typeOpts) {
    typeModal.appendChild(typeOpts);
    ['word', 'phrase', 'sentence'].forEach(function(val) {
      var label = document.createElement('label');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.name = 'type-filter';
      cb.value = val;
      cb.checked = true;
      label.appendChild(cb);
      typeOpts.appendChild(label);
    });
  }

  var tagModal = document.getElementById('tag-filter-modal');
  var tagOpts = document.getElementById('tag-filter-options');
  if (tagModal && tagOpts) {
    tagModal.appendChild(tagOpts);
  }

  // 與正式聽力時間軸同層級：動態標記的 pointer/keyboard 事件會冒泡到 track。
  var segmentTrack = document.getElementById('listening-segment-track');
  var segmentPanel = document.getElementById('listening-segment-panel');
  if (segmentTrack && segmentPanel) {
    ['listening-segment-waveform', 'listening-segment-regions', 'listening-segment-playhead', 'listening-segment-markers']
      .forEach(function(id) { segmentTrack.appendChild(document.getElementById(id)); });
    var segmentHeader = document.createElement('div');
    segmentHeader.className = 'listening-segment-header';
    var segmentClear = document.getElementById('listening-segment-clear');
    segmentHeader.appendChild(segmentClear);
    segmentClear.textContent = '✕ 清除';
    segmentPanel.appendChild(segmentHeader);
    segmentPanel.appendChild(segmentTrack);
    var segmentMenu = document.getElementById('listening-segment-context-menu');
    var segmentDelete = document.getElementById('listening-segment-delete');
    segmentDelete.textContent = '刪除';
    segmentMenu.style.display = 'none';
    segmentMenu.appendChild(segmentDelete);
    segmentPanel.appendChild(segmentMenu);
  }
}

// ============================================
// Mocks
// ============================================

function setupMocks() {
  // Mock google.script.run
  var mockRunner = {
    withSuccessHandler: function(fn) {
      mockRunner._successHandler = fn;
      return mockRunner;
    },
    withFailureHandler: function(fn) {
      mockRunner._failureHandler = fn;
      return mockRunner;
    }
  };

  // Add all GAS functions as no-ops
  var gasFunctions = [
    'getWordsFromSheets', 'getWordsFromSingleSheet', 'getWordsFromSheetsWithDuplicateDetection',
    'getSheetNamesOnly', 'getSheetWordCount',
    'updateWordProperties', 'updateWordDifficulty', 'markWordAsDifficult',
    'batchUpdateReviewDates', 'exportWordsToSheet',
    'detectDuplicateWords', 'handleDuplicateWordKeepOne', 'handleDuplicateWordMerge',
    'autoHandleSkippedDuplicatesInMemory',
    'queryKKPhonetic',
    'getServerVersion',
    'getAppDeployInfo'
  ];
  gasFunctions.forEach(function(fn) {
    mockRunner[fn] = function() { return mockRunner; };
  });

  global.google = {
    script: {
      run: mockRunner
    }
  };

  // Mock speechSynthesis
  global.speechSynthesis = {
    speak: function() {},
    cancel: function() {},
    getVoices: function() { return []; },
    onvoiceschanged: null,
    speaking: false,
    pending: false,
    paused: false
  };

  global.SpeechSynthesisUtterance = function(text) {
    this.text = text;
    this.lang = '';
    this.rate = 1;
    this.pitch = 1;
    this.volume = 1;
    this.voice = null;
    this.onend = null;
    this.onerror = null;
  };

  // Mock alert / confirm
  global.alert = function() {};
  global.confirm = function() { return true; };
}

// ============================================
// Script Loading
// ============================================

/**
 * Load a script HTML file: read it, strip <script> tags, return the JS code.
 */
function loadScriptFile(filename) {
  var filePath = path.join(__dirname, '..', filename);
  if (!fs.existsSync(filePath)) {
    return null;
  }
  var content = fs.readFileSync(filePath, 'utf8');
  // Strip HTML comment header, <script> and </script> tags
  content = content.replace(/<!--.*?-->/g, '');
  content = content.replace(/<\/?script>/gi, '');
  return content;
}

/**
 * Load FlashcardApp code from either:
 * - The monolithic script.html (if it exists)
 * - The split module files
 * Returns the concatenated JS code.
 */
function loadAllScripts() {
  // Try split files first
  var splitFiles = [
    'script-runtime.html',
    'vendor-compromise.html',
    'script-core.html',
    'script-grammar.html',
    'script-events.html',
    'script-settings-modal.html',
    'script-difficulty.html',
    'script-display.html',
    'script-progress-bar.html',
    'script-voice.html',
    'script-export.html',
    'script-sheets.html',
    'script-duplicates.html',
    'script-filter.html',
    'script-edit-word.html',
    'script-kk-phonetic.html',
    'script-search-word.html',
    'script-srs.html',
    'script-app-update.html',
    'script-screen-awake.html',
    'script-quiz.html',
    'script-listening.html',
    'script-listening-review.html',
    'script-listening-segments.html',
    'script-bootstrap.html'
  ];

  var splitContent = splitFiles.map(function(f) { return loadScriptFile(f); });
  var allSplitExist = splitContent.every(function(c) { return c !== null; });

  if (allSplitExist) {
    return splitContent.join('\n');
  }

  // Fall back to monolithic file
  var mono = loadScriptFile('script.html');
  if (mono) {
    return mono;
  }

  throw new Error('Cannot find script files. Need either script.html or split module files.');
}

// ============================================
// Bootstrap
// ============================================

/**
 * Initialize the test environment and load FlashcardApp.
 * Called automatically via setupFilesAfterFramework for each test file.
 */
function bootstrapApp() {
  // Reset DOM
  document.body.innerHTML = '';
  createDOMElements();
  setupMocks();

  // Use cached code from custom environment if available, otherwise load from disk
  var code = (typeof global.__FLASHCARD_SCRIPT_CODE__ !== 'undefined')
    ? global.__FLASHCARD_SCRIPT_CODE__
    : loadAllScripts();

  // We need to suppress the auto-initialization:
  // The script ends with `window.addEventListener('load', ...)` which creates `new FlashcardApp()`.
  // In test environment, we want to control when/if the constructor runs.
  // We'll wrap the code to capture FlashcardApp before the load event.
  // The load event won't fire automatically in jsdom unless we trigger it.

  // Execute the code and expose FlashcardApp globally.
  // new Function() creates a local scope, so we append code to export to global.
  var exportCode = code + '\n' +
    'if (typeof FlashcardApp !== "undefined") { global.FlashcardApp = FlashcardApp; }\n' +
    'if (typeof APP_CONSTANTS !== "undefined") { global.APP_CONSTANTS = APP_CONSTANTS; }\n' +
    'if (typeof formatDateYYYYMMDD !== "undefined") { global.formatDateYYYYMMDD = formatDateYYYYMMDD; }\n' +
    'if (typeof isModalBackgroundClick !== "undefined") { global.isModalBackgroundClick = isModalBackgroundClick; }\n' +
    'if (typeof getWordType !== "undefined") { global.getWordType = getWordType; }\n' +
    'if (typeof isWordFormList !== "undefined") { global.isWordFormList = isWordFormList; }\n' +
    'if (typeof renderLoadingVersionText !== "undefined") { global.renderLoadingVersionText = renderLoadingVersionText; }\n' +
    'if (typeof normalizeDifficultyLevel !== "undefined") { global.normalizeDifficultyLevel = normalizeDifficultyLevel; }\n' +
    'if (typeof isKKPhoneticFlashcardWord !== "undefined") { global.isKKPhoneticFlashcardWord = isKKPhoneticFlashcardWord; }\n' +
    'if (typeof isKKPhoneticFamiliarWord !== "undefined") { global.isKKPhoneticFamiliarWord = isKKPhoneticFamiliarWord; }\n' +
    'if (typeof isForcedReviewLevel !== "undefined") { global.isForcedReviewLevel = isForcedReviewLevel; }\n' +
    'if (typeof isForcedReviewWord !== "undefined") { global.isForcedReviewWord = isForcedReviewWord; }\n';
  var script = new Function(exportCode);
  script.call(global);
}

/**
 * Create a FlashcardApp instance with init() stubbed out.
 * Useful in tests that only need to exercise individual methods
 * without the full initialization side effects.
 */
function createApp() {
  var origInit = FlashcardApp.prototype.init;
  FlashcardApp.prototype.init = function() {};
  var app = new FlashcardApp();
  FlashcardApp.prototype.init = origInit;
  return app;
}

module.exports = {
  bootstrapApp: bootstrapApp,
  createApp: createApp,
  loadAllScripts: loadAllScripts,
  createDOMElements: createDOMElements,
  setupMocks: setupMocks
};
