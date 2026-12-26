/** Source-code KK dictionary: complete live export, safe lookup, and no Sheet writes. */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const dictionarySource = fs.readFileSync(path.join(ROOT, 'kkPhoneticDictionary.gs'), 'utf8');
// 後端自 refactor 起拆分；用共用 helper 取得 code.gs + 服務檔的組合，再接上內建字庫
const backendCombined = require('./backend-sources.js').backendSources() + '\n' + dictionarySource;
const allBackendSource = fs.readdirSync(ROOT).filter((f) => f.endsWith('.gs'))
  .map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
const canonical = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/kk-phonetics.json'), 'utf8'));

let dictionary;
let backend;
let spreadsheetOpenSpy;
let urlFetchSpy;

beforeAll(() => {
  dictionary = new Function(`${dictionarySource}\nreturn KK_PHONETIC_DICTIONARY;`)();
  spreadsheetOpenSpy = jest.fn(() => { throw new Error('Spreadsheet must not be opened'); });
  urlFetchSpy = jest.fn(() => ({
    getResponseCode: () => 200,
    getContentText: () => JSON.stringify([{ phonetic: '/ˈzɛt/', phonetics: [] }])
  }));
  global.SpreadsheetApp = {
    openById: spreadsheetOpenSpy,
    getActiveSpreadsheet: () => { throw new Error('Spreadsheet must not be opened'); }
  };
  global.UrlFetchApp = { fetch: urlFetchSpy };
  backend = new Function(`${backendCombined}\nreturn { lookupKKPhoneticAnywhere, queryKKPhonetic, debugKKPhonetics };`)();
});

afterAll(() => {
  delete global.SpreadsheetApp;
  delete global.UrlFetchApp;
});

beforeEach(() => {
  spreadsheetOpenSpy.mockClear();
  urlFetchSpy.mockClear();
});

describe('generated fixed KK dictionary', () => {
  test('contains every candidate from the complete live-sheet export', () => {
    const words = Object.keys(canonical.phonetics);
    expect(canonical.stats).toMatchObject({ words: 170129, candidates: 179196, sourceRows: 179202 });
    expect(words).toHaveLength(170129);
    expect(Object.keys(dictionary)).toHaveLength(words.length);
    expect(Object.values(dictionary).reduce((sum, candidates) => sum + candidates.length, 0)).toBe(179196);
    for (const word of words) expect(dictionary[word]).toEqual(canonical.phonetics[word]);
  });

  test('treats constructor and prototype as ordinary dictionary words', () => {
    expect(dictionary.constructor).toEqual(['kənˋstrʌktɚ']);
    expect(dictionary.prototype).toEqual(['ˋprotəˏtaɪp']);
  });

  test('source generator is reproducible and Sheet importer is retired', () => {
    expect(fs.existsSync(path.join(ROOT, 'importKKPhonetics.gs'))).toBe(false);
    expect(allBackendSource).not.toContain('function saveKKPhoneticToDictionary');
    expect(allBackendSource).not.toContain('function setKKDictSpreadsheet');
    const flashcardImporter = fs.readFileSync(path.join(ROOT, 'importKKFlashcards.gs'), 'utf8');
    expect(flashcardImporter).not.toContain('getKKDictTargetSpreadsheet_');
  });
});

describe('backend built-in lookup', () => {
  test('returns dictionary candidates without opening any spreadsheet', () => {
    expect(backend.lookupKKPhoneticAnywhere('constructor')).toEqual(['kənˋstrʌktɚ']);
    expect(backend.lookupKKPhoneticAnywhere('prototype')).toEqual(['ˋprotəˏtaɪp']);
    expect(backend.lookupKKPhoneticAnywhere('toString')).toEqual([]);
    const result = backend.queryKKPhonetic('constructor');
    expect(result).toMatchObject({ success: true, source: 'dict', candidates: ['kənˋstrʌktɚ'] });
    expect(spreadsheetOpenSpy).not.toHaveBeenCalled();
    expect(urlFetchSpy).not.toHaveBeenCalled();
  });

  test('web fallback succeeds without creating or writing a dictionary worksheet', () => {
    const result = backend.queryKKPhonetic('zzzznotinthefixeddictionary');
    expect(result).toMatchObject({ success: true, source: 'web', candidates: ['ˋzɛt'] });
    expect(result).not.toHaveProperty('dictCached');
    expect(urlFetchSpy).toHaveBeenCalled();
    expect(spreadsheetOpenSpy).not.toHaveBeenCalled();
  });

  test('combines exactly three semicolon-separated verb forms', () => {
    const result = backend.queryKKPhonetic('hear; heard; heard');
    expect(result).toMatchObject({
      success: true,
      source: 'dict',
      candidates: ['hɪr hɝd hɝd']
    });
    expect(urlFetchSpy).not.toHaveBeenCalled();
    expect(spreadsheetOpenSpy).not.toHaveBeenCalled();
  });

  test('debug reports source-code dictionary size and query result', () => {
    const result = backend.debugKKPhonetics('prototype');
    expect(result.dictionary).toBe('source-code');
    expect(result.words).toBe(170129);
    expect(result.testResult).toMatchObject({ source: 'dict', candidates: ['ˋprotəˏtaɪp'] });
    expect(result).not.toHaveProperty('dictFoundIn');
    expect(result).not.toHaveProperty('configuredSheetId');
  });
});
