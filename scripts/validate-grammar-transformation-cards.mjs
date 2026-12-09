#!/usr/bin/env node
/** Validate the 200 mixed transformation/fill-in cards and their image metadata. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_PATH = path.join(ROOT, 'data', 'grammar-transformation-cards.json');
const IMAGE_PATH = path.join(ROOT, 'data', 'grammar-transformation-images.json');
const EXPECTED_CATEGORY_COUNTS = {
  'be-affirmative-to-negative': 13,
  'be-affirmative-to-question': 13,
  'be-negative-to-question': 12,
  'be-question-to-affirmative': 12,
  'do-affirmative-to-negative': 12,
  'do-affirmative-to-question': 12,
  'do-negative-to-question': 13,
  'do-question-to-affirmative': 13,
  'be-fill-auxiliary': 25,
  'be-fill-verb-form': 25,
  'do-fill-auxiliary': 25,
  'do-fill-verb-form': 25
};
const DIRECTIONS = ['affirmative-to-negative', 'affirmative-to-question', 'negative-to-question', 'question-to-affirmative'];

function countBy(cards, field) {
  const counts = {};
  cards.forEach((card) => { counts[card[field]] = (counts[card[field]] || 0) + 1; });
  return counts;
}

const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
const images = JSON.parse(fs.readFileSync(IMAGE_PATH, 'utf8'));
const errors = [];
const cards = Array.isArray(data.cards) ? data.cards : [];

if (data.schemaVersion !== 3) errors.push(`schemaVersion must be 3, found ${data.schemaVersion}`);
if (cards.length !== 200) errors.push(`expected 200 cards, found ${cards.length}`);
if (images.length !== 50) errors.push(`expected 50 image scenarios, found ${images.length}`);

const ids = new Set();
const prompts = new Set();
const baseSets = new Map();
const categoryCounts = countBy(cards, 'category');
const subtypeCounts = countBy(cards, 'transformation');
const exerciseCounts = countBy(cards, 'exerciseType');
const familyCounts = countBy(cards, 'grammarFamily');
const allowedImageUrls = new Set(images.map((entry) => entry.imageUrl));

cards.forEach((card, index) => {
  const label = `card ${card.id || index + 1}`;
  if (card.id !== index + 1 || ids.has(card.id)) errors.push(`${label}: invalid or duplicate id`);
  ids.add(card.id);
  for (const field of ['baseId', 'category', 'grammarFamily', 'exerciseType', 'transformation', 'promptType', 'answerType', 'instruction', 'prompt', 'answer', 'rule', 'imageUrl']) {
    if (card[field] === undefined || card[field] === null || card[field] === '') errors.push(`${label}: missing ${field}`);
  }
  if (!Array.isArray(card.sourceWords) || card.sourceWords.length === 0) errors.push(`${label}: missing sourceWords`);
  if (!/[.?!]$/.test(card.prompt || '') || !/[.?!]$/.test(card.answer || '')) errors.push(`${label}: missing terminal punctuation`);
  if (/\s\/\s/.test(card.answer || '')) errors.push(`${label}: multiple alternatives in answer`);
  if (!/^https:\/\//.test(card.imageUrl || '') || /drive\.google\.com/.test(card.imageUrl || '')) errors.push(`${label}: invalid image URL`);
  if (!allowedImageUrls.has(card.imageUrl)) errors.push(`${label}: image not present in canonical image map`);
  if (card.exerciseType === 'fill-blank') {
    if (!card.prompt.includes('___') || card.answer.includes('___') || !card.blankAnswer) errors.push(`${label}: invalid fill blank`);
  } else if (card.exerciseType === 'transformation') {
    if (card.prompt.includes('___') || card.blankAnswer !== null) errors.push(`${label}: unexpected blank metadata`);
  } else errors.push(`${label}: unknown exerciseType ${card.exerciseType}`);

  const completePrompt = `${card.prompt} (${card.instruction})`;
  if (prompts.has(completePrompt)) errors.push(`${label}: duplicate complete prompt`);
  prompts.add(completePrompt);
  if (!baseSets.has(card.baseId)) baseSets.set(card.baseId, []);
  baseSets.get(card.baseId).push(card);
});

Object.entries(EXPECTED_CATEGORY_COUNTS).forEach(([category, expected]) => {
  if (categoryCounts[category] !== expected) errors.push(`${category}: expected ${expected}, found ${categoryCounts[category] || 0}`);
});
DIRECTIONS.forEach((direction) => {
  if (subtypeCounts[direction] !== 25) errors.push(`${direction}: expected 25, found ${subtypeCounts[direction] || 0}`);
});
if (subtypeCounts['fill-auxiliary'] !== 50 || subtypeCounts['fill-verb-form'] !== 50) errors.push('fill subtypes must each contain 50 cards');
if (exerciseCounts.transformation !== 100 || exerciseCounts['fill-blank'] !== 100) errors.push('expected 100 transformation and 100 fill-blank cards');
if (familyCounts.be !== 100 || familyCounts.do !== 100) errors.push('expected 100 BE and 100 Do/Does cards');
if (baseSets.size !== 50) errors.push(`expected 50 base sets, found ${baseSets.size}`);
baseSets.forEach((set, id) => {
  if (set.length !== 4 || set.filter((card) => card.exerciseType === 'transformation').length !== 2 ||
      set.filter((card) => card.transformation === 'fill-auxiliary').length !== 1 ||
      set.filter((card) => card.transformation === 'fill-verb-form').length !== 1) {
    errors.push(`base ${id}: expected two transformations and both fill types`);
  }
  if (new Set(set.map((card) => card.imageUrl)).size !== 1) errors.push(`base ${id}: inconsistent scenario image`);
});

const imageUseCounts = countBy(cards, 'imageUrl');
if (Object.keys(imageUseCounts).length !== 50 || !Object.values(imageUseCounts).every((count) => count === 4)) {
  errors.push('each of 50 unique scenario images must be used by exactly four cards');
}

const carrotAuxiliary = cards.find((card) => card.prompt === 'She ___ not like carrots.');
if (!carrotAuxiliary || carrotAuxiliary.answer !== 'She does not like carrots.' || carrotAuxiliary.blankAnswer !== 'does') {
  errors.push('missing or incorrect She ___ not like carrots example');
}
const carrotVerb = cards.find((card) => card.prompt === 'She ___ (like) carrots.');
if (!carrotVerb || carrotVerb.answer !== 'She likes carrots.' || carrotVerb.blankAnswer !== 'likes') {
  errors.push('missing or incorrect third-person carrot verb-form example');
}
for (const answer of ['He goes to school.', 'She has a dog.', 'The children play soccer.', 'Tom and Amy watch birds.']) {
  if (!cards.some((card) => card.answer === answer)) errors.push(`missing varied grammar answer: ${answer}`);
}

if (errors.length) {
  console.error(`Validation failed with ${errors.length} issue(s):`);
  errors.slice(0, 100).forEach((error) => console.error(`  - ${error}`));
  if (errors.length > 100) console.error(`  ... and ${errors.length - 100} more`);
  process.exit(1);
}

console.log(`Validated ${cards.length} teacher-curated cards.`);
console.log('Exercise counts:', exerciseCounts);
console.log('Family counts:', familyCounts);
console.log('Transformation counts:', Object.fromEntries(DIRECTIONS.map((key) => [key, subtypeCounts[key]])));
console.log(`Images: ${Object.keys(imageUseCounts).length} unique scenario URLs, each used four times.`);
console.log('All grammar metadata, image, fill-blank, and targeted-error checks passed.');
