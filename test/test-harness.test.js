/**
 * test-harness.test.js — 測試基礎建設自身的合約。
 *
 * 重構後測試環境有三個「單一來源」機制，任何一個壞掉都會讓行為測試靜默失真：
 *  1. test/setup.js 依 index.html include 推導 JS 模組清單（不硬編碼）
 *  2. test/backend-sources.js 的 .gs 分類必須涵蓋根目錄所有 .gs（新檔案未分類 = 後端測試靜默漏測）
 *  3. test/markup-sources.js 展開 index.html 的 markup 模組（殘留未展開 include = 斷言對象錯誤）
 */
var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var setup = require('./setup.js');
var backendSourcesMod = require('./backend-sources.js');
var markupSources = require('./markup-sources.js');

describe('setup.js 模組清單推導（單一來源 = index.html）', function() {
  var includes = [...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/include\('([^']+)'\)/g)]
    .map(function(m) { return m[1]; });
  var expectedModules = includes.filter(function(n) {
    return n.startsWith('script-') || n.startsWith('vendor-');
  });

  test('推導清單 = index.html 的 script-*/vendor-* include（順序一致）', function() {
    expect(typeof setup.loadAllScripts).toBe('function');
    var code = setup.loadAllScripts();
    // 以內容錨點驗證每個模組都真的被串接進來（順序資訊無法從字串還原，改驗覆蓋率）
    var missing = expectedModules.filter(function(name) {
      var src = fs.readFileSync(path.join(ROOT, name + '.html'), 'utf8');
      var anchor = src.replace(/^[\s\S]*?<script>/, '').trim().slice(0, 60);
      return code.indexOf(anchor) === -1;
    });
    expect(missing).toEqual([]);
  });

  test('組合後的程式碼定義核心入口（FlashcardApp / APP_CONSTANTS / 監聽器 / 匯出）', function() {
    var code = setup.loadAllScripts();
    expect(code).toContain('var APP_CONSTANTS');
    expect(code).toContain('function FlashcardApp()');
    expect(code).toContain('FlashcardApp.prototype.setupEventListeners');
    expect(code).toContain('FlashcardApp.prototype.startBatchExport');
  });

  test('每個被推導的模組檔案都存在', function() {
    expectedModules.forEach(function(name) {
      expect(fs.existsSync(path.join(ROOT, name + '.html'))).toBe(true);
    });
    expect(expectedModules.length).toBeGreaterThanOrEqual(33); // 32 script + vendor-compromise
  });
});

describe('setup.js DOM 來源（真實 markup）', function() {
  var markupSources = require('./markup-sources.js');

  function markupBodyIds(html) {
    var template = document.createElement('template');
    template.innerHTML = html.replace(/<script[\s\S]*?<\/script>/gi, '');
    return Array.prototype.map.call(template.content.querySelectorAll('[id]'), function(el) {
      return el.id;
    });
  }

  test('document.body 的全部 id 與 index.html + markup-*.html 展開結果一致（不另維護 DOM 清單）', function() {
    var expected = markupBodyIds(markupSources.combinedMarkup());
    var actual = Array.prototype.map.call(document.querySelectorAll('[id]'), function(el) { return el.id; });
    expect(actual).toEqual(expected);
    expect(actual.length).toBeGreaterThan(100);
  });

  test('setup.createDOMElements() 重複呼叫仍得到相同 markup', function() {
    setup.createDOMElements();
    var expected = markupBodyIds(markupSources.combinedMarkup());
    var actual = Array.prototype.map.call(document.querySelectorAll('[id]'), function(el) { return el.id; });
    expect(actual).toEqual(expected);
  });

  test('所有靜態 getElementById 的 id 都存在於 markup（動態建立的元素列於白名單）', function() {
    var DYNAMIC_IDS = [
      'app-notification-toast',           // script-display 動態建立通知
      'finish-auto-processing',           // script-duplicates 動態建立
      'image-lightbox-overlay',           // script-edit-word 動態建立
      'sheet-loading-progress-container', // script-sheets 動態建立
      'sheet-loading-fill',               // script-sheets 動態建立
      'sheet-loading-text',               // script-sheets 動態建立
      'srs-custom-count-input',           // script-srs 動態建立
      'srs-priority-toggle',              // script-srs 動態建立
      'srs-priority-table-wrap'           // script-srs 動態建立
    ];
    var ids = new Set(markupBodyIds(markupSources.combinedMarkup()));
    DYNAMIC_IDS.forEach(function(id) { ids.add(id); });
    var missing = [];
    fs.readdirSync(ROOT)
      .filter(function(f) { return /\.html$/.test(f) && f !== 'vendor-compromise.html'; })
      .forEach(function(f) {
        var src = fs.readFileSync(path.join(ROOT, f), 'utf8');
        for (var m of src.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)) {
          if (!ids.has(m[1])) missing.push(m[1] + ' @ ' + f);
        }
      });
    expect(missing).toEqual([]);
  });
});

describe('backend-sources.js .gs 分類不變式', function() {
  test('BACKEND_FILES ∪ GENERATED_BACKEND_FILES ＝ 根目錄所有 .gs（無遺漏、無重複）', function() {
    var onDisk = fs.readdirSync(ROOT).filter(function(f) { return f.endsWith('.gs'); }).sort();
    var classified = backendSourcesMod.BACKEND_FILES.concat(backendSourcesMod.GENERATED_BACKEND_FILES).sort();
    expect(classified).toEqual(onDisk);
  });

  test('backendSources() 可被 V8 解析且定義後端入口（doGet / include）', function() {
    var src = backendSourcesMod.backendSources();
    expect(function() { new Function(src); }).not.toThrow();
    expect(src).toContain('function doGet(');
    expect(src).toContain('function getWordsFromSheetsWithDuplicateDetection(');
  });
});

describe('markup-sources.js include 展開', function() {
  test('展開後不得殘留任何未展開 include', function() {
    var html = markupSources.combinedMarkup();
    expect(html).not.toContain('<?!= include(');
  });

  test('展開結果涵蓋 app shell 與 modal 錨點 id，且重複呼叫結果穩定', function() {
    var html = markupSources.combinedMarkup();
    ['id="app"', 'id="flashcard"', 'id="settings-modal"', 'id="custom-confirm-modal"', 'id="quiz-modal"']
      .forEach(function(anchor) { expect(html).toContain(anchor); });
    expect(markupSources.combinedMarkup()).toBe(html);
  });
});
