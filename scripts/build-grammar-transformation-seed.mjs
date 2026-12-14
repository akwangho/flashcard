#!/usr/bin/env node
/**
 * Build the Google Apps Script seed module from the canonical card dataset.
 *
 * Usage:
 *   node scripts/build-grammar-transformation-seed.mjs
 *
 * The JSON file is the source of truth. This script validates it and writes
 * grammarFlashcards.gs, including the idempotent Apps Script seeder.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT, 'data', 'grammar-transformation-cards.json');
const OUTPUT_PATH = path.join(ROOT, 'grammarFlashcards.gs');

const SHEET_IMAGE_INDEX_PATH = path.join(ROOT, 'data', 'grammar-sheet-image-index.json');
const WEB_IMAGE_PATH = path.join(ROOT, 'data', 'grammar-web-images.json');
const EXPECTED_COUNT = 200;
const EXPECTED_BASE_COUNT = 50;
const CATEGORIES = {
  'be-present-to-past': 'BE現在式→過去式',
  'be-present-to-future': 'BE現在式→未來式',
  'be-present-to-wh-question': 'BE現在式→WH疑問',
  'do-present-to-continuous': 'DoDoes現在式→現在進行式',
  'do-present-to-future': 'DoDoes現在式→未來式',
  'do-present-to-wh-question': 'DoDoes現在式→WH疑問',
  'be-fill-question': 'BE疑問句填空',
  'be-fill-verb-form': 'BE動詞填空',
  'do-fill-negative': 'DoDoes否定句填空',
  'do-fill-verb-form': '動詞形式填空'
};
const EXPECTED_CATEGORY_COUNTS = {
  'be-present-to-past': 25,
  'be-present-to-future': 12,
  'be-present-to-wh-question': 13,
  'do-present-to-continuous': 25,
  'do-present-to-future': 13,
  'do-present-to-wh-question': 12,
  'be-fill-question': 25,
  'be-fill-verb-form': 25,
  'do-fill-negative': 25,
  'do-fill-verb-form': 25
};
const TRANSFORMATIONS = [
  'present-to-continuous',
  'present-to-past',
  'present-to-future',
  'present-to-wh-question'
];
const FILL_TYPES = ['fill-question', 'fill-negative', 'fill-verb-form'];
const INSTRUCTIONS = {
  'present-to-continuous': '改成現在進行式',
  'present-to-past': '改成過去式',
  'present-to-future': '改成未來式',
  'present-to-wh-question': '改成 WH 疑問句',
  'fill-question': '填入正確的 BE 或助動詞',
  'fill-negative': '填入正確動詞形式',
  'fill-verb-form': '填入正確動詞形式'
};

const webImageUrls = new Set(JSON.parse(fs.readFileSync(WEB_IMAGE_PATH, 'utf8')).images.map((image) => image.imageUrl));
const normalizedSheetImages = new Set(
  JSON.parse(fs.readFileSync(SHEET_IMAGE_INDEX_PATH, 'utf8')).imageUrls.map(normalizeImageUrl)
);
function normalizeImageUrl(url) {
  return String(url || '').replace(/^https:\/\/thumb\.wikimedia\.org/, 'https://upload.wikimedia.org').replace(/\/\d+px-/, '/').toLowerCase();
}

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

function validateCards(data) {
  if (!data || !Array.isArray(data.cards)) fail('cards must be an array');
  if (data.schemaVersion !== 13) fail(`schemaVersion must be 13, found ${data.schemaVersion}`);
  if (data.cards.length !== EXPECTED_COUNT) fail(`expected ${EXPECTED_COUNT} cards, found ${data.cards.length}`);

  const ids = new Set();
  const prompts = new Set();
  const categoryCounts = {};
  const subtypeCounts = {};
  const exerciseCounts = {};
  const familyCounts = {};
  const baseSets = new Map();
  const imageUrls = new Set();

  data.cards.forEach((card, index) => {
    if (card.id !== index + 1) fail(`card ${index + 1} has id ${card.id}`);
    if (ids.has(card.id)) fail(`duplicate card id ${card.id}`);
    ids.add(card.id);
    if (!Object.prototype.hasOwnProperty.call(CATEGORIES, card.category)) fail(`card ${card.id} has unknown category ${card.category}`);
    if (![...TRANSFORMATIONS, ...FILL_TYPES].includes(card.transformation)) fail(`card ${card.id} has unknown subtype ${card.transformation}`);
    if (card.instruction !== INSTRUCTIONS[card.transformation]) fail(`card ${card.id} has wrong instruction`);
    if (!Number.isInteger(card.baseId) || card.baseId < 1 || card.baseId > EXPECTED_BASE_COUNT) fail(`card ${card.id} has invalid baseId`);

    for (const field of ['prompt', 'answer', 'rule', 'promptType', 'answerType', 'grammarFamily', 'exerciseType', 'imageUrl']) {
      if (typeof card[field] !== 'string' || !card[field].trim()) fail(`card ${card.id} has empty ${field}`);
    }
    if (!/[.?!]$/.test(card.prompt)) fail(`card ${card.id} prompt lacks terminal punctuation`);
    if (card.exerciseType === 'transformation' && !/[.?!]$/.test(card.answer)) fail(`card ${card.id} answer lacks terminal punctuation`);
    if (/\s\/\s/.test(card.answer)) fail(`card ${card.id} answer contains multiple alternatives`);
    if (!Array.isArray(card.sourceWords) || card.sourceWords.length === 0) fail(`card ${card.id} has no sourceWords`);
    if (!Array.isArray(card.sourceSheetRows) || card.sourceSheetRows.length !== 2) fail(`card ${card.id} must reference two recombined source rows`);
    if (!/^https:\/\//.test(card.imageUrl) || /drive\.google\.com/.test(card.imageUrl)) fail(`card ${card.id} has invalid image URL`);
    if (!webImageUrls.has(card.imageUrl)) fail(`card ${card.id} image is not part of the canonical web image map`);
    if (!/^https:\/\/thumb\.wikimedia\.org\/.*\/thumb\//.test(card.imageUrl)) fail(`card ${card.id} image URL must use the Wikimedia thumbnail form`);
    if (normalizedSheetImages.has(normalizeImageUrl(card.imageUrl))) fail(`card ${card.id} image already exists in WordGo Data Sheet`);

    const isFill = card.exerciseType === 'fill-blank';
    if (!['fill-blank', 'transformation'].includes(card.exerciseType)) fail(`card ${card.id} has invalid exerciseType`);
    if (isFill) {
      if (!card.prompt.includes('___') || card.answer.includes('___') || !card.blankAnswer) fail(`card ${card.id} has invalid fill blank`);
      if (card.transformation === 'fill-negative') {
        if (!/^(?:do|does) not [a-z]+$/.test(card.blankAnswer)) fail(`card ${card.id} negative blank must contain the auxiliary, not, and the base verb`);
        if (/\b(?:do|does)\b/.test(card.prompt)) fail(`card ${card.id} negative prompt must hide the auxiliary inside the blank`);
      } else if (!/^[A-Za-z]+$/.test(card.blankAnswer)) {
        fail(`card ${card.id} fill blank must be a single word`);
      }
      if (!/[.?!]$/.test(card.answer)) fail(`card ${card.id} fill answer must be the complete English sentence`);
      if (!new RegExp(`\\b${card.blankAnswer}\\b`, 'i').test(card.answer)) fail(`card ${card.id} fill answer must contain the missing main verb`);
      if (card.transformation === 'fill-negative' && !/\bnot\b/.test(card.answer)) fail(`card ${card.id} negative fill answer must contain not`);
      const promptWithoutHint = card.prompt.replace(/\s*\([^()]*\)\s*\.\s*$/, '').trim();
      if (promptWithoutHint.replace('___', card.blankAnswer) !== card.answer) fail(`card ${card.id} fill prompt must show the full sentence with only the verb blanked`);
      const hints = [...card.prompt.matchAll(/\(([^()]*)\)/g)].map((match) => match[1]);
      if (hints.length !== 1 || (!/[\u3400-\u9fff]/u.test(hints[0]) && !/^\d+$/.test(hints[0]))) fail(`card ${card.id} fill blank must contain one direct Chinese or numeric hint`);
      if (card.chineseHint !== hints[0]) fail(`card ${card.id} chineseHint does not match its prompt`);
      if (card.targetTranslation !== hints[0] || card.translationHint !== null || card.needsTargetTranslation !== false || card.translationDecisionReason !== null) fail(`card ${card.id} fill translation metadata is inconsistent`);
      const parenthetical = (card.prompt.match(/\(([^()]*)\)/g) || [''])[0];
      if (/^\([A-Za-z][^()]*\)$/.test(parenthetical) && !/[\u3400-\u9fff]/u.test(parenthetical)) fail(`card ${card.id} fill blank contains an English verb hint`);
    } else {
      if (card.prompt.includes('___') || card.blankAnswer !== null || card.chineseHint !== null) fail(`card ${card.id} has unexpected blank metadata`);
      if (card.promptType === card.answerType) fail(`card ${card.id} transformation does not change sentence form`);
      if (/\bnot\b/i.test(`${card.prompt} ${card.answer}`)) fail(`card ${card.id} transformation must not rely on adding/removing not`);
      if (!card.translationDecisionReason) fail(`card ${card.id} transformation lacks an individual target-translation decision reason`);
      if (card.needsTargetTranslation === true) {
        if (!card.targetTranslation || !/[\u3400-\u9fff]/u.test(card.targetTranslation)) fail(`card ${card.id} needs a Chinese target translation`);
        if (card.translationHint !== `改成：${card.targetTranslation}`) fail(`card ${card.id} translationHint is inconsistent`);
      } else if (card.needsTargetTranslation === false) {
        if (card.targetTranslation !== null || card.translationHint !== null) fail(`card ${card.id} must not retain an unnecessary target translation`);
      } else fail(`card ${card.id} has invalid needsTargetTranslation flag`);
      if (Object.prototype.hasOwnProperty.call(card, 'sourceTranslation')) fail(`card ${card.id} must not retain a current-sentence translation`);
    }
    if (card.instruction.includes('依中文提示') || card.rule.includes('依中文提示')) fail(`card ${card.id} must not use the phrase 依中文提示`);

    categoryCounts[card.category] = (categoryCounts[card.category] || 0) + 1;
    subtypeCounts[card.transformation] = (subtypeCounts[card.transformation] || 0) + 1;
    exerciseCounts[card.exerciseType] = (exerciseCounts[card.exerciseType] || 0) + 1;
    familyCounts[card.grammarFamily] = (familyCounts[card.grammarFamily] || 0) + 1;
    imageUrls.add(card.imageUrl);
    if (!baseSets.has(card.baseId)) baseSets.set(card.baseId, []);
    baseSets.get(card.baseId).push(card);

    // Fill prompts already contain their one Chinese hint in card.prompt;
    // only a transformation target translation is appended separately.
    const displayHint = card.translationHint;
    const completePrompt = `${card.prompt}${displayHint ? ` (${displayHint})` : ''} (${card.instruction})`;
    if (prompts.has(completePrompt)) fail(`duplicate complete prompt: ${completePrompt}`);
    prompts.add(completePrompt);
  });

  for (const category of Object.keys(CATEGORIES)) {
    if (categoryCounts[category] !== EXPECTED_CATEGORY_COUNTS[category]) {
      fail(`category ${category} must contain ${EXPECTED_CATEGORY_COUNTS[category]} cards, found ${categoryCounts[category] || 0}`);
    }
  }
  for (const transformation of TRANSFORMATIONS) {
    if (subtypeCounts[transformation] !== 25) fail(`transformation ${transformation} must contain 25 cards`);
  }
  if (subtypeCounts['fill-question'] !== 25) fail('fill-question must contain 25 cards');
  if (subtypeCounts['fill-negative'] !== 25) fail('fill-negative must contain 25 cards');
  if (subtypeCounts['fill-verb-form'] !== 50) fail('fill-verb-form must contain 50 cards');
  if (exerciseCounts.transformation !== 100 || exerciseCounts['fill-blank'] !== 100) fail('expected 100 transformation and 100 fill-blank cards');
  if (familyCounts.be !== 100 || familyCounts.do !== 100) fail('expected 100 BE and 100 Do/Does cards');
  if (baseSets.size !== EXPECTED_BASE_COUNT) fail(`expected ${EXPECTED_BASE_COUNT} base sets`);
  baseSets.forEach((cards, id) => {
    if (cards.length !== 4 || cards.filter((card) => card.exerciseType === 'transformation').length !== 2 ||
        cards.filter((card) => card.transformation === 'fill-question' || card.transformation === 'fill-negative').length !== 1 ||
        cards.filter((card) => card.transformation === 'fill-verb-form').length !== 1) {
      fail(`base ${id} must contain two transformations and both fill types`);
    }
  });
  if (imageUrls.size !== 50) fail(`expected 50 unique base images, found ${imageUrls.size}`);
  const primarySourceRows = new Set(data.cards.map((card) => card.sourceSheetRow));
  if (primarySourceRows.size !== 50) fail(`expected 50 distinct primary source worksheet rows, found ${primarySourceRows.size}`);
  const sourceRows = new Set(data.cards.flatMap((card) => card.sourceSheetRows));
  if (sourceRows.size !== 72) fail(`expected 72 distinct recombined source worksheet rows, found ${sourceRows.size}`);
  const sourceWords = new Set(data.cards.flatMap((card) => card.sourceWords));
  if (sourceWords.size < 140) fail(`expected at least 140 distinct source words, found ${sourceWords.size}`);

  const camelNegative = data.cards.find((card) => card.prompt === 'A camel ___ water at night. (一隻駱駝不在晚上運水).');
  if (!camelNegative || camelNegative.answer !== 'A camel does not carry water at night.' || camelNegative.blankAnswer !== 'does not carry') {
    fail('camel negative fill must blank the whole negative verb phrase');
  }
  const camelVerb = data.cards.find((card) => card.prompt === 'A camel ___ water at night. (一隻駱駝在晚上運水).');
  if (!camelVerb || camelVerb.answer !== 'A camel carries water at night.' || camelVerb.blankAnswer !== 'carries') {
    fail('camel verb-form fill must use a direct Chinese hint and teach carries');
  }
}

function jsValue(value) {
  return JSON.stringify(value);
}

function buildModule(data) {
  const cards = data.cards.map((card) => ({
    id: card.id,
    baseId: card.baseId,
    baseScenarioId: card.baseScenarioId,
    category: card.category,
    grammarFamily: card.grammarFamily,
    exerciseType: card.exerciseType,
    transformation: card.transformation,
    promptType: card.promptType,
    answerType: card.answerType,
    instruction: card.instruction,
    prompt: card.prompt,
    answer: card.answer,
    sourceWords: card.sourceWords,
    sourceSheetRows: card.sourceSheetRows,
    sourceSheetRow: card.sourceSheetRow,
    imageUrl: card.imageUrl,
    imageSourcePage: card.imageSourcePage,
    imageLicense: card.imageLicense,
    rule: card.rule,
    promptContraction: card.promptContraction,
    answerContraction: card.answerContraction,
    blankAnswer: card.blankAnswer,
    targetTranslation: card.targetTranslation,
    translationHint: card.translationHint,
    needsTargetTranslation: card.needsTargetTranslation,
    translationDecisionReason: card.translationDecisionReason,
    chineseHint: card.chineseHint
  }));

  return `// AUTO-GENERATED from data/grammar-transformation-cards.json by
// scripts/build-grammar-transformation-seed.mjs. Do not edit this file by hand.

/** WordGo Data Sheet spreadsheet used by the grammar transformation cards. */
var GRAMMAR_TRANSFORMATION_SPREADSHEET_ID = '1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM';

/** Worksheet created inside WordGo Data Sheet. */
var GRAMMAR_TRANSFORMATION_SHEET_NAME = '文法句型轉換';

/** Tag used by the frontend to identify grammar transformation flashcards. */
var GRAMMAR_TRANSFORMATION_TAG = '文法轉換';

/** Human-readable category labels stored in worksheet columns H and K. */
var GRAMMAR_TRANSFORMATION_CATEGORY_LABELS = {
  'be-present-to-past': 'BE現在式→過去式',
  'be-present-to-future': 'BE現在式→未來式',
  'be-present-to-wh-question': 'BE現在式→WH疑問',
  'do-present-to-continuous': 'DoDoes現在式→現在進行式',
  'do-present-to-future': 'DoDoes現在式→未來式',
  'do-present-to-wh-question': 'DoDoes現在式→WH疑問',
  'be-fill-question': 'BE疑問句填空',
  'be-fill-verb-form': 'BE動詞填空',
  'do-fill-negative': 'DoDoes否定句填空',
  'do-fill-verb-form': '動詞形式填空'
};

/** The 200 canonical cards. The JSON file remains the source of truth. */
var GRAMMAR_TRANSFORMATION_CARDS = ${JSON.stringify(cards, null, 2).split('\n').join('\n')};

/**
 * Return the instruction shown beside a transformation prompt.
 * @param {Object|string} card - Card object or transformation category
 * @returns {string} Chinese instruction
 */
function getGrammarTransformationInstruction_(card) {
  if (card && typeof card === 'object' && card.instruction) return card.instruction;
  var transformation = typeof card === 'string' ? card : (card && card.transformation);
  if (transformation === 'present-to-continuous') return '改成現在進行式';
  if (transformation === 'present-to-past') return '改成過去式';
  if (transformation === 'present-to-future') return '改成未來式';
  if (transformation === 'present-to-wh-question') return '改成 WH 疑問句';
  if (transformation === 'fill-auxiliary') return '填入正確的 BE 或助動詞';
  if (transformation === 'fill-verb-form') return '填入正確動詞形式';
  return '轉成句型';
}

/**
 * Build worksheet rows in the existing WordGo A-I vocabulary schema.
 * Columns J-M add source words, category, grammar rule, and recombined source rows.
 * @returns {Array<Array<*>>} 200 worksheet rows
 */
function buildGrammarTransformationRows_() {
  return GRAMMAR_TRANSFORMATION_CARDS.map(function(card) {
    var instruction = getGrammarTransformationInstruction_(card);
    var categoryLabel = GRAMMAR_TRANSFORMATION_CATEGORY_LABELS[card.category] || '句型轉換';
    // Fill prompts already contain their one Chinese hint in card.prompt;
    // only a transformation target translation is appended separately.
    var displayHint = card.translationHint;
    var displayPrompt = card.prompt + (displayHint ? ' (' + displayHint + ')' : '') + ' (' + instruction + ')';
    return [
      0,                                                    // A: 不啟用拼字標記
      displayPrompt,                                        // B: 題目（英文 + 中文提示 + 指示）
      card.answer,                                          // C: 答案（目標句型）
      '',                                                   // D: 不熟程度
      card.imageUrl,                                        // E: 情境圖片 URL
      '',                                                   // F: 圖片公式
      '',                                                   // G: 最後複習日期
      GRAMMAR_TRANSFORMATION_TAG + ',' + categoryLabel,     // H: 標籤
      '',                                                   // I: KK 音標
      card.sourceWords.join(', '),                          // J: 單字庫來源字
      categoryLabel,                                        // K: 轉換類型
      card.rule,                                            // L: 文法重點
      card.sourceSheetRows.join(', ')                       // M: 重新組合的單字庫來源列
    ];
  });
}

/**
 * Create or update the grammar transformation worksheet in WordGo Data Sheet.
 * Safe to run repeatedly: the worksheet is replaced with the canonical 200 rows.
 * The trailing underscore keeps this administrative function out of the anonymous
 * Web App's google.script.run surface.
 * @returns {Object} { success, sheetName, rowCount, spreadsheetName?, error? }
 */
function seedGrammarTransformationSheet_() {
  try {
    var spreadsheet = SpreadsheetApp.openById(GRAMMAR_TRANSFORMATION_SPREADSHEET_ID);
    var sheet = spreadsheet.getSheetByName(GRAMMAR_TRANSFORMATION_SHEET_NAME);
    if (!sheet) sheet = spreadsheet.insertSheet(GRAMMAR_TRANSFORMATION_SHEET_NAME);

    // 只清掉第 1 到 201 列；第 202 列以後的內容完全不動。
    var columnCount = Math.max(sheet.getMaxColumns(), 13);
    sheet.getRange(1, 1, 1, columnCount).clearContent();
    sheet.getRange(2, 1, GRAMMAR_TRANSFORMATION_CARDS.length, columnCount).clearContent();
    sheet.getRange(1, 1, 1, 13).setValues([[
      '', '題目', '答案', '不熟程度', '圖片URL', '圖片', '最後複習日期',
      '標籤', 'KK音標', '來源單字', '轉換類型', '文法重點', '來源列'
    ]]);
    sheet.getRange(1, 1).setValue(GRAMMAR_TRANSFORMATION_CARDS.length);

    var rows = buildGrammarTransformationRows_();
    sheet.getRange(2, 1, rows.length, 13).setValues(rows);
    sheet.setFrozenRows(1);
    var headerRange = sheet.getRange(1, 1, 1, 13);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#fff2cc');
    var contentRange = sheet.getRange(2, 2, rows.length, 12);
    contentRange.setWrap(true);
    contentRange.setVerticalAlignment('top');
    sheet.setColumnWidth(1, 70);
    sheet.setColumnWidth(2, 420);
    sheet.setColumnWidth(3, 420);
    sheet.setColumnWidth(4, 90);
    sheet.setColumnWidth(5, 180);
    sheet.setColumnWidth(6, 120);
    sheet.setColumnWidth(7, 130);
    sheet.setColumnWidth(8, 190);
    sheet.setColumnWidth(9, 100);
    sheet.setColumnWidth(10, 180);
    sheet.setColumnWidth(11, 120);
    sheet.setColumnWidth(12, 360);
    sheet.setColumnWidth(13, 130);

    console.log('Seeded', rows.length, 'cards in', GRAMMAR_TRANSFORMATION_SHEET_NAME);
    return {
      success: true,
      spreadsheetName: spreadsheet.getName(),
      sheetName: GRAMMAR_TRANSFORMATION_SHEET_NAME,
      rowCount: rows.length
    };
  } catch (error) {
    console.error('seedGrammarTransformationSheet_ failed:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Verify that the seeded worksheet exists and contains the expected cards.
 * @returns {Object} { success, sheetName, rowCount, a1Count, error? }
 */
function getGrammarTransformationSheetStatus_() {
  try {
    var spreadsheet = SpreadsheetApp.openById(GRAMMAR_TRANSFORMATION_SPREADSHEET_ID);
    var sheet = spreadsheet.getSheetByName(GRAMMAR_TRANSFORMATION_SHEET_NAME);
    if (!sheet) {
      return { success: false, error: '找不到工作表：' + GRAMMAR_TRANSFORMATION_SHEET_NAME };
    }

    var lastRow = sheet.getLastRow();
    var rowCount = Math.max(0, lastRow - 1);
    var a1Count = sheet.getRange(1, 1).getValue();
    return {
      success: rowCount === GRAMMAR_TRANSFORMATION_CARDS.length && a1Count === GRAMMAR_TRANSFORMATION_CARDS.length,
      spreadsheetName: spreadsheet.getName(),
      sheetName: GRAMMAR_TRANSFORMATION_SHEET_NAME,
      rowCount: rowCount,
      a1Count: a1Count
    };
  } catch (error) {
    console.error('getGrammarTransformationSheetStatus_ failed:', error);
    return { success: false, error: error.message };
  }
}
`;
}

const raw = fs.readFileSync(DATA_PATH, 'utf8');
let data;
try {
  data = JSON.parse(raw);
} catch (error) {
  fail(`invalid JSON in ${DATA_PATH}: ${error.message}`);
}

validateCards(data);
const output = buildModule(data);
fs.writeFileSync(OUTPUT_PATH, output, 'utf8');
console.log(`Wrote ${OUTPUT_PATH} (${data.cards.length} cards)`);
