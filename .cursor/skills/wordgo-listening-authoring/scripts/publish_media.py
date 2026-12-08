#!/usr/bin/env python3
"""Publish clips/images to GitHub Pages and build the WordGo Sheet payload."""
from __future__ import annotations
import argparse
import concurrent.futures
import hashlib
import json
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

SPREADSHEET_ID = "1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def copy_guarded(source: Path, target: Path, allow_overwrite: bool = False) -> str:
    if target.exists():
        if sha256(source) == sha256(target):
            return "IDENTICAL"
        if not allow_overwrite:
            raise RuntimeError(f"Refusing to overwrite different file: {target}")
        action = "OVERWRITE"
    else:
        action = "COPY"
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, target)
    return action


def run(command: list[str], cwd: Path, check: bool = True) -> subprocess.CompletedProcess:
    print("$", " ".join(command), flush=True)
    result = subprocess.run(command, cwd=cwd, text=True, capture_output=True)
    if result.stdout:
        print(result.stdout, end="", flush=True)
    if result.stderr:
        print(result.stderr, end="", file=sys.stderr, flush=True)
    if check and result.returncode:
        raise RuntimeError(f"Command failed ({result.returncode}): {' '.join(command)}")
    return result


def verify_url(item: dict) -> dict:
    request = urllib.request.Request(item["url"], method="HEAD", headers={"User-Agent": "WordGo-listening-authoring/1.0", "Cache-Control": "no-cache"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            result = dict(item, status=response.status, contentType=response.headers.get("Content-Type", ""), contentLength=int(response.headers.get("Content-Length") or 0))
    except Exception as exc:
        result = dict(item, error=str(exc))
    expected_type = "webp" if item["kind"] == "image" else ("opus" if item["kind"] == "m4a" else "webm")
    if item["kind"] == "m4a":
        type_ok = any(value in result.get("contentType", "").lower() for value in ("mp4", "m4a", "aac"))
    else:
        type_ok = expected_type in result.get("contentType", "").lower()
    result["ok"] = result.get("status") == 200 and result.get("contentLength") == item["bytes"] and type_ok
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--images-dir", type=Path, required=True)
    parser.add_argument("--worksheet", required=True)
    parser.add_argument("--slug", required=True)
    parser.add_argument("--site-repo", type=Path, default=Path("/Users/paul/my_github/akwangho.github.io"))
    parser.add_argument("--public-base", default="https://akwangho.github.io")
    parser.add_argument("--max-bytes", type=int, default=600000)
    parser.add_argument("--push", action="store_true")
    parser.add_argument("--allow-overwrite", action="store_true", help="Explicitly replace different existing files for a user-authorized same-slug media revision")
    parser.add_argument("--verify-online", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", args.slug):
        raise ValueError("slug must contain lowercase ASCII letters, digits, and hyphens")
    if not args.worksheet.strip():
        raise ValueError("worksheet cannot be blank")
    payload = json.loads(args.manifest.read_text(encoding="utf-8"))
    rows = payload.get("sentences", []) if isinstance(payload, dict) else payload
    if not rows:
        raise ValueError("manifest has no sentences")
    if [int(row["id"]) for row in rows] != list(range(1, len(rows) + 1)):
        raise ValueError("sentence IDs must be consecutive")
    site = args.site_repo.resolve()
    if not (site / ".git").is_dir():
        raise ValueError(f"Not a git repository: {site}")
    owned = [f"assets/{args.slug}", f"images/{args.slug}"]
    public_items, cards, sheet_rows = [], [], []
    actions = []
    for row in rows:
        ident = int(row["id"])
        audio = row.get("audio", {})
        for kind in (["opus"] + (["m4a"] if audio.get("m4a") else [])):
            relative = audio.get(kind, f"audio/{ident:03d}.{ 'webm' if kind == 'opus' else 'm4a'}")
            source = (args.manifest.parent / relative).resolve()
            target = site / "assets" / args.slug / "audio" / f"{ident:03d}.{ 'webm' if kind == 'opus' else 'm4a'}"
            if not source.is_file():
                raise FileNotFoundError(source)
            actions.append(f"{copy_guarded(source, target, args.allow_overwrite)} {target.relative_to(site)}")
            public_items.append({"kind": kind, "url": f"{args.public_base}/assets/{args.slug}/audio/{target.name}", "bytes": source.stat().st_size})
        image = args.images_dir / f"{ident:03d}.webp"
        if not image.is_file() or image.stat().st_size >= args.max_bytes:
            raise RuntimeError(f"Missing or oversized image {image}: {image.stat().st_size if image.exists() else 'missing'} bytes")
        image_target = site / "images" / args.slug / image.name
        actions.append(f"{copy_guarded(image, image_target, args.allow_overwrite)} {image_target.relative_to(site)}")
        image_url = f"{args.public_base}/images/{args.slug}/{image.name}"
        public_items.append({"kind": "image", "url": image_url, "bytes": image.stat().st_size})
        audio_url = f"{args.public_base}/assets/{args.slug}/audio/{ident:03d}.webm"
        cards.append({"id": ident, "english": row["text"].strip(), "chinese": row["zh"].strip(), "imageUrl": image_url, "audioUrl": audio_url})
        sheet_rows.append([0, row["text"].strip(), row["zh"].strip(), 10, image_url, "", "", f"聽力測驗,{args.slug}", audio_url])
    for name in ("sentences.json", "subtitles.srt"):
        source = args.manifest.parent / name
        if source.is_file():
            actions.append(f"{copy_guarded(source, site / 'assets' / args.slug / name, args.allow_overwrite)} assets/{args.slug}/{name}")
    sheet_payload = {
        "spreadsheetId": SPREADSHEET_ID, "spreadsheetName": "WordGo Data Sheet",
        "worksheet": args.worksheet.strip(), "slug": args.slug,
        "sourceUrl": payload.get("source", ""), "rowCount": len(sheet_rows),
        "cards": cards, "rows": sheet_rows, "publicMedia": public_items,
        "onlineVerified": False,
    }
    payload_path = args.manifest.parent / "sheet-payload.json"
    payload_path.write_text(json.dumps(sheet_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.push:
        branch = run(["git", "branch", "--show-current"], site).stdout.strip()
        if branch != "main":
            raise RuntimeError(f"Refusing to push site branch {branch!r}; expected main")
        run(["git", "add", "--", *owned], site)
        changed = run(["git", "diff", "--cached", "--quiet", "--", *owned], site, check=False).returncode != 0
        if changed:
            run(["git", "diff", "--cached", "--check", "--", *owned], site)
            run(["git", "commit", "-m", f"feat: add {args.slug} listening media", "--", *owned], site)
            run(["git", "push", "origin", "main"], site)
        else:
            print("No owned media changes to commit")
    if args.push or args.verify_online:
        results = []
        for attempt in range(1, 13):
            with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
                results = list(pool.map(verify_url, public_items))
            failed = [item for item in results if not item["ok"]]
            print(f"Public URL attempt {attempt}: {len(results)-len(failed)}/{len(results)} passed", flush=True)
            if not failed:
                break
            if attempt < 12:
                time.sleep(10)
        sheet_payload["onlineVerified"] = not failed
        sheet_payload["publicMedia"] = results
        payload_path.write_text(json.dumps(sheet_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        if failed:
            raise RuntimeError(f"{len(failed)} public media URLs failed; do not write the worksheet yet")
    print(json.dumps({"payload": str(payload_path), "rows": len(sheet_rows), "mediaFiles": len(public_items), "copiedOrMatched": len(actions), "onlineVerified": sheet_payload["onlineVerified"]}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
