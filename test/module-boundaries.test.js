/**
 * module-boundaries.test.js — 前端模組邊界合約。
 *
 * 重構把前端拆成 32 個 script 模組；prototype 方法掛在單一全域命名空間，
 * 若兩個檔案定義了同名方法，後載入者會「靜默覆蓋」前者——本測試把這類事故擋在 npm test。
 * 另鎖住新模組邊界（script-round / script-removal / script-input）的職責歸屬。
 */
var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var SCRIPT_FILES = fs.readdirSync(ROOT)
  .filter(function(f) { return /^script-.*\.html$/.test(f); })
  .map(function(f) { return f.replace(/\.html$/, ''); });
var ALL_MODULES = SCRIPT_FILES.concat(['vendor-compromise']);

function scriptSrc(moduleName) {
  return fs.readFileSync(path.join(ROOT, moduleName + '.html'), 'utf8')
    .replace(/^<script>/m, '').replace(/<\/script>\s*$/m, '');
}

function inventory(src) {
  var proto = [];
  var re1 = /FlashcardApp\.prototype\.([A-Za-z_$][\w$]*) = function/g;
  var m;
  while ((m = re1.exec(src)) !== null) proto.push(m[1]);
  var funcs = [];
  var re2 = /^ {0,2}function ([A-Za-z_$][\w$]*)\(/gm;
  while ((m = re2.exec(src)) !== null) funcs.push(m[1]);
  return { proto: proto, funcs: funcs };
}

describe('模組邊界：全域命名空間不得有靜默覆蓋', function() {
  test('每個 FlashcardApp.prototype 方法只定義一次（跨所有 script 模組）', function() {
    var seen = {};
    var dup = [];
    SCRIPT_FILES.forEach(function(f) {
      inventory(scriptSrc(f)).proto.forEach(function(name) {
        if (seen[name]) dup.push(name + ' @ ' + seen[name] + ' 與 ' + f);
        else seen[name] = f;
      });
    });
    expect(dup).toEqual([]);
  });

  test('每個頂層 function 只定義一次（跨所有 script 模組 + vendor）', function() {
    var seen = {};
    var dup = [];
    ALL_MODULES.forEach(function(f) {
      inventory(scriptSrc(f)).funcs.forEach(function(name) {
        if (seen[name]) dup.push(name + ' @ ' + seen[name] + ' 與 ' + f);
        else seen[name] = f;
      });
    });
    expect(dup).toEqual([]);
  });

  test('script 模組數量與 index.html include 一致（防止有模組沒被載入）', function() {
    var indexSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    var includes = [...indexSrc.matchAll(/include\('([^']+)'\)/g)].map(function(m) { return m[1]; })
      .filter(function(n) { return n.startsWith('script-'); });
    expect(SCRIPT_FILES.sort()).toEqual(includes.sort());
  });
});

describe('新模組邊界職責（round-2 拆分合約）', function() {
  function defines(file, name) {
    return new RegExp('FlashcardApp\\.prototype\\.' + name + ' = function').test(scriptSrc(file));
  }

  test('script-round：回合生命週期與卡片顯示', function() {
    ['startNewRound', 'displayCurrentWord', '_displayCarouselWord', 'updateProgress'].forEach(function(n) {
      expect(defines('script-round', n)).toBe(true);
    });
    ['setupEventListeners', 'confirmRemoval', 'togglePause'].forEach(function(n) {
      expect(defines('script-round', n)).toBe(false);
    });
  });

  test('script-removal：點擊／移除／復原／非常熟', function() {
    ['handleFlashcardClick', 'confirmRemoval', 'cancelRemoval', 'undoLastConfirmedRemoval',
      'handleMarkVeryFamiliar', 'isRemovalUndoEligible'].forEach(function(n) {
      expect(defines('script-removal', n)).toBe(true);
    });
    ['displayCurrentWord', 'pauseTimer', 'showNotification', 'nextWord'].forEach(function(n) {
      expect(defines('script-removal', n)).toBe(false);
    });
  });

  test('script-input：鍵盤／滑動／全螢幕', function() {
    ['setupKeyboardListeners', 'setupSwipeListeners', 'enterFullscreen', 'exitFullscreen'].forEach(function(n) {
      expect(defines('script-input', n)).toBe(true);
    });
    ['setupMenuListeners', 'customConfirm', 'setupModalListeners'].forEach(function(n) {
      expect(defines('script-input', n)).toBe(false);
    });
  });
});
