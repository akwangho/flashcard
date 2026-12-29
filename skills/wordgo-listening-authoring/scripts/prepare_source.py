#!/usr/bin/env python3
"""Download a video/audio URL and create the required mono 16 kHz PCM WAV."""
from __future__ import annotations
import argparse
import hashlib
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path


def slug_for(url: str) -> str:
    match = re.search(r"(?:v=|youtu\.be/)([\w-]{6,})", url)
    stem = match.group(1) if match else hashlib.sha256(url.encode()).hexdigest()[:12]
    return re.sub(r"[^a-z0-9-]", "", stem.lower()) or "media"


def run(command: list[str]) -> None:
    print("$", " ".join(command), flush=True)
    subprocess.run(command, check=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="YouTube, direct media, or yt-dlp-supported URL")
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--yt-dlp", default=str(Path(sys.executable).with_name("yt-dlp")), help="Isolated yt-dlp executable")
    args = parser.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)
    slug = slug_for(args.url)
    source = args.out_dir / f"{slug}-source.wav"
    download = args.out_dir / f"{slug}-download"
    if not source.exists():
        if re.match(r"^https?://", args.url) and re.search(r"\.(?:wav|mp3|m4a|aac|ogg|opus|webm|mp4)(?:$|[?#])", args.url, re.I):
            suffix = re.search(r"(\.[a-z0-9]+)(?:$|[?#])", args.url, re.I).group(1)
            download = download.with_suffix(suffix)
            if not download.exists():
                print("Downloading direct media URL", flush=True)
                with urllib.request.urlopen(urllib.request.Request(args.url, headers={"User-Agent": "WordGo-listening-authoring/1.0"}), timeout=120) as response:
                    download.write_bytes(response.read())
        else:
            run([args.yt_dlp, "--no-playlist", "-f", "bestaudio/best", "-o", str(download) + ".%(ext)s", args.url])
            matches = sorted(p for p in args.out_dir.glob(f"{slug}-download.*") if p.is_file())
            if len(matches) != 1:
                raise RuntimeError(f"Expected one downloaded media file, found: {matches}")
            download = matches[0]
        temporary = source.with_suffix(".tmp.wav")
        run(["ffmpeg", "-v", "error", "-y", "-i", str(download), "-vn", "-ac", "1", "-ar", "16000", "-sample_fmt", "s16", str(temporary)])
        temporary.replace(source)
    probe = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "stream=codec_name,sample_rate,channels:format=duration",
        "-of", "json", str(source)
    ], text=True))
    stream = probe["streams"][0]
    if (stream.get("codec_name"), int(stream.get("sample_rate", 0)), int(stream.get("channels", 0))) != ("pcm_s16le", 16000, 1):
        raise RuntimeError(f"Unexpected WAV format: {probe}")
    metadata = {"sourceUrl": args.url, "slug": slug, "wav": str(source), "duration": float(probe["format"]["duration"]), "probe": probe}
    (args.out_dir / "source.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(metadata, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
