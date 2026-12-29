#!/usr/bin/env python3
"""Validate delivered audio against uncompressed source-WAV mastering, including limiter effects."""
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


def mastering_filter(gain: float) -> str:
    return f"volume={gain:.6f}:precision=double,alimiter=limit=0.5:level=false:latency=true"


def decode_float(path: Path) -> np.ndarray:
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(SR), "pipe:1"
    ])
    return np.frombuffer(raw, dtype="<f4")


def mastered_float(wav: Path, start: float, end: float, gain: float) -> np.ndarray:
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(wav), "-ss", f"{start:.4f}", "-to", f"{end:.4f}",
        "-af", mastering_filter(gain), "-f", "f32le", "-ac", "1", "-ar", str(SR), "pipe:1"
    ])
    return np.frombuffer(raw, dtype="<f4")


def rms(samples: np.ndarray) -> float:
    return float(np.sqrt(np.mean(samples.astype(np.float64) ** 2) + 1e-20)) if samples.size else 0.0


def peak(samples: np.ndarray) -> float:
    return float(np.max(np.abs(samples))) if samples.size else 0.0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wav", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--audio-root", type=Path)
    parser.add_argument("--expected-gain", type=float, default=7.943282)
    parser.add_argument("--tolerance", type=float, default=0.08, help="Allowed codec RMS-ratio difference from the uncompressed mastered reference")
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    if not 1.0 <= args.expected_gain <= 8.0 or not 0 < args.tolerance <= 0.5:
        raise ValueError("Expected gain must be 1.0–8.0 and tolerance must be 0–0.5")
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
        clip_start, clip_end = float(clip["start"]), float(clip["end"])
        start, end = max(0, round(clip_start * SR)), min(len(source), round(clip_end * SR))
        unprocessed = source[start:end]
        source_rms = rms(unprocessed)
        source_peak = peak(unprocessed)
        mastered = mastered_float(args.wav, clip_start, clip_end, args.expected_gain)
        mastered_rms = rms(mastered)
        mastered_peak = peak(mastered)
        if source_rms <= 0 or mastered_rms <= 0:
            failures.append(f"{ident}: source or mastered reference has zero RMS")
            continue
        if mastered_peak > 1.001:
            failures.append(f"{ident}: mastered reference peak {mastered_peak:.5f} exceeds 1.001")
        try:
            manifest_gain = float(row.get("volumeGain", 0))
        except (TypeError, ValueError):
            manifest_gain = 0
        if abs(manifest_gain - args.expected_gain) > 1e-6:
            failures.append(f"{ident}: volumeGain {manifest_gain} != {args.expected_gain}")
        effective_mastered_gain = mastered_rms / source_rms
        kinds = [("opus", ".webm")] + ([("m4a", ".m4a")] if row.get("audio", {}).get("m4a") else [])
        for kind, suffix in kinds:
            relative = row.get("audio", {}).get(kind, f"audio/{ident:03d}{suffix}")
            path = root / relative
            decoded = decode_float(path)
            actual_rms = rms(decoded)
            actual_gain = actual_rms / source_rms
            codec_ratio = actual_rms / mastered_rms
            decoded_peak = peak(decoded)
            ok = math.isfinite(codec_ratio) and abs(codec_ratio - 1.0) <= args.tolerance and decoded_peak <= 1.001
            if not ok:
                failures.append(f"{ident}: {kind} codec ratio {codec_ratio:.5f}, effective gain {actual_gain:.5f}, peak {decoded_peak:.5f}")
            records.append({
                "id": ident, "kind": kind, "path": str(path),
                "sourceRms": source_rms, "masteredReferenceRms": mastered_rms, "decodedRms": actual_rms,
                "effectiveMasteredGain": effective_mastered_gain, "rmsRatio": actual_gain,
                "codecRatio": codec_ratio, "sourcePeak": source_peak,
                "masteredReferencePeak": mastered_peak, "decodedPeak": decoded_peak, "ok": ok,
            })
            print(f"{'OK' if ok else 'FLAG'} {ident:03d} {kind} codec={codec_ratio:.5f} effective={actual_gain:.5f} peak={decoded_peak:.5f}", flush=True)
    summary = {}
    for kind in {record["kind"] for record in records}:
        subset = [record for record in records if record["kind"] == kind]
        codec_ratios = [record["codecRatio"] for record in subset]
        actual_gains = [record["rmsRatio"] for record in subset]
        summary[kind] = {
            "checks": len(subset),
            "minCodecRatio": min(codec_ratios), "maxCodecRatio": max(codec_ratios), "meanCodecRatio": float(np.mean(codec_ratios)),
            "minRmsRatio": min(actual_gains), "maxRmsRatio": max(actual_gains), "meanRmsRatio": float(np.mean(actual_gains)),
        }
    result = {
        "ok": not failures and bool(rows), "rowCount": len(rows), "mediaChecks": len(records),
        "expectedGain": args.expected_gain, "expectedCodecRatio": 1.0, "absoluteTolerance": args.tolerance,
        "masteringFilter": mastering_filter(args.expected_gain),
        "method": "Compare each delivered decode with uncompressed PCM rendered from the original WAV using the same gain and limiter; also report effective gain versus the unprocessed source",
        "summary": summary, "failures": failures, "records": records,
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in result.items() if key != "records"}, ensure_ascii=False, indent=2))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
