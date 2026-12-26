/**
 * backend-sources.js — 在 Node 內執行後端函式時，取得與線上一致的原始碼組合。
 *
 * 後端自 refactor 起拆分為多個 .gs 檔（GAS 上是單一全域命名空間，載入順序不影響行為），
 * 測試若直接 new Function(code.gs) 會漏掉拆出去的函式；一律改用這個 helper。
 *
 * 不含產生檔 grammarFlashcards.gs / listeningFlashcards.gs / kkPhoneticDictionary.gs；
 * 需要它們的測試請自行讀入。
 */
var fs = require('fs');
var path = require('path');

var BACKEND_FILES = ['code.gs', 'sheet-utils.gs', 'sheet-data.gs', 'duplicate-handling.gs', 'kk-phonetic-service.gs'];

function backendSources() {
  return BACKEND_FILES
    .map(function(f) { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); })
    .join('\n');
}

module.exports = { BACKEND_FILES: BACKEND_FILES, backendSources: backendSources };
