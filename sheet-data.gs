/**
 * @module sheet-data
 * @description 工作表資料存取：工作表清單與字數、逐表／多表讀取單字、不熟程度與
 *   單字屬性寫回、複習日期批次更新、匯出到新工作表（批次 + 覆寫保護）。
 * @provides getSheetNamesOnly, getSheetWordCount, getWordsFromAllListeningReviewSheets_,
 *   getWordsFromSingleSheet, getWordsFromSheets, updateWordDifficulty, updateWordProperties,
 *   markWordAsDifficult, exportWordsToSheet, batchUpdateReviewDates
 */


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
