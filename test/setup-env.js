/**
 * Jest setupFilesAfterEnv: runs once per test file, after the
 * test framework is installed but before any tests execute.
 * Replaces the manual bootstrapApp() call in each test file's beforeAll.
 */
var trackedTimers = [];

/**
 * 記錄測試期間建立的真實計時器，並在每個測試結束後清除。
 * 沒有這層隔離時，前一個測試遺留的 callback 會在下一個測試中觸發，
 * 寫入已換成新 app 的共用變數，造成與執行速度有關的偶發失敗。
 * （jest.useFakeTimers() 會暫時蓋過這些包裝，useRealTimers() 後復原。）
 */
function trackTimers(setName, clearName) {
  var originalSet = global[setName];
  var originalClear = global[clearName];
  global[setName] = function() {
    var id = originalSet.apply(global, arguments);
    trackedTimers.push(function() { originalClear.call(global, id); });
    return id;
  };
}

trackTimers('setTimeout', 'clearTimeout');
trackTimers('setInterval', 'clearInterval');

afterEach(function() {
  trackedTimers.splice(0).forEach(function(clear) { clear(); });
});

require('./setup').bootstrapApp();
