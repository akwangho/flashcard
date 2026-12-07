# 聽力測驗任務接續紀錄

最後更新：2026-12-07 13:16（Asia/Taipei；完成項目時請同步更新）

## 目前狀態

- [x] A. 真人音檔聽力閃卡、文法／聽力混合配額、喇叭重播、烏龜 0.5x、`P` 鍵與中段揭示已實作；本輪完整 Jest 為 32 suites／1202 tests 全通過。
- [x] 100 題 canonical 資料已由本機 `sentences.js` 重建且無 diff，音檔 URL 對應 `001.webm`–`100.webm`；100 個公開 WebM HEAD 檢查皆為 HTTP 200、WebM type 且非空。
- [x] B. MiniMax H3 圖片：1–100 的 WebP/PNG/manifest 已完成，原生成器 PID `19229` 已自然結束。最終 audit：100 個唯一 prompt ID／seed、20 種風格且每種 5 張、1024×1024、來源 monkey hash 正確；本機 OCR 100 張全為 CLEAR。001 manifest 是早期格式，無 `visualScene` 欄位且 scene 措辭與 canonical 同義但不同；保留原始 prompt，其餘 99 張 scene 均與 canonical 相符。
- [x] 圖片已發布到 `akwangho.github.io/images`，網站 repo commit `7ef0cf20c3c338357e2cddf091c6c811204829f9` 已 push 到 `origin/main`。100 個公開 WebP URL 在 GitHub Pages 更新後全部 HTTP 200、WebP type、非空，Content-Length 總和 21,752,872 bytes，與本地 100 張總和一致；發布前 hash 比對也全相同。全程未再呼叫 `read_image`，未宣稱本輪完成模型視覺審查。詳細公開 URL 結果存於 `artifacts/listening-h3/review/public-images.json`。
- [x] C／遠端工作表：因專案未連結標準 GCP，`clasp run` 無法使用；已改用一次性權杖保護的 Apps Script 暫時 Web App 維護入口完成 seed。實際 status：`success:true`、`spreadsheetName:"WordGo Data Sheet"`、`sheetName:"聽力1"`、`rowCount:100`、`a1Count:100`、`audioUrlCount:100`、`imageUrlCount:100`。暫時入口部署於 @101，維護函式與權杖已從本機及 Apps Script 移除，乾淨版本已部署於 @102；舊維護 URL 現在只回一般 HTML，不再回維護 JSON。
- [x] 最終 commit／push／deploy：2026-12-07 13:07 最終完整 Jest 為 32 suites／1202 tests 全通過（4.823s），`npm run build:listening-cards` 重建後無 canonical diff，`git diff 718461a..HEAD --check` 無錯誤。`npm run deploy` 已於 13:14 push 36 個 Apps Script 檔案並把固定 Web App deployment `AKfycbwfGN_9juJJsmdcbWXTI44S8DPcPe_zJllQyG_29-RQ6dP5t176EsTBTpVTMsIyQ-bb` 更新為 @103；部署後外層 function list 有聽力工作表函式、未見暫時維護函式。網站圖片 commit `7ef0cf2` 已推送；本檔即 flashcard repo 的最終進度 commit。

## 422 迴避方式（重要）

`artifacts/listening-h3/review/contact-021-023.jpg` 曾讓 `read_image` 回傳 HTTP 422 `input rejected by content safety screening`；後續個別 `listening-009.webp`–`listening-012.webp` 及 `listening-015.webp` 也造成相同 422。**使用者後續已要求完全不要再用 `read_image`：所有聯絡表與個別圖片都不得送入模型影像工具。** 僅作本機檔案、尺寸、manifest 與 OCR 檢查；若要視覺審查則由使用者在本機直接開啟，不可宣稱模型已看過。以下為先前已完成的有限人工／模型審查紀錄，不代表其他圖片已視覺通過：

- `artifacts/listening-h3/listening-021.webp`：已逐張檢查，猴子娃娃為主角、未見文字。
- `artifacts/listening-h3/listening-022.webp`：已逐張檢查，猴子娃娃為主角、未見文字。
- `artifacts/listening-h3/listening-023.webp`：已逐張檢查，猴子娃娃為主角、未見文字。

上述三張個別 WebP 是舊紀錄；自使用者最新指示起，不再對任何 ID 使用模型影像工具。自動 manifest／尺寸／OCR 驗證可處理整批，但 OCR CLEAR 不等同視覺品質保證。

## 中斷後的安全接續步骤

1. `git status --short --branch`，並閱讀本檔最新狀態。
2. 本任務圖片生成器與等待 job 均已結束；若日後重新生成，先以 `pgrep -fl 'generate-listening-images|ComfyUI'` 檢查，生成器仍活著時不要再送相同 ID。
3. 查 `http://127.0.0.1:8188/queue`，確認執行中／等待中的 `listening-NNN`，避免重複提交。
4. 用 `ls artifacts/listening-h3/listening-*.webp | wc -l` 盤點；只有生成器已停止且圖片不足 100 時，才執行 `node scripts/generate-listening-images.mjs --ids 2-100 --size 1024`。腳本會跳過已有 WebP＋manifest 的項目。
5. 100 張完成後執行 `/Users/paul/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 scripts/build-listening-contact-sheets.py --require-complete`，以本機 `check-image-text` 對 100 張 WebP 跑 OCR，再執行 `node scripts/publish-listening-images.mjs --dry-run`。系統 `python3` 無 Pillow，曾出現 `ModuleNotFoundError: No module named 'PIL'`，因此此處必須用 bundled Python。聯絡表僅供使用者人工本機預覽，**不得呼叫 `read_image`**。
6. 發布：`node scripts/publish-listening-images.mjs`，然後在 `/Users/paul/my_github/akwangho.github.io` 檢查 diff、commit、push，並確認 100 個公開圖片 URL。
7. 遠端「聽力1」已 seed 並驗證，暫時維護入口亦已移除；後續 session 不需再 seed，除非 canonical 資料又有變更。若確需重跑且 `clasp run` 仍因無標準 GCP 而不可用，沿用一次性權杖保護的暫時 Apps Script 入口，用完務必移除並重新部署。
8. 執行完整 `npm test -- --runInBand`，更新版本／build time（若程式另有變更）、對應 OpenSpec，再 commit、push、`npm run deploy`。

## 驗證原則

- 不可把「manifest 存在」或「OCR CLEAR」當成視覺品質通過；生成 prompt 已要求猴子娃娃主角、無文字與多樣風格，但本輪不使用模型看圖，因此只能明確報告自動檢查結果，不能宣稱逐張視覺驗證。
- 不可覆蓋網站 repo 中不同的既有圖片；publisher 會拒絕 hash 不同的覆寫。
- 部署後需確認固定 Web App deployment 與遠端「聽力1」資料，而不只是本機測試通過。
