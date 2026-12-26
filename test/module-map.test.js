/**
 * module-map.test.js — docs/module-map.md 不得與程式碼漂移。
 *
 * docs/module-map.md 由 scripts/generate-module-map.js 從 index.html include 順序、
 * 各模組的 @module jsdoc、以及 .gs 檔頭自動產生。任何模組／方法／標頭變更後，
 * 執行 `npm run docs:map` 重新產生；否則本測試失敗。
 */
var fs = require('fs');
var path = require('path');
var gen = require('../scripts/generate-module-map.js');

var ROOT = path.resolve(__dirname, '..');
var MAP = path.join(ROOT, 'docs', 'module-map.md');

test('docs/module-map.md 與程式碼同步（漂移時執行 npm run docs:map）', function() {
  var expected = gen.buildModuleMapMarkdown(ROOT);
  var actual = fs.readFileSync(MAP, 'utf8');
  expect(actual).toBe(expected);
});

test('module map 涵蓋 index.html 的每個 include 模組與每個根目錄 .gs', function() {
  var map = fs.readFileSync(MAP, 'utf8');
  var includes = [...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/include\('([^']+)'\)/g)].map(function(m) { return m[1]; });
  for (var name of includes) expect(map).toContain('`' + name + '`');
  fs.readdirSync(ROOT).filter(function(f) { return f.endsWith('.gs'); }).forEach(function(f) {
    expect(map).toContain('`' + f + '`');
  });
});
