/**
 * Test Setup: Load FlashcardApp from HTML script files and set up mocks
 *
 * This module:
 * 1. Builds the DOM from the real index.html + markup-*.html expansion
 * 2. Mocks google.script.run, speechSynthesis, etc.
 * 3. Loads script HTML files (strips <script> tags), concatenates and evaluates them
 * 4. Exposes FlashcardApp on global for tests
 */

var fs = require('fs');
var path = require('path');
var markupSources = require('./markup-sources');

var cachedMarkupBody = null;


/**
 * Creates all DOM elements that FlashcardApp expects to find via getElementById.
 * IDs extracted from index.html.
 */
function getMarkupBodyHtml() {
  if (cachedMarkupBody === null) {
    var html = markupSources.combinedMarkup();
    var bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (!bodyMatch) throw new Error('index.html 缺少 <body>');
    // 不執行 inline scripts；測試只需要的 DOM 結構與屬性一律取自真實 markup。
    cachedMarkupBody = bodyMatch[1].replace(/<script[\s\S]*?<\/script>/gi, '');
  }
  return cachedMarkupBody;
}

/**
 * 把真實的 index.html + markup-*.html 展開結果注入 document.body。
 * 測試 DOM 不再是另外手寫的清單，markup 改名／刪除 id 會立即讓測試抓到。
 */
function createDOMElements() {
  document.body.innerHTML = getMarkupBodyHtml();
  return document.body;
}

// ============================================
// Mocks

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
 * Derive the script module list from index.html — single source of truth.
 * 新增／改名前端模組時只需要改 index.html（與 project.md 文件清單），測試自動跟隨。
 * 載入順序＝index.html 的 include() 順序（style-* 除外，CSS 不參與 JS 載入）。
 */
function getIncludedScriptModules() {
  var indexPath = path.join(__dirname, '..', 'index.html');
  var indexSrc = fs.readFileSync(indexPath, 'utf8');
  var modules = [];
  var re = /include\('([^']+)'\)/g;
  var m;
  while ((m = re.exec(indexSrc)) !== null) {
    if (m[1].indexOf('script-') !== 0 && m[1].indexOf('vendor-') !== 0) continue;
    modules.push(m[1]);
  }
  if (modules.length === 0) {
    throw new Error('index.html 沒有解析到任何 script include，請檢查 include() 區塊');
  }
  return modules;
}

/**
 * Load FlashcardApp code from the module files referenced by index.html.
 * Returns the concatenated JS code.
 */
function loadAllScripts() {
  var modules = getIncludedScriptModules();
  return modules.map(function(name) {
    var js = loadScriptFile(name + '.html');
    if (js === null) {
      throw new Error('index.html include 的模組檔案不存在: ' + name + '.html（請確認檔案存在，或同步更新 index.html）');
    }
    return js;
  }).join('\n');
}


/**
 * Initialize the test environment and load FlashcardApp.
 * Called automatically via setupFilesAfterFramework for each test file.
 */
function bootstrapApp() {
  document.body.innerHTML = '';
  createDOMElements();
  setupMocks();

  // Use cached code from custom environment if available, otherwise load from disk
  var code = (typeof global.__FLASHCARD_SCRIPT_CODE__ !== 'undefined')
    ? global.__FLASHCARD_SCRIPT_CODE__
    : loadAllScripts();

  // 以間接 eval 在 global（jsdom window）執行，讓所有頂層 var/function
  // 自動成為全域符號，新增 helper 不必再更新手動 export 清單。
  // 注意：script-bootstrap 只註冊 load listener，不會在此時 new FlashcardApp()。
  (0, eval)(code);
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
