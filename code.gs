  // ===========================================
  // HTML 服務和基本設定
  // ===========================================

  /**
   * 已部署版本號（單一版本來源）。
   * 每次發版必須與 script-core.html 的 APP_CONSTANTS.APP_VERSION 保持一致，
   * test/app-update.test.js 會驗證兩者相同，避免前端與後端版本漂移。
   * 前端「自動檢查新版本」流程會呼叫 getAppDeployInfo() 比對，
   * 不一致時以本值（後端＝已部署版本）為準重新載入頁面。
   */
  var SERVER_VERSION = '1.53.0';

  /**
   * 已部署程式的建置時間（格式 YYYY-MM-DD HH:mm）。
   * 必須與 script-core.html 的 APP_CONSTANTS.APP_BUILD_TIME 相同；
   * 與「部署時間」不同：這個是「寫程式時的時間」，會忘記更新，
   * 部署時間則由 recordDeployTime() 自動記錄，不會漏掉。
   */
  var SERVER_BUILD_TIME = '2026-12-10 22:36';

  /** Script Properties 中記錄各版本部署時間的 key 前綴 */
  var DEPLOY_TIME_PROP_PREFIX = 'DEPLOY_TIME_';

  /** 舊版前端（部署前已載入頁面的舊 JS）仍會呼叫此函式 → 保留相容性 */
  function getServerVersion() {
    return SERVER_VERSION;
  }

  /**
   * 版面資訊：版本 + 建置時間 + 部署時間。
   * 前端用 version 做自動更新比對，並在載入畫面同時顯示後兩者。
   * @returns {{version: string, buildTime: string, deployTime: string}}
   */
  function getAppDeployInfo() {
    return {
      version: SERVER_VERSION,
      buildTime: SERVER_BUILD_TIME,
      deployTime: recordDeployTime(SERVER_VERSION)
    };
  }

  /**
   * 取得（並在第一次看到該版本時記錄）此版本的部署時間。
   *
   * 「部署時間」＝ 這個版本第一次被線上請求到的時間 ≈ clasp push 之後幾秒內，
   * 由伺服器自動寫入 Script Properties，所以不可能忘記更新；
   * 使用者只要看載入畫面的「部署」時間，就能確認線上跑的是哪一次推送。
   *
   * @param {string} version - 版本號
   * @returns {string} 部署時間（YYYY-MM-DD HH:mm，script timezone）；無法記錄時回傳空字串
   */
  function recordDeployTime(version) {
    var props;
    try {
      props = PropertiesService.getScriptProperties();
    } catch (e) {
      return '';
    }

    var key = DEPLOY_TIME_PROP_PREFIX + version;
    try {
      var existing = props.getProperty(key);
      if (existing) return existing;

      var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
      var entry = {};
      entry[key] = now;
      props.setProperties(entry, true);

      // 只保留最新版本的部署時間，避免 Script Properties 逐版累積
      var keys = props.getKeys();
      for (var i = 0; i < keys.length; i++) {
        if (keys[i].indexOf(DEPLOY_TIME_PROP_PREFIX) === 0 && keys[i] !== key) {
          props.deleteProperty(keys[i]);
        }
      }
      return now;
    } catch (e) {
      // 無寫入權限等情況：功能本身不應因此失敗
      return '';
    }
  }

  function include(filename) {
    return HtmlService.createHtmlOutputFromFile(filename).getContent();
  }

  // ===========================================
  // 欄位常數（Google Sheet 欄位對照）
  // 格式：A=要會拼, B=單字, C=翻譯, D=不熟程度, E=圖片URL, F=圖片, G=複習日期, H=標籤
  // I 一般為 KK 音標；「聽力」前綴工作表則為真人音檔 URL。
  // ===========================================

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

  /** 「非常熟」門檻值（與前端 APP_CONSTANTS.DIFFICULTY_VERY_FAMILIAR 一致） */
  var DIFFICULTY_VERY_FAMILIAR = -999;

  /** 「強制複習」等級（與前端 APP_CONSTANTS.DIFFICULTY_FORCED_REVIEW 一致） */
  var DIFFICULTY_FORCED_REVIEW = 100;
  /** KK 音標專用工作表；-100「比較熟」沿用一般負數範圍，讀寫時原值保留。 */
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

  // ===========================================
  // 工具函數 (Utility Functions)
  // ===========================================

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

  /**
  * 驗證和清理 Sheet ID
  */
  function validateAndCleanSheetId(sheetId) {
    if (!sheetId || sheetId.trim() === '') {
      throw new Error('請提供有效的 Google Sheet ID');
    }
    return sheetId.trim();
  }

  /** 文法句型轉換讀寫路由（與 grammarFlashcards.gs 的產生器常數分開命名） */
  var GRAMMAR_ROUTING_SHEET_NAME = '文法句型轉換';
  var GRAMMAR_ROUTING_SPREADSHEET_ID = '1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM';
  var LISTENING_WORKSHEET_PREFIX = '聽力';
  var LISTENING_REVIEW_ALL_SHEETS = '__聽力全部__';

  /** 所有以「聽力」開頭的工作表都是真人音檔聽力教材。 */
  function isListeningReviewSheetName(sheetName) {
    return typeof sheetName === 'string' && sheetName.indexOf(LISTENING_WORKSHEET_PREFIX) === 0;
  }

  /**
   * 依工作表名稱決定實際試算表。
   * 文法題固定來自 WordGo Data Sheet，不受使用者目前選取的試算表影響。
   */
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
    
    // 檢查值是否存在
    if (countValue === null || countValue === undefined || countValue === '') {
      console.log('工作表', sheet.getName(), '的 A1 欄位無值');
      return null;
    }
    
    // 轉換為數字並驗證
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
    // 0.5 = 隨機要會拼單字（初學或已熟練，混合模式強制先中文時仍隨機）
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
    // 多候選以逗號分隔（查詢自動寫回的暫定值）：kkPhonetic = 第一候選（顯示值），
    // kkCandidates = 全部候選（>1 筆 → 前端以待確認顏色標示，按 E 編輯可直接選擇）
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

  /**
  * 根據英文和中文內容尋找工作表中的行索引
  */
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

  // ===========================================
  // 工作表基礎操作
  // ===========================================

  /**
  * 僅取得工作表名稱（不讀取單字數量，用於快速取得清單）
  */
  function getSheetNamesOnly(sheetId) {
    try {
      console.log('開始取得工作表名稱，Sheet ID:', sheetId);
      
      const cleanSheetId = validateAndCleanSheetId(sheetId);
      const spreadsheet = openSpreadsheetSafely(cleanSheetId);
      const spreadsheetName = spreadsheet.getName();
      console.log('成功連接 Google Sheet:', spreadsheetName);
      
      const sheets = spreadsheet.getSheets();
      if (!sheets || sheets.length === 0) {
        throw new Error('此 Google Sheet 中沒有找到任何工作表');
      }
      
      const sheetNames = [];
      for (let i = 0; i < sheets.length; i++) {
        sheetNames.push(sheets[i].getName());
      }
      
      console.log('找到', sheetNames.length, '個工作表:', sheetNames);
      return {
        spreadsheetName: spreadsheetName,
        sheetNames: sheetNames,
        sheetCount: sheetNames.length
      };
    } catch (error) {
      console.error('getSheetNamesOnly 發生錯誤:', error);
      throw new Error('取得工作表名稱失敗：' + error.message);
    }
  }

  /**
  * 取得單一工作表的單字數量（讀取 A1）
  */
  function getSheetWordCount(sheetId, sheetName) {
    try {
      const cleanSheetId = validateAndCleanSheetId(sheetId);
      const spreadsheet = openSpreadsheetSafely(cleanSheetId);
      const sheet = spreadsheet.getSheetByName(sheetName);
      
      if (!sheet) {
        console.error('找不到工作表:', sheetName);
        return { name: sheetName, wordCount: null };
      }
      
      const wordCount = countValidWords(sheet);
      console.log('工作表', sheetName, '單字數:', wordCount);
      return { name: sheetName, wordCount: wordCount };
    } catch (error) {
      console.error('取得工作表單字數失敗:', sheetName, error);
      return { name: sheetName, wordCount: null };
    }
  }


  /**
   * 載入 WordGo Data Sheet 內全部「聽力」前綴工作表。
   * 前端只傳一個內部 token，因此新增聽力2、聽力3時不必改前端設定。
   * @returns {Object} 與 getWordsFromSingleSheet 相同的結果外形，另附實際工作表名稱
   */
  function getWordsFromAllListeningReviewSheets_() {
    try {
      const spreadsheet = openSpreadsheetSafely(GRAMMAR_ROUTING_SPREADSHEET_ID);
      const sheets = spreadsheet.getSheets();
      const words = [];
      const loadedSheetNames = [];

      for (let i = 0; i < sheets.length; i++) {
        const sheet = sheets[i];
        const sheetName = sheet.getName();
        if (!isListeningReviewSheetName(sheetName)) continue;
        loadedSheetNames.push(sheetName);
        const data = sheet.getDataRange().getValues();
        for (let j = 1; j < data.length; j++) {
          const hasSentence = data[j][COL.ENGLISH] && data[j][COL.CHINESE];
          const hasAudio = data[j].length > COL.KK_PHONETIC && data[j][COL.KK_PHONETIC];
          if (hasSentence && hasAudio) {
            words.push(createWordObject(data[j], 0, sheetName, j));
          }
        }
      }

      console.log('聽力工作表載入完成:', loadedSheetNames, '共', words.length, '題');
      return {
        success: true,
        words: words,
        sheetName: LISTENING_REVIEW_ALL_SHEETS,
        wordCount: words.length,
        loadedSheetNames: loadedSheetNames
      };
    } catch (error) {
      console.error('載入聽力工作表失敗:', error);
      return {
        success: false,
        words: [],
        sheetName: LISTENING_REVIEW_ALL_SHEETS,
        wordCount: 0,
        loadedSheetNames: [],
        error: error.message
      };
    }
  }

  /**
  * 從單一工作表載入單字（用於逐表載入進度顯示）
  */
  function getWordsFromSingleSheet(sheetId, sheetName) {
    try {
      console.log('載入單一工作表:', sheetName, 'Sheet ID:', sheetId);
      const cleanSheetId = validateAndCleanSheetId(sheetId);
      if (sheetName === LISTENING_REVIEW_ALL_SHEETS) {
        return getWordsFromAllListeningReviewSheets_();
      }
      const targetSpreadsheetId = resolveSpreadsheetIdForSheetName(cleanSheetId, sheetName);
      const spreadsheet = openSpreadsheetSafely(targetSpreadsheetId);
      const sheet = spreadsheet.getSheetByName(sheetName);

      if (!sheet) {
        console.error('找不到工作表：' + sheetName);
        return { success: false, words: [], sheetName: sheetName, error: '找不到工作表' };
      }

      const data = sheet.getDataRange().getValues();
      const words = [];

      for (let j = 1; j < data.length; j++) {
        if (data[j][COL.ENGLISH] &&
            (data[j][COL.CHINESE] || sheetName === KK_PHONETIC_FLASHCARD_SHEET_NAME)) {
          words.push(createWordObject(data[j], 0, sheetName, j));
        }
      }

      console.log('工作表', sheetName, '載入了', words.length, '個單字');
      return { success: true, words: words, sheetName: sheetName, wordCount: words.length };
    } catch (error) {
      console.error('載入單一工作表失敗:', sheetName, error);
      return { success: false, words: [], sheetName: sheetName, error: error.message };
    }
  }

  /**
  * 從指定的工作表載入單字
  */
  function getWordsFromSheets(sheetId, sheetNames) {
    try {
      console.log('開始載入單字，Sheet ID:', sheetId, '工作表:', sheetNames);
      
      const cleanSheetId = validateAndCleanSheetId(sheetId);
      
      if (!sheetNames || !Array.isArray(sheetNames) || sheetNames.length === 0) {
        throw new Error('請選擇至少一個工作表');
      }
      
      const spreadsheetCache = {};
      const allWords = [];
      let currentId = 0;
      
      for (let i = 0; i < sheetNames.length; i++) {
        const sheetName = sheetNames[i];
        console.log('載入工作表:', sheetName);

        if (sheetName === LISTENING_REVIEW_ALL_SHEETS) {
          const listeningResult = getWordsFromAllListeningReviewSheets_();
          for (let l = 0; l < listeningResult.words.length; l++) {
            listeningResult.words[l].id = currentId++;
            allWords.push(listeningResult.words[l]);
          }
          continue;
        }
        
        const targetSpreadsheetId = resolveSpreadsheetIdForSheetName(cleanSheetId, sheetName);
        if (!spreadsheetCache[targetSpreadsheetId]) {
          spreadsheetCache[targetSpreadsheetId] = openSpreadsheetSafely(targetSpreadsheetId);
        }
        const sheet = spreadsheetCache[targetSpreadsheetId].getSheetByName(sheetName);
        
        if (!sheet) {
          console.error('找不到工作表：' + sheetName);
          continue;
        }
        
        const data = sheet.getDataRange().getValues();
        let sheetWordCount = 0;
        
        // 從第2行開始（跳過標題列），檢查 B欄(單字) 和 C欄(翻譯) 是否有資料
        for (let j = 1; j < data.length; j++) {
          if (data[j][COL.ENGLISH] &&
            (data[j][COL.CHINESE] || sheetName === KK_PHONETIC_FLASHCARD_SHEET_NAME)) {
            allWords.push(createWordObject(data[j], currentId++, sheetName, j));
            sheetWordCount++;
          }
        }
        console.log('工作表', sheetName, '載入了', sheetWordCount, '個單字');
      }
      
      if (allWords.length === 0) {
        throw new Error('所選工作表中沒有找到有效的單字資料');
      }
      
      console.log('總共載入', allWords.length, '個單字');
      return allWords;
    } catch (error) {
      console.error('載入單字時發生錯誤:', error);
      // 不再回退示範資料：失敗時往上拋出，讓前端 withFailureHandler
      // 顯示真正的錯誤（示範資料會被當成真字庫，掩蓋連線/權限問題）
      throw error;
    }
  }

  /**
  * 更新單字不熟程度（-999~10，或 100 強制複習）
  * difficultyLevel: -999 表示非常熟（已掌握），KK 的 -100 表示比較熟，0 表示已熟悉，1-10 表示不熟程度，100 表示強制複習
  * 寫入時以數字為主（向後相容讀取 * 符號）
  */
  function updateWordDifficulty(sheetId, sheetName, rowIndex, difficultyLevel) {
    try {
      console.log('更新不熟程度，Sheet ID:', sheetId, '工作表:', sheetName, '行索引:', rowIndex, '不熟程度:', difficultyLevel);
      
      if (!sheetId || !sheetName) {
        console.error('缺少必要參數：sheetId 或 sheetName');
        return { success: false, error: '缺少必要參數：sheetId 或 sheetName' };
      }
      
      const targetSpreadsheetId = resolveSpreadsheetIdForSheetName(sheetId.trim(), sheetName);
      const spreadsheet = openSpreadsheetSafely(targetSpreadsheetId);
      const sheet = spreadsheet.getSheetByName(sheetName);
      
      if (!sheet) {
        console.error('找不到工作表：' + sheetName);
        return { success: false, error: '找不到工作表：' + sheetName };
      }
      
      const row = rowIndex + 1; // rowIndex 為 0-based，實際行數為 1-based

      // 列號範圍檢查：外部刪列會讓載入時記下的 rowIndex 過期，
      // 不檢查會把不熟程度寫到「另一個單字」的列（靜默資料錯置）
      const lastRow = sheet.getLastRow();
      if (row < 2 || row > lastRow) {
        return { success: false, error: '列號超出範圍：' + row };
      }
      
      // 以數字格式寫入（0 寫空字串，其他寫數字）
      const level = normalizeDifficultyLevel(difficultyLevel, sheetName);
      sheet.getRange(row, COL_NUM.DIFFICULTY).setValue(level === 0 ? '' : level);
      
      console.log('成功更新不熟程度為', level);
      return { success: true };
    } catch (error) {
      console.error('更新不熟程度失敗:', error);
      return { success: false, error: error.message };
    }
  }

  /**
  * 更新單字屬性（單字、翻譯、不熟程度、圖片URL）
  * @param {string} sheetId - Google Sheet ID
  * @param {string} sheetName - 工作表名稱
  * @param {number} rowIndex - 列索引（0-based）
  * @param {Object} properties - 要更新的屬性 { english, chinese, difficultyLevel, imageUrl }
  * @returns {Object} 結果物件
  */
  function updateWordProperties(sheetId, sheetName, rowIndex, properties) {
    try {
      console.log('更新單字屬性，Sheet ID:', sheetId, '工作表:', sheetName, '行索引:', rowIndex);
      
      if (!sheetId || !sheetName) {
        return { success: false, error: '缺少必要參數：sheetId 或 sheetName' };
      }
      
      var targetSpreadsheetId = resolveSpreadsheetIdForSheetName(sheetId.trim(), sheetName);
      var spreadsheet = openSpreadsheetSafely(targetSpreadsheetId);
      var sheet = spreadsheet.getSheetByName(sheetName);
      
      if (!sheet) {
        return { success: false, error: '找不到工作表：' + sheetName };
      }
      
      var row = rowIndex + 1; // rowIndex 為 0-based，實際行數為 1-based

      // 列號範圍檢查：外部刪列會讓載入時記下的 rowIndex 過期，
      // 不檢查會把屬性寫到「另一個單字」的列（靜默資料錯置）
      var lastRow = sheet.getLastRow();
      if (row < 2 || row > lastRow) {
        return { success: false, error: '列號超出範圍：' + row };
      }
      
      // 收集要更新的欄位，依欄號排序後把「連續欄位」合併成一次 setValues 寫入，
      // 把多次 API 呼叫壓到最少。F 欄（圖片顯示公式）不在更新範圍，
      // 合併區段不得跨越 F 欄，避免把公式蓋成取回的運算值。
      var patches = [];
      
      if (properties.english !== undefined && properties.english !== null) {
        patches.push({ col: COL_NUM.ENGLISH, val: properties.english.toString().trim() });
      }
      if (properties.chinese !== undefined && properties.chinese !== null) {
        patches.push({ col: COL_NUM.CHINESE, val: properties.chinese.toString().trim() });
      }
      if (properties.difficultyLevel !== undefined && properties.difficultyLevel !== null) {
        var level = normalizeDifficultyLevel(properties.difficultyLevel, sheetName);
        patches.push({ col: COL_NUM.DIFFICULTY, val: level === 0 ? '' : level });
      }
      if (properties.imageUrl !== undefined && properties.imageUrl !== null) {
        patches.push({ col: COL_NUM.IMAGE_URL, val: properties.imageUrl.toString().trim() });
      }
      if (properties.mustSpell !== undefined && properties.mustSpell !== null) {
        var mustSpellVal = normalizeMustSpell(properties.mustSpell);
        patches.push({ col: COL_NUM.MUST_SPELL, val: mustSpellVal === 0 ? '' : mustSpellVal });
      }
      if (properties.tags !== undefined && properties.tags !== null) {
        patches.push({ col: COL_NUM.TAGS, val: Array.isArray(properties.tags) ? properties.tags.join(',') : properties.tags.toString() });
      }
      if (!isListeningReviewSheetName(sheetName) &&
          properties.kkPhonetic !== undefined && properties.kkPhonetic !== null) {
        patches.push({ col: COL_NUM.KK_PHONETIC, val: properties.kkPhonetic.toString().trim() });
      }
      
      patches.sort(function(a, b) { return a.col - b.col; });
      
      var p = 0;
      while (p < patches.length) {
        var groupStart = p;
        var spanCol = patches[p].col;
        var spanEnd = spanCol;
        // 下一欄與目前區段相鄰，且合併後不會包含 F 欄（圖片公式）才擴展區段
        while (p + 1 < patches.length &&
               patches[p + 1].col === spanEnd + 1 &&
               !(spanCol <= COL_NUM.IMAGE_FORMULA && COL_NUM.IMAGE_FORMULA <= spanEnd + 1)) {
          p++;
          spanEnd = patches[p].col;
        }
        
        if (spanEnd === spanCol) {
          sheet.getRange(row, spanCol).setValue(patches[groupStart].val);
        } else {
          var spanVals = [];
          for (var g = groupStart; g <= p; g++) {
            spanVals.push(patches[g].val);
          }
          sheet.getRange(row, spanCol, 1, spanEnd - spanCol + 1).setValues([spanVals]);
        }
        p++;
      }
      
      console.log('成功更新單字屬性');
      return { success: true };
    } catch (error) {
      console.error('更新單字屬性失敗:', error);
      return { success: false, error: error.message };
    }
  }

  /**
  * 向後兼容：舊版 markWordAsDifficult 轉接到新版
  */
  function markWordAsDifficult(sheetId, sheetName, rowIndex, isDifficult) {
    const level = isDifficult ? 1 : 0;
    return updateWordDifficulty(sheetId, sheetName, rowIndex, level);
  }

  /**
  * 匯出單字到新工作表
  */
  function exportWordsToSheet(words, sheetName, targetSheetId, overwrite = false, isFirstBatch = true) {
    try {
      console.log('匯出單字，目標 Sheet ID:', targetSheetId, '工作表名稱:', sheetName, '覆寫模式:', overwrite, '是否第一批次:', isFirstBatch, '單字數量:', words.length);
      
      // 如果沒有指定目標 Sheet ID，使用預設值
      const SHEET_ID = targetSheetId || '1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM';
      const ss = SpreadsheetApp.openById(SHEET_ID);
      
      // 檢查工作表是否已存在
      let targetSheet = ss.getSheetByName(sheetName);
      const sheetExists = targetSheet !== null;
      
      // 如果是第一批次且工作表已存在且不是覆寫模式，返回錯誤讓前端處理
      if (sheetExists && !overwrite && isFirstBatch) {
        return {
          success: false,
          error: 'SHEET_EXISTS',
          message: `工作表 "${sheetName}" 已存在。`
        };
      }
      
      // 覆寫模式只有第一批次能刪除重建；後續批次一律附加，
      // 否則批次匯出會把前面批次的資料清掉
      if (sheetExists && overwrite && isFirstBatch) {
        // 覆寫模式：刪除現有工作表並重新創建
        console.log('覆寫模式：刪除現有工作表');
        ss.deleteSheet(targetSheet);
        targetSheet = ss.insertSheet(sheetName);
        console.log('覆寫模式：已創建新工作表');
      } else if (sheetExists && !overwrite) {
        // 附加模式：附加到已存在的工作表
        console.log('附加模式：附加到已存在的工作表');
      } else if (!sheetExists) {
        // 創建新工作表
        console.log('創建新工作表：', sheetName);
        targetSheet = ss.insertSheet(sheetName);
      }
      
      // 寫入第一列：A1 放總數（只有第一批或新建工作表才寫表頭；
      // 覆寫模式的重建也只發生在第一批，後續批次一律附加、不得再插表頭，
      // 否則多批匯出會把表頭當成「單字/翻譯」幻影單字載入）
      if (isFirstBatch || !sheetExists) {
        targetSheet.appendRow([words.length, '單字', '翻譯', '不熟程度', '圖片URL', '', '', '標籤', 'KK音標']);
      }
      
      // 寫入資料：組成二維陣列後一次 setValues，取代逐列 appendRow（N 次 API 呼叫 → 1 次）
      console.log('開始寫入', words.length, '個單字');
      var rowsToWrite = [];
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const imageUrl = w.image || '';
        
        // 以數字格式寫入不熟程度（0 寫空字串）
        const level = w.difficultyLevel || 0;
        
        var tagsStr = (w.tags && w.tags.length > 0) ? w.tags.join(',') : '';
        var mustSpellVal = normalizeMustSpell(w.mustSpell);
        rowsToWrite.push([
          mustSpellVal === 0 ? '' : mustSpellVal,  // A 欄：要會拼標記（1/0.5/空）
          w.english || '',           // B 欄：單字
          w.chinese || '',           // C 欄：翻譯
          level === 0 ? '' : level,  // D 欄：不熟程度（數字格式）
          imageUrl,                   // E 欄：圖片URL
          '',                         // F 欄：圖片公式（略）
          '',                         // G 欄：複習日期（略）
          tagsStr,                    // H 欄：標籤
          kkPhoneticCellFromWord(w)   // I 欄：KK 音標（多候選待確認 → 保留完整候選清單）
        ]);
      }
      if (rowsToWrite.length > 0) {
        targetSheet.getRange(targetSheet.getLastRow() + 1, 1, rowsToWrite.length, 9).setValues(rowsToWrite);
      }
      
      // A1 總數修正：每批附加後都重新計算實際資料列數，
      // 多批匯出時 A1 才不會只停在第一批的數量
      targetSheet.getRange(1, 1).setValue(Math.max(targetSheet.getLastRow() - 1, 0));
      
      let actionText;
      if (overwrite) {
        actionText = '覆寫並匯出';
      } else if (sheetExists) {
        actionText = '附加匯出';
      } else {
        actionText = '匯出';
      }
      
      console.log(`成功${actionText}`, words.length, '個單字到工作表', sheetName);
      return {
        success: true,
        message: `成功${actionText} ${words.length} 個單字到工作表 "${sheetName}"`,
        action: actionText,
        wordsCount: words.length
      };
    } catch (error) {
      console.error('匯出失敗:', error);
      return {
        success: false,
        error: 'EXPORT_ERROR',
        message: '匯出失敗：' + error.message
      };
    }
  }

  // ===========================================
  // 複習日期更新
  // ===========================================

  /**
  * 批次更新複習日期到 Google Sheet G 欄（第7欄）
  * @param {string} sheetId - Google Sheet ID
  * @param {Array} updates - 更新陣列，每項 { sheetName, rowIndex, date }
  * @returns {Object} 結果物件
  */
  function batchUpdateReviewDates(sheetId, updates) {
    try {
      console.log('批次更新複習日期，Sheet ID:', sheetId, '更新數量:', updates.length);

      if (!updates || updates.length === 0) {
        return { success: true, updatedCount: 0 };
      }

      const cleanSheetId = validateAndCleanSheetId(sheetId);

      // 按工作表名稱分組
      const groupedBySheet = {};
      for (let i = 0; i < updates.length; i++) {
        const update = updates[i];
        if (!groupedBySheet[update.sheetName]) {
          groupedBySheet[update.sheetName] = [];
        }
        groupedBySheet[update.sheetName].push(update);
      }

      let updatedCount = 0;
      const failedUpdates = [];

      for (const sheetName in groupedBySheet) {
        const sheetUpdates = groupedBySheet[sheetName];
        const targetSpreadsheetId = resolveSpreadsheetIdForSheetName(cleanSheetId, sheetName);
        const targetSpreadsheet = openSpreadsheetSafely(targetSpreadsheetId);
        const sheet = targetSpreadsheet.getSheetByName(sheetName);

        if (!sheet) {
          console.error('找不到工作表:', sheetName);
          for (let i = 0; i < sheetUpdates.length; i++) {
            failedUpdates.push({ update: sheetUpdates[i], error: '找不到工作表：' + sheetName });
          }
          continue;
        }

        const lastRow = sheet.getLastRow();
        if (lastRow < 1) continue;

        // 只寫回本次觸碰的儲存格：若整欄 getValues→setValues 讀寫，
        // get 與 set 之間其他裝置／使用者的 G 欄寫入會被舊快照回溯
        // （競態資料遺失：第二台裝置同步、家長手動編輯、
        //  移除復原的回滾與進行中同步重疊）
        for (let i = 0; i < sheetUpdates.length; i++) {
          const update = sheetUpdates[i];
          const row = update.rowIndex + 1; // 轉換為 1-based
          if (row < 2 || row > lastRow) {
            failedUpdates.push({ update: update, error: '列號超出範圍：' + row });
            continue;
          }
          sheet.getRange(row, COL_NUM.LAST_REVIEW).setValue(update.date);
          updatedCount++;
        }
      }

      console.log('成功更新', updatedCount, '個複習日期');
      // 部分失敗時回報 success:false 與失敗清單，前端會保留待同步項目下次重試
      return {
        success: failedUpdates.length === 0,
        updatedCount: updatedCount,
        failedCount: failedUpdates.length,
        failed: failedUpdates
      };
    } catch (error) {
      console.error('批次更新複習日期失敗:', error);
      return { success: false, error: error.message, updatedCount: 0 };
    }
  }

  // ===========================================
  // 重複單字偵測
  // ===========================================

  /**
  * 偵測重複單字
  */
  function detectDuplicateWords(allWords) {
    try {
      console.log('開始偵測重複單字，總數:', allWords.length);
      
      const duplicatesMap = new Map();
      
      // 建立英文單字的對應表
      for (let i = 0; i < allWords.length; i++) {
        const word = allWords[i];
        // 聽力教材必須保留自己的音檔與來源列，不參與一般單字去重。
        if (isListeningReviewSheetName(word.sheetName)) continue;
        const englishKey = word.english.trim();
        
        if (!duplicatesMap.has(englishKey)) {
          duplicatesMap.set(englishKey, []);
        }
        duplicatesMap.get(englishKey).push(word);
      }
      
      // 找出有重複的單字
      const duplicates = [];
      for (const [englishKey, wordsList] of duplicatesMap) {
        if (wordsList.length > 1) {
          // 檢查是否定義相同
          const firstDefinition = wordsList[0].chinese.toLowerCase().trim();
          const isSameDefinition = wordsList.every(w => 
            w.chinese.toLowerCase().trim() === firstDefinition
          );
          
          duplicates.push({
            english: wordsList[0].english, // 使用原始大小寫
            words: wordsList,
            isSameDefinition: isSameDefinition
          });
        }
      }
      
      console.log('找到', duplicates.length, '組重複單字');
      return duplicates;
    } catch (error) {
      console.error('偵測重複單字時發生錯誤:', error);
      return [];
    }
  }

  // ===========================================
  // 重複單字處理
  // ===========================================

  /**
  * 合併重複單字群組的中繼資料，避免去重/合併時遺失欄位。
  * 規則：
  *   - 不熟程度(difficultyLevel)：取群組最大值（最不熟者優先，確保仍會被複習）
  *   - 圖片(image/imageUrl)：取第一個非空值（依群組順序，目標單字優先）
  *   - 標籤(tags)：聯集，去重並保留出現順序
  *   - 要會拼(mustSpell)：取最嚴等級（任一為 1「衝刺要會拼單字」→ 1；否則任一為 0.5「隨機要會拼單字」→ 0.5；否則若任一為 -1「看懂就好」且無更嚴者 → -1；否則 0）
  * 複習日期(lastReviewDate)不在此合併，沿用目標列原值以避免影響 SRS 排程。
  * @param {Array} groupWords 同一英文單字的重複群組（目標單字應排在第一個）
  * @returns {Object} { difficultyLevel, image, mustSpell, tags }
  */
  function mergeDuplicateMetadata(groupWords) {
    var merged = { difficultyLevel: undefined, image: '', mustSpell: 0, tags: [] };
    var seenTags = {};
    for (var i = 0; i < groupWords.length; i++) {
      var w = groupWords[i];
      if (!w) continue;

      if (w.difficultyLevel !== undefined && w.difficultyLevel !== null && w.difficultyLevel !== '') {
        var lvl = Number(w.difficultyLevel);
        if (!isNaN(lvl) && (merged.difficultyLevel === undefined || lvl > merged.difficultyLevel)) {
          merged.difficultyLevel = lvl;
        }
      }

      var img = w.image || w.imageUrl || '';
      if (!merged.image && img) {
        merged.image = img.toString().trim();
      }

      var ms = normalizeMustSpell(w.mustSpell);
      if (ms === 1) {
        merged.mustSpell = 1;
      } else if (ms === 0.5 && merged.mustSpell !== 1) {
        merged.mustSpell = 0.5;
      } else if (ms === -1 && merged.mustSpell === 0) {
        merged.mustSpell = -1;
      }

      if (w.tags && w.tags.length) {
        for (var t = 0; t < w.tags.length; t++) {
          var tag = (w.tags[t] || '').toString().trim();
          if (tag && !seenTags[tag]) {
            seenTags[tag] = true;
            merged.tags.push(tag);
          }
        }
      }
    }
    if (merged.difficultyLevel === undefined) {
      merged.difficultyLevel = 0;
    }
    return merged;
  }

  /**
  * 將合併後的中繼資料寫入工作表指定列（A=要會拼, D=不熟程度, E=圖片URL, H=標籤）。
  */
  function writeMergedMetadataToRow(sheet, row, groupWords) {
    var merged = mergeDuplicateMetadata(groupWords);
    var level = normalizeDifficultyLevel(merged.difficultyLevel, sheet.getName());
    sheet.getRange(row, COL_NUM.DIFFICULTY).setValue(level === 0 ? '' : level);
    sheet.getRange(row, COL_NUM.IMAGE_URL).setValue(merged.image);
    sheet.getRange(row, COL_NUM.MUST_SPELL).setValue(merged.mustSpell === 0 ? '' : merged.mustSpell);
    sheet.getRange(row, COL_NUM.TAGS).setValue(merged.tags.join(','));
    console.log('已寫入合併中繼資料 - 不熟程度:', level, '圖片:', merged.image, '要會拼:', merged.mustSpell, '標籤:', merged.tags.join(','));
  }

  /**
   * 刪除一組重複單字所在的列，回傳成功刪除的數量。
   *
   * 修正重點：
   *   1. 同一工作表內可能有多列內容完全相同的單字（重複單字的常見形態），
   *      舊版對每個待刪單字都用 findWordRowIndex() 找「第一個」符合列；
   *      當保留列也是相同內容時，會刪到剛寫入合併中繼資料的保留列，讓重複列反而留下。
   *      新版每個工作表只讀取一次，把所有符合列建成 pool，
   *      為每個待刪單字分配「互不重複」的實體列，並保護保留列不被刪除。
   *   2. 刪除時由下而上（列號遞減），避免前面的刪除讓後面的列號位移。
   *   3. 每個工作表只做一次全表讀取（舊版每個單字重讀一次，N+1 API 呼叫）。
   *
   * @param {Spreadsheet} spreadsheet - 已開啟的試算表
   * @param {Array<Object>} deleteWords - 待刪單字（sheetName/english/chinese/originalRowIndex）
   * @param {Object} [protectWord] - 保留列單字（keep/merge 目標）；同表同內容的第一個符合列不刪
   * @returns {number} 實際刪除的列數
   */
  function deleteDuplicateRows(spreadsheet, deleteWords, protectWord) {
    var deletedCount = 0;
    if (!deleteWords || deleteWords.length === 0) return 0;

    // 依工作表分組
    var bySheet = {};
    var sheetOrder = [];
    for (var i = 0; i < deleteWords.length; i++) {
      var name = deleteWords[i].sheetName;
      if (!bySheet[name]) {
        bySheet[name] = [];
        sheetOrder.push(name);
      }
      bySheet[name].push(deleteWords[i]);
    }

    var wordKey = function(w) {
      return (w.english || '').toString().trim().toLowerCase() + '\u0000' +
             (w.chinese || '').toString().trim().toLowerCase();
    };

    for (var s = 0; s < sheetOrder.length; s++) {
      var sheetName = sheetOrder[s];
      try {
        var targetSpreadsheetId = resolveSpreadsheetIdForSheetName('', sheetName);
        var targetSpreadsheet = targetSpreadsheetId
          ? openSpreadsheetSafely(targetSpreadsheetId)
          : spreadsheet;
        var sheet = targetSpreadsheet.getSheetByName(sheetName);
        if (!sheet) {
          console.error('找不到工作表:', sheetName);
          continue;
        }

        var data = sheet.getDataRange().getValues();

        // 保護列：protectWord 在此工作表中同內容的第一個符合列
        // （與 handleDuplicateWordKeepOne/handleDuplicateWordMerge 寫入合併資料的列一致）
        var protectRow = -1;
        if (protectWord && protectWord.sheetName === sheetName) {
          var protectKey = wordKey(protectWord);
          for (var pr = 1; pr < data.length; pr++) {
            var prE = data[pr][COL.ENGLISH] ? data[pr][COL.ENGLISH].toString().trim().toLowerCase() : '';
            var prC = data[pr][COL.CHINESE] ? data[pr][COL.CHINESE].toString().trim().toLowerCase() : '';
            if (prE + '\u0000' + prC === protectKey) {
              protectRow = pr;
              break;
            }
          }
        }

        // 收集每個 key 的所有符合列（0-based 資料索引，跳過標題列，排除保護列）
        var pools = {};
        for (var r = 1; r < data.length; r++) {
          if (r === protectRow) continue;
          var rE = data[r][COL.ENGLISH] ? data[r][COL.ENGLISH].toString().trim().toLowerCase() : '';
          if (!rE) continue;
          var rC = data[r][COL.CHINESE] ? data[r][COL.CHINESE].toString().trim().toLowerCase() : '';
          var rKey = rE + '\u0000' + rC;
          if (!pools[rKey]) pools[rKey] = [];
          pools[rKey].push(r);
        }

        // 為每個待刪單字分配互不重複的列（內容相同時任一列皆可，優先接近原始列號）
        var rowsToDelete = [];
        for (var d = 0; d < bySheet[sheetName].length; d++) {
          var word = bySheet[sheetName][d];
          var pool = pools[wordKey(word)];
          if (!pool || pool.length === 0) {
            console.warn('找不到要刪除的行:', word.english, '-', word.chinese, '在工作表:', sheetName);
            continue;
          }
          var wanted = (typeof word.originalRowIndex === 'number') ? word.originalRowIndex : pool[0];
          pool.sort(function(a, b) {
            return Math.abs(a - wanted) - Math.abs(b - wanted);
          });
          rowsToDelete.push({ row: pool.shift(), word: word });
        }

        // 由下而上刪除，避免列號位移
        rowsToDelete.sort(function(a, b) { return b.row - a.row; });
        for (var t = 0; t < rowsToDelete.length; t++) {
          var actualRow = rowsToDelete[t].row + 1; // 轉換為 1-based
          sheet.deleteRow(actualRow);
          deletedCount++;
          console.log('已刪除:', sheetName, '第', actualRow, '行', '內容:',
            rowsToDelete[t].word.english, '-', rowsToDelete[t].word.chinese);
        }
      } catch (deleteError) {
        console.error('刪除單字失敗:', sheetName, deleteError);
      }
    }
    return deletedCount;
  }

  /**
  * 處理重複單字 - 保留一個，刪除其他
  * 保留列會合併其餘重複項目的中繼資料（不熟程度、圖片、標籤、要會拼），避免欄位遺失。
  */
  function handleDuplicateWordKeepOne(sheetId, keepWord, deleteWords) {
    try {
      console.log('處理重複單字 - 保留一個，刪除其他');
      console.log('保留:', keepWord);
      console.log('刪除:', deleteWords);
      
      const spreadsheet = openSpreadsheetSafely(sheetId.trim());

      // 找不到保留單字所在工作表或列（可能已被改名/刪除/移動）時直接中止，
      // 與「合併定義」相同保障：先確認保留目標存在，才刪除來源列，避免定義永久遺失
      const keepSheet = spreadsheet.getSheetByName(keepWord.sheetName);
      if (!keepSheet) {
        console.error('找不到保留單字所在工作表:', keepWord.sheetName);
        return { success: false, error: '找不到保留單字所在工作表：' + keepWord.sheetName };
      }
      const keepRowIndex = findWordRowIndex(keepSheet, keepWord.english, keepWord.chinese);
      if (keepRowIndex === -1) {
        console.error('找不到保留單字位置:', keepWord.english, '-', keepWord.chinese);
        return { success: false, error: '找不到保留單字位置：' + keepWord.english };
      }

      // 先將其他重複項目的中繼資料合併寫入保留列，避免刪除後遺失欄位；
      // 寫入失敗時直接中止（與「合併定義」路徑一致），
      // 否則刪除後只存在於被刪列的中繼資料（難度/圖片/標籤/要會拼）會永久遺失
      try {
        writeMergedMetadataToRow(keepSheet, keepRowIndex + 1, [keepWord].concat(deleteWords));
      } catch (metaError) {
        console.error('合併保留單字中繼資料失敗，中止刪除:', metaError);
        return { success: false, error: '合併中繼資料失敗，已取消刪除：' + metaError.message };
      }

      // 為每個要刪除的單字找到當前的實際行位置並刪除（保護剛寫入合併資料的保留列）
      const deletedCount = deleteDuplicateRows(spreadsheet, deleteWords, keepWord);
      
      console.log('成功刪除', deletedCount, '個重複單字');
      return { success: true, deletedCount: deletedCount };
    } catch (error) {
      console.error('處理重複單字失敗:', error);
      return { success: false, error: error.message };
    }
  }

  /**
  * 處理重複單字 - 合併定義
  */
  function handleDuplicateWordMerge(sheetId, targetWord, mergeWords) {
    try {
      console.log('處理重複單字 - 合併定義');
      console.log('目標單字:', targetWord);
      console.log('合併來源:', mergeWords);
      
      const spreadsheet = openSpreadsheetSafely(sheetId.trim());
      
      // 準備合併後的定義
      const allDefinitions = [targetWord, ...mergeWords].map((w, index) => 
        `${index + 1}. ${w.chinese.trim()}`
      );
      const mergedDefinition = allDefinitions.join('\n');
      
      // 更新目標單字的定義與合併中繼資料（不熟程度、圖片、標籤、要會拼）
      const targetSheet = spreadsheet.getSheetByName(targetWord.sheetName);
      if (!targetSheet) {
        // 找不到目標工作表（可能已被改名/刪除）時直接中止，
        // 否則定義沒寫入卻仍刪除來源列，會永久遺失那些定義
        console.error('找不到目標工作表:', targetWord.sheetName);
        return { success: false, error: '找不到目標工作表：' + targetWord.sheetName };
      }
      const foundRowIndex = findWordRowIndex(targetSheet, targetWord.english, targetWord.chinese);
      
      if (foundRowIndex !== -1) {
        const targetRow = foundRowIndex + 1; // 轉換為1-based索引
        // 合併其餘重複項目的中繼資料到目標列（不熟程度、圖片、要會拼、標籤）
        writeMergedMetadataToRow(targetSheet, targetRow, [targetWord].concat(mergeWords));
        targetSheet.getRange(targetRow, COL_NUM.CHINESE).setValue(mergedDefinition);
        console.log('已更新目標定義與中繼資料:', targetWord.sheetName, '第', targetRow, '行');
      } else {
        console.error('找不到目標單字:', targetWord.english, '-', targetWord.chinese);
        return { success: false, error: '找不到目標單字位置' };
      }
      
      // 刪除其他重複項目（直接刪列，中繼資料已於上方合併寫入目標列；保護剛寫入的目標列）
      const deletedCount = deleteDuplicateRows(spreadsheet, mergeWords, targetWord);
      
      return { 
        success: true, 
        mergedDefinition: mergedDefinition,
        deletedCount: deletedCount 
      };
    } catch (error) {
      console.error('合併重複單字失敗:', error);
      return { success: false, error: error.message };
    }
  }

  /**
  * 在記憶體中自動處理重複單字（不修改Google Sheet）
  */
  function autoHandleSkippedDuplicatesInMemory(allWords, duplicates) {
    try {
      console.log('在記憶體中自動處理重複單字，總數:', duplicates.length);
      
      const results = [];
      const wordsToRemove = new Set(); // 記錄要從記憶體中移除的單字ID
      const wordsToModify = new Map(); // 記錄要修改定義的單字ID和新定義
      
      for (let i = 0; i < duplicates.length; i++) {
        const duplicate = duplicates[i];
        console.log('處理重複單字:', duplicate.english, '是否相同定義:', duplicate.isSameDefinition);
        
        if (duplicate.isSameDefinition) {
          // 中文意義相同：保留第一個工作表的，移除其他（仍合併中繼資料避免遺失欄位）
          const keepWord = duplicate.words[0]; // 第一個工作表的
          const removeWords = duplicate.words.slice(1); // 其他工作表的
          
          console.log('相同定義，保留第一個工作表:', keepWord.sheetName);
          
          wordsToModify.set(keepWord.id, { chinese: null, group: duplicate.words });
          
          // 記錄要移除的單字ID
          removeWords.forEach(word => {
            wordsToRemove.add(word.id);
          });
          
          results.push({
            english: duplicate.english,
            action: 'keep_first',
            success: true,
            keptSheet: keepWord.sheetName,
            removedCount: removeWords.length
          });
        } else {
          // 中文意義不同：合併定義到第一個工作表的單字
          const targetWord = duplicate.words[0]; // 第一個工作表的作為目標
          const mergeWords = duplicate.words.slice(1); // 其他工作表的合併進來
          
          console.log('不同定義，合併到第一個工作表:', targetWord.sheetName);
          
          // 準備合併後的定義
          const allDefinitions = duplicate.words.map((w, index) => 
            `${index + 1}. ${w.chinese.trim()}`
          );
          const mergedDefinition = allDefinitions.join('\n');
          
          // 記錄要修改的單字
          wordsToModify.set(targetWord.id, { chinese: mergedDefinition, group: duplicate.words });
          
          // 記錄要移除的單字ID
          mergeWords.forEach(word => {
            wordsToRemove.add(word.id);
          });
          
          results.push({
            english: duplicate.english,
            action: 'merge_to_first',
            success: true,
            targetSheet: targetWord.sheetName,
            mergedDefinition: mergedDefinition,
            removedCount: mergeWords.length
          });
        }
      }
      
      // 處理單字陣列：移除重複項目並合併定義與中繼資料
      const processedWords = [];
      for (let i = 0; i < allWords.length; i++) {
        const word = allWords[i];
        
        if (wordsToRemove.has(word.id)) {
          // 跳過要移除的單字
          continue;
        }
        
        if (wordsToModify.has(word.id)) {
          // 合併中繼資料（不熟程度、圖片、標籤、要會拼），必要時更新定義
          const mod = wordsToModify.get(word.id);
          const merged = mergeDuplicateMetadata(mod.group);
          const modifiedWord = { ...word };
          modifiedWord.difficultyLevel = merged.difficultyLevel;
          modifiedWord.image = merged.image;
          modifiedWord.mustSpell = merged.mustSpell;
          modifiedWord.tags = merged.tags;
          if (mod.chinese) {
            modifiedWord.chinese = mod.chinese;
          }
          processedWords.push(modifiedWord);
        } else {
          // 保持原樣
          processedWords.push(word);
        }
      }
      
      const successCount = results.filter(r => r.success).length;
      const removedCount = wordsToRemove.size;
      
      console.log('記憶體處理完成，成功:', successCount, '總數:', results.length, '移除單字數:', removedCount);
      console.log('處理前單字數:', allWords.length, '處理後單字數:', processedWords.length);
      
      return {
        success: true,
        processedWords: processedWords,
        results: results,
        successCount: successCount,
        totalCount: results.length,
        originalCount: allWords.length,
        processedCount: processedWords.length,
        removedCount: removedCount
      };
    } catch (error) {
      console.error('記憶體自動處理重複單字失敗:', error);
      return {
        success: false,
        error: error.message,
        processedWords: allWords // 失敗時返回原始單字
      };
    }
  }


  // ===========================================
  // 高階整合功能
  // ===========================================

  /**
  * 載入單字時包含重複偵測
  */
  function getWordsFromSheetsWithDuplicateDetection(sheetId, sheetNames, autoHandle = false) {
    try {
      console.log('載入單字並偵測重複，Sheet ID:', sheetId, '工作表:', sheetNames, '自動處理:', autoHandle);
      
      // 先載入所有單字
      const allWords = getWordsFromSheets(sheetId, sheetNames);
      
      // 偵測重複
      const duplicates = detectDuplicateWords(allWords);
      
      if (autoHandle && duplicates.length > 0) {
        console.log('自動處理重複單字（僅記憶體處理），數量:', duplicates.length);
        
        // 在記憶體中處理重複單字，不修改實際的Google Sheet
        const autoResult = autoHandleSkippedDuplicatesInMemory(allWords, duplicates);
        
        if (autoResult.success) {
          console.log('記憶體自動處理成功，去重後單字數量:', autoResult.processedWords.length);
          
          return {
            words: autoResult.processedWords,
            duplicates: [],
            hasDuplicates: false,
            autoHandled: true,
            autoResults: autoResult
          };
        } else {
          console.error('記憶體自動處理失敗:', autoResult.error);
          // 如果自動處理失敗，仍然返回原始結果，讓用戶手動處理
          return {
            words: allWords,
            duplicates: duplicates,
            hasDuplicates: duplicates.length > 0,
            autoHandled: false,
            autoError: autoResult.error
          };
        }
      } else {
        return {
          words: allWords,
          duplicates: duplicates,
          hasDuplicates: duplicates.length > 0,
          autoHandled: false
        };
      }
    } catch (error) {
      console.error('載入單字並偵測重複時發生錯誤:', error);
      throw error;
    }
  }

  // ===========================================
  // KK 音標 REST API
  // ===========================================
  //
  // 前端透過 google.script.run 呼叫 queryKKPhonetic(word)，
  // 本函式再依序查：
  //   1. 本專案 Sheet 內建的「KK音標字庫」工作表（欄位：A=單字, B=KK音標, 可多列候選）
  //   2. 外部字典 REST API（moedict / 字典網），失敗時靜默降級
  // 回傳所有候選音標（candidates），由使用者選定後以 updateWordProperties(kkPhonetic)
  // 寫入單字檔的 I 欄。
  //
  // REST 端點（Google Web App JSONP / doGet）: doGet 支援 ?action=kk&word=apple
  // 回傳 ContentService JSON，可讓外部程式或測試腳本直接查詢 KK 音標。
  // ===========================================

  /** KK 音標字庫工作表名稱 */
  var KK_DICT_SHEET_NAME = 'KK音標字庫';
  /** 使用者指定字庫位置的 Script Properties key */
  var KK_DICT_SHEET_ID_KEY = 'KK_DICT_SHEET_ID';
  /**
  * KK 音標完整字庫不 hard-code 在程式碼：
  *   - 完整字庫（約 12.6 萬單字，由 open-dict-data/ipa-dict en_US 轉換）
  *     用 importKKPhonetics.gs 的 importKKPhoneticsFromGitHub() 匯入
  *     「KK音標字庫」工作表（本機先跑 node scripts/build-kk-dictionary.mjs 產生 data/kk-phonetics.json）。
  *   - 字庫缺的單字自動由外部字典 API 補查並寫回字庫。
  */

  /**
  * KK 音標字庫查找目標試算表 ID（依序）：
  *   1. setKKDictSpreadsheet() 記住的使用者指定字庫
  *   2. 單字檔試算表（wordsSheetId）
  * @returns {Array<string>} 候選試算表 ID 清單
  */
  function getKKDictSpreadsheetCandidates(wordsSheetId) {
    var ids = [];
    try {
      var saved = PropertiesService.getScriptProperties().getProperty(KK_DICT_SHEET_ID_KEY);
      if (saved) ids.push(saved);
    } catch (propError) { /* PropertiesService 無法使用時忽略 */ }
    if (wordsSheetId) ids.push(wordsSheetId);
    return ids;
  }

  /**
  * 在單一試算表的字庫工作表中查找單字（TextFinder，12 萬列仍毫秒級）。
  * 字庫格式：第 1 列為標題列（單字 / KK音標），第 2 列起為資料；
  * 同一單字可有多列（多種 KK 音標候選），比對不分大小寫。
  * @param {Sheet} dictSheet - 字庫工作表
  * @param {string} key - 小寫單字
  * @returns {Array<string>} 候選音標陣列（查無回空陣列）
  */
  function findKKDictRows_(dictSheet, key) {
    var lastRow = dictSheet.getLastRow();
    if (lastRow < 2) return [];
    var finder = dictSheet.getRange(2, 1, lastRow - 1, 1)
      .createTextFinder(key)
      .matchEntireCell(true)
      .matchCase(false);
    var matches = finder.findAll();
    var out = [];
    for (var i = 0; i < matches.length; i++) {
      var phon = dictSheet.getRange(matches[i].getRow(), 2).getValue();
      phon = phon ? phon.toString().trim() : '';
      if (phon && out.indexOf(phon) === -1) out.push(phon);
    }
    return out;
  }

  /**
  * 在單一試算表中查找 KK 音標。
  * @param {Spreadsheet} ss - 已開啟的試算表
  * @param {string} key - 小寫單字
  * @returns {Array<string>|null} 候選音標陣列；無字庫工作表回 null
  */
  function lookupKKPhoneticInSpreadsheet(ss, key) {
    try {
      if (!ss) return null;
      var dictSheet = ss.getSheetByName(KK_DICT_SHEET_NAME);
      if (!dictSheet) return null;
      return findKKDictRows_(dictSheet, key);
    } catch (error) {
      console.error('查找 KK 音標字庫失敗:', error);
      return null;
    }
  }

  /**
  * 依序在（1) 使用者指定字庫 2) 單字檔試算表 3) 腳本綁定試算表 查找單字音標。
  * @param {string} key - 小寫單字
  * @param {string} [wordsSheetId] - 單字檔試算表 ID
  * @returns {Array<string>} 候選音標陣列（全部都沒有字庫或查無回空陣列）
  */
  function lookupKKPhoneticAnywhere(key, wordsSheetId) {
    var candidateIds = getKKDictSpreadsheetCandidates(wordsSheetId);
    for (var i = 0; i < candidateIds.length; i++) {
      try {
        var found = lookupKKPhoneticInSpreadsheet(SpreadsheetApp.openById(candidateIds[i]), key);
        if (found && found.length > 0) return found;
      } catch (openError) {
        console.warn('開啟 KK 音標字庫候選試算表失敗:', candidateIds[i], openError);
      }
    }
    try {
      var bound = SpreadsheetApp.getActiveSpreadsheet();
      if (bound) {
        var boundFound = lookupKKPhoneticInSpreadsheet(bound, key);
        if (boundFound && boundFound.length > 0) return boundFound;
      }
    } catch (boundError) { /* 無綁定試算表（獨立部署）時忽略 */ }
    return [];
  }

  /**
  * 將查到的音標寫入字庫工作表（自動快取，之後同單字直接命中字庫、不再打外部 API）。
  * 寫入位置依序：使用者指定字庫 → 單字檔試算表 → 綁定試算表；
  * 字庫工作表不存在時自動建立（標題列：單字 / KK音標）。
  * @param {string} word - 英文單字
  * @param {Array<string>|string} phonetics - 候選音標（可多筆）
  * @param {string} [wordsSheetId] - 單字檔試算表 ID
  * @returns {boolean} 是否成功寫入（已存在也回 true）
  */
  function saveKKPhoneticToDictionary(word, phonetics, wordsSheetId) {
    try {
      var ss = null;
      var savedId = getKKDictSpreadsheetCandidates('')[0];
      if (savedId) {
        try { ss = SpreadsheetApp.openById(savedId); } catch (e) { ss = null; }
      }
      if (!ss && wordsSheetId) {
        try { ss = SpreadsheetApp.openById(wordsSheetId); } catch (e2) { ss = null; }
      }
      if (!ss) {
        try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e3) { ss = null; }
      }
      if (!ss) return false;

      var key = (word || '').toString().trim().toLowerCase();
      if (!key) return false;

      var dictSheet = ss.getSheetByName(KK_DICT_SHEET_NAME);
      if (!dictSheet) {
        dictSheet = ss.insertSheet(KK_DICT_SHEET_NAME);
        dictSheet.getRange(1, 1, 1, 2).setValues([['單字', 'KK音標']]).setFontWeight('bold');
        dictSheet.setFrozenRows(1);
      }

      var phons = Array.isArray(phonetics) ? phonetics : [phonetics];
      var existing = findKKDictRows_(dictSheet, key);
      var rows = [];
      for (var i = 0; i < phons.length; i++) {
        var phon = phons[i] ? phons[i].toString().trim() : '';
        if (!phon) continue;
        if (existing.indexOf(phon) !== -1) continue;
        rows.push([key, phon]);
      }
      if (rows.length === 0) return true; // 已存在，視為成功
      dictSheet.getRange(dictSheet.getLastRow() + 1, 1, rows.length, 2).setValues(rows);
      console.log('已將線上查詢結果存入 KK 音標字庫:', key, rows.length, '筆');
      return true;
    } catch (error) {
      console.error('寫入 KK 音標字庫失敗:', error);
      return false;
    }
  }  /**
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
  *   1. KK 音標字庫工作表（使用者指定 → 單字檔 → 綁定試算表）整串查找
  *   1.5 單字型態列 → 拆段逐段查找後組合（上限 KK_PHONETIC_MAX_COMBINE_UNITS 段）
  *   1.75 片語 → 拆成各單字逐字查找後以空白組合（同上限；超過即不組合）
  *   2. 外部字典 REST API（Free Dictionary → moedict）；
  *      查到後自動存入字庫工作表，之後同單字直接命中字庫、不再打外部 API
  * @param {string} word - 英文單字
  * @param {string} [wordsSheetId] - 單字檔試算表 ID（決定字庫工作表所在位置）
  * @returns {Object} { success, word, candidates: [string], source: 'dict'|'web'|'none', webSources?, dictCached?, error? }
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
      //      段數超過 KK_PHONETIC_MAX_COMBINE_UNITS 不組合（與前端顯示上限一致）
      var segments = splitWordFormList_(trimmed);
      if (segments && segments.length <= KK_PHONETIC_MAX_COMBINE_UNITS) {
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
              // 各段查到的結果存入字庫，之後直接命中
              saveKKPhoneticToDictionary(segKey, segDict, wordsSheetId);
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
              // 各單字查到的結果存入字庫，之後直接命中
              saveKKPhoneticToDictionary(pwKey, pwDict, wordsSheetId);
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
        // 查到後自動存入字庫（之後同單字直接命中字庫，不再打外部 API）
        var dictCached = saveKKPhoneticToDictionary(trimmed, web.candidates, wordsSheetId);
        return {
          success: true,
          word: trimmed,
          candidates: web.candidates.slice(),
          source: 'web',
          webSources: web.sources,
          dictCached: dictCached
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
  * 記住 KK 音標字庫所在的試算表 ID（寫入 Script Properties，跨執行有效）。
  * 在 Apps Script 編輯器執行：setKKDictSpreadsheet('你的試算表ID')
  * @param {string} sheetId - 試算表 ID 或完整網址
  * @returns {Object} { success, sheetId }
  */
  function setKKDictSpreadsheet(sheetId) {
    var clean = validateAndCleanSheetId(sheetId);
    PropertiesService.getScriptProperties().setProperty(KK_DICT_SHEET_ID_KEY, clean);
    console.log('已設定 KK 音標字庫試算表:', clean);
    return { success: true, sheetId: clean };
  }

  /**
  * 診斷 KK 音標查詢設定（字庫位置與列數、單字試查）。
  * 在 Apps Script 編輯器執行：debugKKPhonetics('apple')
  * 查不到音標時先用這個函式確認問題所在（例如字庫尚未匯入 12.6 萬單字）。
  * @param {string} [testWord] - 順便試查的單字
  * @returns {Object} 診斷資訊
  */
  function debugKKPhonetics(testWord) {
    var info = {
      dictSheetName: KK_DICT_SHEET_NAME,
      configuredSheetId: '',
      dictFoundIn: [],
      testWord: testWord || ''
    };
    try {
      info.configuredSheetId = PropertiesService.getScriptProperties().getProperty(KK_DICT_SHEET_ID_KEY) || '';
    } catch (propError) { /* 忽略 */ }
    var candidateIds = getKKDictSpreadsheetCandidates('');
    for (var i = 0; i < candidateIds.length; i++) {
      try {
        var ss = SpreadsheetApp.openById(candidateIds[i]);
        var dictSheet = ss.getSheetByName(KK_DICT_SHEET_NAME);
        if (dictSheet) {
          info.dictFoundIn.push({ spreadsheetId: candidateIds[i], rows: Math.max(dictSheet.getLastRow() - 1, 0) });
        }
      } catch (openError) { /* 忽略 */ }
    }
    try {
      var bound = SpreadsheetApp.getActiveSpreadsheet();
      if (bound) {
        var boundSheet = bound.getSheetByName(KK_DICT_SHEET_NAME);
        if (boundSheet) {
          info.dictFoundIn.push({ spreadsheetId: 'bound:' + bound.getId(), rows: Math.max(boundSheet.getLastRow() - 1, 0) });
        }
      }
    } catch (boundError) { /* 無綁定試算表 */ }
    if (info.testWord) {
      info.testResult = queryKKPhonetic(info.testWord);
    }
    return info;
  }

  /**
  * REST 端點：doGet 支援 ?action=kk&word=apple 直接以 HTTP 查詢 KK 音標。
  * 回傳 JSON：{ success, word, candidates, source }
  */
  function doGet(e) {
    try {
      var action = e && e.parameter ? e.parameter.action : null;
      if (action === 'kk') {
        var word = e.parameter.word || '';
        var result = queryKKPhonetic(word);
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
    } catch (kkError) {
      // REST 查詢失敗時回 JSON 錯誤（而不是 200 HTML），外部腳本才不會誤判
      console.error('KK 音標 REST 查詢失敗:', kkError);
      return ContentService.createTextOutput(JSON.stringify({ success: false, error: kkError.message }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    return HtmlService.createTemplateFromFile('index')
      .evaluate()
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }