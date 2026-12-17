/**
 * WordGo Data Sheet / 文法句型轉換 maintenance helpers.
 *
 * This file is intentionally separate from grammarFlashcards.gs because that
 * module is generated from data/grammar-transformation-cards.json and may be
 * rebuilt by scripts/build-grammar-transformation-seed.mjs.
 */

var GRAMMAR_SHEET_MAINTENANCE_SPREADSHEET_ID = '1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM';
var GRAMMAR_SHEET_MAINTENANCE_WORKSHEET_NAME = '文法句型轉換';

/**
 * 移除舊版完整句子填空題尾端的填寫指示。
 * 舊題的答案欄是完整英文句子，因此只保留題目與中文提示；
 * 例如「The juice ___ (很美味的). (填入正確動詞形式)」
 * 會轉成「The juice ___ (很美味的)」。
 * @param {string} prompt - B 欄題目
 * @returns {string} 清理後的題目
 */
function removeGrammarTransformationFillInstruction_(prompt) {
  if (typeof prompt !== 'string') return prompt;
  return prompt.replace(/\s*\.?\s*\(填入正確(?:的 BE 或助動詞|動詞形式)\)\s*$/, '');
}

/**
 * 清理第 202 列以後的舊版完整句子填空題。
 * 只寫入有內容且需要清理的 B 欄儲存格；第 2–201 列完全不讀取、不修改。
 * @returns {Object} { success, startRow, scannedRows, updatedRows, error? }
 */
function cleanGrammarTransformationLegacyFillInstructions_() {
  try {
    var spreadsheet = SpreadsheetApp.openById(GRAMMAR_SHEET_MAINTENANCE_SPREADSHEET_ID);
    var sheet = spreadsheet.getSheetByName(GRAMMAR_SHEET_MAINTENANCE_WORKSHEET_NAME);
    if (!sheet) {
      return { success: false, error: '找不到工作表：' + GRAMMAR_SHEET_MAINTENANCE_WORKSHEET_NAME };
    }

    var startRow = 202;
    var lastRow = sheet.getLastRow();
    var rangeRows = Math.max(0, lastRow - startRow + 1);
    if (rangeRows === 0) {
      return {
        success: true,
        startRow: startRow,
        scannedRows: 0,
        updatedRows: 0
      };
    }

    var prompts = sheet.getRange(startRow, 2, rangeRows, 1).getValues();
    var scannedRows = 0;
    var updates = [];
    prompts.forEach(function(row, index) {
      var original = String(row[0] || '');
      if (original.trim() === '') return;
      scannedRows++;
      var cleaned = removeGrammarTransformationFillInstruction_(original);
      if (cleaned !== original) {
        updates.push({ row: startRow + index, value: cleaned });
      }
    });

    // 僅逐格寫入 B 欄需要清理的題目；空白格式化列與其他欄位完全不動。
    updates.forEach(function(update) {
      sheet.getRange(update.row, 2).setValue(update.value);
    });

    return {
      success: true,
      startRow: startRow,
      scannedRows: scannedRows,
      updatedRows: updates.length
    };
  } catch (error) {
    console.error('cleanGrammarTransformationLegacyFillInstructions_ failed:', error);
    return { success: false, error: error.message };
  }
}
