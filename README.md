# 英文單字閃卡 (English Vocabulary Flashcard)

Google Apps Script 網頁應用程式：以 Google Sheets 作為字庫來源的英中單字閃卡。功能包含自動輪播閃卡、EN/JA/ZH TTS、SRS 間隔重複、測驗模式、聽力練習、真人音檔聽力複習、篩選器、單字匯出，以及 200 張混合成績的文法句型轉換工作表。

## Quick Start

```sh
npm run setup        # 首次設定：安裝 clasp、登入 Google、連結 Script ID
npm run deploy       # push 程式碼 + 重新部署固定版本 + 開啟網頁
npm test             # 執行全部 Jest 測試
npm run docs:map     # 重新產生 docs/module-map.md（模組地圖）
```

所有程式碼都推送到 Google 伺服器（clasp），沒有本機 server。部署設定細節見 `AGENTS.md` 與 `deploy.sh`。

## 這個 repo 怎麼讀

| 想知道… | 看哪裡 |
|---------|--------|
| 給 AI／agent 的完整工作指引（架構、慣例、版本規則） | [`AGENTS.md`](AGENTS.md) |
| 每個模組的用途與函式盤點（自動產生） | [`docs/module-map.md`](docs/module-map.md) |
| 目前已部署行為的規格（spec） | `openspec/specs/<capability>/spec.md`，索引在 `openspec/AGENTS.md` |
| 專案架構、檔案清單、預設值表 | `openspec/project.md` |
| 資料工作表（Sheet 欄位語意） | `.cursor/skills/wordgo-google-sheet/SKILL.md` |

### 改程式碼之前

1. **模組地圖先看** `docs/module-map.md` — 每個 `script-*.html` / `.gs` 的職責與提供函式。
2. 新增／改名模組或方法後：
   - 更新 `index.html` include（測試的載入清單自動跟隨 `index.html`）；
   - 更新 `AGENTS.md` 模組數、`openspec/project.md` 檔案清單（`test/docs-sync.test.js` 會驗證）;
   - 執行 `npm run docs:map` 重新產生模組地圖（`test/module-map.test.js` 會驗證）。
3. 發版時更新版本：`script-constants.html` 的 `APP_VERSION` / `APP_BUILD_TIME`，與 `code.gs` 的 `SERVER_VERSION` / `SERVER_BUILD_TIME` 保持一致（`test/app-update.test.js` 會擋漂移）。

## Generated files — 不要手改

| 檔案 | 由什麼產生 |
|------|-----------|
| `grammarFlashcards.gs` | `npm run build:grammar-cards` → `scripts/build-grammar-transformation-seed.mjs` |
| `listeningFlashcards.gs` | `npm run build:listening-cards` → `scripts/build-listening-review-seed.mjs` |
| `kkPhoneticDictionary.gs` | `npm run build:kk-dictionary-source` → `scripts/build-kk-dictionary-source.mjs` |
| `grammarSemanticCorrections.gs` | `npm run build:grammar-semantic-corrections` |
| `docs/module-map.md` | `npm run docs:map` |

## Tests

Jest + jsdom；`test/setup.js` 依 `index.html` 的 include 順序載入所有前端模組（單一來源，不用另外維護清單），並 mock `google.script.run`、`speechSynthesis`。`test/docs-sync.test.js` 把文件斷言變成可執行檢查；`test/backend-syntax.test.js` 解析每個根目錄 `.gs`；`test/test-harness.test.js` 與 `test/module-boundaries.test.js` 鎖住測試環境與模組邊界合約。

```sh
npm test                    # 全部
npx jest test/voice.test.js # 單一檔案
```
