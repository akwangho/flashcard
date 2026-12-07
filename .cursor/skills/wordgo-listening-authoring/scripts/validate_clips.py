#!/usr/bin/env python3
"""Validate selection metadata, Opus/AAC media, and optionally every clip with ASR."""
from __future__ import annotations
import argparse
import difflib
import json
import re
import subprocess
from pathlib import Path
import numpy as np


def words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+(?:'[a-z0-9]+)?", (text or "").lower().replace("’", "'"))


def load_rows(path: Path) -> list[dict]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload.get("sentences", payload.get("selection", [])) if isinstance(payload, dict) else payload


def probe(path: Path) -> tuple[str, float]:
    result = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "stream=codec_name",
        "-show_entries", "format=duration", "-of", "json", str(path)
    ]))
    return result["streams"][0]["codec_name"], float(result["format"]["duration"])


def decode_pcm(path: Path) -> np.ndarray:
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(path), "-f", "s16le", "-ac", "1", "-ar", "16000", "pipe:1"
    ])
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def asr_check(row: dict, path: Path, model) -> dict:
    segments, _ = model.transcribe(
        decode_pcm(path), language="en", beam_size=5, vad_filter=False,
        condition_on_previous_text=False,
    )
    heard = " ".join(segment.text.strip() for segment in segments).strip()
    expected, actual = words(row["text"]), words(heard)
    matcher = difflib.SequenceMatcher(None, expected, actual)
    ratio = matcher.ratio()
    missing, extra = [], []
    for tag, a, b, c, d in matcher.get_opcodes():
        if tag in ("delete", "replace"):
            missing.extend(expected[a:b])
        if tag in ("insert", "replace"):
            extra.extend(actual[c:d])
    return {
        "id": row["id"], "expected": row["text"], "heard": heard,
        "ratio": round(ratio, 4), "missing": missing, "extra": extra,
        "ok": bool(heard) and ratio >= .90 and len(extra) <= 1,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--audio-root", type=Path)
    parser.add_argument("--expected", type=int, default=100)
    parser.add_argument("--asr", action="store_true", help="Transcribe every Opus clip with large-v3")
    parser.add_argument("--require-m4a", action="store_true", help="Fail if an AAC/M4A fallback is missing")
    parser.add_argument("--require-volume-gain", type=float, help="Require each row's source-mastered volumeGain metadata (normally 5.623413 for +15 dB)")
    parser.add_argument("--model", default="large-v3")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    rows = load_rows(args.manifest)
    root = args.audio_root or args.manifest.parent
    failures = []
    if args.expected and len(rows) != args.expected:
        failures.append(f"expected {args.expected} rows, found {len(rows)}")
    ids = [int(row.get("id", 0)) for row in rows]
    if ids != list(range(1, len(rows) + 1)):
        failures.append("IDs are not consecutive starting at 1")
    normalized = [re.sub(r"[^a-z0-9]+", "", row.get("text", "").lower()) for row in rows]
    if len(set(normalized)) != len(normalized):
        failures.append("duplicate normalized sentence text")
    media_rows = []
    media_kinds = [("opus", "opus", ".webm")]
    if args.require_m4a or any(row.get("audio", {}).get("m4a") for row in rows):
        media_kinds.append(("m4a", "aac", ".m4a"))
    for row in rows:
        ident = row.get("id")
        for key in ("text", "zh"):
            if not row.get(key):
                failures.append(f"{ident}: missing {key}")
        source, clip = row.get("source", {}), row.get("clip", {})
        cs = ce = None
        try:
            ss, se = float(source["start"]), float(source["end"])
            cs, ce = float(clip["start"]), float(clip["end"])
            if not (0 <= cs <= ss < se <= ce):
                failures.append(f"{ident}: invalid source/clip ordering")
            if ss - cs > .056 or ce - se > .076:
                failures.append(f"{ident}: lead/tail exceeds 55/75ms")
            if ce - se < .01:
                failures.append(f"{ident}: insufficient final-word tail")
        except (KeyError, TypeError, ValueError) as exc:
            failures.append(f"{ident}: invalid source/clip bounds ({exc})")
        if args.require_volume_gain is not None:
            try:
                actual_gain = float(row.get("volumeGain", 0))
            except (TypeError, ValueError):
                actual_gain = 0
            if abs(actual_gain - args.require_volume_gain) > 1e-6:
                failures.append(f"{ident}: volumeGain {actual_gain} != {args.require_volume_gain}")
        quality = row.get("quality", {})
        ctc = quality.get("ctc", quality.get("ctc_score"))
        if ctc is not None and float(ctc) < .90:
            failures.append(f"{ident}: CTC below .90 ({ctc})")
        for key in ("gapBefore", "gapAfter"):
            gap = quality.get(key, quality.get(key.replace("B", "_b").replace("A", "_a")))
            if gap is not None and float(gap) < .20:
                failures.append(f"{ident}: {key} below .20 ({gap})")
        audio = row.get("audio", {})
        for kind, codec, suffix in media_kinds:
            relative = audio.get(kind, f"audio/{int(ident):03d}{suffix}")
            path = root / relative
            if not path.is_file():
                failures.append(f"{ident}: missing {path}")
                continue
            try:
                actual_codec, duration = probe(path)
                if actual_codec != codec:
                    failures.append(f"{ident}: {path} codec {actual_codec}, expected {codec}")
                expected_duration = float(row["duration"]) if "duration" in row else (ce - cs if cs is not None and ce is not None else 0)
                if expected_duration and abs(duration - expected_duration) > .15:
                    failures.append(f"{ident}: duration {duration:.3f} != {expected_duration:.3f}")
                media_rows.append({"id": ident, "kind": kind, "path": str(path), "codec": actual_codec, "duration": duration})
            except (subprocess.CalledProcessError, KeyError, ValueError) as exc:
                failures.append(f"{ident}: ffprobe failed for {path}: {exc}")
    asr_rows = []
    if args.asr and not failures:
        from faster_whisper import WhisperModel
        model = WhisperModel(args.model, device="cpu", compute_type="int8")
        for row in rows:
            path = root / row.get("audio", {}).get("opus", f"audio/{int(row['id']):03d}.webm")
            result = asr_check(row, path, model)
            asr_rows.append(result)
            if not result["ok"]:
                failures.append(f"{row['id']}: ASR {result['ratio']} {result['expected']} != {result['heard']}")
            print(f"{'OK' if result['ok'] else 'FLAG'} {row['id']:03} {result['ratio']:.3f} {row['text']}", flush=True)
    report = {"ok": not failures, "rowCount": len(rows), "media": media_rows, "asr": asr_rows, "failures": failures}
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"ok": not failures, "rows": len(rows), "mediaChecks": len(media_rows), "asrChecks": len(asr_rows), "failures": failures}, ensure_ascii=False, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
