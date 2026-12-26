#!/usr/bin/env node
/**
 * generate-module-map.js — 產生 docs/module-map.md（每個模組的用途 + 函式盤點）。
 *
 * 用法：npm run docs:map（或 node scripts/generate-module-map.js）
 * 驗證：test/module-map.test.js 會重新產生並比對，漂移即測試失敗。
 *
 * 規則：
 *  - 前端模組清單與順序 = index.html 的 include()（style-* 也在清單內，標註為 CSS）。
 *  - script-*.html 必須有 `@module` jsdoc（@description/@provides），否則直接丟錯 —
 *    這強迫每個模組宣告自己的職責。
 *  - vendor 與 style 前綴模組用檔頭 `<!-- name: 說明 -->` 註解當描述。
 *  - 根目錄 .gs：優先解析 `@module` jsdoc，否則解析 AUTO-GENERATED 檔頭橫幅。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const collapse = (s) => s.replace(/\s+/g, ' ').trim();

/** 從原始碼抽出 `@module` jsdoc 的 @description / @provides 欄位。 */
function parseModuleJsdoc(src) {
  const start = src.indexOf('/**');
  if (start === -1) return null;
  const end = src.indexOf('*/', start);
  if (end === -1) return null;
  const block = src.slice(start, end);
  if (!block.includes('@module')) return null;
  const field = (name, nextNames) => {
    // 注意：block 不含結尾 '*/'，所以欄位結束錨點是下一個 @field 或字串結尾
    const re = new RegExp('\\*\\s*@' + name + '\\s*([\\s\\S]*?)(?=@(?:' + nextNames + ')\\b|$)');
    const m = block.match(re);
    if (!m) return '';
    return collapse(m[1].split('\n').map((l) => l.replace(/^\s*\*\s?/, '')).join(' '));
  };
  return {
    description: field('description', 'provides|dependencies'),
    provides: field('provides', 'dependencies|description'),
  };
}

/** 檔頭 `<!-- 檔名: 說明 -->` 描述（vendor/style 慣例）。 */
function parseHtmlCommentHeader(src) {
  const m = src.match(/^<!--\s*[^:>]+:\s*(.+?)\s*-->$/m);
  return m ? collapse(m[1]) : null;
}

function parseGsHeader(src) {
  const jsdoc = parseModuleJsdoc(src);
  if (jsdoc) return jsdoc;
  // AUTO-GENERATED 橫幅（// 或 /** */ 開頭，直到第一個 var/function）
  const firstDecl = src.search(/^(?:var|function|const)\s/m);
  if (firstDecl === -1) return null;
  const head = src.slice(0, firstDecl)
    .replace(/^\/\*\*|\*\/\s*$/g, '')
    .split('\n')
    .map((l) => l.replace(/^\s*(?:\/\/|\*)\s?/, '').trim())
    .filter(Boolean)
    .join(' ');
  return head ? { description: collapse(head), provides: '' } : null;
}

/** 頂層函式名（.gs / script-*.html 共用；縮排可為 0 或 2 格）。 */
function topLevelFunctions(src) {
  const names = [];
  const re = /^ {0,2}function ([A-Za-z_$][\w$]*)\(/gm;
  let m;
  while ((m = re.exec(src)) !== null) names.push(m[1]);
  return names;
}

function prototypeMethods(src) {
  const names = [];
  const re = /FlashcardApp\.prototype\.([A-Za-z_$][\w$]*) = function/g;
  let m;
  while ((m = re.exec(src)) !== null) names.push(m[1]);
  return names;
}

function topConstants(src) {
  const names = [];
  const re = /^(?:var|const) ([A-Z][A-Z0-9_]+) =/gm;
  let m;
  while ((m = re.exec(src)) !== null) names.push(m[1]);
  return names;
}

function stripScriptWrapper(src) {
  return src
    .replace(/^<!--.*?-->\s*$/m, '')
    .replace(/^\s*<script>\s*$/m, '')
    .replace(/^\s*<\/script>\s*$/m, '');
}

function buildModuleMapMarkdown(rootDir) {
  const read = (f) => fs.readFileSync(path.join(rootDir, f), 'utf8');
  const exists = (f) => fs.existsSync(path.join(rootDir, f));

  // ---- 前端：index.html include 順序 ----
  const includes = [...read('index.html').matchAll(/include\('([^']+)'\)/g)].map((m) => m[1]);
  if (includes.length === 0) throw new Error('index.html 沒有 include()，無法產生 module map');

  const frontendRows = includes.map((name) => {
    const file = name + '.html';
    if (!exists(file)) throw new Error('include 模組不存在: ' + file);
    const raw = read(file);
    if (name.startsWith('style-')) {
      const desc = parseHtmlCommentHeader(raw) || '（CSS 模組，缺少檔頭描述註解）';
      return { module: name, file, kind: 'CSS', purpose: desc, exports: '—' };
    }
    if (name.startsWith('markup-')) {
      const desc = parseHtmlCommentHeader(raw) || '（markup 模組，缺少檔頭描述註解）';
      const ids = [...raw.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
      return { module: name, file, kind: 'Markup', purpose: desc, exports: 'DOM ids ×' + ids.length };
    }
    if (name.startsWith('vendor-')) {
      const desc = parseHtmlCommentHeader(raw) || '（vendored library）';
      return { module: name, file, kind: 'vendored', purpose: desc + '（vendored，不列入函式盤點）', exports: '—' };
    }
    const src = stripScriptWrapper(raw);
    const meta = parseModuleJsdoc(raw);
    if (!meta) throw new Error('script 模組缺少 @module jsdoc: ' + file + '（請補上 @module/@description/@provides）');
    const methods = prototypeMethods(src);
    const funcs = topLevelFunctions(src);
    const parts = [];
    if (funcs.length) parts.push('function: ' + funcs.join(', '));
    if (methods.length) parts.push('prototype ×' + methods.length + ': ' + methods.join(', '));
    return {
      module: name,
      file,
      kind: 'JS',
      purpose: meta.description,
      exports: parts.join('；') || '（無頂層宣告，僅 IIFE 副作用）',
    };
  });

  // ---- 後端：根目錄所有 .gs（依檔名字母序）----
  const gsFiles = fs.readdirSync(rootDir).filter((f) => f.endsWith('.gs')).sort();
  const backendRows = gsFiles.map((file) => {
    const src = read(file);
    const meta = parseGsHeader(src);
    if (!meta) throw new Error('.gs 檔缺少 @module jsdoc 或 AUTO-GENERATED 橫幅: ' + file);
    const funcs = topLevelFunctions(src);
    const consts = topConstants(src);
    const parts = [];
    if (consts.length) parts.push('const: ' + consts.join(', '));
    if (funcs.length) parts.push('function ×' + funcs.length + ': ' + funcs.join(', '));
    return { file, purpose: meta.description, exports: parts.join('；') || '（無頂層 var/function）' };
  });

  // ---- 輸出 ----
  const esc = (s) => s.replace(/\|/g, '\\|');
  const md = [];
  md.push('# Module Map');
  md.push('');
  md.push('此文件由 `scripts/generate-module-map.js` 自程式碼產生（不要手編）。');
  md.push('模組、方法或 `@module` 標頭變更後執行 `npm run docs:map`；`test/module-map.test.js` 會比對漂移。');
  md.push('');
  md.push(`- 前端：${frontendRows.length} 個 include 模組（JS ${frontendRows.filter((r) => r.kind === 'JS').length} · CSS ${frontendRows.filter((r) => r.kind === 'CSS').length} · Markup ${frontendRows.filter((r) => r.kind === 'Markup').length} · vendored ${frontendRows.filter((r) => r.kind === 'vendored').length}），順序 = \`index.html\` include 順序`);
  md.push(`- 後端：${backendRows.length} 個根目錄 \`.gs\`（GAS 單一全域命名空間，檔案順序不影響行為）`);
  md.push('');
  md.push('## Frontend modules（依載入順序）');
  md.push('');
  md.push('| # | Module | Kind | Purpose | Exports |');
  md.push('|---|--------|------|---------|---------|');
  frontendRows.forEach((r, i) => {
    md.push(`| ${i + 1} | \`${r.module}\` | ${r.kind} | ${esc(r.purpose)} | ${esc(r.exports)} |`);
  });
  md.push('');
  md.push('## Backend (.gs)');
  md.push('');
  md.push('| File | Purpose | Exports |');
  md.push('|------|---------|---------|');
  backendRows.forEach((r) => {
    md.push(`| \`${r.file}\` | ${esc(r.purpose)} | ${esc(r.exports)} |`);
  });
  md.push('');
  return md.join('\n');
}

module.exports = { buildModuleMapMarkdown };

if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const outPath = path.join(root, 'docs', 'module-map.md');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, buildModuleMapMarkdown(root), 'utf8');
  console.log('docs/module-map.md 已更新');
}
