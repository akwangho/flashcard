---
name: wordgo-listening-authoring
description: Creates complete WordGo real-audio listening worksheets from only a YouTube/video/audio URL and a target worksheet name. Uses anchored MMS_FA CTC and independent ASR to build clear Opus clips, generates text-free local Comfy Desktop illustrations with lossy 4:3 WebP compression (default 1280×960 and strictly under 600,000 bytes), publishes media to GitHub Pages, then backs up and appends to WordGo Data Sheet through a self-removing temporary Apps Script bridge. Use when the user asks to turn a video or audio link into 聽力教材, listening flashcards, audio clips with illustrations, or a new WordGo listening worksheet.
---

# WordGo 影片／音檔 → 聽力工作表

使用者只需提供 **媒體 URL** 與 **目標 worksheet name**。Agent 自動完成 slug、繁中翻譯、圖像場景、音檔、圖片、公開 URL、Sheet 寫入與清理，不要求使用者再提供逐句資料。

目標 worksheet 必須以「聽力」開頭，因 App 只把這類工作表的 I 欄視為真人音檔 URL。若不是，先說明此限制，不要靜默改名。

## 不可妥協的規則

1. 句子必須是來源實際語音；Whisper／字幕時間只供搜尋，不能直接當最終切點。
2. 完整獨立句；不湊數、不改寫英文、不用 TTS 代替真人聲音。
3. 必須經前後句錨點 MMS_FA CTC、鄰句保護與每句獨立 ASR。預設 100 句，不足就回報缺口。
4. 預設圖片 **1280×960（4:3）**、lossy WebP、**嚴格小於 600,000 bytes**；可調 `--max-bytes 800000` 或 `1000000`，不得超過 1 MB。
5. 圖像 prompt 必須明確禁止文字；**不要呼叫 `read_image`**。只用本機檔案／OCR／manifest 驗證，不能把 OCR 說成人工視覺審查。
6. 預設不得覆蓋不同內容的既有網站檔案；只有使用者明確要求修訂同一 slug 的媒體時，才可在 `publish_media.py` 加 `--allow-overwrite`，且必須重新完成全量媒體與公開 URL 驗證。所有公開音檔與圖片 URL 成功後才能寫 Sheet。
7. Sheet 先備份，臨時 Apps Script 入口必須有隨機權杖，完成後還原 `code.gs`、刪除臨時 `.gs`、重新部署並確認入口消失。
8. 保存 progress／manifest 在 `artifacts/listening-authoring/<slug>/`，中斷後從已有檔案接續，不重複提交相同 Comfy prompt。
9. 播放介面不得退回單一 0.5 倍速 toggle：喇叭固定以 `1.0` 播放，`P` 鍵沿用上次選擇的播放速度；大、中、小烏龜分別以 `0.5`、`0.675`、`0.85` 立即重播（烏龜越大速度越慢），由左至右排列為喇叭、小烏龜、中烏龜、大烏龜，重複點同一烏龜不得恢復正常速度。速度由播放器即時設定，不另存慢速音檔。
10. `聽力*` 工作表的實際交付音檔必須從原始 WAV 以 **`+18 dB`（`7.943282×`）** 單次編碼（預設 filter 另以 `limit=0.5` 預留 lossy 解碼 headroom），WebM／M4A 都適用；不得拿已壓縮音檔二次壓縮，也不得在播放端再套用第二次增益。KK 錄音與 TTS 則維持 macOS 兩次音量鍵的 `+0.125`（2/16）：KK 在 Web Audio 可用時以 `1.125` gain 播放且 media volume 為 `1`，重播不得重複叠加；TTS 在原音量上加 `0.125` 並以瀏覽器上限 `1` 為限。防止休眠的靜音音訊不放大。既有 `聽力1` 與新建教材都須重建；`validate_volume.py` 必須將交付音檔與原 WAV 經同一 +18 dB／limiter 後的未壓縮參考 PCM 比較，並記錄實際有效增幅，不可只檢查 manifest 數字或強求限幅後仍等於 7.943282×。

## 環境

在 flashcard repo 根目錄執行。下列既有隔離環境可直接使用；不存在時才在 `artifacts/listening-authoring/` 建 venv，不修改系統 Python：

```bash
export SKILL=.cursor/skills/wordgo-listening-authoring
export MEDIA_PY=/Users/paul/my_github/akwangho.github.io/scripts/.cache/media-venv/bin/python
export ALIGN_PY=/Users/paul/my_github/akwangho.github.io/scripts/.cache/align-venv/bin/python
export PIL_PY=/Users/paul/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3
export SITE=/Users/paul/my_github/akwangho.github.io
```

- `MEDIA_PY`：`yt-dlp`、`faster-whisper`、NumPy。
- `ALIGN_PY`：`torch`、`torchaudio`、NumPy。
- `PIL_PY`：Pillow；Comfy 圖片壓縮使用此 Python。
- 需要 `ffmpeg`、`ffprobe`、Node.js、本機 Comfy Desktop `http://127.0.0.1:8188`。
- 預設 MiniMax H3 edit workflow：`/Users/paul/ComfyUI-Shared/MiniMax-H3-Image-M5-Pro-Edit-no-PE-api.json`；預設角色參考：`~/Documents/monkey.png`，可用 `--template`／`--reference` 覆寫。

## 自動流程

以下 `URL` 與 `SHEET` 是僅有的使用者輸入。Agent 根據影片標題或 ID 自取小寫 ASCII `SLUG`，不另外詢問使用者。

```bash
export URL='https://www.youtube.com/watch?v=VIDEO_ID'
export SHEET='聽力2'
export SLUG='clear-speaking-video-id'
export WORK="artifacts/listening-authoring/$SLUG"
mkdir -p "$WORK"
```

### 1. 下載、轉錄、CTC 對齊

```bash
"$MEDIA_PY" "$SKILL/scripts/prepare_source.py" \
  --url "$URL" --out-dir "$WORK"
export WAV="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["wav"])' "$WORK/source.json")"
"$MEDIA_PY" "$SKILL/scripts/transcribe_candidates.py" \
  --wav "$WAV" --out-dir "$WORK"
"$ALIGN_PY" "$SKILL/scripts/align_candidates.py" \
  --wav "$WAV" \
  --candidates "$WORK/candidates.json" \
  --rows "$WORK/sentences-split.tsv" \
  --out "$WORK/alignment" --reuse-emission
"$PIL_PY" "$SKILL/scripts/select_sentences.py" \
  --alignment "$WORK/alignment/alignment-report.json" \
  --out "$WORK/selection.draft.json" --count 100
```

門檻與欄位見 [reference.md](reference.md)。低分、碎片、鄰句夾入與不安全邊界必須剔除。

### 2. Agent 自動補齊語意內容

編輯 `selection.draft.json` 的 `selection`：

- `zh`：忠實自然的繁體中文，不更動 `text`。
- `visualScene`：具體、安全、適合該句的視覺場景；預設參考角色是主角，圖中完全無文字。
- `style`：可留空，生成器自動輪換 20 種風格；也可逐句指定。
- 不更動 `sourceIndex`、`source`、`clip`、`quality` 或文字來迎合圖片。

完成後產生正式 selection：

```bash
"$PIL_PY" "$SKILL/scripts/select_sentences.py" \
  --alignment "$WORK/alignment/alignment-report.json" \
  --content-from "$WORK/selection.draft.json" --require-content \
  --out "$WORK/selection.json" --count 100
```

### 3. 重建並獨立驗收全部音檔

```bash
"$PIL_PY" "$SKILL/scripts/build_clips.py" \
  --wav "$WAV" \
  --selection "$WORK/selection.json" --out-dir "$WORK/media" \
  --title "$SLUG" --source-url "$URL" --volume-gain 7.943282
"$MEDIA_PY" "$SKILL/scripts/validate_clips.py" \
  --manifest "$WORK/media/sentences.json" --expected 100 \
  --asr --require-m4a --require-volume-gain 7.943282 \
  --report "$WORK/clip-validation.json"
"$MEDIA_PY" "$SKILL/scripts/validate_volume.py" \
  --wav "$WAV" --manifest "$WORK/media/sentences.json" \
  --expected-gain 7.943282 --report "$WORK/volume-validation.json"
```

每個 WebM 必須是 32k Opus、M4A 必須是 128k AAC（避免低音量短句在較低 bitrate 產生過大 RMS 偏差）；每句 `volumeGain=7.943282`，並通過 limiter-aware 實際解碼檢查（交付檔 vs 同 filter 未壓縮參考 PCM 的 codec ratio 與 1.0 的絕對誤差 ≤ 0.08，峰值 ≤ 1.001，另記錄相對原 WAV 的有效增幅）；獨立 ASR similarity ≥ 0.90 且額外詞 ≤ 1。至少抽查最短、最長、最小間隔與專有名詞句；若環境無法人工聽音，明確記錄此限制，不可宣稱人工抽聽通過。

### 4. 本機 Comfy 產生 4:3 圖片並壓縮

先確認沒有相同教材生成器仍在執行，不要重複送相同 ID。

```bash
node "$SKILL/scripts/generate_images.mjs" \
  --manifest "$WORK/media/sentences.json" --out-dir "$WORK/images" \
  --width 1280 --height 960 --max-bytes 600000 --python "$PIL_PY"
"$PIL_PY" "$SKILL/scripts/validate_images.py" \
  --manifest "$WORK/media/sentences.json" --images-dir "$WORK/images" \
  --width 1280 --height 960 --max-bytes 600000 \
  --report "$WORK/image-validation.json"
```

- 壓縮器自動選擇符合 byte budget 的最高 WebP quality；必要時才等比縮小，最低 640px 寬。
- 若要重做個別 ID：`--ids 5 --force --seed-offset 1`；不要無條件整批重送。
- 可用專案現有 `scripts/check-image-text.swift` 做本機 OCR；有 `REVIEW` 就重做，不送模型看圖。
- 公開圖片使用實際壓縮後的 WebP，不使用原始 PNG。

### 5. 發布媒體與寫入 Sheet

```bash
"$PIL_PY" "$SKILL/scripts/publish_media.py" \
  --manifest "$WORK/media/sentences.json" --images-dir "$WORK/images" \
  --worksheet "$SHEET" --slug "$SLUG" --site-repo "$SITE" --push
"$PIL_PY" "$SKILL/scripts/sheet_bridge.py" \
  --payload "$WORK/media/sheet-payload.json"
```

Publisher 只提交 `assets/$SLUG` 與 `images/$SLUG`，不碰網站 repo 的其他變更；公開音檔固定發布到 `assets/$SLUG/audio/`，公開圖片固定發布到 `images/$SLUG/`。`sheet_bridge.py` 會自動備份、附加、逐列驗證、移除臨時入口並重新部署乾淨版本；正式 deployment 不改 ID，但版本號會增加。目標 worksheet 不存在時會新增；已存在時不得清除舊資料，必須把本次資料寫到最後一列之後，A1 設為附加後的總句數。同英文句子的 D/G 仍沿用備份中的舊值。完成後：

- `sheet-result.json.success=true`、`appendVerified=true`、`appendedRowCount=100`。
- `rowCount=a1Count=previousRowCount+100`，本次附加的英文、音檔／圖片 URL count 各 100；`total*Count` 回報整張 worksheet 的總數。
- 備份的 `previousHash` 必須與寫入後原有列的 hash 相同，且 `temporaryBridgeRemoved=true`，repo 無 `wordgoMediaMaintenance.gs` 或暫時 `doGet` 分支。
- 保留 `sheet-backup.json`、媒體與 ASR／圖片驗證報告。
- 回報實際檢查結果與任何人工抽聽／視覺審查限制，不虛構通過。

## 工具

- [prepare_source.py](scripts/prepare_source.py)：URL → mono 16 kHz PCM WAV。
- [transcribe_candidates.py](scripts/transcribe_candidates.py)：large-v3 → 搜尋候選與錨點 rows。
- [align_candidates.py](scripts/align_candidates.py)：錨點 CTC 與安全邊界。
- [select_sentences.py](scripts/select_sentences.py)：品質篩選、translation/scene draft 與正式 selection。
- [build_clips.py](scripts/build_clips.py)：原 WAV → Opus/WebM＋AAC/M4A。
- [validate_clips.py](scripts/validate_clips.py)：全量媒體、增益 metadata 與獨立 ASR。
- [validate_volume.py](scripts/validate_volume.py)：交付音檔 vs 原 WAV 的實際解碼 RMS 增益驗證。
- [generate_images.mjs](scripts/generate_images.mjs)：Comfy MiniMax H3 4:3 產圖。
- [compress_image.py](scripts/compress_image.py)：lossy WebP 嚴格 byte budget。
- [validate_images.py](scripts/validate_images.py)：尺寸、大小、格式、manifest 驗證。
- [publish_media.py](scripts/publish_media.py)：GitHub Pages 與 Sheet payload。
- [sheet_bridge.py](scripts/sheet_bridge.py)：一次性權杖 Sheet 附加、舊列 hash 驗證與自動清理。
- [sheet.md](sheet.md)：A–I schema、安全與故障處理。
- [examples.md](examples.md)：完整輸入／輸出範例。

## 離線自我測試

```bash
PYTHONDONTWRITEBYTECODE=1 "$PIL_PY" "$SKILL/scripts/test_media_tools.py"
```

測試使用合成 WAV、測試圖與暫存網站目錄，實際驗證 URL 下載、音檔裁切、codec、4:3 壓縮、publisher 與 Sheet bridge dry-run；不接觸正式 Sheet，也不呼叫模型影像工具。
