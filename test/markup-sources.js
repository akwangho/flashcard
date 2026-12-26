/**
 * markup-sources.js — 組合 index.html 的 include() 成最終 DOM 字串。
 *
 * index.html 自 refactor 起是純 shell（DOM 區塊在 markup-*.html）；
 * 測試要檢查「最終 DOM 內容／順序」時一律用這個 helper，
 * 與 GAS `include()` 的展開行為一致（遞迴展開，目前僅一層）。
 */
var fs = require('fs');
var path = require('path');

var ROOT = path.join(__dirname, '..');

function combinedMarkup() {
  var src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  var prev = null;
  while (prev !== src) {
    prev = src;
    src = src.replace(/<\?!= include\('([^']+)'\); \?>/g, function(_, name) {
      var file = path.join(ROOT, name + '.html');
      if (!fs.existsSync(file)) throw new Error('index.html include 的檔案不存在: ' + name + '.html');
      return fs.readFileSync(file, 'utf8');
    });
  }
  return src;
}

module.exports = { combinedMarkup: combinedMarkup };
