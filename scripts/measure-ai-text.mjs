#!/usr/bin/env node
/**
 * measure-ai-text.mjs — 盤點倉庫裡「寫給 AI 看的非結構化文字」。
 *
 * 估算 token：CJK 字元 ≈ 1 token／字；非 CJK ≈ 4 字元 ≈ 1 token（近似值，誤差 ±20%）。
 * 輸出 JSON 至 artifacts/ai-text-inventory.json，並在 stdout 印出摘要表。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const OUT = path.join(ROOT, 'artifacts', 'ai-text-inventory.json');

const FILES = [
  'AGENTS.md',
  '.cursor/rules/my-rules.mdc',
  'openspec/AGENTS.md',
  'openspec/project.md',
  '.cursor/skills/wordgo-google-sheet/SKILL.md',
  '.cursor/skills/wordgo-google-sheet/reference.md',
  '.cursor/skills/wordgo-listening-authoring/SKILL.md',
  '.cursor/skills/wordgo-listening-authoring/reference.md',
  '.cursor/skills/wordgo-listening-authoring/examples.md',
  '.cursor/skills/wordgo-listening-authoring/sheet.md',
  ...fs.readdirSync(path.join(ROOT, 'openspec', 'specs'))
    .filter((d) => fs.existsSync(path.join(ROOT, 'openspec', 'specs', d, 'spec.md')))
    .map((d) => `openspec/specs/${d}/spec.md`),
  'LISTENING_PROGRESS.md',
];

function estimateTokens(text) {
  let cjk = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if ((cp >= 0x2e80 && cp <= 0x9fff) || (cp >= 0x3000 && cp <= 0x303f) || (cp >= 0xff00 && cp <= 0xffef)) cjk++;
  }
  const nonCjk = [...text].length - cjk;
  return Math.round(cjk + nonCjk / 4);
}

const rows = [];
for (const rel of FILES) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, 'utf8');
  rows.push({
    file: rel,
    lines: text.split('\n').length,
    bytes: Buffer.byteLength(text),
    tokensApprox: estimateTokens(text),
  });
}

const total = rows.reduce((a, r) => ({
  lines: a.lines + r.lines, bytes: a.bytes + r.bytes, tokensApprox: a.tokensApprox + r.tokensApprox,
}), { lines: 0, bytes: 0, tokensApprox: 0 });

const report = { generatedAt: new Date().toISOString(), method: 'CJK≈1 token/char; non-CJK≈4 chars/token', files: rows, total };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));

for (const r of rows) console.log(String(r.tokensApprox).padStart(6), 'tok', String(r.lines).padStart(5), 'lines ', r.file);
console.log('—— total ——');
console.log(String(total.tokensApprox).padStart(6), 'tok', String(total.lines).padStart(5), 'lines （明細：artifacts/ai-text-inventory.json）');
