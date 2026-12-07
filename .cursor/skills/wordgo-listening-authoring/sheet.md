# WordGo Data Sheet 寫入參考

## 固定目標與 listening schema

- Spreadsheet：`WordGo Data Sheet`
- ID：`1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM`
- worksheet 名稱必須以「聽力」開頭；App 以名稱載入，不依賴 gid。

`sheet-payload.json` 的每一列都是 A–I：

| 欄 | 內容 |
|---|---|
| A | 新列為 `0`；A1 寫附加後整張 worksheet 的有效句子總數 |
| B | 來源實際英文句子 |
| C | 繁體中文翻譯 |
| D | 新句 `10`；同英文句子的舊值保留 |
| E | 已驗證的公開 WebP URL |
| F | 空白，不寫 CellImage |
| G | 新句空白；同英文句子的舊複習日期保留 |
| H | `聽力測驗,<slug>` |
| I | 已驗證的公開 Opus/WebM URL；不是 KK 音標 |

第一列為：`count, 單字, 翻譯, 不熟程度, 圖片URL, 圖片, 最後複習日期, 標籤, 音檔URL`。

## 安全順序

1. 必須先完成每句 ASR、圖片 byte budget、公開媒體 URL 驗證。
2. `sheet_bridge.py --dry-run` 可在不修改遠端的情況下檢查 payload 與 `doGet` injection。
3. 正式執行時在 `code.gs` 暫加 `wordgo-media-maintenance` action，並新增 `wordgoMediaMaintenance.gs`。
4. 臨時檔含隨機 32-byte URL-safe token；不得把 token 寫入 git 或進度文件。
5. 部署後先呼叫 `backup`，把舊 A–I 存到 `sheet-backup.json`，並保存 `previousRowCount` 與舊資料列的 `previousHash`。CellImage object 在備份時轉空白，避免 `setValues()` 失敗。
6. `write` 在目標 worksheet 不存在時新增；已存在時保留全部舊列，從 `previousRowCount + 2` 開始附加本次列，不得 `clearContents()`。A1 設為 `previousRowCount + 本次列數`；同英文句子的 D/G 保留。若備份後舊列或列數改變，必須拒絕寫入。寫入後執行獨立 `verify`，核對舊列 hash 與最後附加的每一列。
7. 無論主要步驟成功或失敗，都還原本來的 `code.gs`、刪除臨時 `.gs`、push 並 redeploy 固定 deployment。
8. 清理後再次呼叫舊維護 URL；只能得到一般 Web App HTML，不得再回維護 JSON。

若 process 被強制停止：先檢查 repo 根目錄是否有 `wordgoMediaMaintenance.gs`、 `code.gs` 是否有 `wordgoMediaMaintenance_`。若有，以教材目錄的 `code.gs.before-media-bridge` 還原執行前版本、刪除暫時 `.gs`，再 push／redeploy 並重查舊維護 URL。不要用 `git checkout` 覆蓋其他同時進行的未提交修改。完成清理前不得宣稱任務成功。

## 驗收

- `success=true`、`appendVerified=true`。
- `appendedRowCount`、本次附加 B 欄非空白數、`imageUrlCount`、`audioUrlCount` 都等於 payload rows。
- `rowCount=A1=previousRowCount+appendedRowCount`；`totalEnglishCount`、`totalImageUrlCount`、`totalAudioUrlCount` 回報整張 worksheet 總數。
- 寫入後原有列必須與備份 `previousHash` 相同；逐列比對本次附加範圍的 B/C/E/I，D/G 只要求保留同句子的既有值。
- 無 `*_repair`、`zz_*` 暫存工作表。
- 本地沒有 `wordgoMediaMaintenance.gs`，`code.gs` 沒有 `wordgoMediaMaintenance_`。
- 不刪除正式固定 deployment；版本號增加是正常現象。

## 常見故障

| 問題 | 處理 |
|---|---|
| `clasp run` NOT_FOUND | 預期情況；使用臨時 Web App bridge，不改用 API executable |
| Sheets API 403 | 不使用本機 OAuth 直接寫 Sheets；沿用 Apps Script 權限 |
| `服務錯誤：試算表` | 確認 rows 只有 string/number/blank，沒有 CellImage object |
| URL 寫入後 404 | 不應發生；publisher 必須先驗證。停止後續寫入並修復 Pages |
| 主要流程失敗且 cleanup 也失敗 | 工具會同時報告兩個錯誤；優先移除臨時入口，再處理資料問題 |
| 非「聽力」開頭 | 工具拒絕寫入，避免 App 把 I 欄當 KK 音標 |

更多一般 WordGo Sheet 踩雷記錄可參考專案既有 `wordgo-google-sheet` skill；本流程以本文與自動化腳本為準。
