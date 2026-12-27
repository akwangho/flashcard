/**
 * backend-duplicates.test.js — duplicate-handling.gs 純邏輯函式的行為測試。
 *
 * 此前這些後端函式只有語法檢查（backend-syntax）與前端 spy，沒有任何 Node 端行為測試；
 * 本檔補上，並對 mergeDuplicateMetadata 與前端 mergeDuplicateWordMetadata 做一致性比對，
 * 防止兩邊合併語意漂移（歷史上前端先修的 'constructor' 標籤碰撞、imageFormula 遺失，
 * 後端都晚了一步——一致性測試讓這類漂移當次就被擋下）。
 */
var backendSources = require('./backend-sources.js').backendSources;
var setup = require('./setup.js');

var backend;

beforeAll(function() {
  backend = new Function(
    backendSources() +
    '\nreturn { detectDuplicateWords: detectDuplicateWords, mergeDuplicateMetadata: mergeDuplicateMetadata,' +
    ' autoHandleSkippedDuplicatesInMemory: autoHandleSkippedDuplicatesInMemory };'
  )();
});

function word(id, english, chinese, sheetName, extra) {
  return Object.assign({
    id: id, english: english, chinese: chinese, sheetName: sheetName || 'Vocabulary',
    difficultyLevel: 0, image: '', imageFormula: '', mustSpell: 0, tags: []
  }, extra || {});
}

describe('backend detectDuplicateWords', function() {
  test('groups same english, flags same vs different definitions', function() {
    var words = [
      word(1, 'apple', '蘋果'),
      word(2, 'apple', '蘋果'),
      word(3, 'bank', '銀行'),
      word(4, 'bank', '河岸'),
      word(5, 'unique', '唯一')
    ];
    var dups = backend.detectDuplicateWords(words);
    expect(dups).toHaveLength(2);
    expect(dups[0]).toMatchObject({ english: 'apple', isSameDefinition: true });
    expect(dups[1]).toMatchObject({ english: 'bank', isSameDefinition: false });
    expect(dups[1].words).toHaveLength(2);
  });

  test('trims whitespace but keeps case sensitivity (mirrors key = english.trim())', function() {
    var dups = backend.detectDuplicateWords([word(1, ' Apple ', '蘋果'), word(2, 'apple', '蘋果')]);
    // 'Apple' 與 'apple' 是不同 key：現行語意為區分大小寫，此測試鎖住該行為
    expect(dups).toHaveLength(0);
  });

  test('skips 聽力 worksheets (audio rows keep their own source row)', function() {
    var dups = backend.detectDuplicateWords([
      word(1, 'First sentence.', '第一句', '聽力1'),
      word(2, 'First sentence.', '第一句', '聽力2'),
      word(3, 'First sentence.', '第一句', 'Vocabulary')
    ]);
    expect(dups).toHaveLength(0);
  });
});

describe('backend mergeDuplicateMetadata', function() {
  test('max difficulty, first non-empty image/formula, mustSpell precedence, tag union', function() {
    var merged = backend.mergeDuplicateMetadata([
      word(1, 'a', '甲', null, { difficultyLevel: 3, image: 'a.png', imageFormula: '=F1', mustSpell: 0.5, tags: ['動物', '常用'] }),
      word(2, 'a', '甲', null, { difficultyLevel: 7, image: 'b.png', mustSpell: 1, tags: ['常用', '考試'] }),
      word(3, 'a', '甲', null, { difficultyLevel: -5, mustSpell: -1, tags: [] })
    ]);
    expect(merged).toEqual({
      difficultyLevel: 7, image: 'a.png', imageFormula: '=F1', mustSpell: 1, tags: ['動物', '常用', '考試']
    });
  });

  test('keeps constructor-named tags (prototype collision regression, synced from frontend)', function() {
    var merged = backend.mergeDuplicateMetadata([
      word(1, 'a', '甲', null, { tags: ['constructor'] }),
      word(2, 'a', '甲', null, { tags: ['constructor', 'valueOf'] })
    ]);
    expect(merged.tags).toEqual(['constructor', 'valueOf']);
  });

  test('preserves imageFormula through auto-merge (F-column data loss regression)', function() {
    var all = [
      word(1, 'dupe', '定義', null, { imageFormula: '=IMAGE("https://x/1.png")' }),
      word(2, 'dupe', '定義', null, { difficultyLevel: 4, tags: ['新標籤'] })
    ];
    var dups = backend.detectDuplicateWords(all);
    var result = backend.autoHandleSkippedDuplicatesInMemory(all, dups);
    expect(result.success).toBe(true);
    var kept = result.processedWords.find(function(w) { return w.id === 1; });
    expect(kept.imageFormula).toBe('=IMAGE("https://x/1.png")');
    expect(kept.difficultyLevel).toBe(4);
    expect(kept.tags).toEqual(['新標籤']);
    expect(result.processedWords).toHaveLength(1);
  });
});

describe('backend autoHandleSkippedDuplicatesInMemory', function() {
  test('same definition → keep_first, removes later rows and merges metadata', function() {
    var all = [
      word(1, 'dupe', '同義', null, { difficultyLevel: 2 }),
      word(2, 'dupe', '同義', null, { difficultyLevel: 6, image: 'b.png' }),
      word(3, 'solo', '唯一')
    ];
    var dups = backend.detectDuplicateWords(all);
    var result = backend.autoHandleSkippedDuplicatesInMemory(all, dups);
    expect(result.success).toBe(true);
    expect(result.removedCount).toBe(1);
    expect(result.results[0]).toMatchObject({ english: 'dupe', action: 'keep_first', success: true, removedCount: 1 });
    expect(result.processedWords.map(function(w) { return w.id; })).toEqual([1, 3]);
    var kept = result.processedWords[0];
    expect(kept.difficultyLevel).toBe(6);
    expect(kept.image).toBe('b.png');
    expect(kept.chinese).toBe('同義'); // 相同定義不會改寫中文
  });

  test('different definition → merge_to_first with numbered definitions', function() {
    var all = [
      word(1, 'bank', '銀行'),
      word(2, 'bank', '河岸')
    ];
    var dups = backend.detectDuplicateWords(all);
    var result = backend.autoHandleSkippedDuplicatesInMemory(all, dups);
    expect(result.results[0]).toMatchObject({ action: 'merge_to_first', targetSheet: 'Vocabulary' });
    expect(result.results[0].mergedDefinition).toBe('1. 銀行\n2. 河岸');
    expect(result.processedWords).toHaveLength(1);
    expect(result.processedWords[0].chinese).toBe('1. 銀行\n2. 河岸');
    expect(result.processedWords[0].id).toBe(1);
  });
});

describe('frontend ↔ backend merge consistency', function() {
  test('backend mergeDuplicateMetadata matches FlashcardApp.mergeDuplicateWordMetadata', function() {
    var app = setup.createApp(); // jsdom 環境載入前端模組（script-word-load.html 的前端實作）
    var cases = [
      [word(1, 'a', '甲', null, { difficultyLevel: 3, image: 'a.png', imageFormula: '=F1', mustSpell: 0.5, tags: ['動物'] }),
       word(2, 'a', '甲', null, { difficultyLevel: 7, mustSpell: 1, tags: ['動物', '考試'] })],
      [word(1, 'b', '乙', null, { mustSpell: -1 }),
       word(2, 'b', '乙', null, { mustSpell: 0.5 })],
      [word(1, 'c', '丙', null, { tags: ['constructor'] })],
      [word(1, 'd', '丁', null)],
      [word(1, 'e', '戊', null, { difficultyLevel: '', mustSpell: '' })]
    ];
    var keys = ['difficultyLevel', 'image', 'imageFormula', 'mustSpell', 'tags'];
    cases.forEach(function(group, i) {
      var fe = app.mergeDuplicateWordMetadata(group.map(function(w) { return Object.assign({}, w); }));
      var be = backend.mergeDuplicateMetadata(group.map(function(w) { return Object.assign({}, w); }));
      keys.forEach(function(k) {
        expect(be[k]).toEqual(fe[k]);
      });
    });
  });
});
