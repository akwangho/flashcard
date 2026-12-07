# 使用範例

## 使用者只需這樣說

> 把 `https://www.youtube.com/watch?v=dfgUcVVO-KI` 做成 `聽力2`

Agent 不需要再詢問句子、音檔、圖片或欄位，會自行選擇例如 `eat-more-vegetables-clear` 的 slug，完成全部流程。

## 產物

```text
artifacts/listening-authoring/eat-more-vegetables-clear/
├── dfgucvvo-ki-source.wav
├── source.json
├── transcript.json
├── candidates.json
├── sentences-split.tsv
├── alignment/
├── selection.draft.json
├── selection.json
├── clip-validation.json
├── volume-validation.json
├── image-validation.json
├── images/
│   ├── 001.webp ... 100.webp
│   ├── png/
│   └── manifests/
└── media/
    ├── audio/001.webm ... 100.webm
    ├── audio/001.m4a ... 100.m4a
    ├── sentences.json
    ├── subtitles.srt
    ├── sheet-payload.json
    ├── sheet-backup.json
    └── sheet-result.json
```

GitHub Pages：

```text
assets/eat-more-vegetables-clear/audio/001.webm
assets/eat-more-vegetables-clear/audio/001.m4a
assets/eat-more-vegetables-clear/sentences.json
images/eat-more-vegetables-clear/001.webp
```

Sheet row：

```text
A  0
B  What are vegetables?
C  什麼是蔬菜？
D  10（若同句已存在則保留舊值）
E  https://akwangho.github.io/images/eat-more-vegetables-clear/001.webp
F  空白
G  空白（若同句已存在則保留舊值）
H  聽力測驗,eat-more-vegetables-clear
I  https://akwangho.github.io/assets/eat-more-vegetables-clear/audio/001.webm
```

## 圖片大小選項

```bash
# 預設：1280×960、嚴格小於 600,000 bytes
node .cursor/skills/wordgo-listening-authoring/scripts/generate_images.mjs \
  --manifest artifacts/listening-authoring/SLUG/media/sentences.json \
  --out-dir artifacts/listening-authoring/SLUG/images

# 較寬鬆：800,000 bytes；最大上限：1,000,000 bytes
# 加 --max-bytes 800000 或 --max-bytes 1000000
```

壓縮是有損 WebP，不是 PNG 改副檔名。驗證器要求實際解碼為 WEBP、4:3、每張嚴格低於 budget。

## Eat More Vegetables 原始案例

原 youtube-clear-opus 案例使用 `https://www.youtube.com/watch?v=dfgUcVVO-KI`：

- 238 個候選句，逐句前後錨點 MMS_FA CTC。
- 最終 100 句 CTC 為 0.915–0.9999。
- 100 個暫存 WAV 經獨立 large-v3 再轉錄；正式輸出另抽查 11 個 M4A。
- 輸出 100 個 Opus/WebM＋100 個 AAC/M4A。

`What are vegetables?` 對齊結果：

```json
{
  "source": {"start": 56.29, "end": 57.45},
  "clip": {"start": 56.235, "end": 57.525}
}
```

前後實際間隔為 0.62／0.40 秒，所以 55ms 前導與 75ms 尾音不會吞入鄰句；這不是全批固定加秒數。

原案例的網站檔案仍在 `akwangho.github.io/assets/eat-more-vegetables/`。新教材必須使用新 slug，不可覆寫原案例。
