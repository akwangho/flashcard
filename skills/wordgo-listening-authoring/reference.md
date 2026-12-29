# 技術參考：清晰句子與 Opus 素材

## 1. 三種時間不可混用

| 欄位 | 意義 | 用途 |
|---|---|---|
| candidate `start/end` | 字幕或 Whisper 估計的搜尋範圍 | 找局部 emission，不用於最終裁切 |
| `source.start/end` | CTC 對齊後第一字到最後字 | 原片跳轉、SRT、教學顯示 |
| `clip.start/end` | source 加上安全邊界、再經相鄰句保護 | ffmpeg 實際裁切 |

`source` 與 `clip` 必須同時保存。只存一組時間會讓後續維護者誤把留白當成發音，或再次用錯時間重建。

## 2. Selection manifest schema

```json
{
  "id": 4,
  "group": 1,
  "sourceIndex": 8,
  "text": "What are vegetables?",
  "zh": "什麼是蔬菜？",
  "focus": "vegetables",
  "level": 1,
  "source": {"start": 56.29, "end": 57.45},
  "clip": {"start": 56.235, "end": 57.525},
  "duration": 1.29,
  "quality": {
    "ctc": 0.9982,
    "gapBefore": 0.62,
    "gapAfter": 0.4,
    "speechRate": 2.586
  }
}
```

`gapBefore/gapAfter` 是 CTC 相鄰字詞的實際間隔；沒有錨點時可以是 `null`，但這不是安全保證。`sourceIndex` 用來追溯原始逐句清單，重轉後必須重新映射，不能迷信固定 segment index。

## 3. 為何需要前後句錨點

單獨對齊 `What are vegetables?` 時，CTC 可能把最後一個字拉進緊接的 `Well...`。將文字序列改成：

```text
前句（僅對齊） + What are vegetables?（輸出） + 後句（僅對齊）
```

CTC 就必須把全部文字依序對齊，目標句尾不能無限延伸。錨點只用於求位置，不會出現在 Opus 或字幕中。前後句距離超過 1.4 秒時，不必強行加入遠處錨點。

## 4. 清晰度分數不是單一指標

- **CTC ≥ 0.90**：確認文字能合理對到聲音，並非自然發音評分。
- **首尾字 ≥ 0.65**：提早發現字首／字尾切錯或文字錯誤。
- **1.0–4.5 詞／秒**：過慢常代表夾入長停頓或下一句，過快常代表錯位或幻覺。
- **獨立 ASR**：用另一輪轉錄檢查交付片段，而不是重讀同一組 timestamp。
- **人工抽查**：機器無法保證所有尾音、呼吸聲與雙人重疊都適合教學。

這些門檻是素材篩選標準，不是小孩跟讀的及格分數，兩者不可混用。

## 5. 獨立 ASR 比對規則

1. 從交付用的 WebM 或 M4A 解碼，而不是從原 WAV 的預估位置。
2. 使用 large-v3、`condition_on_previous_text=False`，避免把前一句上下文帶入。
3. 英文正規化：小寫、統一 curly apostrophe、只保留字母／數字與詞內 apostrophe。
4. 以詞序列計算 edit distance 或 `SequenceMatcher` ratio。
5. 預設 `ratio >= 0.90` 且 `extra_words <= 1`；空白、缺字、額外相鄰句都標記。
6. `key words`／`keywords`、名字拼寫等可能是 ASR 差異；先看報告與實際音訊，再決定接受或替換。為維持高品質素材，可直接換成無爭議候選句。

## 6. 門檻調整原則

- 成人清楚旁白可沿用預設值。
- 幼兒、快语速或多人對話可先把語速範圍放寬，但**不能**放寬鄰句保護與獨立內容驗收。
- 不足 100 句時，先增加其他完整候選句；不要取消 CTC、取消 ASR 或把長句硬切成碎片。
- 對齊時間出現整批偏移時，檢查 emission stride、分段拼接和音訊取樣率，不要加全批 `+0.5s` 或 `-0.5s` 掩蓋。

## 7. 常見故障

| 現象 | 處理 |
|---|---|
| YouTube 403 | 更新隔離 venv 的 yt-dlp，保留已成功的字幕與 WAV，重試下載 |
| PyAV `metadata_errors` TypeError | 以 Python `wave` 讀 PCM，轉 `np.float32 / 32768` 餵 faster-whisper |
| torchaudio 要 TorchCodec | 同樣直接建立 PCM tensor；對齊不必依賴 `torchaudio.load` |
| CTC 句尾異常拉長 | 加入正確的後句錨點，檢查鄰句文字；仍異常就剔除 |
| 第一個字沒有聲音 | 檢查是否 caption-only 幻覺；重新對齊，仍無清楚語音就替換 |
| 開頭有上一句、結尾有下一句 | 檢查 `clip` 保護與前後 gap，不要用全批固定 shift |
| M4A 可播、WebM 不能播 | 用 ffprobe 確認 WebM codec 是 `opus`，不要只改副檔名 |
| 新教材出現舊分數 | 換 localStorage key／教材版本，並更新 script query string |

## 8. 可重現與交付

- 來源 WAV、模型、emission 與測試影片放 `scripts/.cache/`，不要提交。
- 提交 selection manifest、100 句資料、實際 Opus／M4A、SRT、重建與驗證腳本。
- 保存最終 ASR report，記錄每句 expected、heard、ratio、missing、extra、clip bounds；另存 `volume-validation.json`，記錄同 filter 未壓縮參考 PCM／交付檔的 codec ratio、相對原 WAV 的有效增幅與峰值。
- 重建一律從原 WAV 開始，單次套用 `+18 dB`（`7.943282×`）音量增益與峰值保護後編碼，不從舊 Opus／M4A 二次壓縮；`聽力*` 播放端不再加第二次增益。
- 未完成全量驗證，不得寫「100 句皆通過」或推送。

## 9. 圖片壓縮與驗證

- 預設生成與交付尺寸為 1280×960；比例必須是精確 4:3。
- `compress_image.py` 使用 Pillow `ImageOps.fit`，比例不同時裁切而不是拉伸。
- WebP 一律 `lossless=False`，以二分搜尋找 byte budget 內最高 quality（1–90）。
- 預設 budget 是 600,000 bytes，判定是嚴格 `<`，不是 `<=`。
- 只有 quality=1 仍超標時才以 90% 等比縮小；低於 640px 寬仍失敗就停止，不靜默交付超限圖片。
- `validate_images.py` 再次解碼正式 WebP，核對格式、尺寸、實際 bytes、唯一 promptId 與 compression manifest。
- OCR CLEAR 只代表沒辨識到文字，不代表猴子／角色、構圖或風格已通過人工視覺審查；本流程不呼叫 `read_image`。

## 10. 自動化邊界

- Agent 負責繁中翻譯與 `visualScene`，但不可改變轉錄英文或對齊時間。
- `publish_media.py` 只發布新 slug 擁有的目錄，並以 SHA-256 拒絕不同內容覆寫。
- `sheet_bridge.py` 是唯一建議的遠端寫入入口；不要為了方便把永久匿名寫入 API 留在正式部署。
- 大型 WAV、模型 cache、原始 PNG 與暫時維護檔都不得提交到 git。
