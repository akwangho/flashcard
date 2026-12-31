/**
 * code-contracts.test.js — 跨檔案合約（AST 盤點，見 scripts/lib/contract-analysis.js）。
 *
 * 前後端與 DOM 之間只靠字串名稱連結，改名或刪除時不會有編譯錯誤，要到執行時才會壞。
 * 這裡把「名稱對不上」「沒人用」「標頭過時」「函式過長」都擋在 npm test。
 */
var fs = require('fs');
var path = require('path');
var contracts = require('../scripts/lib/contract-analysis.js');
var backend = require('./backend-sources.js');
var setup = require('./setup.js');

// 前端函式的行數上限。超過時請拆成具名的小函式，不要調高這個數字。
var MAX_FUNCTION_LINES = 100;

// 執行時才由 JS 建立、因此不在 markup-*.html 的元素。
var RUNTIME_CREATED_IDS = [
  'app-notification-toast',
  'image-lightbox-overlay',
  'sheet-loading-fill',
  'sheet-loading-progress-container',
  'sheet-loading-text',
  'srs-priority-table-wrap',
  'srs-priority-toggle'
];

var MODULES = contracts.listScriptModules().map(function(name) {
  var source = contracts.readScriptModule(name);
  return { name: name, source: source, inventory: contracts.analyzeModule(source) };
});

var MARKUP = fs.readdirSync(contracts.ROOT)
  .filter(function(file) { return /^(markup-.*|index)\.html$/.test(file); })
  .map(function(file) { return fs.readFileSync(path.join(contracts.ROOT, file), 'utf8'); })
  .join('\n');

function definedNames(inventory) {
  return inventory.topLevelFunctions.concat(inventory.prototypeMethods);
}

describe('前端 → 後端', function() {
  test('google.script.run 呼叫的函式都存在於 .gs', function() {
    var backendFunctions = new Set();
    backend.BACKEND_FILES.forEach(function(file) {
      var source = fs.readFileSync(path.join(contracts.ROOT, file), 'utf8');
      contracts.analyzeModule(source).topLevelFunctions.forEach(function(name) { backendFunctions.add(name); });
    });

    var missing = contracts.listFrontendRpcNames().filter(function(name) { return !backendFunctions.has(name); });
    expect(missing).toEqual([]);
  });

  test('test/setup.js 的後端 mock 與實際呼叫完全一致', function() {
    expect(setup.GAS_FUNCTIONS.slice().sort()).toEqual(contracts.listFrontendRpcNames());
  });
});

describe('前端 → DOM', function() {
  test('getElementById 查詢的 id 都存在於 markup，或列為執行時建立', function() {
    var markupIds = new Set(Array.from(MARKUP.matchAll(/\bid="([^"]+)"/g), function(match) { return match[1]; }));
    var missing = [];
    MODULES.forEach(function(module) {
      contracts.collectDomIdLookups(module.source).forEach(function(lookup) {
        if (!markupIds.has(lookup.id) && RUNTIME_CREATED_IDS.indexOf(lookup.id) === -1) {
          missing.push(module.name + ':' + lookup.line + ' #' + lookup.id);
        }
      });
    });
    expect(missing).toEqual([]);
  });

  test('執行時建立的 id 清單沒有過時項目', function() {
    var allSource = MODULES.map(function(module) { return module.source; }).join('\n');
    RUNTIME_CREATED_IDS.forEach(function(id) {
      expect(allSource).toMatch(new RegExp('(\\.id = \'' + id + '\'|id="' + id + '")'));
    });
  });
});

describe('模組內容', function() {
  test('沒有無人使用的函式或方法（只有測試使用也算無人使用）', function() {
    var references = new Set(MARKUP.match(/[A-Za-z_$][\w$]*/g));
    MODULES.forEach(function(module) {
      contracts.collectReferences(module.source).forEach(function(name) { references.add(name); });
    });

    var unused = [];
    MODULES.forEach(function(module) {
      definedNames(module.inventory).forEach(function(name) {
        if (!references.has(name)) unused.push(module.name + ' ' + name);
      });
    });
    expect(unused).toEqual([]);
  });

  test('@provides 列出的名稱都定義在該模組', function() {
    var stale = [];
    MODULES.forEach(function(module) {
      var defined = new Set(definedNames(module.inventory)
        .concat(module.inventory.topLevelVariables, module.inventory.staticAssignments));
      contracts.listProvidedNames(module.source).forEach(function(name) {
        if (!defined.has(name)) stale.push(module.name + ' ' + name);
      });
    });
    expect(stale).toEqual([]);
  });

  test('函式不超過 ' + MAX_FUNCTION_LINES + ' 行', function() {
    var tooLong = [];
    MODULES.forEach(function(module) {
      contracts.collectFunctionLengths(module.source).forEach(function(fn) {
        if (fn.length > MAX_FUNCTION_LINES) tooLong.push(module.name + ':' + fn.line + ' ' + fn.name + ' (' + fn.length + ')');
      });
    });
    expect(tooLong).toEqual([]);
  });
});
