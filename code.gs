/**
 * @module code
 * @description 後端進入點：版本宣告（SERVER_VERSION／SERVER_BUILD_TIME）、部署時間記錄、
 *   HTML Service include() 與 doGet()。資料存取拆分於 sheet-utils.gs（欄位常數與工具）、
 *   sheet-data.gs（讀寫與匯出）、duplicate-handling.gs（重複單字）、
 *   kk-phonetic-service.gs（KK 音標查詢）；文法／聽力種子於 grammarFlashcards.gs 與
 *   listeningFlashcards.gs；內建 KK 字庫於 kkPhoneticDictionary.gs。
 * @provides SERVER_VERSION, SERVER_BUILD_TIME, DEPLOY_TIME_PROP_PREFIX, getServerVersion,
 *   getAppDeployInfo, recordDeployTime, include, doGet
 */

  // ===========================================
  // HTML 服務和基本設定
  // ===========================================

  /**
   * 已部署版本號（單一版本來源）。
   * 每次發版必須與 script-constants.html 的 APP_CONSTANTS.APP_VERSION 保持一致，
   * test/app-update.test.js 會驗證兩者相同，避免前端與後端版本漂移。
   * 前端「自動檢查新版本」流程會呼叫 getAppDeployInfo() 比對，
   * 不一致時以本值（後端＝已部署版本）為準重新載入頁面。
   */
  var SERVER_VERSION = '1.80.0';

  /**
   * 已部署程式的建置時間（格式 YYYY-MM-DD HH:mm）。
   * 必須與 script-constants.html 的 APP_CONSTANTS.APP_BUILD_TIME 相同；
   * 與「部署時間」不同：這個是「寫程式時的時間」，會忘記更新，
   * 部署時間則由 recordDeployTime() 自動記錄，不會漏掉。
   */
  var SERVER_BUILD_TIME = '2026-12-26 21:54';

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

