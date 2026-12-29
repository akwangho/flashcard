/**
 * backend-sources.js — 在 Node 內執行後端函式時，取得與線上一致的原始碼組合。
 *
 * 後端自 refactor 起拆分為多個 .gs 檔（GAS 上是單一全域命名空間，載入順序不影響行為），
 * 測試若直接 new Function(code.gs) 會漏掉拆出去的函式；一律改用這個 helper。
 *
 * 分類不變式（test/test-harness.test.js 驗證）：
 *   檔頭含 `AUTO-GENERATED` 橫幅者視為產生檔；其餘根目錄 .gs 為手寫服務檔。
 *   BACKEND_FILES（手寫）∪ GENERATED_BACKEND_FILES（產生）＝根目錄所有 .gs。
 *   不維護手動清單：新增 .gs 會自動被測試涵蓋（產生檔請保留 AUTO-GENERATED 檔頭）。
 */
var fs = require('fs');
var path = require('path');

var ROOT = path.join(__dirname, '..');

function isGeneratedSource(src) {
  return /^\s*(?:\/\/|\/\*+|\*)[^\n]*AUTO-GENERATED/m.test(src.slice(0, 500));
}

function classifyBackendFiles(rootDir) {
  var files = fs.readdirSync(rootDir).filter(function(f) { return f.endsWith('.gs'); }).sort();
  var handwritten = [];
  var generated = [];
  files.forEach(function(f) {
    var src = fs.readFileSync(path.join(rootDir, f), 'utf8');
    if (isGeneratedSource(src)) generated.push(f);
    else handwritten.push(f);
  });
  return { handwritten: handwritten, generated: generated };
}

var classified = classifyBackendFiles(ROOT);
var BACKEND_FILES = classified.handwritten;
var GENERATED_BACKEND_FILES = classified.generated;

function backendSources() {
  return BACKEND_FILES
    .map(function(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); })
    .join('\n');
}

module.exports = {
  BACKEND_FILES: BACKEND_FILES,
  GENERATED_BACKEND_FILES: GENERATED_BACKEND_FILES,
  classifyBackendFiles: classifyBackendFiles,
  isGeneratedSource: isGeneratedSource,
  backendSources: backendSources,
};
