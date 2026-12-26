/**
 * @module kk-phonetic-service
 * @description KK 音標查詢服務：內建字庫（kkPhoneticDictionary.gs）查詢、IPA→KK 轉換、
 *   網路 fallback、詞形／片語拆字組合音標與除錯。
 * @provides lookupKKPhoneticAnywhere, splitStressedEr_, ipaToKK, fetchKKPhoneticFromWeb,
 *   queryKKPhonetic, splitWordFormList_, splitPhraseIntoWords_, combineWordFormPhonetics_,
 *   debugKKPhonetics
 */


  // ===========================================
  // KK 音標 REST API
  // ===========================================
  //
  // 前端透過 google.script.run 呼叫 queryKKPhonetic(word)，
  // 本函式再依序查：
  //   1. kkPhoneticDictionary.gs 內建的固定完整字庫（170,129 單字）
  //   2. 外部字典 REST API（moedict / 字典網），失敗時靜默降級
  // 回傳所有候選音標（candidates），由使用者選定後以 updateWordProperties(kkPhonetic)
  // 寫入單字檔的 I 欄；不得建立或寫入 KK 音標字庫工作表。
  //
  // REST 端點（Google Web App JSONP / doGet）: doGet 支援 ?action=kk&word=apple
  // 回傳 ContentService JSON，可讓外部程式或測試腳本直接查詢 KK 音標。
  // ===========================================

  /**
  * 從 source code 內建字庫查找，完全不開啟或寫入使用者試算表。
  * 使用 hasOwnProperty.call，讓 constructor、prototype 等普通單字也能安全命中。
  * @param {string} key - 小寫單字
  * @returns {Array<string>} 候選音標陣列（查無回空陣列）
  */
  function lookupKKPhoneticAnywhere(key) {
    if (!key || typeof KK_PHONETIC_DICTIONARY === 'undefined' ||
        !Object.prototype.hasOwnProperty.call(KK_PHONETIC_DICTIONARY, key)) return [];
    var found = KK_PHONETIC_DICTIONARY[key];
    return Array.isArray(found) ? found.slice() : [];
  }

  /**
  * IPA 音標轉 KK 音標（與 scripts/build-kk-dictionary.mjs 的權威實作保持同步）。
  * 重點規則：əɫ→ḷ（音節性 l，apple → ˋæpḷ）、ˈ→ˋ、ˌ→ˏ、eɪ→e、oʊ→o、
  * ɝ 依重音分流（帶主重音保留 ɝ，其餘 → ɚ）、ɫ→l、ɹ→r、ɡ→g、雙母音 aɪ/aʊ/ɔɪ 保留。
  */
  var IPA_TO_KK_MULTI_STEPS = [
    ['əɫ', 'ḷ'], ['əl', 'ḷ'],
    ['eɪ', 'e'], ['oʊ', 'o'], ['əʊ', 'o'],
    ['aɪ', '\u0001'], ['aʊ', '\u0002'], ['ɔɪ', '\u0003'],
    ['tʃ', 'tʃ'], ['dʒ', 'dʒ']
  ];
  var IPA_TO_KK_PLACEHOLDERS = { '\u0001': 'aɪ', '\u0002': 'aʊ', '\u0003': 'ɔɪ' };
  var IPA_TO_KK_CHAR_MAP = {
    'ˈ': 'ˋ', 'ˌ': 'ˏ',
    'ɫ': 'l', 'ɹ': 'r', 'ɡ': 'g', 'g': 'g',
    'ɑ': 'ɑ', 'æ': 'æ', 'ʌ': 'ʌ', 'ɛ': 'ɛ', 'ɪ': 'ɪ', 'ʊ': 'ʊ', 'ə': 'ə', 'ɔ': 'ɔ',
    'i': 'i', 'u': 'u', 'e': 'ɛ', 'o': 'o',
    'a': 'æ',
    'ʃ': 'ʃ', 'ʒ': 'ʒ', 'θ': 'θ', 'ð': 'ð', 'ŋ': 'ŋ',
    'j': 'j', 'w': 'w', 'h': 'h',
    'ḷ': 'ḷ', 'ɚ': 'ɚ', 'ɝ': 'ɝ',
    'ː': '', '(': '', ')': '', '.': ''
  };

  /**
  * ɝ 依重音分流：帶重音符（ˈ/ˌ）的音節裡保留 ɝ，其餘 → ɚ。
  * 例：world /ˈwɝɫd/ → ˋwɝld；letter /ˈlɛtɝ/ → ˋlɛtɚ。
  */
  function splitStressedEr_(s) {
    var out = '';
    var lastStressIdx = -1;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === 'ˈ' || ch === 'ˌ') lastStressIdx = i;
      if (ch === 'ɝ') {
        var between = lastStressIdx >= 0 ? s.slice(lastStressIdx + 1, i) : null;
        var stressed = between !== null && between.length <= 2 && !/[æʌɛɪʊəɔaeiou]/.test(between);
        out += stressed ? 'ɝ' : 'ɚ';
      } else {
        out += ch;
      }
    }
    return out;
  }

  /**
  * @param {string} ipa - IPA 音標（可含 / / 斜線）
  * @returns {string} KK 音標（轉換失敗回空字串）
  */
  function ipaToKK(ipa) {
    var s = (ipa || '').toString().trim().replace(/^\/+|\/+$/g, '');
    if (!s) return '';
    s = splitStressedEr_(s);
    for (var i = 0; i < IPA_TO_KK_MULTI_STEPS.length; i++) {
      s = s.split(IPA_TO_KK_MULTI_STEPS[i][0]).join(IPA_TO_KK_MULTI_STEPS[i][1]);
    }
    var out = '';
    for (var k = 0; k < s.length; k++) {
      var ch = s[k];
      if (IPA_TO_KK_PLACEHOLDERS.hasOwnProperty(ch)) {
        out += IPA_TO_KK_PLACEHOLDERS[ch];
      } else if (IPA_TO_KK_CHAR_MAP.hasOwnProperty(ch)) {
        out += IPA_TO_KK_CHAR_MAP[ch];
      } else if (/[a-zA-Z']/.test(ch)) {
        out += ch; // 一般子音字母直接保留
      }
      // 其餘未知 IPA 符號（長音符、聲調等）捨棄
    }
    return out;
  }

  /**
  * 從外部字典 REST API 查詢音標（伺服端 fetch，全部失敗時回傳空陣列）。
  * 來源順序：
  *   1. Free Dictionary API（dictionaryapi.dev，查詢量大；回傳 IPA，自動轉 KK）
  *   2. moedict 英文 API（教育部，原生 KK；近年服務不穩定，僅作備援）
  * @param {string} word - 英文單字
  * @returns {Object} { candidates: [KK 音標], sources: [來源名稱] }
  */
  function fetchKKPhoneticFromWeb(word) {
    var candidates = [];
    var sources = [];
    var trimmed = (word || '').toString().trim();
    // 只查詢合理的英文單字（phrase/sentence 不會到這裡，保護外部 API 配額）
    if (!trimmed || !/^[A-Za-z][A-Za-z'-]*$/.test(trimmed)) {
      return { candidates: candidates, sources: sources };
    }

    // 來源 1：Free Dictionary API（dictionaryapi.dev）
    try {
      var url1 = 'https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(trimmed.toLowerCase());
      var resp1 = UrlFetchApp.fetch(url1, { muteHttpExceptions: true, followRedirects: true });
      if (resp1.getResponseCode() === 200) {
        var data1 = JSON.parse(resp1.getContentText());
        if (Array.isArray(data1) && data1.length > 0 && data1[0]) {
          var ipaList = [];
          if (data1[0].phonetic) ipaList.push(data1[0].phonetic);
          var phonetics = data1[0].phonetics || [];
          for (var i = 0; i < phonetics.length; i++) {
            if (phonetics[i] && phonetics[i].text) ipaList.push(phonetics[i].text);
          }
          for (var k = 0; k < ipaList.length; k++) {
            var kk = ipaToKK(ipaList[k]);
            if (kk && candidates.indexOf(kk) === -1) candidates.push(kk);
          }
          if (candidates.length > 0) sources.push('freedictionary');
        }
      }
    } catch (webError1) {
      console.warn('KK 音標外部查詢（Free Dictionary）失敗:', webError1);
    }

    // 來源 2：moedict 英文 API（教育部；備援，原生 KK 音標）
    if (candidates.length === 0) {
      try {
        var url2 = 'https://www.moedict.tw/e/' + encodeURIComponent(trimmed) + '.json';
        var resp2 = UrlFetchApp.fetch(url2, { muteHttpExceptions: true, followRedirects: true });
        if (resp2.getResponseCode() === 200) {
          var data2 = JSON.parse(resp2.getContentText());
          if (data2 && data2.heteronyms) {
            for (var h = 0; h < data2.heteronyms.length; h++) {
              var het = data2.heteronyms[h];
              if (het && het.kk) {
                // kk 欄位可能是「音標1 / 音標2」多筆
                var parts = het.kk.split('/');
                for (var p = 0; p < parts.length; p++) {
                  var phon = parts[p].trim();
                  if (phon && candidates.indexOf(phon) === -1) candidates.push(phon);
                }
              }
            }
            if (candidates.length > 0) sources.push('moedict');
          }
        }
      } catch (webError2) {
        console.warn('KK 音標外部查詢（moedict）失敗:', webError2);
      }
    }

    return { candidates: candidates, sources: sources };
  }
  
  /**
  * 查詢單字的所有候選 KK 音標（前端主要進入點，google.script.run 呼叫）。
  * 查找順序：
  *   1. source code 內建固定字庫整串查找
  *   1.5 單字型態列 → 拆段逐段查找後組合（通常上限兩段；兩個分號的三段詞形列除外）
  *   1.75 片語 → 拆成各單字逐字查找後以空白組合（同上限；超過即不組合）
  *   2. 外部字典 REST API（Free Dictionary → moedict）；結果不寫回固定字庫
  * @param {string} word - 英文單字
  * @param {string} [wordsSheetId] - 保留舊呼叫簽名；字庫查找不再使用試算表
  * @returns {Object} { success, word, candidates: [string], source: 'dict'|'web'|'none', webSources?, error? }
  */
  function queryKKPhonetic(word, wordsSheetId) {
    try {
      var trimmed = (word || '').toString().trim();
      if (!trimmed) {
        return { success: false, word: word, candidates: [], source: 'none', error: '缺少單字' };
      }

      // 1) 字庫工作表（TextFinder 快速查找，含 12.6 萬單字完整字庫）
      var key = trimmed.toLowerCase();
      var dictCandidates = lookupKKPhoneticAnywhere(key, wordsSheetId);
      if (dictCandidates.length > 0) {
        console.log('KK 音標（字庫）:', trimmed, dictCandidates);
        return { success: true, word: trimmed, candidates: dictCandidates.slice(), source: 'dict' };
      }

      // 1.5) 單字型態列（swing; swung; swung / woman / women）：
      //      整串在字庫查不到，拆成各段逐段查詢後組合。
      //      一般段數超過上限不組合；兩個分號的三段英文詞形列是例外。
      var segments = splitWordFormList_(trimmed);
      var isThreePartSemicolonWordFormList = segments && segments.length === 3 &&
        trimmed.indexOf('/') === -1 && trimmed.split(';').length === 3;
      if (segments && (segments.length <= KK_PHONETIC_MAX_COMBINE_UNITS || isThreePartSemicolonWordFormList)) {
        var segCandidates = [];
        var allFound = true;
        var anyWeb = false;
        for (var s = 0; s < segments.length; s++) {
          var segKey = segments[s].toLowerCase();
          var segDict = lookupKKPhoneticAnywhere(segKey, wordsSheetId);
          if (segDict.length === 0) {
            var segWeb = fetchKKPhoneticFromWeb(segments[s]);
            if (segWeb.candidates.length > 0) {
              segDict = segWeb.candidates;
              anyWeb = true;
              // 固定字庫不寫回；前端仍依原流程快取並保存到單字卡 I 欄。
            }
          }
          if (segDict.length === 0) { allFound = false; break; }
          segCandidates.push(segDict);
        }
        if (allFound) {
          var combined = combineWordFormPhonetics_(segCandidates);
          console.log('KK 音標（型態列組合）:', trimmed, combined);
          return { success: true, word: trimmed, candidates: combined, source: anyWeb ? 'web' : 'dict' };
        }
      }

      // 1.75) 片語（the Netherlands、hot dog 等以空白分隔的多字內容）：
      //       整串在字庫查不到，拆成各單字逐字查詢後組合（單字間以空白連接）。
      //       每個單字都查得到才回傳組合結果；任一字查無 → 空結果（不顯示錯誤的部分音標）。
      //       超過 KK_PHONETIC_MAX_COMBINE_UNITS 個單字不組合（太長太雜亂；前端同樣不顯示）
      var phraseWords = splitPhraseIntoWords_(trimmed);
      if (phraseWords && phraseWords.length <= KK_PHONETIC_MAX_COMBINE_UNITS) {
        var phraseCandidates = [];
        var allPhraseFound = true;
        var anyPhraseWeb = false;
        for (var pw = 0; pw < phraseWords.length; pw++) {
          var pwKey = phraseWords[pw].toLowerCase();
          var pwDict = lookupKKPhoneticAnywhere(pwKey, wordsSheetId);
          if (pwDict.length === 0) {
            var pwWeb = fetchKKPhoneticFromWeb(phraseWords[pw]);
            if (pwWeb.candidates.length > 0) {
              pwDict = pwWeb.candidates;
              anyPhraseWeb = true;
              // 固定字庫不寫回；前端仍依原流程快取並保存到單字卡 I 欄。
            }
          }
          if (pwDict.length === 0) { allPhraseFound = false; break; }
          phraseCandidates.push(pwDict);
        }
        if (allPhraseFound) {
          var phraseCombined = combineWordFormPhonetics_(phraseCandidates);
          console.log('KK 音標（片語組合）:', trimmed, phraseCombined);
          return { success: true, word: trimmed, candidates: phraseCombined, source: anyPhraseWeb ? 'web' : 'dict' };
        }
      }

      // 2) 外部字典 REST API
      var web = fetchKKPhoneticFromWeb(trimmed);
      if (web.candidates.length > 0) {
        console.log('KK 音標（外部 API）:', trimmed, web.candidates, web.sources);
        return {
          success: true,
          word: trimmed,
          candidates: web.candidates.slice(),
          source: 'web',
          webSources: web.sources
        };
      }

      // 查無資料
      return { success: true, word: trimmed, candidates: [], source: 'none' };
    } catch (error) {
      console.error('查詢 KK 音標失敗:', error);
      return { success: false, word: word, candidates: [], source: 'none', error: error.message };
    }
  }

  /**
  * 將單字型態列（swing; swung; swung、woman / women）拆成各段。
  * 每段皆須為單一英文詞（可含 hyphen/撇號）才成立；否則回 null（交由一般流程）。
  * 與 script-core.html 的 isWordFormList 保持同步。
  * @param {string} word - 英文字串
  * @returns {Array<string>|null}
  */
  function splitWordFormList_(word) {
    var trimmed = (word || '').toString().trim();
    if (!trimmed) return null;
    if (trimmed.indexOf(';') === -1 && trimmed.indexOf('/') === -1) return null;
    var segments = trimmed.split(/[;/]/);
    if (segments.length < 2) return null;
    var wordToken = /^[A-Za-z][A-Za-z'-]*$/;
    var out = [];
    for (var i = 0; i < segments.length; i++) {
      var seg = segments[i].trim();
      if (!seg || !wordToken.test(seg)) return null;
      out.push(seg);
    }
    return out;
  }

  /**
  * 將片語（the Netherlands、hot dog 等以空白分隔的多字內容）拆成各單字。
  * 每個字皆須為單一英文詞（可含 hyphen/撇號，如 mother-in-law、don't）才成立；
  * 含標點或其他符號（含「;」「/」分隔的型態列、句子片段）回 null，交由一般流程。
  * 與 script-core.html 的 getWordType（phrase 分類）保持同步。
  * @param {string} word - 英文字串
  * @returns {Array<string>|null}
  */
  function splitPhraseIntoWords_(word) {
    var trimmed = (word || '').toString().trim();
    if (!trimmed) return null;
    if (!/\s/.test(trimmed)) return null;
    var tokens = trimmed.split(/\s+/);
    if (tokens.length < 2) return null;
    var wordToken = /^[A-Za-z][A-Za-z'-]*$/;
    var out = [];
    for (var i = 0; i < tokens.length; i++) {
      if (!wordToken.test(tokens[i])) return null;
      out.push(tokens[i]);
    }
    return out;
  }

  /**
  * 組合各段的候選音標（笛卡兒積，上限 8 筆）。
  * 例：swing 1 筆 × swung 2 筆 × swung 1 筆 → 2 筆組合候選。
  * @param {Array<Array<string>>} segmentCandidates - 各段候選音標
  * @returns {Array<string>}
  */
  function combineWordFormPhonetics_(segmentCandidates) {
    var combos = [''];
    for (var i = 0; i < segmentCandidates.length; i++) {
      var next = [];
      for (var c = 0; c < combos.length; c++) {
        for (var k = 0; k < segmentCandidates[i].length; k++) {
          next.push(combos[c] ? combos[c] + ' ' + segmentCandidates[i][k] : segmentCandidates[i][k]);
        }
      }
      combos = next;
      if (combos.length > 8) combos = combos.slice(0, 8);
    }
    return combos;
  }

  /**
  * 診斷內建 KK 音標字庫與單字試查；不再回報任何工作表位置。
  * @param {string} [testWord] - 順便試查的單字
  * @returns {Object} 診斷資訊
  */
  function debugKKPhonetics(testWord) {
    var info = {
      dictionary: 'source-code',
      words: typeof KK_PHONETIC_DICTIONARY === 'undefined' ? 0 : Object.keys(KK_PHONETIC_DICTIONARY).length,
      testWord: testWord || ''
    };
    if (info.testWord) info.testResult = queryKKPhonetic(info.testWord);
    return info;
  }
