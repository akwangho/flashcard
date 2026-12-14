#!/usr/bin/env python3
"""Source fresh public images for the 文法句型轉換 worksheet.

Every base sentence gets its own web image.  Candidates come from Wikimedia
Commons, must be reachable, and must not already exist anywhere in the
WordGo Data Sheet (the sheet URL index is refreshed with the temporary
`list-sheet-urls` maintenance action before this script runs).

Outputs:
  data/grammar-web-images.json        chosen image per base scenario
  data/grammar-sheet-image-index.json  snapshot of image URLs already in the sheet
"""

import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
ARTIFACTS = ROOT / "artifacts" / "wordgo"
USER_AGENT = "WordGoGrammarImageBuilder/1.0 (educational flashcard dataset; contact: local build)"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
THUMB_WIDTH = 960
MIN_THUMB_BYTES = 12000
REQUEST_DELAY_SECONDS = 1.5
RANGE_BYTES = 24000
MIN_WIDTH = 640
MIN_HEIGHT = 380
IMAGE_SUFFIXES = (".jpg", ".jpeg", ".png")
BLOCKED_TITLE_WORDS = (
    "logo", "icon", "map", "diagram", "chart", "graph", "screenshot", "poster",
    "coat of arms", "flag of", "stamp", "banknote", "sign", "seal of", "plaque",
    "coat", "book cover", "title page",
)

# base id -> (primary query, fallback query)
QUERIES = {
    "be-01": ("sun shining through trees", "sunlight forest canopy"),
    "be-02": ("fresh fruit bowl", "fruit vegetables table"),
    "be-03": ("man long hair portrait", "person long hair"),
    "be-04": ("sun summer sky", "summer sunshine"),
    "be-05": ("sheet of paper in hand", "paper hand"),
    "be-06": ("apples market stall", "apple fruit market"),
    "be-07": ("library books students", "books bookshelf student"),
    "be-08": ("baking dish in oven", "plate oven kitchen"),
    "be-09": ("picnic basket food", "basket with bread food"),
    "be-10": ("red roof house tiles", "red tiled roof house"),
    "be-11": ("honey on bread", "honey jar spoon"),
    "be-12": ("soft drink bottles", "soda bottles"),
    "be-13": ("flag on pole waving", "flag waving blue sky"),
    "be-14": ("students in classroom", "school students classroom"),
    "be-15": ("team working together office", "busy coworkers"),
    "be-16": ("volleyball players team", "volleyball match"),
    "be-17": ("bird in tree branch", "small bird tree"),
    "be-18": ("lighthouse coast", "lighthouse"),
    "be-19": ("high speed train", "modern railway train"),
    "be-20": ("tomatoes on plate", "tomato plate food"),
    "be-21": ("ripe tomatoes", "tomato fruit"),
    "be-22": ("king with crown portrait", "crowned king painting"),
    "be-23": ("cat in photograph", "cat portrait"),
    "be-24": ("snow on tree branches", "snow covered tree branch"),
    "be-25": ("wicker basket chair", "basket on wooden chair"),
    "do-01": ("camel drinking water", "camel desert water"),
    "do-02": ("sheep in meadow flowers", "sheep looking"),
    "do-03": ("sled dogs pulling", "dog sled team"),
    "do-04": ("person typing laptop email", "typing on computer keyboard"),
    "do-05": ("child writing pencil paper", "hand writing pencil closeup"),
    "do-06": ("cooking vegetables in pot", "cabbage carrots vegetables"),
    "do-07": ("audio cassette tape recorder", "cassette tape"),
    "do-08": ("doctor stethoscope patient", "doctor giving medicine"),
    "do-09": ("feeding birds", "person feeding birds"),
    "do-10": ("medicine bottle remedy", "pharmacy medicine bottle"),
    "do-11": ("cabbage soup pot", "vegetable soup pot"),
    "do-12": ("woman smiling with book", "person putting book on shelf"),
    "do-13": ("morning routine habit", "daily routine calendar"),
    "do-14": ("iron roof tiles", "metal roof sheet"),
    "do-15": ("bus interior seats", "luggage bus seat"),
    "do-16": ("hiker at mountain landmark", "adventure hikers"),
    "do-17": ("GPS navigation device", "satellite navigation car"),
    "do-18": ("bird sleeping snow winter", "roosting bird snow"),
    "do-19": ("man reading book", "father reading books"),
    "do-20": ("man waving hand", "person waving hello"),
    "do-21": ("friends waving camera photo", "woman waving hand smile"),
    "do-22": ("cat running through door", "cat doorway inside"),
    "do-23": ("book on chair", "chair with book"),
    "do-24": ("bowl of rice food", "plums fruit basket"),
    "do-25": ("person drinking water sunlight", "drinking glass of water"),
}


def fetch_json(url, timeout=60):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def normalize_url(url):
    """Canonical form used to detect the same file with different query strings."""
    if not url:
        return ""
    parsed = urllib.parse.urlparse(url)
    host = parsed.netloc.lower()
    if host == "thumb.wikimedia.org":
        host = "upload.wikimedia.org"
    path = re.sub(r"/\d+px-", "/", parsed.path)
    return f"{host}{path}".lower()


def load_sheet_urls():
    path = ARTIFACTS / "wordgo-sheet-url-index.json"
    if not path.exists():
        sys.exit(f"missing sheet URL index: {path} (run the temporary list-sheet-urls action first)")
    data = json.loads(path.read_text(encoding="utf-8"))
    urls = []
    for sheet in data.get("sheets", []):
        urls.extend(sheet.get("urls", []))
    return sorted(set(urls)), data


def is_image_url(url):
    lowered = url.lower().split("?")[0]
    return any(lowered.endswith(suffix) for suffix in IMAGE_SUFFIXES) or "akwangho.github.io/images" in lowered


def search_commons(query, limit=25):
    params = {
        "action": "query",
        "format": "json",
        "generator": "search",
        "gsrsearch": f"filetype:bitmap {query}",
        "gsrnamespace": "6",
        "gsrlimit": str(limit),
        "prop": "imageinfo",
        "iiprop": "url|size|extmetadata",
        "iiurlwidth": str(THUMB_WIDTH),
    }
    url = COMMONS_API + "?" + urllib.parse.urlencode(params)
    data = fetch_json(url)
    pages = data.get("query", {}).get("pages", {})
    ordered = sorted(pages.values(), key=lambda page: page.get("index", 99))
    return ordered


def candidate_url(page):
    info = (page.get("imageinfo") or [{}])[0]
    thumb = info.get("thumburl") or ""
    if not thumb:
        return None, info
    parsed = urllib.parse.urlparse(thumb)
    if parsed.netloc.lower() == "thumb.wikimedia.org":
        thumb = urllib.parse.urlunparse(parsed._replace(netloc="upload.wikimedia.org"))
    return thumb.split("?")[0], info


def title_is_usable(title):
    lowered = title.lower()
    if not lowered.endswith(IMAGE_SUFFIXES):
        return False
    if any(word in lowered for word in BLOCKED_TITLE_WORDS):
        return False
    return True


def verify_image(url):
    """Lightweight check: only the first bytes are downloaded (Wikimedia rate limits full downloads)."""
    for attempt in range(4):
        request = urllib.request.Request(
            url,
            headers={
                "User-Agent": USER_AGENT,
                "Range": f"bytes=0-{RANGE_BYTES}",
                "Accept": "image/*",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                content_type = response.headers.get("Content-Type", "")
                data = response.read()
        except urllib.error.HTTPError as error:
            if error.code in (429, 503) and attempt < 3:
                wait = 5 * (attempt + 1) * 2
                print(f"    throttled ({error.code}); retrying in {wait}s")
                time.sleep(wait)
                continue
            return False, f"download failed: {error}"
        except Exception as error:  # noqa: BLE001 - report and skip broken candidates
            return False, f"download failed: {error}"
        if not content_type.lower().startswith("image/"):
            return False, f"unexpected content type {content_type}"
        if len(data) < MIN_THUMB_BYTES:
            return False, f"image too small ({len(data)} bytes)"
        return True, f"{len(data)}+ bytes {content_type}"
    return False, "throttled after retries"


def metadata_value(info, key):
    raw = (info.get("extmetadata") or {}).get(key) or {}
    value = raw.get("value")
    if not value:
        return ""
    text = re.sub(r"<[^>]+>", " ", str(value))
    return re.sub(r"\s+", " ", text).strip()


def main():
    only = set()
    if "--only" in sys.argv:
        only = {value.strip() for value in sys.argv[sys.argv.index("--only") + 1].split(",") if value.strip()}
    cards = json.loads((DATA / "grammar-transformation-cards.json").read_text(encoding="utf-8"))["cards"]
    sentences = {}
    for card in cards:
        sentences.setdefault(card["baseScenarioId"], card["prompt"])
    bases = sorted(sentences)

    sheet_urls, sheet_index = load_sheet_urls()
    used_normalized = {normalize_url(url) for url in sheet_urls}
    sheet_image_urls = sorted(url for url in sheet_urls if is_image_url(url))
    (DATA / "grammar-sheet-image-index.json").write_text(
        json.dumps(
            {
                "spreadsheetId": "1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM",
                "generatedAt": sheet_index.get("generatedAt", ""),
                "imageUrlCount": len(sheet_image_urls),
                "imageUrls": sheet_image_urls,
            },
            ensure_ascii=False,
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )

    chosen = []
    chosen_normalized = set()
    existing_path = DATA / "grammar-web-images.json"
    existing = []
    if existing_path.exists():
        existing = json.loads(existing_path.read_text(encoding="utf-8")).get("images", [])
    if only:
        chosen = [entry for entry in existing if entry["baseId"] not in only]
        chosen_normalized = {normalize_url(entry["imageUrl"]) for entry in chosen}
    problems = []
    already = {entry["baseId"] for entry in chosen}
    for base_id in bases:
        if base_id in already:
            continue
        if base_id not in QUERIES:
            problems.append(f"{base_id}: no search query defined")
            continue
        queries = QUERIES[base_id]
        picked = None
        attempts = []
        for query in queries:
            try:
                pages = search_commons(query)
            except Exception as error:  # noqa: BLE001
                attempts.append(f"{query}: search failed ({error})")
                continue
            for page in pages:
                title = page.get("title", "")
                if not title_is_usable(title):
                    continue
                url, info = candidate_url(page)
                if not url:
                    continue
                if int(info.get("thumbwidth") or 0) < MIN_WIDTH or int(info.get("thumbheight") or 0) < MIN_HEIGHT:
                    continue
                normalized = normalize_url(url)
                if normalized in used_normalized:
                    attempts.append(f"{query}: already in WordGo Data Sheet ({title})")
                    continue
                if normalized in chosen_normalized:
                    attempts.append(f"{query}: duplicate of another sentence ({title})")
                    continue
                ok, detail = verify_image(url)
                time.sleep(REQUEST_DELAY_SECONDS)
                if not ok:
                    attempts.append(f"{query}: {title} -> {detail}")
                    continue
                picked = {
                    "baseId": base_id,
                    "sentence": sentences[base_id],
                    "query": query,
                    "title": title,
                    "imageUrl": url,
                    "sourcePage": f"https://commons.wikimedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}",
                    "license": metadata_value(info, "LicenseShortName"),
                    "artist": metadata_value(info, "Artist"),
                    "width": int(info.get("thumbwidth") or 0),
                    "height": int(info.get("thumbheight") or 0),
                }
                break
            if picked:
                break
            time.sleep(0.4)
        if not picked:
            problems.append(f"{base_id}: no usable image ({'; '.join(attempts[-3:])})")
            continue
        chosen.append(picked)
        chosen_normalized.add(normalize_url(picked["imageUrl"]))
        print(f"{base_id}: {picked['title']} -> {picked['imageUrl'][:110]}")
        time.sleep(0.3)

    if problems:
        print("\nPROBLEMS:", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
    deduped = {}
    for entry in chosen:
        deduped[entry["baseId"]] = entry
    final = [deduped[base_id] for base_id in bases if base_id in deduped]
    (DATA / "grammar-web-images.json").write_text(
        json.dumps({"generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"), "images": final}, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )
    print(f"\nwrote {len(chosen)}/{len(bases)} images; sheet image index has {len(sheet_image_urls)} URLs")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
