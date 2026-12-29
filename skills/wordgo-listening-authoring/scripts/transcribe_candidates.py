#!/usr/bin/env python3
"""Transcribe source WAV into search-only sentence candidates and anchor rows."""
from __future__ import annotations
import argparse
import json
import re
import wave
from pathlib import Path
import numpy as np

WORD_RE = re.compile(r"[a-z0-9]+(?:'[a-z0-9]+)?", re.I)
END_RE = re.compile(r"[.!?][\"')\]]*$")


def words(text: str) -> list[str]:
    return WORD_RE.findall((text or "").lower().replace("’", "'"))


def sentence_rows(segments: list[dict]) -> list[dict]:
    """Join word timestamps into sentences; these times remain search hints only."""
    rows = []
    buffer = []
    def flush():
        nonlocal buffer
        if not buffer:
            return
        text = " ".join(w["word"].strip() for w in buffer).strip()
        text = re.sub(r"\s+([,.!?;:])", r"\1", text)
        text = re.sub(r"\s+", " ", text)
        start, end = float(buffer[0]["start"]), float(buffer[-1]["end"])
        rows.append({"source_index": len(rows), "start": start, "end": end, "text": text})
        buffer = []
    for segment in segments:
        for word in segment.get("words") or []:
            if not word.get("word", "").strip() or word.get("start") is None or word.get("end") is None:
                continue
            buffer.append(word)
            if END_RE.search(word["word"].strip()):
                flush()
        if not segment.get("words") and segment.get("text", "").strip():
            if buffer:
                flush()
            rows.append({"source_index": len(rows), "start": float(segment["start"]), "end": float(segment["end"]), "text": segment["text"].strip()})
    flush()
    return rows


def candidates_from(rows: list[dict]) -> list[dict]:
    candidates = []
    seen = set()
    for row in rows:
        tokens = words(row["text"])
        duration = row["end"] - row["start"]
        short_question = len(tokens) >= 2 and row["text"].rstrip().endswith("?")
        if not ((3 <= len(tokens) <= 22) or (short_question and len(tokens) <= 22)):
            continue
        if duration <= 0 or not 1.0 <= len(tokens) / duration <= 4.5:
            continue
        if not END_RE.search(row["text"].strip()):
            continue
        normalized = " ".join(tokens)
        if not normalized or normalized in seen:
            continue
        if re.search(r"\b(\w+)(?:\s+\1){2,}\b", normalized):
            continue
        seen.add(normalized)
        candidates.append(dict(row))
    return candidates


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wav", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--model", default="large-v3")
    parser.add_argument("--language", default="en")
    args = parser.parse_args()
    from faster_whisper import WhisperModel
    with wave.open(str(args.wav), "rb") as wav:
        if (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) != (16000, 1, 2):
            raise ValueError("WAV must be mono 16-bit 16 kHz PCM")
        pcm = np.frombuffer(wav.readframes(wav.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    generated, info = model.transcribe(pcm, language=args.language, beam_size=5, vad_filter=True, word_timestamps=True, condition_on_previous_text=False)
    segments = []
    for segment in generated:
        item = {"start": float(segment.start), "end": float(segment.end), "text": segment.text.strip(), "words": []}
        for word in segment.words or []:
            item["words"].append({"start": word.start, "end": word.end, "word": word.word, "probability": word.probability})
        segments.append(item)
        print(f"{item['start']:.2f}-{item['end']:.2f} {item['text']}", flush=True)
    rows = sentence_rows(segments)
    candidates = candidates_from(rows)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    (args.out_dir / "transcript.json").write_text(json.dumps({"language": info.language, "duration": info.duration, "segments": segments}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (args.out_dir / "sentences-split.tsv").write_text("".join(f"{r['source_index']}\t{r['start']:.4f}\t{r['end']:.4f}\t{r['end']-r['start']:.4f}\t{len(words(r['text']))}\t{r['text']}\n" for r in rows), encoding="utf-8")
    (args.out_dir / "candidates.json").write_text(json.dumps(candidates, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"sentenceRows": len(rows), "candidates": len(candidates), "outDir": str(args.out_dir)}, ensure_ascii=False, indent=2))
    if not candidates:
        raise RuntimeError("No usable candidates; inspect transcript.json instead of lowering alignment standards")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
