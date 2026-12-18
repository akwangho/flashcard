#!/usr/bin/env node
/** Validate the 200 mixed transformation/fill-in cards and their recombination metadata. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BE_BASES, DO_BASES } from '../data/grammar-source-bases.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_PATH = path.join(ROOT, 'data', 'grammar-transformation-cards.json');
const SOURCE_PATH = path.join(ROOT, 'data', 'grammar-source-sentences.json');
const LIVE_INDEX_PATH = path.join(ROOT, 'data', 'grammar-live-source-index.json');
const HARD_WORDS_PATH = path.join(ROOT, 'data', 'grammar-hard-words.json');
const MAX_BASE_WORDS = 8;
const MAX_ANSWER_WORDS = 11;
const SUBORDINATE_MARKERS = /\b(?:that|which|who|whose|because|although|though|while|until|unless|if|when|where)\b/i;
const INVALID_BARE_BENEFIT_SUBJECT = /^(?:fruit|fruits|vegetable|vegetables|food|foods|rice|water)\s+(?:is|was|are|were|will be)\s+(?:healthy|good|important|bad)\s+for\s+(?:our|your)\s+(?:body|health)\b/i;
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
const TRANSFORMATION_ANSWER_TYPES = {
  'present-to-continuous': 'present-continuous',
  'present-to-past': 'simple-past',
  'present-to-future': 'future',
  'present-to-wh-question': 'wh-question'
};
const STOP_WORDS = new Set('a an the and or but of to in on at for with from by as is are am was were be been being it its this my your his her our their there here every each some any many much more most less least very quite so not no do does did will would can could should may might must if then than into out up down over under again also just only own same too all'.split(' '));

function countBy(cards, field) {
  const counts = {};
  cards.forEach((card) => { counts[card[field]] = (counts[card[field]] || 0) + 1; });
  return counts;
}

function normalizeSentence(text) {
  return String(text || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
}

function contentStems(text) {
  const stems = new Set();
  for (let word of String(text || '').toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || []) {
    word = word.replace(/'s$/, '');
    if (STOP_WORDS.has(word) || word.length < 3) continue;
    if (word.endsWith('ies') && word.length > 4) {
      word = `${word.slice(0, -3)}y`;
    } else if (word.endsWith('ed') && word.length > 4) {
      word = word.slice(0, -2);
    } else if (word.endsWith('ing') && word.length > 5) {
      word = word.slice(0, -3);
    } else if (/(?:ses|xes|zes|ches|shes|oes)$/.test(word) && word.length > 4) {
      word = word.slice(0, -2);
    } else if (word.endsWith('s') && word.length > 3) {
      word = word.slice(0, -1);
    }
    stems.add(word);
  }
  return stems;
}

function wordTokens(text) {
  return String(text || '').toLowerCase().match(/[a-z]+(?:'[a-z]+)?|\d+/g) || [];
}

function wordCount(text) {
  // 只計英文字，中文提示不算進句長。
  const withoutHints = String(text || '').replace(/\([^()]*\)/g, ' ');
  return withoutHints.trim().split(/\s+/).filter(Boolean).length;
}

function hardMatches(text) {
  const normalized = normalizeSentence(text);
  const tokens = wordTokens(text).map((token) => normalizeSentence(token));
  const hits = [];
  for (const entry of hardEntries) {
    const needle = normalizeSentence(entry.text);
    if (!needle) continue;
    if (needle.includes(' ')) {
      if (normalized.includes(needle)) hits.push(entry.text);
    } else if (tokens.includes(needle)) {
      hits.push(entry.text);
    }
  }
  return [...new Set(hits)];
}

const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
const sourceRows = JSON.parse(fs.readFileSync(SOURCE_PATH, 'utf8'));
const liveSourceIndex = JSON.parse(fs.readFileSync(LIVE_INDEX_PATH, 'utf8'));
const hardWordData = JSON.parse(fs.readFileSync(HARD_WORDS_PATH, 'utf8'));
const errors = [];
const cards = Array.isArray(data.cards) ? data.cards : [];
const sourceByRow = new Map(sourceRows.map((entry) => [entry.sourceRow, entry]));
const liveSentenceMap = new Map(liveSourceIndex.entries.map((entry) => [entry.row, normalizeSentence(entry.text)]));
const hardEntries = Array.isArray(hardWordData.hardWords) ? hardWordData.hardWords : [];
const hardTokens = new Set(hardEntries.map((entry) => normalizeSentence(entry.text)).filter(Boolean));

if (data.schemaVersion !== 13) errors.push(`schemaVersion must be 13, found ${data.schemaVersion}`);
if (cards.length !== 200) errors.push(`expected 200 cards, found ${cards.length}`);
if (hardEntries.length < 50) errors.push(`hard-word list must contain at least 50 entries, found ${hardEntries.length}`);
if (!Array.isArray(liveSourceIndex.entries) || liveSourceIndex.entries.length < 1300) {
  errors.push(`live source index must contain at least 1300 entries, found ${liveSourceIndex.entries?.length || 0}`);
}

const ids = new Set();
const prompts = new Set();
const baseSets = new Map();
const categoryCounts = countBy(cards, 'category');
const subtypeCounts = countBy(cards, 'transformation');
const exerciseCounts = countBy(cards, 'exerciseType');
const familyCounts = countBy(cards, 'grammarFamily');
const WEB_IMAGE_PATH = path.join(ROOT, 'data', 'grammar-web-images.json');
const SHEET_IMAGE_INDEX_PATH = path.join(ROOT, 'data', 'grammar-sheet-image-index.json');
const webImages = JSON.parse(fs.readFileSync(WEB_IMAGE_PATH, 'utf8'));
const sheetImageIndex = JSON.parse(fs.readFileSync(SHEET_IMAGE_INDEX_PATH, 'utf8'));
const allowedImageUrls = new Set(webImages.images.map((image) => image.imageUrl));
const webImageByBase = new Map(webImages.images.map((image) => [image.baseId, image]));
const sheetImageUrls = new Set(sheetImageIndex.imageUrls);
const normalizeImageUrl = (url) => String(url || '').replace(/^https:\/\/thumb\.wikimedia\.org/, 'https://upload.wikimedia.org').replace(/\/\d+px-/, '/').toLowerCase();
const normalizedSheetImages = new Set([...sheetImageUrls].map(normalizeImageUrl));
const chinesePattern = /[\u3400-\u9fff]/u;

cards.forEach((card, index) => {
  const label = `card ${card.id || index + 1}`;
  if (card.id !== index + 1 || ids.has(card.id)) errors.push(`${label}: invalid or duplicate id`);
  ids.add(card.id);
  for (const field of ['baseId', 'baseScenarioId', 'category', 'grammarFamily', 'exerciseType', 'transformation', 'promptType', 'answerType', 'instruction', 'prompt', 'answer', 'rule', 'imageUrl', 'sourceSheetRow']) {
    if (card[field] === undefined || card[field] === null || card[field] === '') errors.push(`${label}: missing ${field}`);
  }
  if (!Array.isArray(card.sourceWords) || card.sourceWords.length === 0) errors.push(`${label}: missing sourceWords`);
  if (!Array.isArray(card.sourceSheetRows) || card.sourceSheetRows.length !== 2) errors.push(`${label}: expected two recombined source worksheet rows`);
  if (!/[.?!]$/.test(card.prompt || '')) errors.push(`${label}: missing terminal punctuation`);
  if (!/[.?!]$/.test(card.answer || '')) errors.push(`${label}: missing terminal punctuation`);
  if (/\s\/\s/.test(card.answer || '')) errors.push(`${label}: multiple alternatives in answer`);
  if (!/^https:\/\//.test(card.imageUrl || '') || /drive\.google\.com/.test(card.imageUrl || '')) errors.push(`${label}: invalid image URL`);
  if (!allowedImageUrls.has(card.imageUrl)) errors.push(`${label}: image not present in the canonical web image map`);
  if (!/^https:\/\/thumb\.wikimedia\.org\/.*\/thumb\//.test(card.imageUrl || '')) {
    errors.push(`${label}: image URL must use the Wikimedia thumbnail form`);
  }
  if (normalizedSheetImages.has(normalizeImageUrl(card.imageUrl))) errors.push(`${label}: image already exists in WordGo Data Sheet`);

  if (card.exerciseType === 'fill-blank') {
    if (!card.prompt.includes('___') || card.answer.includes('___') || !card.blankAnswer) errors.push(`${label}: invalid fill blank`);
    if (card.transformation === 'fill-negative') {
      if (!/^(?:do|does) not [a-z]+$/.test(card.blankAnswer || '')) errors.push(`${label}: negative blank must contain the auxiliary, not, and the base verb`);
    } else if (!/^[A-Za-z]+$/.test(card.blankAnswer || '')) {
      errors.push(`${label}: blank answer must be a single word`);
    }
    // 答案永遠是完整英文句子，空格落在主要動詞上。
    const englishPrompt = (card.prompt || '').replace(/\s*\([^()]*\)\s*\.\s*$/, '').trim();
    if (!new RegExp(`\\b${card.blankAnswer}\\b`, 'i').test(card.answer || '')) {
      errors.push(`${label}: complete answer must contain the missing main verb`);
    }
    if (card.transformation === 'fill-question') {
      if (!/^(?:Is|Are|Am|is|are|am)\b/.test(card.answer || '')) errors.push(`${label}: BE question answer must start with the BE verb`);
      if (!/^___\s/.test(englishPrompt)) errors.push(`${label}: BE question blank must open the sentence`);
      if (!/^(?:am|is|are)$/i.test(card.blankAnswer || '')) errors.push(`${label}: BE question blank must be am/is/are`);
    }
    if ((card.prompt || '').split('___').length !== 2) errors.push(`${label}: fill prompt must contain exactly one blank`);
    // 除了動詞以外，其餘英文字必須完整呈現：把空格填回去就等於完整答案。
    const rebuilt = englishPrompt.replace('___', card.blankAnswer);
    if (rebuilt !== card.answer) errors.push(`${label}: fill prompt must show the full sentence with only the verb blanked`);
    if (card.grammarFamily === 'do' && card.transformation === 'fill-negative') {
      if (/\b(?:do|does)\b/.test(card.prompt || '')) errors.push(`${label}: negative prompt must hide the auxiliary inside the blank`);
      if (/\bnot\b/.test(card.prompt || '')) errors.push(`${label}: negative prompt must hide not inside the blank`);
      if (!/\bnot\b/.test(card.answer || '')) errors.push(`${label}: negative answer must contain not`);
    }
    if (card.grammarFamily === 'do' && card.transformation === 'fill-verb-form' && /^(?:do|does)$/i.test(card.blankAnswer || '')) {
      errors.push(`${label}: Do/Does verb-form blank must be the main verb, not the auxiliary`);
    }
    const hints = [...(card.prompt || '').matchAll(/\(([^()]*)\)/g)].map((match) => match[1]);
    if (hints.length !== 1 || !chinesePattern.test(hints[0])) errors.push(`${label}: fill blank must contain one direct Chinese hint`);
    if (card.chineseHint !== hints[0]) errors.push(`${label}: chineseHint does not match prompt`);
    if (card.targetTranslation !== hints[0] || card.translationHint !== null || card.needsTargetTranslation !== false || card.translationDecisionReason !== null) errors.push(`${label}: fill translation metadata is inconsistent`);
    const parenthetical = (card.prompt.match(/\(([^()]*)\)/g) || [''])[0];
    if (/^\([A-Za-z][^()]*\)$/.test(parenthetical) && !chinesePattern.test(parenthetical)) errors.push(`${label}: English verb hint is not allowed`);
  } else if (card.exerciseType === 'transformation') {
    if (card.prompt.includes('___') || card.blankAnswer !== null || card.chineseHint !== null) errors.push(`${label}: unexpected blank metadata`);
    if (card.promptType === card.answerType) errors.push(`${label}: transformation does not change sentence form`);
    if (TRANSFORMATION_ANSWER_TYPES[card.transformation] !== card.answerType) errors.push(`${label}: wrong target answer type for ${card.transformation}`);
    if (/\bnot\b/i.test(`${card.prompt || ''} ${card.answer || ''}`)) errors.push(`${label}: transformation must not rely on adding/removing not`);
    if (!card.translationDecisionReason) errors.push(`${label}: missing individual target-translation decision reason`);
    if (card.needsTargetTranslation === true) {
      if (!card.targetTranslation || !chinesePattern.test(card.targetTranslation)) errors.push(`${label}: missing Chinese target translation`);
      if (card.translationHint !== `改成：${card.targetTranslation}`) errors.push(`${label}: translationHint must use 改成： and match targetTranslation`);
    } else if (card.needsTargetTranslation === false) {
      if (card.targetTranslation !== null || card.translationHint !== null) errors.push(`${label}: unnecessary target translation retained`);
      if (card.transformation !== 'present-to-continuous') errors.push(`${label}: only an unambiguous present-to-continuous card may omit target translation`);
    } else errors.push(`${label}: invalid needsTargetTranslation flag`);
    if (Object.prototype.hasOwnProperty.call(card, 'sourceTranslation')) errors.push(`${label}: current-sentence translation must not be retained`);
  } else errors.push(`${label}: unknown exerciseType ${card.exerciseType}`);
  if ((card.instruction || '').includes('依中文提示') || (card.rule || '').includes('依中文提示')) errors.push(`${label}: phrase 依中文提示 is not allowed`);
  if ((card.prompt || '').includes('目標')) errors.push(`${label}: label 目標 is not allowed`);
  if (wordCount(card.prompt) > MAX_ANSWER_WORDS) errors.push(`${label}: prompt is longer than ${MAX_ANSWER_WORDS} words`);
  if (wordCount(card.answer) > MAX_ANSWER_WORDS) errors.push(`${label}: answer is longer than ${MAX_ANSWER_WORDS} words`);
  const hardInPrompt = hardMatches(card.prompt);
  if (hardInPrompt.length) errors.push(`${label}: prompt contains 要會認 vocabulary: ${hardInPrompt.join(', ')}`);
  const hardInAnswer = hardMatches(card.answer);
  if (hardInAnswer.length) errors.push(`${label}: answer contains 要會認 vocabulary: ${hardInAnswer.join(', ')}`);
  if (INVALID_BARE_BENEFIT_SUBJECT.test(card.prompt || '')) {
    errors.push(`${label}: prompt uses a bare food subject for a human-health benefit predicate`);
  }
  if (INVALID_BARE_BENEFIT_SUBJECT.test(card.answer || '')) {
    errors.push(`${label}: answer uses a bare food subject for a human-health benefit predicate`);
  }
  const hardInSourceWords = [...new Set(card.sourceWords || [])].filter((word) => hardTokens.has(normalizeSentence(word)));
  if (hardInSourceWords.length) errors.push(`${label}: source vocabulary contains 要會認 words: ${hardInSourceWords.join(', ')}`);

  const displayHint = card.translationHint;
  const completePrompt = `${card.prompt}${displayHint ? ` (${displayHint})` : ''} (${card.instruction})`;
  if (prompts.has(completePrompt)) errors.push(`${label}: duplicate complete prompt`);
  prompts.add(completePrompt);
  if (!baseSets.has(card.baseScenarioId)) baseSets.set(card.baseScenarioId, []);
  baseSets.get(card.baseScenarioId).push(card);
});

Object.entries(EXPECTED_CATEGORY_COUNTS).forEach(([category, expected]) => {
  if (categoryCounts[category] !== expected) errors.push(`${category}: expected ${expected}, found ${categoryCounts[category] || 0}`);
});
TRANSFORMATIONS.forEach((direction) => {
  if (subtypeCounts[direction] !== 25) errors.push(`${direction}: expected 25, found ${subtypeCounts[direction] || 0}`);
});
if (subtypeCounts['fill-question'] !== 25 || subtypeCounts['fill-negative'] !== 25 || subtypeCounts['fill-verb-form'] !== 50) {
  errors.push('fill subtypes must contain 25 fill-question, 25 fill-negative, and 50 fill-verb-form cards');
}
if (exerciseCounts.transformation !== 100 || exerciseCounts['fill-blank'] !== 100) errors.push('expected 100 transformation and 100 fill-blank cards');
if (familyCounts.be !== 100 || familyCounts.do !== 100) errors.push('expected 100 BE and 100 Do/Does cards');
if (baseSets.size !== 50) errors.push(`expected 50 base sets, found ${baseSets.size}`);
baseSets.forEach((set, id) => {
  if (set.length !== 4 || set.filter((card) => card.exerciseType === 'transformation').length !== 2 ||
      set.filter((card) => card.transformation === 'fill-question' || card.transformation === 'fill-negative').length !== 1 ||
      set.filter((card) => card.transformation === 'fill-verb-form').length !== 1) {
    errors.push(`base ${id}: expected two transformations and both fill types`);
  }
  if (new Set(set.map((card) => card.imageUrl)).size !== 1) errors.push(`base ${id}: inconsistent scenario image`);
  if (new Set(set.map((card) => JSON.stringify(card.sourceSheetRows))).size !== 1) errors.push(`base ${id}: inconsistent recombined source rows`);
});

// Every visible base sentence must be newly recombined rather than a copied 單字庫 row.
const allBases = [...BE_BASES.map((base) => ({ base, family: 'be' })), ...DO_BASES.map((base) => ({ base, family: 'do' }))];
const usedSourceRows = new Set();
allBases.forEach(({ base, family }) => {
  if (!base.sourceRows || base.sourceRows.length !== 2) {
    errors.push(`${base.id}: expected exactly two live source rows`);
    return;
  }
  base.sourceRows.forEach((row) => {
    const source = sourceByRow.get(row);
    if (!source) {
      errors.push(`${base.id}: source row ${row} missing from grammar-source-sentences.json`);
      return;
    }
    usedSourceRows.add(row);
    if (!source.imageUrl || !/^https:\/\//.test(source.imageUrl)) errors.push(`${base.id}: invalid public image URL for source row ${row}`);
    if (!Array.isArray(source.sourceWords) || source.sourceWords.length === 0) errors.push(`${base.id}: missing source vocabulary tokens for row ${row}`);
  });
  if (!base.sourceRows.includes(base.imageRow)) errors.push(`${base.id}: imageRow must be one of its source rows`);

  const normalizedBase = normalizeSentence(base.present);
  if (wordCount(base.present) > MAX_BASE_WORDS) {
    errors.push(`${base.id}: base sentence must be at most ${MAX_BASE_WORDS} words, found ${wordCount(base.present)}`);
  }
  if (SUBORDINATE_MARKERS.test(base.present)) {
    errors.push(`${base.id}: base sentence must not contain a subordinate clause`);
  }
  if (base.present.includes(',')) errors.push(`${base.id}: base sentence must not contain a comma`);
  const hardInBase = hardMatches(base.present);
  if (hardInBase.length) errors.push(`${base.id}: base sentence contains 要會認 vocabulary: ${hardInBase.join(', ')}`);
  if (INVALID_BARE_BENEFIT_SUBJECT.test(base.present || '')) {
    errors.push(`${base.id}: base sentence uses a bare food subject for a human-health benefit predicate`);
  }
  if (liveSentenceMap.has(base.imageRow) && liveSentenceMap.get(base.imageRow) === normalizedBase) {
    errors.push(`${base.id}: base sentence directly copies 單字庫 row ${base.imageRow}`);
  }
  const liveMatches = liveSourceIndex.entries.filter((entry) => normalizeSentence(entry.text) === normalizedBase).map((entry) => entry.row);
  if (liveMatches.length) errors.push(`${base.id}: base sentence directly matches live 單字庫 row(s) ${liveMatches.join(', ')}`);
  base.sourceRows.forEach((row) => {
    const source = sourceByRow.get(row);
    if (source && normalizeSentence(source.sentence) === normalizedBase) {
      errors.push(`${base.id}: base sentence directly copies its source row ${row}`);
    }
  });

  const baseStems = contentStems(base.present);
  const overlapsBySourceRow = base.sourceRows.map((row) => {
    const source = sourceByRow.get(row);
    if (!source) return [];
    return [...baseStems].filter((stem) => contentStems(source.sentence).has(stem));
  });
  overlapsBySourceRow.forEach((overlap, index) => {
    if (overlap.length === 0) errors.push(`${base.id}: recombined sentence does not use vocabulary from source row ${base.sourceRows[index]}`);
  });
  const overlap = [...new Set(overlapsBySourceRow.flat())];
  if (overlap.length < 2) errors.push(`${base.id}: recombined sentence overlaps its source vocabulary too little (${overlap.join(', ')})`);

  const set = baseSets.get(base.id);
  if (!set) {
    errors.push(`${base.id}: no generated card set`);
    return;
  }
  const verbFill = set.find((card) => card.transformation === 'fill-verb-form');
  if (verbFill && verbFill.answer !== base.formAnswer) errors.push(`${base.id}: verb-form fill answer must be the complete recombined sentence`);
  if (verbFill && verbFill.blankAnswer !== base.formBlank) errors.push(`${base.id}: verb-form blank must be the main verb of the recombined sentence`);
  const mainVerbFill = set.find((card) => card.transformation === 'fill-question' || card.transformation === 'fill-negative');
  if (mainVerbFill && family === 'be') {
    if (mainVerbFill.answer !== base.questionAnswer) errors.push(`${base.id}: BE question fill answer must be the complete question sentence`);
    if (mainVerbFill.blankAnswer !== base.questionBlank) errors.push(`${base.id}: BE question blank must be the BE main verb`);
  }
  if (mainVerbFill && family === 'do') {
    if (mainVerbFill.answer !== base.negativeAnswer) errors.push(`${base.id}: Do/Does negative fill answer must be the complete negative sentence`);
    if (mainVerbFill.blankAnswer !== base.negativeBlank) errors.push(`${base.id}: Do/Does negative blank must be the main verb`);
    if (mainVerbFill.prompt !== base.negativePrompt) errors.push(`${base.id}: Do/Does negative prompt must show the auxiliary verb`);
  }
});
if (usedSourceRows.size < 60) errors.push(`expected at least 60 distinct source rows, found ${usedSourceRows.size}`);
if (sourceRows.length !== usedSourceRows.size) errors.push(`canonical source manifest must contain exactly the ${usedSourceRows.size} used rows, found ${sourceRows.length}`);
if (sourceRows.some((entry) => !usedSourceRows.has(entry.sourceRow))) errors.push('canonical source manifest contains unused rows');

// Vocabulary diversity and duplication guardrails.
const sourceWords = allBases.flatMap(({ base }) => base.sourceRows.flatMap((row) => sourceByRow.get(row)?.sourceWords || []));
const uniqueSourceWords = new Set(sourceWords);
const sourceWordCounts = countBy(sourceWords.map((word) => ({ word })), 'word');
const repeatedSourceWords = Object.entries(sourceWordCounts).filter(([, count]) => count > 8);
if (uniqueSourceWords.size < 140) errors.push(`expected at least 140 distinct source vocabulary words, found ${uniqueSourceWords.size}`);
if (sourceWords.length / uniqueSourceWords.size > 1.8) errors.push('source vocabulary is too repetitive');
if (repeatedSourceWords.length) errors.push(`source vocabulary words repeated more than eight times: ${repeatedSourceWords.map(([word, count]) => `${word}(${count})`).join(', ')}`);
const uniqueBasePrompts = new Set(allBases.map(({ base }) => base.present));
if (uniqueBasePrompts.size !== 50) errors.push(`expected 50 distinct base prompts, found ${uniqueBasePrompts.size}`);
const uniqueTransformationAnswers = new Set(cards.filter((card) => card.exerciseType === 'transformation').map((card) => card.answer));
if (uniqueTransformationAnswers.size !== 100) errors.push(`expected 100 distinct transformation answers, found ${uniqueTransformationAnswers.size}`);
const uniqueFillPrompts = new Set(cards.filter((card) => card.exerciseType === 'fill-blank').map((card) => card.prompt));
if (uniqueFillPrompts.size !== 100) errors.push(`expected 100 distinct fill prompts, found ${uniqueFillPrompts.size}`);

// Agreement and structural challenge checks.
cards.filter((card) => card.transformation === 'present-to-past').forEach((card) => {
  const base = allBases.find(({ base: item }) => item.id === card.baseScenarioId)?.base;
  if (!base) return;
  const plural = base.questionBlank === 'Are';
  if (plural && !/\bwere\b/.test(card.answer)) errors.push(`${card.id}: plural BE past answer must use were`);
  if (!plural && !/\bwas\b/.test(card.answer)) errors.push(`${card.id}: singular BE past answer must use was`);
});
cards.filter((card) => card.transformation === 'present-to-continuous').forEach((card) => {
  if (!/\b(?:am|is|are) [a-z]+ing\b/i.test(card.answer)) errors.push(`${card.id}: continuous answer must use BE + V-ing`);
});
cards.filter((card) => card.transformation === 'present-to-wh-question').forEach((card) => {
  if (!/^(?:What|Where|Who|When|Why|How|On which|Which)\b/i.test(card.answer)) errors.push(`${card.id}: WH answer must begin with a valid question word`);
});

const imageUseCounts = countBy(cards, 'imageUrl');
if (Object.keys(imageUseCounts).length !== 50 || !Object.values(imageUseCounts).every((count) => count === 4)) {
  errors.push('each of 50 unique scenario images must be used by exactly four cards');
}

const camelNegative = cards.find((card) => card.prompt === 'A camel ___ water at night. (一隻駱駝不在晚上運水).');
if (!camelNegative || camelNegative.answer !== 'A camel does not carry water at night.' || camelNegative.blankAnswer !== 'does not carry') {
  errors.push('missing or incorrect Chinese-hinted camel negative example');
}
const camelVerb = cards.find((card) => card.prompt === 'A camel ___ water at night. (一隻駱駝在晚上運水).');
if (!camelVerb || camelVerb.answer !== 'A camel carries water at night.' || camelVerb.blankAnswer !== 'carries') {
  errors.push('missing or incorrect Chinese-hinted camel verb-form example');
}
const eatingFruitCards = cards.filter((card) => card.baseScenarioId === 'be-02');
if (eatingFruitCards.length !== 4 || eatingFruitCards.some((card) => !/\b(?:Eating fruit|eating fruit)\b/.test(`${card.prompt} ${card.answer}`))) {
  errors.push('be-02 must consistently use the logical action subject “Eating fruit”');
}
for (const answer of [
  'A camel is carrying water at night.',
  'The sun was bright over the trees yesterday.',
  'The cat is running through the open door.',
  'Who is in my photo?',
  'We are building a routine to break a habit.',
  'My teammates were good at volleyball yesterday.',
  'The writer will cook cabbage and carrots tomorrow.',
  'Who waves at the gate?'
]) {
  if (!cards.some((card) => card.answer === answer)) errors.push(`missing varied grammar answer: ${answer}`);
}
const transformationCards = cards.filter((card) => card.exerciseType === 'transformation');
const withTargetTranslation = transformationCards.filter((card) => card.needsTargetTranslation === true);
const withoutTargetTranslation = transformationCards.filter((card) => card.needsTargetTranslation === false);
if (withTargetTranslation.length !== 75 || withoutTargetTranslation.length !== 25) {
  errors.push(`expected 75 necessary and 25 unnecessary target translations, found ${withTargetTranslation.length} and ${withoutTargetTranslation.length}`);
}
if (withoutTargetTranslation.some((card) => card.transformation !== 'present-to-continuous')) {
  errors.push('target translation may only be omitted for present-to-continuous cards');
}
if (withTargetTranslation.some((card) => !card.translationHint || !card.translationHint.startsWith('改成：'))) {
  errors.push('every necessary target translation must use the 改成： label');
}
if (cards.some((card) => Object.prototype.hasOwnProperty.call(card, 'sourceTranslation'))) {
  errors.push('no card may retain a current-sentence translation');
}
if (cards.filter((card) => card.exerciseType === 'fill-blank').some((card) => !card.chineseHint)) {
  errors.push('all 100 fill-blank cards must include a precise Chinese hint');
}
if (data.generation.uniqueBaseSentences !== 50 || data.generation.uniqueSourceRows !== usedSourceRows.size || data.generation.uniqueSourceWords !== uniqueSourceWords.size) {
  errors.push('generation metadata does not match the computed recombination metrics');
}
if (data.generation.maxBaseSentenceWords !== Math.max(...allBases.map(({ base }) => wordCount(base.present)))) {
  errors.push('generation metadata does not match the computed maximum base sentence length');
}
if (data.generation.maxBaseSentenceWords > MAX_BASE_WORDS) {
  errors.push(`base sentences must be at most ${MAX_BASE_WORDS} words`);
}

if (errors.length) {
  console.error(`Validation failed with ${errors.length} issue(s):`);
  errors.slice(0, 100).forEach((error) => console.error(`  - ${error}`));
  if (errors.length > 100) console.error(`  ... and ${errors.length - 100} more`);
  process.exit(1);
}

console.log(`Validated ${cards.length} recombined cards from ${uniqueSourceWords.size} distinct source words across ${usedSourceRows.size} source rows.`);
console.log('Exercise counts:', exerciseCounts);
console.log('Family counts:', familyCounts);
console.log('Transformation counts:', Object.fromEntries(TRANSFORMATIONS.map((key) => [key, subtypeCounts[key]])));
console.log(`Images: ${Object.keys(imageUseCounts).length} unique scenario URLs, each used four times.`);
console.log('All no-direct-copy, recombination-overlap, vocabulary-diversity, grammar metadata, translation-decision, fill-hint, agreement, semantic-logic, and structural-challenge checks passed.');
