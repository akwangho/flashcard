/**
 * backend-sources.js — 在 Node 內執行後端函式時，取得與線上一致的原始碼組合。
 *
 * 後端自 refactor 起拆分為多個 .gs 檔（GAS 上是單一全域命名空間，載入順序不影響行為），
 * 測試若直接 new Function(code.gs) 會漏掉拆出去的函式；一律改用這個 helper。
 *
 * 分類不變式（test/test-harness.test.js 驗證）：
 *   BACKEND_FILES（手寫服務檔，測試會整體 eval）∪ GENERATED_BACKEND_FILES（產生檔）＝根目錄所有 .gs。
 */
var fs = require('fs');
var path = require('path');

var BACKEND_FILES = [
  'code.gs',
  'sheet-utils.gs',
  'sheet-data.gs',
  'duplicate-handling.gs',
  'kk-phonetic-service.gs',
  'grammarSheetMaintenance.gs',
  'importKKFlashcards.gs',
];

// AUTO-GENERATED（有產生腳本；需要它們的測試請自行讀入）
var GENERATED_BACKEND_FILES = [
  'grammarFlashcards.gs',
  'grammarSemanticCorrections.gs',
  'listeningFlashcards.gs',
  'kkPhoneticDictionary.gs',
];

function backendSources() {
  return BACKEND_FILES
    .map(function(f) { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); })
    .join('\n');
}

module.exports = {
  BACKEND_FILES: BACKEND_FILES,
  GENERATED_BACKEND_FILES: GENERATED_BACKEND_FILES,
  backendSources: backendSources,
};
