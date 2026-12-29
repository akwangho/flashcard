/**
 * module-boundaries.test.js — 前端/後端模組邊界合約（以真正 JS parser 盤點）。
 *
 * 前端 prototype 方法與頂層宣告掛在單一全域命名空間：若兩個檔案定義同名符號，
 * 後載入者會「靜默覆蓋」前者——本測試把這類事故擋在 npm test。
 * 同時鎖住大型模組拆分後（voice / events / kk / grammar）的職責歸屬。
 */
var fs = require('fs');
var path = require('path');
var analyzeModule = require('../scripts/lib/module-analysis.js').analyzeModule;
var backendSourcesMod = require('./backend-sources.js');

var ROOT = path.resolve(__dirname, '..');
var SCRIPT_FILES = fs.readdirSync(ROOT)
  .filter(function(f) { return /^script-.*\.html$/.test(f); })
  .map(function(f) { return f.replace(/\.html$/, ''); });

function scriptSrc(moduleName) {
  return fs.readFileSync(path.join(ROOT, moduleName + '.html'), 'utf8')
    .replace(/^<!--.*?-->\s*$/m, '')
    .replace(/^<script>\s*$/m, '')
    .replace(/<\/script>\s*$/m, '');
}

function duplicatesAcrossTags(entries) {
  var seen = {};
  var dup = [];
  entries.forEach(function(entry) {
    if (seen[entry.name]) dup.push(entry.name + ' @ ' + seen[entry.name] + ' 與 ' + entry.file);
    else seen[entry.name] = entry.file;
  });
  return dup;
}

describe('模組邊界：全域命名空間不得有靜默覆蓋（AST 盤點）', function() {
  test('frontend / backend 模組都能被 parser 解析', function() {
    SCRIPT_FILES.forEach(function(f) {
      expect(function() { analyzeModule(scriptSrc(f)); }).not.toThrow();
    });
    backendSourcesMod.BACKEND_FILES.forEach(function(f) {
      expect(function() { analyzeModule(fs.readFileSync(path.join(ROOT, f), 'utf8')); }).not.toThrow();
    });
  });

  test('每個 FlashcardApp.prototype 方法只定義一次（跨所有 script 模組）', function() {
    var entries = [];
    SCRIPT_FILES.forEach(function(f) {
      analyzeModule(scriptSrc(f)).prototypeMethods.forEach(function(name) {
        entries.push({ name: name, file: f });
      });
    });
    expect(duplicatesAcrossTags(entries)).toEqual([]);
  });

  test('每個頂層 function / var / static 只定義一次（script 模組 + vendor）', function() {
    var allModules = SCRIPT_FILES.concat(['vendor-compromise']);
    var funcs = [], vars = [], statics = [];
    allModules.forEach(function(f) {
      var inv = analyzeModule(scriptSrc(f));
      inv.topLevelFunctions.forEach(function(n) { funcs.push({ name: n, file: f }); });
      inv.topLevelVariables.forEach(function(n) { vars.push({ name: n, file: f }); });
      inv.staticAssignments.forEach(function(n) { statics.push({ name: n, file: f }); });
    });
    expect(duplicatesAcrossTags(funcs)).toEqual([]);
    expect(duplicatesAcrossTags(vars)).toEqual([]);
    expect(duplicatesAcrossTags(statics)).toEqual([]);
  });

  test('後端手寫 .gs 的頂層 function / var 不重複（暫存變數不可漏到 global）', function() {
    var funcs = [], vars = [];
    backendSourcesMod.BACKEND_FILES.forEach(function(f) {
      var inv = analyzeModule(fs.readFileSync(path.join(ROOT, f), 'utf8'));
      inv.topLevelFunctions.forEach(function(n) { funcs.push({ name: n, file: f }); });
      inv.topLevelVariables.forEach(function(n) { vars.push({ name: n, file: f }); });
    });
    expect(duplicatesAcrossTags(funcs)).toEqual([]);
    expect(duplicatesAcrossTags(vars)).toEqual([]);
  });

  test('script 模組數量與 index.html include 一致（防止有模組沒被載入）', function() {
    var indexSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    var includes = [...indexSrc.matchAll(/include\('([^']+)'\)/g)].map(function(m) { return m[1]; })
      .filter(function(n) { return n.startsWith('script-'); });
    expect(SCRIPT_FILES.sort()).toEqual(includes.sort());
  });
});

describe('模組邊界職責（大型模組拆分合約）', function() {
  function defines(file, name) {
    return analyzeModule(scriptSrc(file)).prototypeMethods.indexOf(name) !== -1;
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

  test('script-voice / script-voice-settings：播放引擎 vs 設定 modal UI', function() {
    ['speakWord', 'speakEnglishWord', 'waitForSpeechThenExecute', 'toggleVoice'].forEach(function(n) {
      expect(defines('script-voice', n)).toBe(true);
      expect(defines('script-voice-settings', n)).toBe(false);
    });
    ['openVoiceSettings', 'previewVoice', 'saveVoiceSettingsAndClose', 'populateVoiceSelect'].forEach(function(n) {
      expect(defines('script-voice-settings', n)).toBe(true);
      expect(defines('script-voice', n)).toBe(false);
    });
  });

  test('script-events / script-modal-events：核心事件 vs 各 modal 監聽器', function() {
    ['setupEventListeners', 'setupMenuListeners', 'customConfirm'].forEach(function(n) {
      expect(defines('script-events', n)).toBe(true);
      expect(defines('script-modal-events', n)).toBe(false);
    });
    ['setupModalListeners', '_setupSettingsModalListeners', '_setupSrsModalListeners'].forEach(function(n) {
      expect(defines('script-modal-events', n)).toBe(true);
      expect(defines('script-events', n)).toBe(false);
    });
  });

  test('script-kk-phonetic / script-kk-phonetic-edit：查詢顯示 vs 編輯 modal UI', function() {
    ['fetchKKPhonetic', 'updateKKPhoneticDisplay', 'precacheUpcomingKKPhonetics'].forEach(function(n) {
      expect(defines('script-kk-phonetic', n)).toBe(true);
      expect(defines('script-kk-phonetic-edit', n)).toBe(false);
    });
    ['_renderEditKKPhonetic', 'refetchKKPhoneticForEdit', 'selectKKPhoneticForEdit'].forEach(function(n) {
      expect(defines('script-kk-phonetic-edit', n)).toBe(true);
      expect(defines('script-kk-phonetic', n)).toBe(false);
    });
  });

  test('script-grammar-data 只放字彙資料，script-grammar 只放標注邏輯', function() {
    expect(analyzeModule(scriptSrc('script-grammar-data')).prototypeMethods).toEqual([]);
    expect(analyzeModule(scriptSrc('script-grammar')).topLevelVariables).toEqual([]);
    expect(analyzeModule(scriptSrc('script-grammar-data')).topLevelVariables)
      .toEqual(expect.arrayContaining(['GRAMMAR_COMMON_VERBS', 'GRAMMAR_BE_WORDS']));
  });
});
