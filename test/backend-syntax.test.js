/**
 * backend-syntax.test.js — 每個根目錄 .gs 檔都必須能被 V8 解析。
 *
 * GAS 端語法錯誤原本只會在 push 之後的執行期才爆開（clasp push 不做語法檢查）；
 * 這裡在 npm test 就擋下。純語法解析（new Function），不執行任何 GAS API。
 */
var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var GS_FILES = fs.readdirSync(ROOT).filter(function(f) { return f.endsWith('.gs'); });

describe('backend .gs 語法檢查', function() {
  test('根目錄 .gs 檔案數量合理（防止誤放在子目錄或全數遺失）', function() {
    expect(GS_FILES.length).toBeGreaterThanOrEqual(8);
  });

  test.each(GS_FILES)('%s 語法可被 V8 解析', function(f) {
    var src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    expect(function() { new Function(src); }).not.toThrow();
  });

  test('code.gs 是後端進入點（doGet 與 include 必須存在）', function() {
    var src = fs.readFileSync(path.join(ROOT, 'code.gs'), 'utf8');
    expect(src).toMatch(/function doGet\s*\(/);
    expect(src).toMatch(/function include\s*\(/);
  });
});
