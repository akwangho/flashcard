/**
 * Tests for the 200-card mixed grammar transformation worksheet and its phased reveal.
 * Spec: openspec/specs/grammar-transformation/spec.md
 */

var fs = require('fs');
var path = require('path');
var vm = require('vm');
var setup = require('./setup');

var ROOT = path.join(__dirname, '..');
var DATA_PATH = path.join(ROOT, 'data', 'grammar-transformation-cards.json');
var LIVE_INDEX_PATH = path.join(ROOT, 'data', 'grammar-live-source-index.json');
var WEB_IMAGE_PATH = path.join(ROOT, 'data', 'grammar-web-images.json');
var SHEET_IMAGE_INDEX_PATH = path.join(ROOT, 'data', 'grammar-sheet-image-index.json');
var HARD_WORDS_PATH = path.join(ROOT, 'data', 'grammar-hard-words.json');
var SEED_PATH = path.join(ROOT, 'grammarFlashcards.gs');
var MAINTENANCE_PATH = path.join(ROOT, 'grammarSheetMaintenance.gs');
var SEMANTIC_CORRECTIONS_PATH = path.join(ROOT, 'data', 'grammar-semantic-corrections.json');
var SEMANTIC_CORRECTIONS_SEED_PATH = path.join(ROOT, 'grammarSemanticCorrections.gs');

function loadCardData() {
  return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
}

function loadSeedModule() {
  var source = fs.readFileSync(SEED_PATH, 'utf8');
  var sandbox = {
    console: { log: function() {}, error: function() {} },
    SpreadsheetApp: {}
  };
  vm.createContext(sandbox);
  vm.runInContext(
    source + '\nthis.__cards = GRAMMAR_TRANSFORMATION_CARDS;' +
    'this.__rows = buildGrammarTransformationRows_();',
    sandbox
  );
  return sandbox;
}

function loadMaintenanceModule() {
  var source = fs.readFileSync(SEMANTIC_CORRECTIONS_SEED_PATH, 'utf8') + '\n' +
    fs.readFileSync(MAINTENANCE_PATH, 'utf8');
  var sandbox = {
    console: { log: function() {}, error: function() {} },
    SpreadsheetApp: {}
  };
  vm.createContext(sandbox);
  vm.runInContext(
    source + '\nthis.__removeFillInstruction = removeGrammarTransformationFillInstruction_;' +
    'this.__semanticCorrections = GRAMMAR_SEMANTIC_CORRECTIONS;' +
    'this.__correctSemanticLogic = correctGrammarTransformationSemanticLogic_;',
    sandbox
  );
  return sandbox;
}

function countBy(cards, field) {
  var counts = {};
  cards.forEach(function(card) {
    counts[card[field]] = (counts[card[field]] || 0) + 1;
  });
  return counts;
}

describe('grammar transformation dataset', function() {
  var data;

  beforeEach(function() {
    data = loadCardData();
  });

  test('contains 100 structural transformations and 100 Chinese-hinted fill-ins across BE and Do/Does', function() {
    expect(data.schemaVersion).toBe(13);
    expect(data.cards).toHaveLength(200);
    expect(countBy(data.cards, 'exerciseType')).toEqual({ transformation: 100, 'fill-blank': 100 });
    expect(countBy(data.cards, 'grammarFamily')).toEqual({ be: 100, do: 100 });
    expect(countBy(data.cards, 'transformation')).toEqual({
      'present-to-continuous': 25,
      'present-to-past': 25,
      'present-to-future': 25,
      'present-to-wh-question': 25,
      'fill-question': 25,
      'fill-negative': 25,
      'fill-verb-form': 50
    });
  });

  test('has unique prompts and two transformations plus both fill types per scenario', function() {
    expect(new Set(data.cards.map(function(card) { return card.id; })).size).toBe(200);
    expect(new Set(data.cards.map(function(card) {
      var hint = card.translationHint;
      return card.prompt + (hint ? ' (' + hint + ')' : '') + ' (' + card.instruction + ')';
    })).size).toBe(200);
    var baseSets = {};
    data.cards.forEach(function(card) {
      if (!baseSets[card.baseId]) baseSets[card.baseId] = [];
      baseSets[card.baseId].push(card);
      expect(card.answer).not.toMatch(/\s\/\s/);
      if (card.exerciseType === 'fill-blank') {
        expect(card.prompt).toContain('___');
        expect(card.answer).not.toContain('___');
        expect(card.blankAnswer).toBeTruthy();
      }
    });
    expect(Object.keys(baseSets)).toHaveLength(50);
    Object.keys(baseSets).forEach(function(id) {
      var set = baseSets[id];
      expect(set).toHaveLength(4);
      expect(set.filter(function(card) { return card.exerciseType === 'transformation'; })).toHaveLength(2);
      expect(set.filter(function(card) { return card.transformation === 'fill-question' || card.transformation === 'fill-negative'; })).toHaveLength(1);
      expect(set.filter(function(card) { return card.transformation === 'fill-verb-form'; })).toHaveLength(1);
    });
  });

  test('uses direct Chinese hints and requires structural transformations', function() {
    var negative = data.cards.find(function(card) { return card.prompt === 'A camel ___ water at night. (一隻駱駝不在晚上運水).'; });
    expect(negative.answer).toBe('A camel does not carry water at night.');
    expect(negative.blankAnswer).toBe('does not carry');
    var thirdPerson = data.cards.find(function(card) { return card.prompt === 'A camel ___ water at night. (一隻駱駝在晚上運水).'; });
    expect(thirdPerson.answer).toBe('A camel carries water at night.');
    expect(thirdPerson.blankAnswer).toBe('carries');
    var beFill = data.cards.find(function(card) { return card.prompt === 'The sun ___ bright over the trees. (太陽在樹林上方很亮).'; });
    expect(beFill.answer).toBe('The sun is bright over the trees.');
    expect(beFill.blankAnswer).toBe('is');
    data.cards.filter(function(card) { return card.exerciseType === 'fill-blank'; }).forEach(function(card) {
      expect(card.chineseHint).toMatch(/[\u3400-\u9fff]/);
      expect(card.targetTranslation).toBe(card.chineseHint);
      expect(card.translationHint).toBeNull();
      expect(card.needsTargetTranslation).toBe(false);
      expect(card.translationDecisionReason).toBeNull();
      expect(card.instruction).not.toContain('依中文提示');
      var parenthetical = (card.prompt.match(/\(([^()]*)\)/g) || [''])[0];
      expect(parenthetical).toMatch(/[\u3400-\u9fff]/);
    });
    var transformations = data.cards.filter(function(card) { return card.exerciseType === 'transformation'; });
    data.cards.filter(function(card) { return card.exerciseType === 'fill-blank'; }).forEach(function(card) {
      // 答案欄永遠是完整英文句子，空格落在主要動詞上。
      expect(card.answer).toMatch(/[.?!]$/);
      expect(card.answer).toContain(card.blankAnswer);
      if (card.transformation === 'fill-negative') {
        expect(card.blankAnswer).toMatch(/^(?:do|does) not [a-z]+$/);
      } else {
        expect(card.blankAnswer).toMatch(/^[A-Za-z]+$/);
      }
      expect(card.prompt.split('___')).toHaveLength(2);
      // 除了動詞以外，其餘英文字必須完整呈現。
      var promptWithoutHint = card.prompt.replace(/\s*\([^()]*\)\s*\.\s*$/, '').trim();
      expect(promptWithoutHint.replace('___', card.blankAnswer)).toBe(card.answer);
    });
    data.cards.filter(function(card) { return card.transformation === 'fill-negative'; }).forEach(function(card) {
      // 否定句的空格連同助動詞與 not 一起挖空。
      expect(card.prompt).not.toMatch(/\b(?:do|does)\b/);
      expect(card.prompt).not.toMatch(/\bnot\b/);
      expect(card.blankAnswer).toMatch(/^(?:do|does) not [a-z]+$/);
      expect(card.answer).toMatch(/\bnot\b/);
    });
    data.cards.filter(function(card) { return card.transformation === 'fill-question'; }).forEach(function(card) {
      expect(card.answer).toMatch(/^(?:Is|Are|Am)\b/);
      expect(card.blankAnswer).toMatch(/^(?:Is|Are|Am)$/);
      expect(card.prompt).toMatch(/^___\s+\S/);
    });
    transformations.forEach(function(card) {
      expect(card.promptType).not.toBe(card.answerType);
      expect(card.prompt + ' ' + card.answer).not.toMatch(/\bnot\b/i);
      expect(card).not.toHaveProperty('sourceTranslation');
      expect(card.translationDecisionReason).toBeTruthy();
      if (card.needsTargetTranslation) {
        expect(card.targetTranslation).toMatch(/[\u3400-\u9fff]/);
        expect(card.translationHint).toBe('改成：' + card.targetTranslation);
      } else {
        expect(card.transformation).toBe('present-to-continuous');
        expect(card.targetTranslation).toBeNull();
        expect(card.translationHint).toBeNull();
      }
    });
    expect(transformations.filter(function(card) { return card.needsTargetTranslation; })).toHaveLength(75);
    expect(transformations.filter(function(card) { return !card.needsTargetTranslation; })).toHaveLength(25);
    [
      'A camel is carrying water at night.',
      'The sun was bright over the trees yesterday.',
      'The cat is running through the open door.',
      'Who is in my photo?',
      'We are building a routine to break a habit.',
      'My teammates were good at volleyball yesterday.',
      'The writer will cook cabbage and carrots tomorrow.',
      'Who waves at the gate?'
    ].forEach(function(answer) {
      expect(data.cards.some(function(card) { return card.answer === answer; })).toBe(true);
    });
  });

  test('uses 72 單字庫 source rows with broad vocabulary coverage', function() {
    var primarySourceRows = new Set(data.cards.map(function(card) { return card.sourceSheetRow; }));
    var recombinedSourceRows = new Set();
    var sourceWords = new Set();
    data.cards.forEach(function(card) {
      expect(card.sourceSheetRows).toHaveLength(2);
      card.sourceSheetRows.forEach(function(row) { recombinedSourceRows.add(row); });
      card.sourceWords.forEach(function(word) { sourceWords.add(word); });
    });
    expect(primarySourceRows.size).toBe(50);
    expect(recombinedSourceRows.size).toBe(72);
    expect(sourceWords.size).toBeGreaterThanOrEqual(140);
    expect(data.generation.uniqueBaseSentences).toBe(50);
    expect(data.generation.uniqueSourceRows).toBe(72);
    expect(data.generation.uniqueSourceWords).toBeGreaterThanOrEqual(140);
  });

  test('keeps every visible sentence short, simple, and free of 要會認 vocabulary', function() {
    var hardData = JSON.parse(fs.readFileSync(HARD_WORDS_PATH, 'utf8'));
    function normalize(text) {
      return String(text || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
    }
    var hardEntries = hardData.hardWords;
    var hardPhrases = hardEntries.filter(function(entry) { return normalize(entry.text).indexOf(' ') >= 0; });
    var hardSingle = new Set(hardEntries.filter(function(entry) { return normalize(entry.text).indexOf(' ') < 0; })
      .map(function(entry) { return normalize(entry.text); }));
    function wordCount(text) {
      // 只計英文字，中文提示不算進句長。
      var withoutHints = String(text || '').replace(/\([^()]*\)/g, ' ');
      return withoutHints.trim().split(/\s+/).filter(Boolean).length;
    }
    function hardHits(text) {
      var normalized = normalize(text);
      var tokens = (String(text).toLowerCase().match(/[a-z]+(?:'[a-z]+)?|\d+/g) || []).map(normalize);
      var hits = [];
      hardSingle.forEach(function(word) { if (tokens.indexOf(word) >= 0) hits.push(word); });
      hardPhrases.forEach(function(entry) { if (normalized.indexOf(normalize(entry.text)) >= 0) hits.push(entry.text); });
      return hits;
    }
    expect(hardEntries.length).toBeGreaterThanOrEqual(50);

    var baseSentences = new Set(data.cards.filter(function(card) {
      return card.exerciseType === 'transformation';
    }).map(function(card) { return card.prompt; }));
    expect(baseSentences.size).toBe(50);
    baseSentences.forEach(function(sentence) {
      expect(wordCount(sentence)).toBeLessThanOrEqual(8);
      expect(sentence).not.toMatch(/\b(?:that|which|who|whose|because|although|though|while|until|unless|if|when|where)\b/i);
      expect(sentence).not.toContain(',');
      expect(hardHits(sentence)).toEqual([]);
    });
    data.cards.forEach(function(card) {
      expect(wordCount(card.prompt)).toBeLessThanOrEqual(11);
      expect(wordCount(card.answer)).toBeLessThanOrEqual(11);
      expect(hardHits(card.prompt)).toEqual([]);
      expect(hardHits(card.answer)).toEqual([]);
    });
    expect(data.generation.maxBaseSentenceWords).toBeLessThanOrEqual(8);
    expect(data.generation.maxTransformationAnswerWords).toBeLessThanOrEqual(11);
  });

  test('never copies a sentence directly from the complete 單字庫 index', function() {
    var liveIndex = JSON.parse(fs.readFileSync(LIVE_INDEX_PATH, 'utf8'));
    function normalize(text) {
      return String(text || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
    }
    var liveSentences = new Set(liveIndex.entries.map(function(entry) { return normalize(entry.text); }));
    var baseSentences = new Set(data.cards.filter(function(card) {
      return card.exerciseType === 'transformation';
    }).map(function(card) { return normalize(card.prompt); }));
    expect(liveIndex.entries.length).toBeGreaterThanOrEqual(1300);
    expect(baseSentences.size).toBe(50);
    baseSentences.forEach(function(sentence) {
      expect(liveSentences.has(sentence)).toBe(false);
    });
  });

  test('keeps every base prompt and every exercise answer distinct', function() {
    var basePrompts = new Set();
    var transformationAnswers = new Set();
    var fillPrompts = new Set();
    data.cards.forEach(function(card) {
      if (card.exerciseType === 'transformation') transformationAnswers.add(card.answer);
      else fillPrompts.add(card.prompt);
    });
    var sets = {};
    data.cards.forEach(function(card) {
      if (!sets[card.baseId]) sets[card.baseId] = [];
      sets[card.baseId].push(card);
    });
    Object.keys(sets).forEach(function(id) {
      basePrompts.add(sets[id][0].prompt);
    });
    expect(basePrompts.size).toBe(50);
    expect(transformationAnswers.size).toBe(100);
    expect(fillPrompts.size).toBe(100);
  });

  test('uses 50 distinct public scenario images, each shared by four related cards', function() {
    var imageCounts = countBy(data.cards, 'imageUrl');
    expect(Object.keys(imageCounts)).toHaveLength(50);
    Object.keys(imageCounts).forEach(function(url) {
      expect(url).toMatch(/^https:\/\//);
      expect(url).not.toContain('drive.google.com');
      expect(imageCounts[url]).toBe(4);
    });
  });

  test('gives every base sentence its own web image that is unused in WordGo Data Sheet', function() {
    var webImages = JSON.parse(fs.readFileSync(WEB_IMAGE_PATH, 'utf8'));
    var sheetIndex = JSON.parse(fs.readFileSync(SHEET_IMAGE_INDEX_PATH, 'utf8'));
    var normalize = function(url) {
      return String(url).replace(/^https:\/\/thumb\.wikimedia\.org/, 'https://upload.wikimedia.org').replace(/\/\d+px-/, '/').toLowerCase();
    };
    var sheetImages = {};
    sheetIndex.imageUrls.forEach(function(url) { sheetImages[normalize(url)] = true; });
    expect(webImages.images).toHaveLength(50);
    var perBase = {};
    webImages.images.forEach(function(image) {
      expect(image.imageUrl).toMatch(/^https:\/\/thumb\.wikimedia\.org\/.*\/thumb\//);
      expect(image.title).toBeTruthy();
      expect(sheetImages[normalize(image.imageUrl)]).toBeUndefined();
      perBase[image.baseId] = image.imageUrl;
    });
    expect(Object.keys(perBase)).toHaveLength(50);
    // 每個句子在資料集裡都用到自己的那一張網路圖片。
    data.cards.forEach(function(card) {
      expect(card.imageUrl).toBe(perBase[card.baseScenarioId]);
    });
  });

  test('keeps the generated Apps Script module in sync with the JSON source', function() {
    expect(loadSeedModule().__cards).toEqual(data.cards);
  });

  test('uses an action subject for human-health benefit predicates', function() {
    var invalidBareBenefitSubject = /^(?:fruit|fruits|vegetable|vegetables|food|foods|rice|water)\s+(?:is|was|are|were|will be)\s+(?:healthy|good|important|bad)\s+for\s+(?:our|your)\s+(?:body|health)\b/i;
    data.cards.forEach(function(card) {
      expect(card.prompt).not.toMatch(invalidBareBenefitSubject);
      expect(card.answer).not.toMatch(invalidBareBenefitSubject);
    });

    var eatingFruitCards = data.cards.filter(function(card) { return card.baseScenarioId === 'be-02'; });
    expect(eatingFruitCards).toHaveLength(4);
    eatingFruitCards.forEach(function(card) {
      expect(card.prompt + ' ' + card.answer).toMatch(/\b(?:Eating fruit|eating fruit)\b/);
    });
  });

  test('keeps the semantic correction manifest in sync with canonical rows and Apps Script data', function() {
    var manifest = JSON.parse(fs.readFileSync(SEMANTIC_CORRECTIONS_PATH, 'utf8'));
    expect(loadMaintenanceModule().__semanticCorrections).toEqual(manifest.corrections);
    expect(manifest.corrections).toHaveLength(7);

    var canonical = manifest.corrections.filter(function(correction) { return correction.scope === 'canonical'; });
    expect(canonical).toHaveLength(4);
    canonical.forEach(function(correction) {
      var card = data.cards[correction.row - 2];
      var hint = card.translationHint ? ' (' + card.translationHint + ')' : '';
      expect(card.baseScenarioId).toBe(correction.baseScenarioId);
      expect(card.prompt + hint + ' (' + card.instruction + ')').toBe(correction.newPrompt);
      expect(card.answer).toBe(correction.newAnswer);
    });
  });

  test('builds 200 image-bearing rows and clears every difficulty and review date', function() {
    var rows = loadSeedModule().__rows;
    expect(rows).toHaveLength(200);
    rows.forEach(function(row, index) {
      var card = data.cards[index];
      expect(row[0]).toBe(0);
      var hint = card.translationHint;
      expect(row[1]).toBe(card.prompt + (hint ? ' (' + hint + ')' : '') + ' (' + card.instruction + ')');
      expect(row[2]).toBe(card.answer);
      expect(row[3]).toBe('');
      expect(row[4]).toBe(card.imageUrl);
      expect(row[6]).toBe('');
      expect(row[7]).toContain(APP_CONSTANTS.GRAMMAR_TRANSFORMATION_TAG);
      expect(row[9]).toBe(card.sourceWords.join(', '));
      expect(row[10]).toBeTruthy();
      expect(row[11]).toBe(card.rule);
      expect(row[12]).toBe(card.sourceSheetRows.join(', '));
    });
  });

  test('removes only legacy full-sentence fill instructions and keeps the Chinese hint', function() {
    var removeInstruction = loadMaintenanceModule().__removeFillInstruction;
    expect(removeInstruction('The juice ___ (很美味的). (填入正確動詞形式)'))
      .toBe('The juice ___ (很美味的)');
    expect(removeInstruction('I ___ (不學中文). (填入正確的 BE 或助動詞)'))
      .toBe('I ___ (不學中文)');
    expect(removeInstruction('___ (天氣潮濕嗎？). (填入正確的 BE 或助動詞)'))
      .toBe('___ (天氣潮濕嗎？)');
    expect(removeInstruction('He studies math. (改成現在進行式)'))
      .toBe('He studies math. (改成現在進行式)');
    expect(removeInstruction('My dad ___ (在門口揮手). (填入正確動詞形式)'))
      .toBe('My dad ___ (在門口揮手)');
  });

  test('limits the legacy prompt migration to column B from row 202 onward', function() {
    var sandbox = loadMaintenanceModule();
    var prompts = [
      ['My sister reads stories. (改成：我妹妹在讀什麼？) (改成 WH 疑問句)'],
      ['He ___ (很生氣的). (填入正確動詞形式)'],
      ['I ___ (不學中文). (填入正確的 BE 或助動詞)']
    ];
    var setValue = jest.fn();
    var getRange = jest.fn(function(row) {
      return {
        getValues: function() { return prompts; },
        setValue: setValue
      };
    });
    sandbox.SpreadsheetApp = {
      openById: function() {
        return {
          getSheetByName: function() {
            return {
              getLastRow: function() { return 204; },
              getRange: getRange
            };
          }
        };
      }
    };

    var result = sandbox.cleanGrammarTransformationLegacyFillInstructions_();

    expect(result).toEqual({
      success: true,
      startRow: 202,
      scannedRows: 3,
      updatedRows: 2
    });
    expect(getRange).toHaveBeenCalledWith(202, 2, 3, 1);
    expect(setValue).toHaveBeenCalledTimes(2);
    expect(setValue).toHaveBeenNthCalledWith(1, 'He ___ (很生氣的)');
    expect(setValue).toHaveBeenNthCalledWith(2, 'I ___ (不學中文)');
  });

  test('applies semantic corrections only to columns B and C and remains idempotent', function() {
    var sandbox = loadMaintenanceModule();
    var corrections = sandbox.__semanticCorrections;
    var current = {};
    corrections.forEach(function(correction) {
      current[correction.row] = {
        prompt: correction.oldPrompt,
        answer: correction.oldAnswer
      };
    });
    var setValues = jest.fn();
    var getRange = jest.fn(function(row) {
      return {
        getValues: function() {
          return [[current[row].prompt, current[row].answer]];
        },
        setValues: function(values) {
          setValues(values);
          current[row] = { prompt: values[0][0], answer: values[0][1] };
        }
      };
    });
    sandbox.SpreadsheetApp = {
      openById: function() {
        return {
          getSheetByName: function() {
            return { getRange: getRange };
          }
        };
      }
    };

    var result = sandbox.__correctSemanticLogic();

    expect(result).toEqual({ success: true, correctedRows: 7, alreadyCorrectRows: 0 });
    expect(setValues).toHaveBeenCalledTimes(7);
    corrections.forEach(function(correction) {
      expect(getRange).toHaveBeenCalledWith(correction.row, 2, 1, 2);
      expect(current[correction.row]).toEqual({
        prompt: correction.newPrompt,
        answer: correction.newAnswer
      });
    });

    var secondResult = sandbox.__correctSemanticLogic();
    expect(secondResult).toEqual({ success: true, correctedRows: 0, alreadyCorrectRows: 7 });
    expect(setValues).toHaveBeenCalledTimes(7);
  });

  test('does not overwrite a semantic correction row that was edited by a teacher', function() {
    var sandbox = loadMaintenanceModule();
    var corrections = sandbox.__semanticCorrections;
    var current = {};
    corrections.forEach(function(correction) {
      current[correction.row] = {
        prompt: correction.oldPrompt,
        answer: correction.oldAnswer
      };
    });
    current[24].prompt = 'Teacher-edited prompt';
    var setValues = jest.fn();
    sandbox.SpreadsheetApp = {
      openById: function() {
        return {
          getSheetByName: function() {
            return {
              getRange: function(row) {
                return {
                  getValues: function() {
                    return [[current[row].prompt, current[row].answer]];
                  },
                  setValues: setValues
                };
              }
            };
          }
        };
      }
    };

    var result = sandbox.__correctSemanticLogic();

    expect(result.success).toBe(false);
    expect(result.correctedRows).toBe(0);
    expect(result.alreadyCorrectRows).toBe(0);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].row).toBe(24);
    expect(setValues).not.toHaveBeenCalled();
  });
});

describe('grammar transformation flashcard behavior', function() {
  var app;
  var card;

  beforeEach(function() {
    setup.bootstrapApp();
    app = setup.createApp();
    jest.useFakeTimers();

    card = {
      id: 1,
      english: 'Are you angry? (改成：為什麼你會生氣？) (改成 WH 疑問句)',
      chinese: 'You are angry.',
      difficultyLevel: 0,
      mustSpell: 0,
      image: '',
      tags: [APP_CONSTANTS.GRAMMAR_TRANSFORMATION_TAG, 'BE疑問→肯定'],
      sheetName: APP_CONSTANTS.GRAMMAR_TRANSFORMATION_SHEET_NAME,
      originalRowIndex: 1
    };
    app.currentWords = [card];
    app.currentIndex = 0;
    app.words = [card];
    app.settings.displayMode = 'english-first';
    app.settings.delayTime = 4.5;
    app.settings.smartTimerEnabled = false;
    app.settings.delaySpeechInNormalMode = false;
    app.settings.listeningMode = false;
    app.settings.carouselMemoryMode = false;
    app.speakWord = jest.fn();
    app.speakChineseWord = jest.fn();
    app.waitForSpeechThenExecute = jest.fn(function(callback) { callback(); });
  });

  afterEach(function() {
    jest.useRealTimers();
  });

  test('recognizes cards by worksheet name or tag', function() {
    expect(app.isGrammarTransformationWord(card)).toBe(true);
    expect(app.isGrammarTransformationWord({
      tags: [APP_CONSTANTS.GRAMMAR_TRANSFORMATION_TAG]
    })).toBe(true);
    expect(app.isGrammarTransformationWord({
      tags: ['數字'],
      sheetName: '單字庫'
    })).toBe(false);
  });

  test('removes Chinese instructions and hints while speaking fill blanks as blank', function() {
    expect(app.grammarTransformationPromptSpeechText(card)).toBe('Are you angry?');
    expect(app.grammarTransformationPromptSpeechText({
      english: 'He is angry. (改成：他昨天很生氣。) (改成過去式)'
    })).toBe('He is angry.');
    expect(app.grammarTransformationPromptSpeechText({
      english: 'They are free. (改成：他們昨天有空。) (改成過去式)'
    })).toBe('They are free.');
    expect(app.grammarTransformationPromptSpeechText({
      english: 'She ___ (不挑選胡蘿蔔). (填入正確的 BE 或助動詞)'
    })).toBe('She blank');
    expect(app.grammarTransformationPromptSpeechText({
      english: 'She ___ (挑選胡蘿蔔). (填入正確動詞形式)'
    })).toBe('She blank');
  });

  test('classifies transformation and Chinese-hinted fill prompts as sentences', function() {
    expect(getWordType('I am tired. (改成：我昨天很累。) (改成過去式)')).toBe('sentence');
    expect(getWordType('He studies math. (改成現在進行式)')).toBe('sentence');
    expect(getWordType('She ___ (挑選胡蘿蔔). (填入正確動詞形式)')).toBe('sentence');
  });

  test('always shows the prompt first, even in Chinese-first or mixed mode', function() {
    app.settings.displayMode = 'chinese-first';
    expect(app.isReversedForCurrentWord()).toBe(false);

    app.settings.displayMode = 'mixed';
    app.currentWordReversed = true;
    expect(app.isReversedForCurrentWord()).toBe(false);
  });

  test('uses the English answer length for smart phase-2 timing', function() {
    app.settings.smartTimerEnabled = true;
    app.settings.delayTime = 5;
    // "You are angry." has 11 letters: 0.5 + 11 × 0.3 = 3.8 seconds.
    expect(app.getPhase2Delay()).toBeCloseTo(3.8, 5);
  });

  test('uses normal two-phase mode even when carousel or listening mode is enabled', function() {
    app.settings.carouselMemoryMode = true;
    app.settings.listeningMode = true;
    app._displayNormalWord = jest.fn();
    app._displayCarouselWord = jest.fn();
    app._displayListeningWord = jest.fn();

    app.displayCurrentWord();
    jest.advanceTimersByTime(APP_CONSTANTS.UI_ANIMATION_DELAY_MS);

    expect(app._displayNormalWord).toHaveBeenCalledWith(card);
    expect(app._displayCarouselWord).not.toHaveBeenCalled();
    expect(app._displayListeningWord).not.toHaveBeenCalled();
  });

  test('speaks only the English question prompt during phase 1', function() {
    app._displayNormalWord(card);
    jest.advanceTimersByTime(APP_CONSTANTS.SPEECH_DELAY_MS + 10);

    expect(app.speakWord).toHaveBeenCalledWith('Are you angry?');
    expect(app.speakChineseWord).not.toHaveBeenCalled();
  });

  test('reveals the English answer during phase 2 and speaks it in English', function() {
    app._revealSecondPart(card);
    jest.advanceTimersByTime(APP_CONSTANTS.SPEECH_DELAY_MS + 10);

    var answerElement = document.getElementById('chinese-word');
    expect(answerElement.textContent).toBe('You are angry.');
    expect(answerElement.querySelectorAll('.grammar-be').length).toBe(1);
    expect(answerElement.querySelector('.grammar-be').textContent).toBe('are');
    expect(app.speakWord).toHaveBeenCalledWith('You are angry.');
    expect(app.speakChineseWord).not.toHaveBeenCalled();
  });

  test('annotates main verbs and auxiliary verbs in the English answer', function() {
    card.chinese = 'They have finished the work.';
    app._revealSecondPart(card);

    var answerElement = document.getElementById('chinese-word');
    expect(answerElement.textContent).toBe('They have finished the work.');
    expect(answerElement.querySelectorAll('.grammar-auxiliary').length).toBe(1);
    expect(answerElement.querySelector('.grammar-auxiliary').textContent).toBe('have');
    expect(answerElement.querySelectorAll('.grammar-verb').length).toBe(1);
    expect(answerElement.querySelector('.grammar-verb').textContent).toBe('finished');
  });

  test('does not annotate the answer when grammar annotation is disabled', function() {
    app.settings.grammarAnnotationEnabled = false;
    app._revealSecondPart(card);

    var answerElement = document.getElementById('chinese-word');
    expect(answerElement.textContent).toBe('You are angry.');
    expect(answerElement.querySelectorAll('.grammar-verb, .grammar-auxiliary, .grammar-be').length).toBe(0);
  });
});

describe('grammar transformation editing compatibility', function() {
  var app;
  var card;

  beforeEach(function() {
    setup.bootstrapApp();
    app = setup.createApp();
    card = {
      id: 1,
      english: 'Are you angry? (改成：為什麼你會生氣？) (改成 WH 疑問句)',
      chinese: 'You are angry.',
      difficultyLevel: 0,
      mustSpell: 0,
      image: '',
      tags: [APP_CONSTANTS.GRAMMAR_TRANSFORMATION_TAG, 'BE疑問→肯定'],
      sheetName: APP_CONSTANTS.GRAMMAR_TRANSFORMATION_SHEET_NAME,
      originalRowIndex: 1
    };
    app.currentWords = [card];
    app.currentIndex = 0;
    app.words = [card];
    app.sheetSettings.sheetId = 'sheet-id';
    app.displayCurrentWord = jest.fn();
    app.renderDifficultyLevel = jest.fn();
  });

  test('uses question and answer labels for grammar cards', function() {
    app.openEditWordModal(card);

    expect(document.getElementById('edit-word-title').textContent).toBe('✏️ 編輯文法題目');
    expect(document.getElementById('edit-word-english-label').textContent).toBe('題目');
    expect(document.getElementById('edit-word-chinese-label').textContent).toBe('答案');
    expect(document.getElementById('edit-word-english').placeholder).toContain('英文題目');
    expect(document.getElementById('edit-word-chinese').placeholder).toContain('英文答案');
    expect(document.getElementById('edit-word-must-spell-group').style.display).toBe('none');
    expect(document.getElementById('edit-word-image-group').style.display).toBe('none');
    expect(document.getElementById('edit-word-kk-group').style.display).toBe('none');
  });

  test('restores normal labels when a regular vocabulary card is edited next', function() {
    app.openEditWordModal(card);
    var normalCard = {
      id: 2,
      english: 'apple',
      chinese: '蘋果',
      difficultyLevel: 0,
      mustSpell: 0,
      image: '',
      tags: [],
      sheetName: '單字庫',
      originalRowIndex: 2
    };
    app.words.push(normalCard);
    app.currentWords.push(normalCard);
    app.currentIndex = 1;

    app.openEditWordModal(normalCard);

    expect(document.getElementById('edit-word-title').textContent).toBe('✏️ 編輯單字');
    expect(document.getElementById('edit-word-english-label').textContent).toBe('單字');
    expect(document.getElementById('edit-word-chinese-label').textContent).toBe('翻譯');
    expect(document.getElementById('edit-word-must-spell-group').style.display).toBe('');
    expect(document.getElementById('edit-word-image-group').style.display).toBe('');
    expect(document.getElementById('edit-word-kk-group').style.display).toBe('');
  });

  test('saves the edited question and English answer back to columns B and C', function() {
    var updateSpy = jest.fn(function() { return google.script.run; });
    google.script.run.updateWordProperties = updateSpy;

    app.openEditWordModal(card);
    document.getElementById('edit-word-english').value = 'Is he happy? (改成 WH 疑問句)';
    document.getElementById('edit-word-chinese').value = 'He is happy.';
    app.saveEditWord();

    expect(card.english).toBe('Is he happy? (改成 WH 疑問句)');
    expect(card.chinese).toBe('He is happy.');
    expect(updateSpy).toHaveBeenCalledTimes(1);
    var args = updateSpy.mock.calls[0];
    expect(args[0]).toBe('sheet-id');
    expect(args[1]).toBe(APP_CONSTANTS.GRAMMAR_TRANSFORMATION_SHEET_NAME);
    expect(args[2]).toBe(1);
    expect(args[3].english).toBe('Is he happy? (改成 WH 疑問句)');
    expect(args[3].chinese).toBe('He is happy.');
  });
});
