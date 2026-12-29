#!/usr/bin/env python3
"""Build Opus/WebM and AAC/M4A clips from a checked selection manifest."""
from __future__ import annotations
import argparse
import json
import math
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

DEFAULT_VOLUME_GAIN = 7.943282  # 10 ** (18 / 20): +15 dB plus the user-approved additional +3 dB.
DEFAULT_VOLUME_GAIN_DB = 18.0


def volume_filter(gain: float) -> str:
    """Apply the selected source-WAV gain once, with a safety limiter."""
    return f"volume={gain:.6f}:precision=double,alimiter=limit=0.5:level=false:latency=true"


def timestamp(seconds: float) -> str:
    ms = round(seconds * 1000)
    hours, ms = divmod(ms, 3600000)
    minutes, ms = divmod(ms, 60000)
    seconds, ms = divmod(ms, 1000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{ms:03d}"


def rows_from(path: Path) -> list[dict]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(payload, list):
        return payload
    rows = payload.get("sentences")
    if rows is None:
        candidate = payload.get("selection", [])
        rows = candidate if isinstance(candidate, list) else []
    return rows


def bounds(row: dict) -> tuple[float, float, float, float]:
    source = row.get("source", {})
    clip = row.get("clip", {})
    ss = float(source.get("start", row.get("aligned_start")))
    se = float(source.get("end", row.get("aligned_end")))
    cs = float(clip.get("start", row.get("clip_start")))
    ce = float(clip.get("end", row.get("clip_end")))
    if not (0 <= cs <= ss < se <= ce):
        raise ValueError(f"Invalid source/clip bounds for {row.get('id')}: {cs} {ss} {se} {ce}")
    return ss, se, cs, ce


def cut_one(row: dict, wav: Path, audio_dir: Path, include_m4a: bool = True, volume_gain: float = DEFAULT_VOLUME_GAIN) -> None:
    _, _, start, end = bounds(row)
    ident = int(row["id"])
    base = audio_dir / f"{ident:03d}"
    filters = volume_filter(volume_gain)
    commands = [
        ["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-ss", f"{start:.4f}", "-to", f"{end:.4f}",
         "-af", filters, "-vn", "-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", "32k", str(base.with_suffix(".webm"))],
    ]
    if include_m4a:
        commands.append(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-ss", f"{start:.4f}", "-to", f"{end:.4f}",
                         "-af", filters, "-vn", "-ac", "1", "-ar", "44100", "-c:a", "aac", "-b:a", "128k", str(base.with_suffix(".m4a"))])
    for command in commands:
        subprocess.run(command, check=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wav", type=Path, required=True)
    parser.add_argument("--selection", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--title", default="YouTube Speaking Practice")
    parser.add_argument("--source-url", default="")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--volume-gain", type=float, default=DEFAULT_VOLUME_GAIN, help="Source-WAV gain before the single encode; default 7.943282 (+18 dB)")
    parser.add_argument("--no-m4a", action="store_true", help="Write only Opus/WebM, without the Safari fallback")
    args = parser.parse_args()
    if not 1.0 <= args.volume_gain <= 8.0:
        raise ValueError("--volume-gain must be between 1.0 and 8.0")
    selected = rows_from(args.selection)
    if not selected:
        raise ValueError("Selection is empty")
    ids = [int(row["id"]) for row in selected]
    if ids != list(range(1, len(selected) + 1)):
        raise ValueError("Selection IDs must be consecutive and start at 1")
    args.out_dir.mkdir(parents=True, exist_ok=True)
    audio_dir = args.out_dir / "audio"
    audio_dir.mkdir(exist_ok=True)
    output_rows = []
    for item in selected:
        ss, se, cs, ce = bounds(item)
        ident = int(item["id"])
        row = dict(item)
        row.update({
            "id": ident,
            "source": {"start": ss, "end": se},
            "clip": {"start": cs, "end": ce},
            "duration": round(ce - cs, 4),
            "volumeGain": args.volume_gain,
            "volumeBoost": round(args.volume_gain - 1.0, 6),
            "audio": {"opus": f"audio/{ident:03d}.webm", **({} if args.no_m4a else {"m4a": f"audio/{ident:03d}.m4a"})},
        })
        output_rows.append(row)
    data = {
        "title": args.title,
        "source": args.source_url,
        "count": len(output_rows),
        "audioVolume": {
            "gain": args.volume_gain,
            "boost": round(args.volume_gain - 1.0, 6),
            "gainDb": round(20 * math.log10(args.volume_gain), 6),
            "targetDecibels": DEFAULT_VOLUME_GAIN_DB if args.volume_gain == DEFAULT_VOLUME_GAIN else None,
            "filter": volume_filter(args.volume_gain),
            "source": "Applied once to source WAV samples before the single Opus/AAC encode; playback must not boost again",
        },
        "selection": {
            "method": "anchored MMS_FA CTC + independent clip transcription",
            "boundary": "at most 55ms lead / 75ms tail with neighbor guards",
        },
        "groups": [],
        "sentences": output_rows,
    }
    # Preserve topic groups if the selection file supplied them at top level.
    source_payload = json.loads(args.selection.read_text(encoding="utf-8"))
    if isinstance(source_payload, dict):
        data["groups"] = source_payload.get("groups", [])
        if source_payload.get("subtitle"):
            data["subtitle"] = source_payload["subtitle"]
    (args.out_dir / "sentences.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (args.out_dir / "sentences.js").write_text(
        "window.VEGGIE_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8")
    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        list(pool.map(lambda row: cut_one(row, args.wav, audio_dir, not args.no_m4a, args.volume_gain), selected))
    cues = []
    for row in output_rows:
        cues.extend([str(row["id"]), f"{timestamp(row['source']['start'])} --> {timestamp(row['source']['end'])}", row["text"], ""])
    (args.out_dir / "subtitles.srt").write_text("\n".join(cues), encoding="utf-8")
    print(f"Built {len(output_rows)} sentences and {len(output_rows) * (1 if args.no_m4a else 2)} clips in {args.out_dir} with volume gain {args.volume_gain:.3f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
