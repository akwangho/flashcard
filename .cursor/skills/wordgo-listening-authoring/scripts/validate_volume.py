#!/usr/bin/env python3
"""Verify actual decoded audio gain against source-WAV clip RMS, not only metadata."""
from __future__ import annotations
import argparse
import json
import math
import subprocess
import wave
from pathlib import Path

import numpy as np

SR = 16000


def rows_from(path: Path) -> list[dict]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload.get("sentences", payload.get("selection", [])) if isinstance(payload, dict) else payload


def decode_float(path: Path) -> np.ndarray:
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(SR), "pipe:1"
    ])
    return np.frombuffer(raw, dtype="<f4")


def rms(samples: np.ndarray) -> float:
    return float(np.sqrt(np.mean(samples.astype(np.float64) ** 2) + 1e-20)) if samples.size else 0.0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wav", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--audio-root", type=Path)
    parser.add_argument("--expected-gain", type=float, default=1.995262)
    parser.add_argument("--tolerance", type=float, default=0.08, help="Allowed absolute RMS-ratio difference; lossy codecs need a small tolerance")
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    if not 1.0 <= args.expected_gain <= 2.0 or not 0 < args.tolerance <= 0.5:
        raise ValueError("Expected gain must be 1.0–2.0 and tolerance must be 0–0.5")
    with wave.open(str(args.wav), "rb") as source_wav:
        if (source_wav.getframerate(), source_wav.getnchannels(), source_wav.getsampwidth()) != (SR, 1, 2):
            raise ValueError("Source WAV must be mono 16-bit 16 kHz PCM")
        source = np.frombuffer(source_wav.readframes(source_wav.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    root = args.audio_root or args.manifest.parent
    records, failures = [], []
    rows = rows_from(args.manifest)
    for row in rows:
        ident = int(row["id"])
        clip = row["clip"]
        start, end = max(0, round(float(clip["start"]) * SR)), min(len(source), round(float(clip["end"]) * SR))
        reference = source[start:end]
        reference_rms = rms(reference)
        reference_peak = float(np.max(np.abs(reference))) if reference.size else 0.0
        if reference_rms <= 0:
            failures.append(f"{ident}: source clip has zero RMS")
            continue
        try:
            manifest_gain = float(row.get("volumeGain", 0))
        except (TypeError, ValueError):
            manifest_gain = 0
        if abs(manifest_gain - args.expected_gain) > 1e-6:
            failures.append(f"{ident}: volumeGain {manifest_gain} != {args.expected_gain}")
        kinds = [("opus", ".webm")] + ([("m4a", ".m4a")] if row.get("audio", {}).get("m4a") else [])
        for kind, suffix in kinds:
            relative = row.get("audio", {}).get(kind, f"audio/{ident:03d}{suffix}")
            path = root / relative
            decoded = decode_float(path)
            actual_rms = rms(decoded)
            ratio = actual_rms / reference_rms
            peak = float(np.max(np.abs(decoded))) if decoded.size else 0.0
            ok = math.isfinite(ratio) and abs(ratio - args.expected_gain) <= args.tolerance and peak <= 1.001
            if not ok:
                failures.append(f"{ident}: {kind} RMS ratio {ratio:.5f}, peak {peak:.5f}")
            records.append({
                "id": ident, "kind": kind, "path": str(path), "sourceRms": reference_rms,
                "decodedRms": actual_rms, "rmsRatio": ratio, "sourcePeak": reference_peak,
                "decodedPeak": peak, "ok": ok,
            })
            print(f"{'OK' if ok else 'FLAG'} {ident:03d} {kind} ratio={ratio:.5f} peak={peak:.5f}", flush=True)
    summary = {}
    for kind in {record["kind"] for record in records}:
        ratios = [record["rmsRatio"] for record in records if record["kind"] == kind]
        summary[kind] = {"checks": len(ratios), "minRmsRatio": min(ratios), "maxRmsRatio": max(ratios), "meanRmsRatio": float(np.mean(ratios))}
    result = {
        "ok": not failures and bool(rows), "rowCount": len(rows), "mediaChecks": len(records),
        "expectedGain": args.expected_gain, "absoluteTolerance": args.tolerance,
        "method": "Decode each delivered clip and compare its RMS with the same source-WAV clip bounds",
        "summary": summary, "failures": failures, "records": records,
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in result.items() if key != "records"}, ensure_ascii=False, indent=2))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
