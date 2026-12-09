#!/usr/bin/env node
/**
 * Generate the canonical 200-card mixed grammar worksheet.
 *
 * Fifty visual scenarios each produce four cards:
 *   - two sentence transformations (100 total)
 *   - one BE / do-does auxiliary fill-in (50 total)
 *   - one BE / main-verb form fill-in (50 total)
 *
 * The JSON output is the canonical artifact. Images are researched separately
 * and mapped by affirmative sentence in data/grammar-transformation-images.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT, 'data', 'grammar-transformation-cards.json');
const IMAGE_PATH = path.join(ROOT, 'data', 'grammar-transformation-images.json');

const BE_BASES = [
  { subject: 'I', be: 'am', complement: 'tired', sourceWords: ['tired'] },
  { subject: 'You', be: 'are', complement: 'hungry', sourceWords: ['hungry'] },
  { subject: 'He', be: 'is', complement: 'angry', sourceWords: ['angry'] },
  { subject: 'She', be: 'is', complement: 'a nurse', sourceWords: ['nurse'] },
  { subject: 'It', be: 'is', complement: 'sunny', sourceWords: ['sunny'] },
  { subject: 'We', be: 'are', complement: 'busy', sourceWords: ['busy'] },
  { subject: 'They', be: 'are', complement: 'free', sourceWords: ['free'] },
  { subject: 'My brother', be: 'is', complement: 'tall', sourceWords: ['brother', 'tall'] },
  { subject: 'My grandma', be: 'is', complement: 'sick', sourceWords: ['grandmother (grandma)', 'sick'] },
  { subject: 'The doctor', be: 'is', complement: 'tired', sourceWords: ['doctor', 'tired'] },
  { subject: 'The weather', be: 'is', complement: 'wet', sourceWords: ['weather', 'wet'] },
  { subject: 'The eggs', be: 'are', complement: 'fresh', sourceWords: ['egg', 'fresh'] },
  { subject: 'The juice', be: 'is', complement: 'delicious', sourceWords: ['juice', 'delicious'] },
  { subject: 'My shoes', be: 'are', complement: 'dirty', sourceWords: ['shoes', 'dirty'] },
  { subject: 'My clothes', be: 'are', complement: 'clean', sourceWords: ['clothes', 'clean'] },
  { subject: 'The picture', be: 'is', complement: 'beautiful', sourceWords: ['picture', 'beautiful'] },
  { subject: 'The music', be: 'is', complement: 'loud', sourceWords: ['music', 'loud'] },
  { subject: 'The robot', be: 'is', complement: 'friendly', sourceWords: ['robot', 'friendly'] },
  { subject: 'The duck', be: 'is', complement: 'angry', sourceWords: ['duck', 'angry'] },
  { subject: 'The vegetable', be: 'is', complement: 'raw', sourceWords: ['vegetable', 'raw'] },
  { subject: 'The camera', be: 'is', complement: 'heavy', sourceWords: ['camera', 'heavy'] },
  { subject: 'The bike', be: 'is', complement: 'old', sourceWords: ['bike', 'old'] },
  { subject: 'The computer', be: 'is', complement: 'slow', sourceWords: ['computer', 'slow'] },
  { subject: 'The story', be: 'is', complement: 'sad', sourceWords: ['story', 'sad'] },
  { subject: 'The game', be: 'is', complement: 'wonderful', sourceWords: ['game', 'wonderful'] }
];

const DO_BASES = [
  { subject: 'I', verb: 'study', thirdVerb: 'studies', complement: 'Chinese', sourceWords: ['study', 'Chinese'] },
  { subject: 'You', verb: 'clean', thirdVerb: 'cleans', complement: 'your bedroom', sourceWords: ['bedroom', 'clean'] },
  { subject: 'He', verb: 'study', thirdVerb: 'studies', complement: 'math', sourceWords: ['study', 'math'] },
  { subject: 'She', verb: 'like', thirdVerb: 'likes', complement: 'carrots', sourceWords: ['like', 'carrot'] },
  { subject: 'We', verb: 'dance', thirdVerb: 'dances', complement: 'at the party', sourceWords: ['dance'] },
  { subject: 'They', verb: 'draw', thirdVerb: 'draws', complement: 'a robot', sourceWords: ['draw', 'robot'] },
  { subject: 'Tom', verb: 'swim', thirdVerb: 'swims', complement: 'on Monday', sourceWords: ['swim', 'Monday'] },
  { subject: 'Amy', verb: 'jump', thirdVerb: 'jumps', complement: 'on Sunday', sourceWords: ['jump', 'Sunday'] },
  { subject: 'The children', usesDo: true, verb: 'play', thirdVerb: 'plays', complement: 'soccer', sourceWords: ['children', 'play', 'soccer'] },
  { subject: 'Tom and Amy', usesDo: true, verb: 'watch', thirdVerb: 'watches', complement: 'birds', sourceWords: ['watch', 'bird'] },
  { subject: 'He', verb: 'walk', thirdVerb: 'walks', complement: 'to the library', sourceWords: ['walk', 'library'] },
  { subject: 'She', verb: 'call', thirdVerb: 'calls', complement: 'her grandma', sourceWords: ['call', 'grandmother (grandma)'] },
  { subject: 'The cat', verb: 'catch', thirdVerb: 'catches', complement: 'mice', sourceWords: ['cat', 'catch', 'mouse'] },
  { subject: 'My sister', verb: 'read', thirdVerb: 'reads', complement: 'stories', sourceWords: ['sister', 'read', 'story'] },
  { subject: 'He', verb: 'go', thirdVerb: 'goes', complement: 'to school', sourceWords: ['go', 'school'] },
  { subject: 'She', verb: 'have', thirdVerb: 'has', complement: 'a dog', sourceWords: ['have', 'dog'] },
  { subject: 'He', verb: 'catch', thirdVerb: 'catches', complement: 'the rabbit', sourceWords: ['catch', 'rabbit'] },
  { subject: 'She', verb: 'feel', thirdVerb: 'feels', complement: 'sick today', sourceWords: ['feel', 'sick'] },
  { subject: 'We', verb: 'keep', thirdVerb: 'keeps', complement: 'the computer clean', sourceWords: ['keep', 'clean', 'computer'] },
  { subject: 'They', verb: 'move', thirdVerb: 'moves', complement: 'the heavy rock', sourceWords: ['move', 'heavy', 'rock'] },
  { subject: 'I', verb: 'pay', thirdVerb: 'pays', complement: 'for the camera', sourceWords: ['pay', 'camera'] },
  { subject: 'You', verb: 'pick', thirdVerb: 'picks', complement: 'the fruit', sourceWords: ['pick', 'fruit'] },
  { subject: 'He', verb: 'push', thirdVerb: 'pushes', complement: 'the heavy door', sourceWords: ['push', 'heavy', 'door'] },
  { subject: 'She', verb: 'stay', thirdVerb: 'stays', complement: 'in the library tonight', sourceWords: ['stay', 'library'] },
  { subject: 'We', verb: 'talk', thirdVerb: 'talks', complement: 'about the game', sourceWords: ['talk', 'game'] }
];

const DIRECTIONS = [
  { key: 'affirmative-to-negative', instruction: '轉成否定句' },
  { key: 'affirmative-to-question', instruction: '轉成疑問句' },
  { key: 'negative-to-question', instruction: '轉成疑問句' },
  { key: 'question-to-affirmative', instruction: '轉成肯定句' }
];

const imageEntries = JSON.parse(fs.readFileSync(IMAGE_PATH, 'utf8'));
const imageBySentence = new Map(imageEntries.map((entry) => [entry.sentence, entry]));

function lowerFirst(text) {
  if (!text || text === 'I') return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function beAuxiliary(be) {
  if (be === 'am') return 'Am';
  if (be === 'are') return 'Are';
  return 'Is';
}

function beAffirmative(base) {
  return `${base.subject} ${base.be} ${base.complement}.`;
}

function beNegative(base, contracted = false) {
  if (!contracted) return `${base.subject} ${base.be} not ${base.complement}.`;
  if (base.be === 'am') return `I'm not ${base.complement}.`;
  if (base.be === 'are') return `${base.subject} aren't ${base.complement}.`;
  return `${base.subject} isn't ${base.complement}.`;
}

function beQuestion(base) {
  return `${beAuxiliary(base.be)} ${lowerFirst(base.subject)} ${base.complement}?`;
}

function doUsesDo(base) {
  if (typeof base.usesDo === 'boolean') return base.usesDo;
  return ['I', 'You', 'We', 'They'].includes(base.subject);
}

function doAffirmative(base) {
  return `${base.subject} ${doUsesDo(base) ? base.verb : base.thirdVerb} ${base.complement}.`;
}

function doNegative(base, contracted = false) {
  const auxiliary = doUsesDo(base) ? 'do' : 'does';
  const negativeAuxiliary = contracted
    ? (auxiliary === 'do' ? "don't" : "doesn't")
    : `${auxiliary} not`;
  return `${base.subject} ${negativeAuxiliary} ${base.verb} ${base.complement}.`;
}

function doQuestion(base) {
  return `${doUsesDo(base) ? 'Do' : 'Does'} ${lowerFirst(base.subject)} ${base.verb} ${base.complement}?`;
}

function buildTransformationRule(family, direction) {
  if (family === 'be') {
    if (direction === 'affirmative-to-negative') return 'BE 動詞後加入 not；其餘部分不變';
    if (direction === 'affirmative-to-question') return 'BE 疑問句：Am/Is/Are + 主詞 + 原句其餘部分';
    if (direction === 'negative-to-question') return '否定句改疑問句：移除 not，把 BE 移到句首';
    return '疑問句改肯定句：還原與主詞一致的 BE';
  }
  if (direction === 'affirmative-to-negative') return '一般動詞否定句：do/does not + 原形動詞；不可使用 is/am/are';
  if (direction === 'affirmative-to-question') return 'Do/Does + 主詞 + 原形動詞；第三人稱單數用 Does';
  if (direction === 'negative-to-question') return '移除 do/does not，把 Do/Does 移到句首，主要動詞用原形';
  return '疑問句改肯定句：移除 Do/Does，並還原第三人稱單數的 -s/-es 或 has';
}

function seededShuffle(items, seed) {
  const result = items.slice();
  let state = seed >>> 0;
  for (let i = result.length - 1; i > 0; i--) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const cards = [];
let baseId = 0;

function appendBase(base, family) {
  baseId += 1;
  const affirmative = family === 'be' ? beAffirmative(base) : doAffirmative(base);
  const question = family === 'be' ? beQuestion(base) : doQuestion(base);
  const expandedNegative = family === 'be' ? beNegative(base, false) : doNegative(base, false);
  const image = imageBySentence.get(affirmative);
  if (!image || !image.imageUrl) throw new Error(`Missing researched image for base ${baseId}: ${affirmative}`);

  function pushCard(fields) {
    cards.push({
      id: cards.length + 1,
      baseId,
      grammarFamily: family,
      sourceWords: base.sourceWords.slice(),
      imageUrl: image.imageUrl,
      imageSourcePage: image.sourcePage || '',
      imageLicense: image.license || '',
      promptContraction: null,
      answerContraction: null,
      blankAnswer: null,
      ...fields
    });
  }

  // Alternate direction pairs so every direction has 25 cards and every base
  // still contains two distinct transformations.
  const directions = baseId % 2 === 1
    ? [DIRECTIONS[0], DIRECTIONS[1]]
    : [DIRECTIONS[2], DIRECTIONS[3]];
  directions.forEach((direction) => {
    let prompt = affirmative;
    let answer = question;
    let promptContraction = null;
    let answerContraction = null;
    if (direction.key === 'affirmative-to-negative') {
      answerContraction = baseId % 4 === 1 ? 'expanded' : 'contracted';
      answer = family === 'be'
        ? beNegative(base, answerContraction === 'contracted')
        : doNegative(base, answerContraction === 'contracted');
    } else if (direction.key === 'negative-to-question') {
      promptContraction = baseId % 4 === 0 ? 'expanded' : 'contracted';
      prompt = family === 'be'
        ? beNegative(base, promptContraction === 'contracted')
        : doNegative(base, promptContraction === 'contracted');
    } else if (direction.key === 'question-to-affirmative') {
      prompt = question;
      answer = affirmative;
    }
    pushCard({
      category: `${family}-${direction.key}`,
      exerciseType: 'transformation',
      transformation: direction.key,
      promptType: direction.key === 'negative-to-question' ? 'negative' : direction.key === 'question-to-affirmative' ? 'question' : 'affirmative',
      answerType: direction.key === 'affirmative-to-negative' ? 'negative' : direction.key === 'question-to-affirmative' ? 'affirmative' : 'question',
      instruction: direction.instruction,
      prompt,
      answer,
      rule: buildTransformationRule(family, direction.key),
      promptContraction,
      answerContraction
    });
  });

  // Auxiliary fill: action verbs require do/does, never BE. The carrot example
  // intentionally uses "She ___ not like carrots." to target the observed error.
  const auxiliaryIsQuestion = family === 'do' ? baseId % 3 === 0 : baseId % 2 === 0;
  pushCard({
    category: `${family}-fill-auxiliary`,
    exerciseType: 'fill-blank',
    transformation: 'fill-auxiliary',
    promptType: auxiliaryIsQuestion ? 'question' : 'negative',
    answerType: auxiliaryIsQuestion ? 'question' : 'negative',
    instruction: '填入正確的 BE 或助動詞',
    blankAnswer: family === 'be' ? base.be : (doUsesDo(base) ? 'do' : 'does'),
    prompt: auxiliaryIsQuestion
      ? (family === 'be' ? `___ ${lowerFirst(base.subject)} ${base.complement}?` : `___ ${lowerFirst(base.subject)} ${base.verb} ${base.complement}?`)
      : (family === 'be' ? `${base.subject} ___ not ${base.complement}.` : `${base.subject} ___ not ${base.verb} ${base.complement}.`),
    answer: auxiliaryIsQuestion ? question : expandedNegative,
    rule: family === 'be'
      ? '依主詞選 am/is/are；這裡沒有一般動詞，不可使用 do/does'
      : '一般動詞的否定／疑問使用 do/does，不用 is/am/are；後面的主要動詞保持原形'
  });

  // Verb-form fill: alternate affirmative, question, and negative contexts so
  // learners must decide both when -s/-es is needed and when do/does removes it.
  const formVariant = family === 'be' ? (baseId % 2 === 0 ? 'affirmative' : 'question') : ['question', 'affirmative', 'negative'][baseId % 3];
  let formPrompt;
  let formAnswer;
  if (formVariant === 'affirmative') {
    formPrompt = family === 'be'
      ? `${base.subject} ___ ${base.complement}.`
      : `${base.subject} ___ (${base.verb}) ${base.complement}.`;
    formAnswer = affirmative;
  } else if (formVariant === 'negative') {
    formPrompt = `${base.subject} ${doUsesDo(base) ? 'do' : 'does'} not ___ (${base.verb}) ${base.complement}.`;
    formAnswer = expandedNegative;
  } else {
    formPrompt = family === 'be'
      ? `___ ${lowerFirst(base.subject)} ${base.complement}?`
      : `${doUsesDo(base) ? 'Do' : 'Does'} ${lowerFirst(base.subject)} ___ (${base.verb}) ${base.complement}?`;
    formAnswer = question;
  }
  pushCard({
    category: `${family}-fill-verb-form`,
    exerciseType: 'fill-blank',
    transformation: 'fill-verb-form',
    promptType: formVariant,
    answerType: formVariant,
    instruction: '填入正確動詞形式',
    blankAnswer: family === 'be'
      ? base.be
      : (formVariant === 'affirmative' ? (doUsesDo(base) ? base.verb : base.thirdVerb) : base.verb),
    prompt: formPrompt,
    answer: formAnswer,
    rule: family === 'be'
      ? 'BE 依主詞選 am/is/are；not 或疑問語序不會把 BE 改成 do/does'
      : '肯定句注意第三人稱單數 -s/-es 或 has；do/does 後的主要動詞一律用原形，不加 s'
  });
}

let beIndex = 0;
let doIndex = 0;
for (let index = 0; index < BE_BASES.length; index++) {
  if (index % 2 === 0) {
    appendBase(BE_BASES[beIndex++], 'be');
    appendBase(DO_BASES[doIndex++], 'do');
  } else {
    appendBase(DO_BASES[doIndex++], 'do');
    appendBase(BE_BASES[beIndex++], 'be');
  }
}

const shuffled = seededShuffle(cards, 20261209);
shuffled.forEach((card, index) => { card.id = index + 1; });

const output = {
  schemaVersion: 3,
  title: 'BE、Do/Does、動詞形式與填空混合練習',
  sourceSheet: '單字庫（沿用情境）＋教師新增情境',
  generation: {
    baseSentenceCount: 50,
    cardsPerBase: 4,
    transformationCards: 100,
    fillBlankCards: 100,
    totalCards: 200,
    uniqueBaseImages: new Set(cards.map((card) => card.imageUrl)).size,
    reviewDataPolicy: 'D 不熟程度與 G 最後複習日期全部清空'
  },
  cards: shuffled
};

fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(`Wrote ${OUTPUT_PATH} (${output.cards.length} cards, ${output.generation.uniqueBaseImages} base images)`);
