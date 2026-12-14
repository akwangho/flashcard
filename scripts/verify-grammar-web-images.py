#!/usr/bin/env python3
"""Verify the chosen web images for the 文法句型轉換 worksheet.

Checks every image: reachable over HTTPS, served as an image, large enough to
render, unique per base sentence, and not already used anywhere in the
WordGo Data Sheet (compared against data/grammar-sheet-image-index.json).
"""

import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
USER_AGENT = "WordGoGrammarImageBuilder/1.0 (educational flashcard dataset; local build)"
MIN_BYTES = 12000
DELAY_SECONDS = 0.9


def normalize(url):
    parsed = urllib.parse.urlparse(url)
    host = parsed.netloc.lower()
    if host == "thumb.wikimedia.org":
        host = "upload.wikimedia.org"
    return host + re.sub(r"/\d+px-", "/", parsed.path).lower()


def probe(url):
    for attempt in range(3):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Range": "bytes=0-16000"})
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                content_type = response.headers.get("Content-Type", "")
                data = response.read()
                return response.status, content_type, len(data)
        except urllib.error.HTTPError as error:
            if error.code in (429, 503) and attempt < 2:
                time.sleep(5 * (attempt + 1))
                continue
            return error.code, f"http {error.code}", 0
        except Exception as error:  # noqa: BLE001
            return 0, str(error)[:80], 0
    return 0, "throttled", 0


def main():
    images = json.loads((DATA / "grammar-web-images.json").read_text(encoding="utf-8"))["images"]
    sheet = json.loads((DATA / "grammar-sheet-image-index.json").read_text(encoding="utf-8"))["imageUrls"]
    sheet_normalized = {normalize(url) for url in sheet}
    problems = []
    normalized_urls = {}
    for entry in images:
        url = entry["imageUrl"]
        normalized = normalize(url)
        if normalized in normalized_urls:
            problems.append(f"{entry['baseId']}: duplicate of {normalized_urls[normalized]}")
        normalized_urls[normalized] = entry["baseId"]
        if normalized in sheet_normalized:
            problems.append(f"{entry['baseId']}: image already exists in WordGo Data Sheet")
        if not url.startswith("https://"):
            problems.append(f"{entry['baseId']}: image URL must use https")
        status, content_type, size = probe(url)
        ok = status in (200, 206) and str(content_type).startswith("image/") and size >= MIN_BYTES
        if not ok:
            problems.append(f"{entry['baseId']}: image not usable ({status} {content_type} {size}B)")
        print(f"{entry['baseId']}: {status} {content_type} {size}B {'OK' if ok else 'BAD'} {url[:90]}")
        time.sleep(DELAY_SECONDS)
    if len(images) != 50:
        problems.append(f"expected 50 images, found {len(images)}")
    print(f"\nimages: {len(images)}, unique: {len(normalized_urls)}, sheet image URLs excluded: {len(sheet)}")
    if problems:
        print("PROBLEMS:", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
        return 1
    print("all web images verified")
    return 0


if __name__ == "__main__":
    sys.exit(main())
