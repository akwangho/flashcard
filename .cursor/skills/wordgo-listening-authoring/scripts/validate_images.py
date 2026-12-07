#!/usr/bin/env python3
"""Validate every listening WebP, byte budget, aspect ratio, and generation manifest."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from PIL import Image


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--images-dir", type=Path, required=True)
    parser.add_argument("--width", type=int, default=1280)
    parser.add_argument("--height", type=int, default=960)
    parser.add_argument("--min-width", type=int, default=960)
    parser.add_argument("--max-bytes", type=int, default=600000)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    payload = json.loads(args.manifest.read_text(encoding="utf-8"))
    rows = payload if isinstance(payload, list) else payload.get("sentences", payload.get("selection", []))
    failures, checked = [], []
    prompt_ids = set()
    for row in rows:
        ident = int(row["id"])
        path = args.images_dir / f"{ident:03d}.webp"
        if not path.is_file():
            failures.append(f"{ident}: missing {path}")
            continue
        size = path.stat().st_size
        if size >= args.max_bytes:
            failures.append(f"{ident}: {size} bytes is not strictly below {args.max_bytes}")
        if size >= 1000000:
            failures.append(f"{ident}: exceeds the absolute 1 MB budget")
        try:
            with Image.open(path) as image:
                if image.format != "WEBP":
                    failures.append(f"{ident}: format {image.format}, expected WEBP")
                if image.width * 3 != image.height * 4:
                    failures.append(f"{ident}: dimensions {image.size} are not 4:3")
                if image.width < args.min_width or image.width > args.width:
                    failures.append(f"{ident}: width {image.width}, expected {args.min_width}..{args.width}")
                dimensions = [image.width, image.height]
        except Exception as exc:
            failures.append(f"{ident}: cannot decode image: {exc}")
            continue
        manifest_path = args.images_dir / "manifests" / f"{ident:03d}.json"
        if not manifest_path.is_file():
            failures.append(f"{ident}: missing generation manifest")
            continue
        record = json.loads(manifest_path.read_text(encoding="utf-8"))
        prompt_id = record.get("promptId")
        if not prompt_id or prompt_id in prompt_ids:
            failures.append(f"{ident}: missing/duplicate promptId")
        prompt_ids.add(prompt_id)
        if record.get("compression", {}).get("lossy") is not True:
            failures.append(f"{ident}: compression is not marked lossy")
        if record.get("compression", {}).get("bytes") != size:
            failures.append(f"{ident}: byte count differs from generation manifest")
        checked.append({"id": ident, "bytes": size, "dimensions": dimensions, "quality": record.get("compression", {}).get("quality")})
    result = {
        "ok": not failures and bool(rows), "images": len(checked), "expected": len(rows),
        "maxBytes": args.max_bytes, "largestBytes": max((r["bytes"] for r in checked), default=0),
        "uniquePromptIds": len(prompt_ids), "failures": failures, "records": checked,
    }
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in result.items() if key != "records"}, ensure_ascii=False, indent=2))
    return 1 if failures or not rows else 0


if __name__ == "__main__":
    raise SystemExit(main())
