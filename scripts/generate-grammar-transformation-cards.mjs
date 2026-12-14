#!/usr/bin/env node
/**
 * Generate the canonical 200-card mixed grammar worksheet.
 *
 * Fifty newly recombined visual scenarios each produce four cards:
 *   - two structurally demanding transformations (100 total)
 *   - one question / negative fill-in whose blank is always the MAIN VERB (50 total)
 *   - one simple-present fill-in whose blank is the main verb (50 total)
 *
 * The base sentences are NOT copies of 單字庫 rows. Each one recombines the
 * vocabulary and sentence patterns of two live 單字庫 source rows. Every
 * visible sentence is short (at most 8 words) and simple, and no vocabulary
 * marked 「要會認」 (單字庫 column A = -1) may appear.
 * data/grammar-source-bases.mjs records the new sentence and its source-row
 * references; data/grammar-source-sentences.json preserves the exact live
 * source sentences and image metadata.
 * Each sentence gets its own web image from data/grammar-web-images.json
 * (Wikimedia Commons). Those images are not reused anywhere else in the
 * WordGo Data Sheet.
 *
 * The JSON output is the canonical artifact. The target Chinese meaning is
 * shown only when it is needed to make an answer unique. Fill-in prompts use
 * one precise Chinese semantic hint instead of an English verb hint.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BE_BASES, DO_BASES } from '../data/grammar-source-bases.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT, 'data', 'grammar-transformation-cards.json');
const SOURCE_PATH = path.join(ROOT, 'data', 'grammar-source-sentences.json');
const WEB_IMAGE_PATH = path.join(ROOT, 'data', 'grammar-web-images.json');

const TRANSFORMATIONS = [
  { key: 'present-to-continuous', instruction: '改成現在進行式', answerType: 'present-continuous', rule: '改成現在進行式：BE 動詞 + V-ing；主詞與 BE 動詞一致，原有時間與地點保留' },
  { key: 'present-to-past', instruction: '改成過去式', answerType: 'simple-past', rule: '改成一般過去時：BE 動詞依主詞改為 was/were，並依中文目標提示加入正確的過去時間' },
  { key: 'present-to-future', instruction: '改成未來式', answerType: 'future', rule: '改成未來式：will + 原形動詞；BE 動詞用 will be，並依中文目標提示加入正確的未來時間' },
  { key: 'present-to-wh-question', instruction: '改成 WH 疑問句', answerType: 'wh-question', rule: '依中文目標提示改成指定的 WH 疑問句；需要重整助動詞與語序，不是只交換字序和標點' }
];

const sourceEntries = JSON.parse(fs.readFileSync(SOURCE_PATH, 'utf8'));
const webImageEntries = JSON.parse(fs.readFileSync(WEB_IMAGE_PATH, 'utf8'));
const webImageByBase = new Map(webImageEntries.images.map((image) => [image.baseId, image]));
const sourceByRow = new Map(sourceEntries.map((entry) => [entry.sourceRow, entry]));

function promptHint(prompt) {
  const match = String(prompt || '').match(/\(([^()]*)\)/);
  if (!match) throw new Error(`Missing parenthetical hint in prompt: ${prompt}`);
  return match[1];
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
let beSeen = 0;
let doSeen = 0;

/**
 * Judge every transformation card individually.
 *
 * A target Chinese translation is retained only when the English prompt and
 * instruction cannot determine the expected answer uniquely:
 * - continuous: the required BE + V-ing structure is unique, so no translation
 * - past/future: the target time marker is otherwise underspecified
 * - WH question: the WH word and its semantic focus are otherwise ambiguous
 */
function decideTargetTranslation({ transformationKey, answer }) {
  if (transformationKey === 'present-to-continuous') {
    return {
      needsTargetTranslation: false,
      reason: '現在進行式可由原句唯一推導為 BE + V-ing，且原句的時間與地點保留；不需目標翻譯。'
    };
  }

  if (transformationKey === 'present-to-past') {
    return {
      needsTargetTranslation: true,
      reason: '過去式題目未指定目標時間，單憑英文無法判定應使用 yesterday、last week、last year 或其他過去時間；需目標翻譯鎖定時間與 BE 主詞一致。'
    };
  }

  if (transformationKey === 'present-to-future') {
    return {
      needsTargetTranslation: true,
      reason: '未來式題目未指定目標時間，單憑英文無法判定應使用 tomorrow、next week、next year 或其他未來時間；需目標翻譯鎖定時間。'
    };
  }

  const whWord = answer.split(/\s+/)[0];
  const focusDescriptions = {
    What: 'What 與所問對象的範圍',
    Where: 'Where 的地點焦點',
    Who: 'Who 的人物焦點',
    When: 'When 的時間焦點',
    Why: 'Why 的原因焦點',
    How: 'How 的程度或方式焦點'
  };
  const focus = focusDescriptions[whWord] || `${whWord} 的疑問焦點`;
  return {
    needsTargetTranslation: true,
    reason: `WH 疑問句的疑問詞與範圍無法由原句唯一推導；需目標翻譯指定 ${focus}。`
  };
}

function appendBase(base, family) {
  baseId += 1;
  const familyIndex = family === 'be' ? beSeen++ : doSeen++;
  const sources = base.sourceRows.map((row) => {
    const source = sourceByRow.get(row);
    if (!source || !source.imageUrl) throw new Error(`Missing source worksheet row for base ${base.id}: ${row}`);
    return source;
  });
  const webImage = webImageByBase.get(base.id);
  if (!webImage || !webImage.imageUrl) throw new Error(`Missing web image for base ${base.id}`);
  const sourceWords = [...new Set(sources.flatMap((source) => source.sourceWords))];

  function pushCard(fields) {
    cards.push({
      id: cards.length + 1,
      baseId,
      baseScenarioId: base.id,
      grammarFamily: family,
      sourceWords,
      sourceSheetRows: base.sourceRows.slice(),
      sourceSheetRow: base.imageRow,
      imageUrl: webImage.imageUrl,
      imageSourcePage: webImage.sourcePage || '',
      imageLicense: webImage.license || '',
      promptContraction: null,
      answerContraction: null,
      blankAnswer: null,
      targetTranslation: null,
      translationHint: null,
      needsTargetTranslation: false,
      translationDecisionReason: null,
      chineseHint: null,
      ...fields
    });
  }

  function pushTransformation(transformation, answer, targetTranslation) {
    const decision = decideTargetTranslation({ transformationKey: transformation.key, answer });
    pushCard({
      category: `${family}-${transformation.key}`,
      exerciseType: 'transformation',
      transformation: transformation.key,
      promptType: 'simple-present',
      answerType: transformation.answerType,
      instruction: transformation.instruction,
      prompt: base.present,
      answer,
      targetTranslation: decision.needsTargetTranslation ? targetTranslation : null,
      translationHint: decision.needsTargetTranslation ? `改成：${targetTranslation}` : null,
      needsTargetTranslation: decision.needsTargetTranslation,
      translationDecisionReason: decision.reason,
      rule: transformation.rule
    });
  }

  if (family === 'do') {
    pushTransformation(TRANSFORMATIONS[0], base.continuousAnswer, base.continuousZh);
    pushTransformation(
      TRANSFORMATIONS[familyIndex < 13 ? 2 : 3],
      familyIndex < 13 ? base.futureAnswer : base.whQuestion,
      familyIndex < 13 ? base.futureZh : base.whZh
    );
  } else {
    pushTransformation(TRANSFORMATIONS[1], base.pastAnswer, base.pastZh);
    pushTransformation(
      TRANSFORMATIONS[familyIndex < 12 ? 2 : 3],
      familyIndex < 12 ? base.futureAnswer : base.whQuestion,
      familyIndex < 12 ? base.futureZh : base.whZh
    );
  }

  // 填空題的空格一律落在主要動詞上，答案永遠是完整英文句子。
  //   BE 家族：BE 動詞本身就是主要動詞（疑問句形式）。
  //   Do/Does 家族：助動詞 do/does 直接顯示，句子只挖主要動詞。
  const isBeFamily = family === 'be';
  const mainVerbPrompt = isBeFamily ? base.questionPrompt : base.negativePrompt;
  const mainVerbHint = promptHint(mainVerbPrompt);
  pushCard({
    category: isBeFamily ? 'be-fill-question' : 'do-fill-negative',
    exerciseType: 'fill-blank',
    transformation: isBeFamily ? 'fill-question' : 'fill-negative',
    promptType: isBeFamily ? 'question' : 'negative',
    answerType: isBeFamily ? 'question' : 'negative',
    instruction: isBeFamily ? '填入正確的 BE 或助動詞' : '填入正確動詞形式',
    targetTranslation: mainVerbHint,
    chineseHint: mainVerbHint,
    blankAnswer: isBeFamily ? base.questionBlank : base.negativeBlank,
    prompt: mainVerbPrompt,
    answer: isBeFamily ? base.questionAnswer : base.negativeAnswer,
    rule: isBeFamily
      ? '依括號內中文選 am/is/are；BE 動詞就是這句的主要動詞，不可使用 do/does'
      : '空格要填完整的否定動詞片語：助動詞 do/does + not + 主要動詞原形'
  });

  pushCard({
    category: `${family}-fill-verb-form`,
    exerciseType: 'fill-blank',
    transformation: 'fill-verb-form',
    promptType: 'simple-present',
    answerType: 'simple-present',
    instruction: '填入正確動詞形式',
    targetTranslation: promptHint(base.formPrompt),
    chineseHint: promptHint(base.formPrompt),
    blankAnswer: base.formBlank,
    prompt: base.formPrompt,
    answer: base.formAnswer,
    rule: family === 'be'
      ? '依括號內中文與主詞選 am/is/are；BE 動詞就是這句的主要動詞'
      : '依括號內中文與主詞判斷主要動詞形式；第三人稱單數需 -s/-es'
  });
}

for (let index = 0; index < BE_BASES.length; index++) {
  if (index % 2 === 0) {
    appendBase(BE_BASES[beSeen], 'be');
    appendBase(DO_BASES[doSeen], 'do');
  } else {
    appendBase(DO_BASES[doSeen], 'do');
    appendBase(BE_BASES[beSeen], 'be');
  }
}

const shuffled = seededShuffle(cards, 20260713);
shuffled.forEach((card, index) => { card.id = index + 1; });

const wordCount = (text) => String(text || '').trim().split(/\s+/).filter(Boolean).length;
const baseSentences = [...new Set(cards.filter((card) => card.exerciseType === 'transformation').map((card) => card.prompt))];
const transformationAnswers = cards.filter((card) => card.exerciseType === 'transformation').map((card) => card.answer);

const output = {
  schemaVersion: 13,
  title: '單字庫詞彙重新排列組合的簡短句型轉換與精確中文提示填空混合練習',
  sourceSheet: '單字庫（72 個來源列，重新組合為 50 個簡短新情境）',
  generation: {
    baseSentenceCount: 50,
    cardsPerBase: 4,
    transformationCards: 100,
    fillBlankCards: 100,
    totalCards: 200,
    uniqueBaseImages: new Set(cards.map((card) => card.imageUrl)).size,
    uniqueBaseSentences: baseSentences.length,
    uniqueSourceRows: new Set(cards.flatMap((card) => card.sourceSheetRows)).size,
    uniqueSourceWords: new Set(cards.flatMap((card) => card.sourceWords)).size,
    maxBaseSentenceWords: Math.max(...baseSentences.map(wordCount)),
    maxTransformationAnswerWords: Math.max(...transformationAnswers.map(wordCount)),
    challengePolicy: '句型轉換必須改變時態、助動詞結構或問句形式；不得只增刪 not 或交換字序與標點',
    translationPolicy: '題目不顯示目前句翻譯；100 題句型轉換逐一判定，只有無法唯一推導答案時才提供「改成：…」目標翻譯',
    fillBlankPolicy: '填空題直接提供唯一且精確的中文語意，不提供英文動詞提示；題目指示不寫「依中文提示」；每題只有一個空格，BE 家族挖掉 BE 動詞，Do/Does 家族挖掉整個動詞片語（否定句連同助動詞 do/does 與 not 一起挖空），其餘英文字全部完整呈現，答案欄永遠是完整英文句子',
    vocabularyPolicy: '50 個情境均為新句；每題從 2 個 單字庫來源列重新組合詞彙、句型與語意，不得直接複製來源列句子',
    simplicityPolicy: '每個可見題目最多 8 個字、單一子句、不含從屬子句；轉換答案最多 11 個字',
    hardWordPolicy: '不得出現單字庫 column A = -1 的「要會認」詞彙',
    sourceFidelityPolicy: '來源列、原始圖片與詞彙來源保留供教師稽核，但對外題目句子必須與完整 單字庫句子索引不相等',
    reviewDataPolicy: 'D 不熟程度與 G 最後複習日期全部清空'
  },
  cards: shuffled
};

fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(`Wrote ${OUTPUT_PATH} (${output.cards.length} cards, ${output.generation.uniqueBaseImages} base images, ${output.generation.uniqueSourceRows} source rows)`);
