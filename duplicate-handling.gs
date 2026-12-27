/**
 * @module duplicate-handling
 * @description 重複單字處理（後端）：偵測、自動合併、保留一筆／手動合併、刪列保護，
 *   以及載入時一次完成的 getWordsFromSheetsWithDuplicateDetection 入口。
 * @provides detectDuplicateWords, mergeDuplicateMetadata, writeMergedMetadataToRow,
 *   deleteDuplicateRows, handleDuplicateWordKeepOne, handleDuplicateWordMerge,
 *   autoHandleSkippedDuplicatesInMemory, getWordsFromSheetsWithDuplicateDetection
 */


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
    var merged = { difficultyLevel: undefined, image: '', imageFormula: '', mustSpell: 0, tags: [] };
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
      // 與前端 mergeDuplicateWordMetadata 同步：合併時保留 F 欄圖片公式，避免自動合併後圖片失效
      if (!merged.imageFormula && w.imageFormula) {
        merged.imageFormula = w.imageFormula.toString().trim();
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
          // 前綴同前端：標籤名為 'constructor' 等時，seenTags[tag] 會撞上原型 truthy 值而被靜默丟棄
          if (tag && !seenTags['t:' + tag]) {
            seenTags['t:' + tag] = true;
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
