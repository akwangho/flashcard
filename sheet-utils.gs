/**
 * @module sheet-utils
 * @description 試算表共用工具：Sheet 欄位常數（A-I 欄對照）、ID 驗證、工作表開啟、
 *   字數統計、單字物件建構與列號查找。
 * @provides COL, COL_NUM, DIFFICULTY_VERY_FAMILIAR, DIFFICULTY_FORCED_REVIEW,
 *   KK_PHONETIC_FLASHCARD_SHEET_NAME, normalizeDifficultyLevel, normalizeMustSpell,
 *   validateAndCleanSheetId, isListeningReviewSheetName, resolveSpreadsheetIdForSheetName,
 *   openSpreadsheetSafely, countValidWords, parseKKPhoneticCell, kkPhoneticCellFromWord,
 *   createWordObject, findWordRowIndex
 */


  // ===========================================
  // 欄位常數（Google Sheet 欄位對照）
  // 格式：A=要會拼, B=單字, C=翻譯, D=不熟程度, E=圖片URL, F=圖片, G=複習日期, H=標籤
  // I 一般為 KK 音標；「聽力」前綴工作表則為真人音檔 URL。

  /** 0-based 欄位索引（用於 getValues() 陣列存取） */
  var COL = {
    MUST_SPELL: 0,     // A 欄：要會拼
    ENGLISH: 1,        // B 欄：單字
    CHINESE: 2,        // C 欄：翻譯
    DIFFICULTY: 3,     // D 欄：不熟程度
    IMAGE_URL: 4,      // E 欄：圖片URL
    IMAGE_FORMULA: 5,  // F 欄：圖片顯示公式
    LAST_REVIEW: 6,    // G 欄：最後複習日期
    TAGS: 7,           // H 欄：標籤
    KK_PHONETIC: 8     // I 欄：KK 音標（使用者選定的音標，由前端寫入）
  };

  /** 1-based 欄位編號（用於 getRange(row, col)） */
  var COL_NUM = {
    MUST_SPELL: 1,     // A 欄
    ENGLISH: 2,        // B 欄
    CHINESE: 3,        // C 欄
    DIFFICULTY: 4,     // D 欄
    IMAGE_URL: 5,      // E 欄
    IMAGE_FORMULA: 6,  // F 欄
    LAST_REVIEW: 7,    // G 欄
    TAGS: 8,           // H 欄
    KK_PHONETIC: 9     // I 欄：KK 音標
  };

  var DIFFICULTY_VERY_FAMILIAR = -999;

  var DIFFICULTY_FORCED_REVIEW = 100;
  var KK_PHONETIC_FLASHCARD_SHEET_NAME = '猴猴教你KK音標';

  /**
   * 正規化不熟程度：>=100 視為強制複習 100；其餘限制在 -999～10。
   * @param {*} level - 原始不熟程度
   * @param {string} [sheetName] - 來源工作表（保留供呼叫端傳遞）
   * @returns {number}
   */
  function normalizeDifficultyLevel(level, sheetName) {
    var n = parseInt(level, 10);
    if (isNaN(n)) return 0;
    if (n >= DIFFICULTY_FORCED_REVIEW) return DIFFICULTY_FORCED_REVIEW;
    return Math.max(DIFFICULTY_VERY_FAMILIAR, Math.min(10, n));
  }


  /**
  * 正規化 A 欄「要會拼」值為 -1 / 0 / 0.5 / 1。
  * A 欄語意：
  *   - 空 / 0 → 0（不需會拼）
  *   - -1 → -1「看懂就好單字」：只要求看得懂英文，不要求中翻英/會拼；
  *          混合模式時強制先顯示英文（視為非要會拼，不列入要會拼篩選、不顯示要會拼標記）。
  *   - 0.5 → 0.5「隨機要會拼單字」：可代表「初學要會拼」或「已熟練要會拼」，
  *          混合模式即使開啟「強制先中文」仍以隨機順序出現，避免小朋友因為總是
  *          先看到中文，反而在看到英文時一時反應不過來正確意思。
  *   - 1 → 1「衝刺要會拼單字」：考試前衝刺、要熟悉的要會拼單字，
  *          混合模式開啟「強制先中文」時固定先顯示中文。
  *   - 其他非空值 → 1（相容舊資料，任何標記皆視為衝刺要會拼單字）
  * @param {*} raw A 欄原始值
  * @returns {number} -1 | 0 | 0.5 | 1
  */
  function normalizeMustSpell(raw) {
    if (raw === undefined || raw === null || raw === '') return 0;
    var s = raw.toString().trim();
    if (s === '') return 0;
    if (s === '0') return 0;
    if (s === '-1') return -1;
    if (s === '0.5') return 0.5;
    return 1;
  }

  function validateAndCleanSheetId(sheetId) {
    if (!sheetId || sheetId.trim() === '') {
      throw new Error('請提供有效的 Google Sheet ID');
    }
    return sheetId.trim();
  }

  var GRAMMAR_ROUTING_SHEET_NAME = '文法句型轉換';
  var GRAMMAR_ROUTING_SPREADSHEET_ID = '1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM';
  var LISTENING_WORKSHEET_PREFIX = '聽力';
  var LISTENING_REVIEW_ALL_SHEETS = '__聽力全部__';

  function isListeningReviewSheetName(sheetName) {
    return typeof sheetName === 'string' && sheetName.indexOf(LISTENING_WORKSHEET_PREFIX) === 0;
  }

  function resolveSpreadsheetIdForSheetName(sheetId, sheetName) {
    if (sheetName === GRAMMAR_ROUTING_SHEET_NAME ||
        sheetName === KK_PHONETIC_FLASHCARD_SHEET_NAME ||
        sheetName === LISTENING_REVIEW_ALL_SHEETS ||
        isListeningReviewSheetName(sheetName)) {
      return GRAMMAR_ROUTING_SPREADSHEET_ID;
    }
    return sheetId;
  }

  /**
  * 安全地開啟 Google Spreadsheet
  */
  function openSpreadsheetSafely(sheetId) {
    try {
      return SpreadsheetApp.openById(sheetId);
    } catch (openError) {
      console.error('無法開啟 Spreadsheet:', openError);
      throw new Error('無法開啟 Google Sheet，請檢查：\n1. Sheet ID 是否正確\n2. 您是否有存取權限\n3. Sheet 是否存在');
    }
  }

/**
* 計算工作表中的有效單字數量
* 讀取第1行第1欄（A1）的值，該欄位應包含總數
* 如果讀取不到或值無效，返回 null
*/
function countValidWords(sheet) {
  try {
    // 讀取 A1 欄位（存放總單字數，與欄位常數無關）
    const countValue = sheet.getRange(1, 1).getValue();
    
    if (countValue === null || countValue === undefined || countValue === '') {
      console.log('工作表', sheet.getName(), '的 A1 欄位無值');
      return null;
    }
    
    const wordCount = Number(countValue);
    if (isNaN(wordCount) || wordCount < 0) {
      console.log('工作表', sheet.getName(), '的 A1 欄位值無效:', countValue);
      return null;
    }
    
    console.log('工作表', sheet.getName(), '從 A1 讀取到行數:', wordCount);
    return Math.floor(wordCount); // 取整數
  } catch (dataError) {
    console.error('讀取工作表 A1 欄位時發生錯誤:', sheet.getName(), dataError);
    return null;
  }
}

  /** I 欄多候選音標分隔符（與前端 APP_CONSTANTS.KK_PHONETIC_DELIMITER 一致） */
  const KK_PHONETIC_DELIMITER = ',';

  /**
  * 組合音標的「可發音單元」數上限（與前端 APP_CONSTANTS.KK_PHONETIC_MAX_UNITS 一致）：
  * 只組合兩個單字/段（一個空格、hyphen 複合字算一個）；三個單字以上
  * （如 steamed pear with rock sugar）音標太長、畫面太雜亂 → 不查詢不顯示。
  * 恰好兩個分號隔開的三個英文單字（原形／過去式／過去分詞）除外。
  */
  const KK_PHONETIC_MAX_COMBINE_UNITS = 2;

  /**
  * 解析 I 欄 KK 音標原始值。
  * 自訂發音格式：<顯示音標>,<HTTP(S) 音檔網址>；其他逗號格式仍為多候選。
  * 同時容忍全形逗號／頓號（手動編輯試算表的常見輸入）。
  * @param {*} rawValue - I 欄儲存格原始值
  * @returns {Object} { phonetic: 顯示值, candidates: 全部候選陣列, audioUrl: 自訂音檔網址 }
  */
  function parseKKPhoneticCell(rawValue) {
    const raw = (rawValue === undefined || rawValue === null) ? '' : rawValue.toString().trim();
    if (!raw) return { phonetic: '', candidates: [], audioUrl: '' };
    const audioMatch = raw.match(/^(.*?)\s*[,，、]\s*(https?:\/\/\S+)$/i);
    if (audioMatch) {
      const phonetic = audioMatch[1].trim();
      return {
        phonetic: phonetic,
        candidates: phonetic ? [phonetic] : [],
        audioUrl: audioMatch[2].trim()
      };
    }
    const parts = raw.split(/[,，、]/).map(s => s.trim()).filter(Boolean);
    return { phonetic: parts[0] || '', candidates: parts, audioUrl: '' };
  }

  /**
  * 單字物件 → I 欄儲存值：多候選（待確認）保留完整候選清單（逗號分隔），
  * 自訂音檔會組回完整 <音標>,<網址>；其餘回傳單一音標。
  */
  function kkPhoneticCellFromWord(w) {
    if (w && w.kkCandidates && w.kkCandidates.length > 1) {
      return w.kkCandidates.join(KK_PHONETIC_DELIMITER);
    }
    const phonetic = (w && w.kkPhonetic) || '';
    if (w && w.kkAudioUrl) return phonetic + KK_PHONETIC_DELIMITER + w.kkAudioUrl;
    return phonetic;
  }

  /**
  * 建立單字物件
  * 格式：A=要會拼, B=單字, C=翻譯, D=不熟程度, E=圖片URL, F=圖片, G=複習日期（A1=總數）
  */
  function createWordObject(rowData, id, sheetName, rowIndex) {
    // 計算不熟程度（支援數字 -999~10，含 KK -100 比較熟、>=100 強制複習，或舊版 * 符號）
    let difficultyLevel = 0;
    if (rowData[COL.DIFFICULTY] !== undefined && rowData[COL.DIFFICULTY] !== null && rowData[COL.DIFFICULTY] !== '') {
      const diffStr = rowData[COL.DIFFICULTY].toString().trim();
      const parsed = Number(diffStr);
      if (!isNaN(parsed) && diffStr !== '') {
        // 數字格式（支援 -999 到 10，含 KK -100 比較熟，以及 >=100 的強制複習等級）
        difficultyLevel = normalizeDifficultyLevel(Math.round(parsed), sheetName);
      } else {
        // 向後相容：計算 * 符號數量
        for (let i = 0; i < diffStr.length; i++) {
          if (diffStr[i] === '*') difficultyLevel++;
        }
        if (difficultyLevel > 10) difficultyLevel = 10;
      }
    }

    // 讀取 G 欄（第7欄，index 6）的最後複習日期
    let lastReviewDate = '';
    if (rowData.length > COL.LAST_REVIEW && rowData[COL.LAST_REVIEW]) {
      const rawValue = rowData[COL.LAST_REVIEW];
      // 如果是 Date 物件，轉換為 YYYY-MM-DD 格式
      if (rawValue instanceof Date) {
        const year = rawValue.getFullYear();
        const month = String(rawValue.getMonth() + 1).padStart(2, '0');
        const day = String(rawValue.getDate()).padStart(2, '0');
        lastReviewDate = year + '-' + month + '-' + day;
      } else {
        lastReviewDate = rawValue.toString().trim();
      }
    }

    // 讀取 A 欄（第1欄，index 0）的「要會拼」標記
    // 0/空 = 不需會拼；1 = 衝刺要會拼單字（考前衝刺，混合模式強制先中文）；
    var mustSpell = normalizeMustSpell(rowData[COL.MUST_SPELL]);

    // 讀取 H 欄：標籤（以半形或全形逗號分隔）
    var tags = [];
    if (rowData.length > COL.TAGS && rowData[COL.TAGS]) {
      var rawTags = rowData[COL.TAGS].toString().trim();
      if (rawTags) {
        var parts = rawTags.split(/[,，]/);
        for (var t = 0; t < parts.length; t++) {
          var tag = parts[t].trim();
          if (tag) tags.push(tag);
        }
      }
    }

    // 讀取 I 欄：KK 音標（可能不存在（舊資料列長度不足），需檢查長度）。
    var isListeningReview = isListeningReviewSheetName(sheetName);
    var rawColumnI = rowData.length > COL.KK_PHONETIC ? rowData[COL.KK_PHONETIC] : '';
    var kkParsed = isListeningReview
      ? { phonetic: '', candidates: [] }
      : parseKKPhoneticCell(rawColumnI);

    return {
      id: id,
      english: rowData[COL.ENGLISH].toString().trim(),
      chinese: rowData[COL.CHINESE].toString().trim(),
      difficultyLevel: difficultyLevel,
      image: rowData[COL.IMAGE_URL] ? rowData[COL.IMAGE_URL].toString().trim() : '',
      imageFormula: rowData[COL.IMAGE_FORMULA] ? rowData[COL.IMAGE_FORMULA].toString().trim() : '',
      lastReviewDate: lastReviewDate,
      mustSpell: mustSpell,
      tags: tags,
      kkPhonetic: kkParsed.phonetic,
      kkCandidates: kkParsed.candidates.length > 1 ? kkParsed.candidates : [],
      kkAudioUrl: kkParsed.audioUrl || '',
      audioUrl: isListeningReview && rawColumnI ? rawColumnI.toString().trim() : '',
      sheetName: sheetName,
      originalRowIndex: rowIndex
    };
  }

  function findWordRowIndex(sheet, englishWord, chineseWord) {
    const data = sheet.getDataRange().getValues();
    
    // 從第2行開始搜尋（跳過標題列），B欄=單字，C欄=翻譯
    for (let i = 1; i < data.length; i++) {
      const rowEnglish = data[i][COL.ENGLISH] ? data[i][COL.ENGLISH].toString().trim() : '';
      const rowChinese = data[i][COL.CHINESE] ? data[i][COL.CHINESE].toString().trim() : '';
      
      if (rowEnglish.toLowerCase() === englishWord.toLowerCase().trim() && 
          rowChinese.toLowerCase() === chineseWord.toLowerCase().trim()) {
        return i;
      }
    }
    return -1;
  }
