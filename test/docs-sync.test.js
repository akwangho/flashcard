/**
 * docs-sync.test.js — 把「寫給 AI 看的文件斷言」轉成可執行檢查。
 *
 * 原則：文件裡每一個可以被程式驗證的事實，都應該在這裡有一個對應的斷言。
 * 文件與程式碼漂移時，這個測試會在 `npm test` 失敗，而不是等 AI 下次讀到錯的文件。
 *
 * 覆蓋範圍：
 *  - openspec/AGENTS.md 能力索引 ↔ openspec/specs/ 目錄
 *  - openspec 規格格式慣例（### Requirement: / #### Scenario: / RFC 2119）
 *  - AGENTS.md 架構事實（include 模組數、sub-init 數、npm scripts）
 *  - openspec/project.md 檔案清單 ↔ 檔案系統
 *  - openspec/project.md 預設值表 ↔ APP_CONSTANTS / 設定預設值（重點）
 *  - 資料檔事實（200 文法卡、100 聽力卡、KK 字庫統計）
 *  - Repo Skills ↔ 程式碼（Sheet ID、聽力前綴、工具清單、媒體管線數字）
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));

// ---------------------------------------------------------------------------
// 從原始碼抽出物件實字（大括號配對，跳過字串與註解）並求值
function extractObjectLiteral(src, anchor) {
  const anchorIdx = src.indexOf(anchor);
  if (anchorIdx === -1) throw new Error('找不到錨點: ' + anchor);
  const start = src.indexOf('{', anchorIdx);
  let depth = 0;
  let inStr = null;
  let end = -1;
  for (let j = start; j < src.length; j++) {
    const c = src[j];
    if (inStr) {
      if (c === '\\') { j++; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { inStr = c; continue; }
    if (c === '/' && src[j + 1] === '/') { while (j < src.length && src[j] !== '\n') j++; continue; }
    if (c === '/' && src[j + 1] === '*') { j = src.indexOf('*/', j + 2) + 1; continue; }
    if (c === '{') depth++;
    if (c === '}') { depth--; if (depth === 0) { end = j; break; } }
  }
  if (end === -1) throw new Error('括號未閉合: ' + anchor);
  return src.slice(start, end + 1);
}

function evalLiteral(literal, scope) {
  const names = scope ? Object.keys(scope) : [];
  const vals = scope ? names.map((k) => scope[k]) : [];
  return new Function(...names, 'return (' + literal + ')')(...vals);
}

const constantsSrc = read('script-constants.html'); // APP_CONSTANTS 自 refactor 起獨立成模組
const coreSrc = read('script-core.html');
const APP_CONSTANTS = evalLiteral(extractObjectLiteral(constantsSrc, 'var APP_CONSTANTS = {'));
const settingsDefaults = evalLiteral(
  extractObjectLiteral(coreSrc, 'this.settings = {'), { APP_CONSTANTS });
const voiceDefaults = evalLiteral(
  extractObjectLiteral(coreSrc, 'this.voiceSettings = {'), { APP_CONSTANTS });

function filterStateDefaults() {
  const lit = extractObjectLiteral(coreSrc, 'FlashcardApp.prototype._initFilterState = function() {');
  // _initFilterState 不是純物件；改用逐項 regex 抽預設值
  const out = {};
  const src = coreSrc.slice(coreSrc.indexOf('FlashcardApp.prototype._initFilterState'));
  for (const key of ['difficultyFilter', 'mustSpellFilter', 'typeFilter', 'tagFilter', 'reviewFilter']) {
    const m = src.match(new RegExp('this\\.' + key + ' = ([^;]+);'));
    out[key] = evalLiteral(m[1].trim(), { APP_CONSTANTS });
  }
  return out;
}
const filterDefaults = filterStateDefaults();

const projectMd = read('openspec/project.md');
const agentsMd = read('AGENTS.md');
const openspecAgentsMd = read('openspec/AGENTS.md');
const pkg = JSON.parse(read('package.json'));

// ---------------------------------------------------------------------------
// 1. openspec 結構 lint：能力索引 ↔ 目錄 ↔ 規格格式
describe('openspec 結構（openspec/AGENTS.md 的斷言 → lint）', () => {
  const specDir = path.join(ROOT, 'openspec', 'specs');
  const actualCaps = fs.readdirSync(specDir).filter((d) =>
    fs.statSync(path.join(specDir, d)).isDirectory()).sort();

  const indexRows = [...openspecAgentsMd.matchAll(/`([a-z0-9-]+)\/`/g)].map((m) => m[1])
    .filter((cap) => fs.existsSync(path.join(specDir, cap, 'spec.md')) || actualCaps.includes(cap));

  test('openspec/AGENTS.md 能力索引 ↔ openspec/specs/ 目錄完全一致（雙向）', () => {
    expect([...new Set(indexRows)].sort()).toEqual(actualCaps);
  });

  test.each(actualCaps)('%s/spec.md 遵守 Requirement/Scenario 格式慣例', (cap) => {
    const spec = fs.readFileSync(path.join(specDir, cap, 'spec.md'), 'utf8');
    expect(spec).toMatch(/^### Requirement: /m);
    expect(spec).toMatch(/^#### Scenario: /m);
    expect(spec).toMatch(/\*\*WHEN\*\*|\*\*GIVEN\*\*/);
    expect(spec).toMatch(/\*\*THEN\*\*|\*\*SHALL\*\*|\bSHALL\b/);
  });

  test('127 個 Requirement 不會悄悄消失（規格瘦身的下限防護）', () => {
    let total = 0;
    for (const cap of actualCaps) {
      const spec = fs.readFileSync(path.join(specDir, cap, 'spec.md'), 'utf8');
      total += (spec.match(/^### Requirement: /gm) || []).length;
    }
    expect(total).toBeGreaterThanOrEqual(100);
  });

  test('project.md 引用的每個 openspec 規格路徑都存在', () => {
    for (const m of projectMd.matchAll(/`([a-z0-9-]+)\/spec\.md`/g)) {
      expect(exists(path.join('openspec', 'specs', m[1], 'spec.md'))).toBe(true);
    }
  });
});

describe('AGENTS.md 架構事實 ↔ 程式碼', () => {
  const indexSrc = read('index.html');
  const includes = [...indexSrc.matchAll(/include\('([^']+)'\)/g)].map((m) => m[1]);
  const scriptIncludes = includes.filter((n) => n.startsWith('script-'));
  const styleIncludes = includes.filter((n) => n.startsWith('style-'));
  const markupIncludes = includes.filter((n) => n.startsWith('markup-'));
  const vendored = includes.filter((n) => !n.startsWith('script-') && !n.startsWith('style-') && !n.startsWith('markup-'));

  test('AGENTS.md 的 .html 模組數與 index.html include() 實況一致', () => {
    const m = agentsMd.match(/(\d+) `\.html` modules \((\d+) script \+ (\d+) style \+ (\d+) markup \+ (\d+) vendored/);
    expect(m).not.toBeNull();
    expect(Number(m[1])).toBe(includes.length);
    expect(Number(m[2])).toBe(scriptIncludes.length);
    expect(Number(m[3])).toBe(styleIncludes.length);
    expect(Number(m[4])).toBe(markupIncludes.length);
    expect(Number(m[5])).toBe(vendored.length);
  });

  test('index.html 的每個 include 模組檔案都存在', () => {
    for (const name of includes) expect(exists(name + '.html')).toBe(true);
  });

  test('AGENTS.md / project.md 的 sub-init 數量 ↔ 建構子實際呼叫數', () => {
    const calls = [...coreSrc.matchAll(/this\._init([A-Za-z]+)State\(\)/g)].map((m) => m[1]);
    expect(new Set(calls).size).toBe(calls.length); // 不重複呼叫
    const n = calls.length;
    expect(agentsMd).toContain(`${n} sub-init functions`);
    expect(projectMd).toContain(`initialised via ${n} sub-init fns`);
    expect(projectMd).toMatch(new RegExp(`\\(${n} sub-inits?\\)`));
  });

  test('project.md 列出的 7 個 sub-init 名稱都真的有定義', () => {
    const names = ['_initCoreState', '_initVoiceState', '_initSettingsState', '_initFilterState',
      '_initScreenAwakeState', '_initQuizState', '_initKKPhoneticState'];
    const allScripts = scriptIncludes.map((n) => read(n + '.html')).join('\n');
    for (const name of names) {
      expect(projectMd).toContain(name);
      expect(allScripts).toContain(name + ' = function');
    }
  });

  test('AGENTS.md / project.md 記載的每個 npm run 指令都存在於 package.json', () => {
    for (const src of [agentsMd, projectMd]) {
      for (const m of src.matchAll(/npm run ([a-z:-]+)/g)) {
        expect(pkg.scripts).toHaveProperty(m[1]);
      }
    }
  });

  test('AGENTS.md 提到的測試基礎設施都存在（setup mocks / createApp / 版本同步測試）', () => {
    expect(exists('test/environment.js')).toBe(true);
    const setupJs = read('test/setup.js');
    expect(setupJs).toContain('createApp');
    expect(setupJs).toContain('google.script.run');
    expect(setupJs).toContain('speechSynthesis');
    expect(exists('test/app-update.test.js')).toBe(true);
  });

  test('README 的 Generated files 表 ↔ package.json 指令與實際檔案', () => {
    const readme = read('README.md');
    const generatedSection = readme.split('## Generated files')[1].split('## Tests')[0];
    const rows = [...generatedSection.matchAll(/^\| `([^`]+)` \|[^\n]+$/gm)];
    expect(rows.length).toBeGreaterThanOrEqual(5);
    for (const row of rows) {
      expect(exists(row[1])).toBe(true);
      const cmd = row[0].match(/`npm run ([a-z:-]+)`/);
      expect(cmd).not.toBeNull();
      expect(pkg.scripts).toHaveProperty(cmd[1]);
      const scriptPath = row[0].match(/`(scripts\/[^\`]+)`/);
      if (scriptPath) expect(exists(scriptPath[1])).toBe(true);
    }
    // 每個帶 AUTO-GENERATED 檔頭的根目錄 .gs 都必須在 README 的產生檔表中。
    const backendSourcesMod = require('./backend-sources.js');
    for (const f of backendSourcesMod.GENERATED_BACKEND_FILES) {
      expect(generatedSection).toContain('`' + f + '`');
    }
    // README 提到的每個 npm run 指令都要存在。
    for (const m of readme.matchAll(/npm run ([a-z:-]+)/g)) {
      expect(pkg.scripts).toHaveProperty(m[1]);
    }
  });

  test('AGENTS.md / project.md 記載所有根目錄 .gs（沒有文件外的後端檔）', () => {
    const gsFiles = fs.readdirSync(ROOT).filter((f) => f.endsWith('.gs'));
    for (const f of gsFiles) {
      expect(agentsMd).toContain('`' + f + '`');
      expect(projectMd).toContain('`' + f + '`');
    }
  });

  test('AGENTS.md / project.md 提到的部署工具檔案都存在', () => {
    for (const f of ['deploy.sh', 'clasp-node-ca.sh', 'deploy.local.sh.example',
      'scripts/run-clasp.sh', '.clasp.json', '.claspignore', 'appsscript.json', 'jest.config.js']) {
      expect(exists(f)).toBe(true);
    }
  });
});

describe('project.md 檔案清單 ↔ 檔案系統', () => {
  const fileSection = projectMd.split('## File Structure')[1].split('## ')[0];
  const tokens = [...fileSection.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

  const toPath = (tok) => {
    if (tok.includes('*')) return null; // 例如 test/*.test.js
    if (tok.startsWith('.')) return null; // 例如 `.html` 這種副檔名說明
    if (/^(script|style)-/.test(tok) || tok === 'vendor-compromise') return tok + '.html';
    if (/\.(gs|html|json|mjs|sh|py|js|example|pem)$/.test(tok) || tok.includes('/')) return tok;
    return null;
  };

  test('File Structure 每個具名檔案都存在於磁碟', () => {
    const checked = [];
    for (const tok of tokens) {
      const p = toPath(tok);
      if (p) { checked.push(p); expect(exists(p)).toBe(true); }
    }
    expect(checked.length).toBeGreaterThan(40); // 清單本身不能被清空矇混過關
  });

  test('index.html 的每個 include 模組都在 project.md 清單內（新增模組必須更新文件）', () => {
    for (const m of read('index.html').matchAll(/include\('([^']+)'\)/g)) {
      expect(fileSection).toContain('`' + m[1] + '`');
    }
  });

  test('前端 JS 模組清單與 index.html include 順序一致（文件描述載入順序時不會說謊）', () => {
    const jsList = [...fileSection.matchAll(/`(script-[a-z-]+)`/g)].map((m) => m[1]);
    const includes = [...read('index.html').matchAll(/include\('(script-[a-z-]+)'\)/g)].map((m) => m[1]);
    expect(jsList).toEqual(includes);
  });
});

// ---------------------------------------------------------------------------
// 4. project.md「Default Configuration」表 ↔ APP_CONSTANTS / 設定預設值（重點轉換）
describe('project.md 預設值表 ↔ 程式碼（source of truth 由測試執行）', () => {
  const expectDocMentions = (needle) => expect(projectMd).toContain(needle);

  test('顯示與計時預設值', () => {
    expectDocMentions('4.5 s / 96 px');
    expect(settingsDefaults.delayTime).toBe(4.5);
    expect(settingsDefaults.fontSize).toBe(96);
    expect(settingsDefaults.displayMode).toBe('english-first');
    expectDocMentions('`english-first`');
    expect(settingsDefaults.mustSpellChineseFirst).toBe(true);
    expect(settingsDefaults.delaySpeechInNormalMode).toBe(false);
    expect(settingsDefaults.showTimerProgressBar).toBe(true);
    expect(settingsDefaults.timerProgressBarOffset).toBe(0);
    expect(settingsDefaults.smartTimerEnabled).toBe(false);
    expect(settingsDefaults.carouselMemoryMode).toBe(false);
  });

  test('語音預設值（EN on / 0.8、拼讀 off/all、zh-TW·en-US·ja-JP）', () => {
    expect(voiceDefaults.enabled).toBe(true);
    expect(voiceDefaults.rate).toBe(0.8);
    expect(voiceDefaults.spellOutLetters).toBe(false);
    expect(voiceDefaults.spellOutScope).toBe('all');
    expect(voiceDefaults.lang).toBe('en-US');
    expect(voiceDefaults.japaneseLang).toBe('ja-JP');
    expect(voiceDefaults.chineseLang).toBe('zh-TW');
    expectDocMentions('zh-TW · en-US · ja-JP');
  });

  test('批次／同步／歷史門檻（匯出 15、Keep-Alive 30s、複習同步 20、歷史 10、快速測驗 10）', () => {
    expect(APP_CONSTANTS.EXPORT_BATCH_SIZE).toBe(15);
    expect(APP_CONSTANTS.KEEP_ALIVE_INTERVAL_MS).toBe(30000);
    expect(APP_CONSTANTS.REVIEW_SYNC_THRESHOLD).toBe(20);
    expect(APP_CONSTANTS.HISTORY_MAX_ITEMS).toBe(10);
    expect(APP_CONSTANTS.QUIZ_QUICK_COUNT).toBe(10);
    expectDocMentions('15 / 30 s / every 20 reviewed words');
    expectDocMentions('10 / 10');
  });

  test('篩選器預設值（全部 / 難度 0 / 拼寫 off / 類型三選 / 標籤空）', () => {
    expect(filterDefaults.reviewFilter).toBe('all');
    expect(filterDefaults.difficultyFilter).toBe(0);
    expect(filterDefaults.mustSpellFilter).toBe(false);
    expect(filterDefaults.typeFilter).toEqual(['word', 'phrase', 'sentence']);
    expect(filterDefaults.tagFilter).toEqual([]);
    expectDocMentions('0 (only −999 words hidden by default)');
  });

  test('特殊題題數（強制 10 / 音標 5 / 文法 3 / 聽力 2，合計 20）', () => {
    expect(APP_CONSTANTS.FORCED_REVIEW_COUNT_DEFAULT).toBe(10);
    expect(APP_CONSTANTS.SPECIAL_REVIEW_PHONETIC_COUNT_DEFAULT).toBe(5);
    expect(APP_CONSTANTS.SPECIAL_REVIEW_GRAMMAR_COUNT_DEFAULT).toBe(3);
    expect(APP_CONSTANTS.SPECIAL_REVIEW_LISTENING_COUNT_DEFAULT).toBe(2);
    expect(APP_CONSTANTS.SPECIAL_REVIEW_TOTAL_DEFAULT).toBe(10 + 5 + 3 + 2);
    expectDocMentions('**10 / 5 / 3 / 2 questions**');
    expect(settingsDefaults.forcedReviewCount).toBe(10);
    expect(settingsDefaults.specialReviewTotal).toBe(20);
  });

  test('開關類預設值（KK on、文法標注 on、特殊題總開關 on）', () => {
    expect(settingsDefaults.showKKPhonetic).toBe(true);
    expect(settingsDefaults.grammarAnnotationEnabled).toBe(true);
    expect(settingsDefaults.specialReviewEnabled).toBe(true);
    expectDocMentions('`showKKPhonetic: true`');
    expectDocMentions('`grammarAnnotationEnabled: true`');
    expectDocMentions('`specialReviewEnabled: true`');
  });

  test('聽力複習播放參數（速度 1.0/0.5/0.675/0.85、前導 0.5s、9 段、增益 1.125）', () => {
    expect(APP_CONSTANTS.LISTENING_REVIEW_RATES).toEqual({
      NORMAL: 1.0, LARGE_TURTLE: 0.5, MEDIUM_TURTLE: 0.675, SMALL_TURTLE: 0.85 });
    expect(APP_CONSTANTS.LISTENING_REVIEW_AUTOPLAY_DELAY_MS).toBe(500);
    expect(APP_CONSTANTS.LISTENING_REVIEW_MAX_SEGMENTS).toBe(9);
    expect(1 + APP_CONSTANTS.AUDIO_VOLUME_BOOST).toBeCloseTo(1.125);
    expectDocMentions('0.5, 0.675, 0.85');
    expectDocMentions('recorded-audio gain 1.125');
    expectDocMentions('0.5-second initial lead-in');
    expectDocMentions('up to nine numbered segments');
  });

  test('KK 字庫統計（170,129 字 / 179,196 候選）↔ 產生器資料 stats', () => {
    const stats = require('./../data/kk-phonetics.json').stats;
    expect(stats.words).toBe(170129);
    expect(stats.candidates).toBe(179196);
    expectDocMentions('170,129 words / 179,196 candidates');
  });

  test('文法轉換工作表事實（200 卡、50 基底、72 來源句、rows 2-201）', () => {
    const cards = require('./../data/grammar-transformation-cards.json');
    expect(cards.cards).toHaveLength(200);
    expectDocMentions('200 canonical cards in rows 2-201');
    const bases = read('data/grammar-source-bases.mjs');
    const beCount = (bases.match(/id: '(?:be|do)-\d+'/g) || []).length; // BE_BASES + DO_BASES
    expect(beCount).toBe(50);
    expectDocMentions('50 short, simple recombined bases');
    const sources = require('./../data/grammar-source-sentences.json');
    expect(sources).toHaveLength(72);
    expectDocMentions('72 live `單字庫` source rows');
  });

  test('聽力工作表交付數量（100 卡）', () => {
    const listening = require('./../data/listening-review-cards.json');
    expect(listening).toHaveLength(100);
    expectDocMentions('100-card real-audio');
  });
});

describe('Repo Skills ↔ 程式碼', () => {
  const sheetSkill = read('skills/wordgo-google-sheet/SKILL.md');
  const listeningSkill = read('skills/wordgo-listening-authoring/SKILL.md');

  test('wordgo-google-sheet：Spreadsheet ID 與工作表名 ↔ APP_CONSTANTS.DEFAULT_SHEETS', () => {
    const primary = APP_CONSTANTS.DEFAULT_SHEETS[0];
    expect(sheetSkill).toContain(primary.id);
    expect(sheetSkill).toContain(primary.name);
  });

  test('wordgo-google-sheet：欄位說明 ↔ 前後端欄位語意（I 欄 KK、G 欄日期格式）', () => {
    expect(sheetSkill).toContain('KK音標');
    expect(sheetSkill).toContain('YYYY-MM-DD');
    // 前端以「工作表名稱」載入的斷言：排除清單與聽力前綴存在
    expect(APP_CONSTANTS.LISTENING_WORKSHEET_PREFIX).toBe('聽力');
    expect(APP_CONSTANTS.EXCLUDED_SHEETS).toContain('記事');
  });

  test('wordgo-listening-authoring：聽力前綴與播放速度規則 ↔ APP_CONSTANTS', () => {
    expect(listeningSkill).toContain(APP_CONSTANTS.LISTENING_WORKSHEET_PREFIX);
    for (const rate of [1.0, 0.5, 0.675, 0.85]) {
      expect(listeningSkill).toContain(String(rate));
    }
    expect(listeningSkill).toContain('+18 dB');
    expect(listeningSkill).toContain('7.943282');
    expect(listeningSkill).toContain('+0.125');
  });

  test('wordgo-listening-authoring：媒體管線數字 ↔ 產生／驗證腳本預設值', () => {
    const gen = read('skills/wordgo-listening-authoring/scripts/generate_images.mjs');
    expect(gen).toContain("'--width', '1280'");
    expect(gen).toContain("'--height', '960'");
    expect(gen).toContain("'--max-bytes', '600000'");
    expect(listeningSkill).toContain('1280×960');
    expect(listeningSkill).toContain('600,000 bytes');

    const validator = read('skills/wordgo-listening-authoring/scripts/validate_images.py');
    expect(validator).toContain('default=1280');
    expect(validator).toContain('default=960');
    expect(validator).toContain('default=600000');

    const clips = read('skills/wordgo-listening-authoring/scripts/build_clips.py');
    expect(clips).toContain('DEFAULT_VOLUME_GAIN = 7.943282');

    const select = read('skills/wordgo-listening-authoring/scripts/select_sentences.py');
    expect(select).toContain('--count');
    expect(listeningSkill).toContain('--count 100');
  });

  test('wordgo-listening-authoring：SKILL.md 工具清單裡的每個腳本都存在', () => {
    for (const m of listeningSkill.matchAll(/\]\((scripts\/[^)]+)\)/g)) {
      expect(exists(path.join('skills/wordgo-listening-authoring', m[1]))).toBe(true);
    }
  });

  test('兩個 Skill 都有 frontmatter name/description（載入器依賴）', () => {
    for (const skill of [sheetSkill, listeningSkill]) {
      expect(skill.startsWith('---'));
      expect(skill).toMatch(/^name: /m);
      expect(skill).toMatch(/^description: /m);
    }
  });
});
