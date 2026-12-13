#!/usr/bin/env node
/**
 * Rebuild the grammar source manifest, the hard-word list, and the live source
 * index from the current public 單字庫 export.
 *
 * Usage:
 *   node scripts/build-grammar-source-data.mjs [path-to-單字庫-csv]
 *
 * The export is expected to be the public gviz CSV of the 單字庫 worksheet:
 * column A = status (-1 means 「要會認」 / too hard), B = text, C = Chinese,
 * E = public image URL.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BE_BASES, DO_BASES } from '../data/grammar-source-bases.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DEFAULT_EXPORT = path.join(ROOT, 'artifacts', 'wordgo', '單字庫-vocabulary-source-20260714.csv');
const EXPORT_PATH = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_EXPORT;

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'so', 'of', 'to', 'in', 'on', 'at', 'for', 'with',
  'from', 'by', 'as', 'is', 'are', 'am', 'was', 'were', 'be', 'been', 'being', 'it', 'its',
  'i', 'me', 'my', 'mine', 'you', 'your', 'yours', 'he', 'him', 'his', 'she', 'her', 'hers',
  'we', 'us', 'our', 'ours', 'they', 'them', 'their', 'theirs', 'this', 'that', 'these',
  'those', 'there', 'here', 'do', 'does', 'did', 'will', 'would', 'can', 'could', 'should',
  'may', 'might', 'must', 'not', "n't", 'if', 'then', 'than', 'into', 'out', 'up', 'down',
  'over', 'under', 'again', 'also', 'just', 'only', 'own', 'same', 'too', 'very', 'how',
  'what', 'when', 'where', 'who', 'why', 'some', 'any', 'all', 'both', 'each', 'more', 'most',
  'let', 'lets', 'please', 'now', 'too'
]);

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') { field += '"'; index += 1; } else { inQuotes = false; }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field); field = '';
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = '';
    } else {
      field += char;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function contentWords(sentence) {
  const words = [];
  const matches = String(sentence).toLowerCase().match(/[a-z]+(?:'[a-z]+)?|\d+/g) || [];
  for (const match of matches) {
    if (/^\d+$/.test(match)) { words.push(match); continue; }
    const base = match.replace(/'s$/, '');
    if (STOP_WORDS.has(base)) continue;
    words.push(base);
  }
  return [...new Set(words)];
}

function normalize(text) {
  return String(text || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
}

const raw = fs.readFileSync(EXPORT_PATH, 'utf8');
const rows = parseCsv(raw.replace(/^﻿/, ''));
if (rows.length < 2) throw new Error('The vocabulary export has no data rows');

const sheetRows = new Map();
for (let index = 1; index < rows.length; index += 1) {
  const row = rows[index];
  const sheetRow = index + 1;
  sheetRows.set(sheetRow, {
    sheetRow,
    status: (row[0] || '').trim(),
    text: (row[1] || '').trim(),
    translation: (row[2] || '').trim(),
    imageUrl: (row[4] || '').trim()
  });
}

const hardWords = [...sheetRows.values()]
  .filter((entry) => entry.status === '-1' && entry.text)
  .map((entry) => ({ sheetRow: entry.sheetRow, text: entry.text, translation: entry.translation }));

const hardTokens = new Set(hardWords.map((entry) => normalize(entry.text)).filter(Boolean));

const bases = [...BE_BASES, ...DO_BASES];
const usedRows = [...new Set(bases.flatMap((base) => base.sourceRows))].sort((a, b) => a - b);

const manifest = usedRows.map((sheetRow) => {
  const entry = sheetRows.get(sheetRow);
  if (!entry) throw new Error(`Missing 單字庫 row ${sheetRow}`);
  if (!entry.text) throw new Error(`單字庫 row ${sheetRow} has no text`);
  if (!entry.imageUrl) throw new Error(`單字庫 row ${sheetRow} has no public image URL`);
  if (entry.status === '-1') throw new Error(`單字庫 row ${sheetRow} is marked 要會認 (-1)`);
  const hardInSource = contentWords(entry.text).filter((word) => hardTokens.has(normalize(word)));
  if (hardInSource.length) {
    throw new Error(`單字庫 row ${sheetRow} contains 要會認 vocabulary: ${hardInSource.join(', ')}`);
  }
  return {
    sourceSheet: '單字庫',
    sourceRow: sheetRow,
    sentence: entry.text,
    translation: entry.translation,
    imageUrl: entry.imageUrl,
    sourceWords: contentWords(entry.text),
    sourcePage: 'https://docs.google.com/spreadsheets/d/1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM/edit',
    license: 'WordGo 單字庫既有圖片 URL（沿用來源工作表）'
  };
});

const liveIndex = {
  sourceSheet: '單字庫',
  spreadsheetId: '1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM',
  exportedAt: '2026-07-14',
  rowCount: sheetRows.size,
  entries: [...sheetRows.values()].map((entry) => ({ row: entry.sheetRow, text: entry.text }))
};

fs.writeFileSync(
  path.join(ROOT, 'data', 'grammar-source-sentences.json'),
  `${JSON.stringify(manifest, null, 2)}\n`,
  'utf8'
);
fs.writeFileSync(
  path.join(ROOT, 'data', 'grammar-hard-words.json'),
  `${JSON.stringify({ sourceSheet: '單字庫', exportedAt: '2026-07-14', hardWords }, null, 2)}\n`,
  'utf8'
);
fs.writeFileSync(
  path.join(ROOT, 'data', 'grammar-live-source-index.json'),
  `${JSON.stringify(liveIndex, null, 2)}\n`,
  'utf8'
);

console.log(`Rebuilt grammar source data from ${EXPORT_PATH}`);
console.log(`  manifest rows: ${manifest.length}`);
console.log(`  hard 要會認 entries: ${hardWords.length}`);
console.log(`  live index entries: ${liveIndex.entries.length}`);
