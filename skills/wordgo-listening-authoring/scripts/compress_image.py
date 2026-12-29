#!/usr/bin/env python3
"""Convert an image to lossy 4:3 WebP under a strict byte budget."""
from __future__ import annotations
import argparse
import hashlib
import io
import json
from pathlib import Path
from PIL import Image, ImageOps


def encode(image: Image.Image, quality: int) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, "WEBP", quality=quality, method=6, lossless=False)
    return buffer.getvalue()


def compress(source: Path, output: Path, width: int, height: int, max_bytes: int) -> dict:
    if width <= 0 or height <= 0 or width * 3 != height * 4:
        raise ValueError("Dimensions must be positive and exactly 4:3")
    if max_bytes < 10000:
        raise ValueError("max-bytes is unrealistically small")
    with Image.open(source) as opened:
        image = ImageOps.fit(opened.convert("RGB"), (width, height), method=Image.Resampling.LANCZOS)
    current = image
    while True:
        best = None
        best_quality = None
        low, high = 1, 90
        while low <= high:
            quality = (low + high) // 2
            data = encode(current, quality)
            if len(data) < max_bytes:
                best, best_quality = data, quality
                low = quality + 1
            else:
                high = quality - 1
        if best is not None:
            output.parent.mkdir(parents=True, exist_ok=True)
            temporary = output.with_suffix(output.suffix + ".tmp")
            temporary.write_bytes(best)
            temporary.replace(output)
            return {
                "output": str(output), "bytes": len(best), "maxBytes": max_bytes,
                "quality": best_quality, "width": current.width, "height": current.height,
                "lossy": True, "format": "WEBP", "sha256": hashlib.sha256(best).hexdigest(),
            }
        if current.width <= 640:
            raise RuntimeError(f"Cannot compress {source} below {max_bytes} bytes without dropping below 640px width")
        next_width = max(640, int(current.width * .9) // 16 * 16)
        next_height = next_width * 3 // 4
        current = current.resize((next_width, next_height), Image.Resampling.LANCZOS)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--width", type=int, default=1280)
    parser.add_argument("--height", type=int, default=960)
    parser.add_argument("--max-bytes", type=int, default=600000)
    args = parser.parse_args()
    result = compress(args.source, args.output, args.width, args.height, args.max_bytes)
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
