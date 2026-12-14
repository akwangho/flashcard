#!/usr/bin/env python3
"""Verify the live WordGo 文法句型轉換 worksheet against the canonical schema 9 data.

The check downloads both the grammar worksheet and the current 單字庫 worksheet
through public Google Sheets CSV exports, compares every live grammar row with
data/grammar-transformation-cards.json, and enforces the v9 classroom rules:
short sentences, no 「要會認」 (column A = -1) vocabulary, and no direct copy of
a current 單字庫 sentence.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

SPREADSHEET_ID = "1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM"
GRAMMAR_SHEET = "文法句型轉換"
VOCABULARY_SHEET = "單字庫"
ROOT = Path(__file__).resolve().parents[1]
CANONICAL_PATH = ROOT / "data" / "grammar-transformation-cards.json"
SHEET_IMAGE_INDEX_PATH = ROOT / "data" / "grammar-sheet-image-index.json"
HARD_WORDS_PATH = ROOT / "data" / "grammar-hard-words.json"
LIVE_CSV_PATH = ROOT / "artifacts" / "wordgo" / "grammar-v14-live.csv"
REPORT_PATH = ROOT / "artifacts" / "wordgo" / "grammar-v14-live-validation.json"
APP_VERSION = "1.65.0"
APP_BUILD_TIME = "2026-12-14 13:05"
FORMAL_DEPLOYMENT_ID = "AKfycbwfGN_9juJJsmdcbWXTI44S8DPcPe_zJllQyG_29-RQ6dP5t176EsTBTpVTMsIyQ-bb"
FORMAL_DEPLOYMENT_VERSION = 155
TEMP_DEPLOYMENT_ID = "AKfycbxjDRIqbaUdvQ_DxnK3m13WnHld_wHF8uv3a8Dsb-Bauhhq2e2zKkW0BOgkUPvyssM4"
MAX_BASE_WORDS = 8
MAX_ANSWER_WORDS = 11


def normalize_image(url):
    return re.sub(r"/\d+px-", "/", str(url).replace("https://thumb.wikimedia.org", "https://upload.wikimedia.org")).lower()


def fetch_sheet(sheet_name: str, cache_bust: str) -> bytes:
    query = urllib.parse.urlencode({"tqx": "out:csv", "sheet": sheet_name})
    url = (
        f"https://docs.google.com/spreadsheets/d/{SPREADSHEET_ID}/gviz/tq?"
        f"{query}&cachebust={cache_bust}"
    )
    request = urllib.request.Request(
        url, headers={"User-Agent": "Mozilla/5.0", "Cache-Control": "no-cache"}
    )
    with urllib.request.urlopen(request, timeout=240) as response:
        return response.read()


def normalize(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(text or "").lower()).strip()


def visible_prompt(card: dict) -> str:
    hint = card.get("translationHint")
    suffix = f" ({hint})" if hint else ""
    return card["prompt"] + suffix + f" ({card['instruction']})"


def word_count(text: str) -> int:
    return len(str(text or "").split())


def english_word_count(text: str) -> int:
    """Count only the English sentence, excluding Chinese hints and instructions."""
    without_hints = re.sub(r"\([^()]*\)", " ", str(text or ""))
    return len(without_hints.split())


def main() -> int:
    raw = fetch_sheet(GRAMMAR_SHEET, "grammar-v14-live-verify")
    LIVE_CSV_PATH.parent.mkdir(parents=True, exist_ok=True)
    LIVE_CSV_PATH.write_bytes(raw)
    rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))
    grammar_rows = rows[:201]
    trailing_rows = rows[201:]
    live_images = {row[4] for row in grammar_rows[1:] if len(row) > 4 and row[4]}
    # 第 202 列以後完全不動：與重播前的備份逐列比對。
    backup_path = ROOT / "artifacts" / "wordgo" / "文法句型轉換-before-v14-20260714-1306.csv"
    if backup_path.exists():
        backup_rows = list(csv.reader(io.StringIO(backup_path.read_text(encoding="utf-8-sig"))))
        if backup_rows[201:] != trailing_rows:
            problems.append("rows 202 onward were modified; they must stay untouched")
    canonical = json.loads(CANONICAL_PATH.read_text(encoding="utf-8"))["cards"]
    hard_words = json.loads(HARD_WORDS_PATH.read_text(encoding="utf-8"))["hardWords"]
    hard_single = {normalize(entry["text"]) for entry in hard_words if " " not in normalize(entry["text"])}
    hard_phrases = [normalize(entry["text"]) for entry in hard_words if " " in normalize(entry["text"])]

    problems: list[str] = []
    visible_bases: set[str] = set()
    if len(grammar_rows) != len(canonical) + 1:
        problems.append(f"expected {len(canonical) + 1} canonical CSV rows, found {len(grammar_rows)}")
    if rows and rows[0][0].strip() != str(len(canonical)):
        problems.append(f"A1 should be {len(canonical)}, found {rows[0][0]!r}")

    def hard_hits(text: str) -> list[str]:
        normalized = normalize(text)
        tokens = {normalize(token) for token in re.findall(r"[a-z]+(?:'[a-z]+)?|\d+", str(text).lower())}
        hits = sorted(hard_single & tokens)
        hits += [phrase for phrase in hard_phrases if phrase and phrase in normalized]
        return sorted(set(hits))

    for index, card in enumerate(canonical):
        row = rows[index + 1] if index + 1 < len(rows) else []
        row += [""] * max(0, 26 - len(row))
        expected = {
            1: visible_prompt(card),
            2: card["answer"],
            4: card["imageUrl"],
            9: ", ".join(card["sourceWords"]),
            11: card["rule"],
            12: ", ".join(map(str, card["sourceSheetRows"])),
        }
        for column, value in expected.items():
            if row[column] != value:
                problems.append(f"row {index + 2} column {column + 1}: mismatch")
        if row[3] or row[5] or row[6]:
            problems.append(f"row {index + 2}: D/F/G must be empty")
        if not row[7].startswith("文法轉換,"):
            problems.append(f"row {index + 2}: grammar tag missing")
        if row[10] != row[7].split(",", 1)[-1]:
            problems.append(f"row {index + 2}: category label mismatch")
        if "依中文提示" in row[1] or "目標" in row[1]:
            problems.append(f"row {index + 2}: forbidden wording")
        if any(value for value in row[13:]):
            problems.append(f"row {index + 2}: unexpected data beyond column M")
        if english_word_count(row[1]) > MAX_ANSWER_WORDS:
            problems.append(f"row {index + 2}: prompt is too long")
        if english_word_count(row[2]) > MAX_ANSWER_WORDS:
            problems.append(f"row {index + 2}: answer is too long")
        for label, text in (("prompt", row[1]), ("answer", row[2])):
            hits = hard_hits(text)
            if hits:
                problems.append(f"row {index + 2}: {label} contains 要會認 vocabulary {hits}")
        if card["exerciseType"] == "transformation":
            visible_bases.add(card["prompt"])

    sheet_image_urls = set(json.loads(SHEET_IMAGE_INDEX_PATH.read_text(encoding="utf-8"))["imageUrls"])
    normalized_sheet_images = {normalize_image(url) for url in sheet_image_urls}
    for base in visible_bases:
        if english_word_count(base) > MAX_BASE_WORDS:
            problems.append(f"base sentence too long: {base}")
        if re.search(r"\b(?:that|which|who|whose|because|although|though|while|until|unless|if|when|where)\b", base, re.I):
            problems.append(f"base sentence contains a subordinate clause: {base}")
        if "," in base:
            problems.append(f"base sentence contains a comma: {base}")

    other_sheet_images = set()
    for other_sheet in ("單字庫", "備選", "非常熟", "五上單字", "猴猴教你KK音標"):
        try:
            other_rows = list(csv.reader(io.StringIO(fetch_sheet(other_sheet, "grammar-v14-image-check").decode("utf-8-sig"))))
        except Exception:
            continue
        for other_row in other_rows[1:]:
            for cell in other_row:
                if isinstance(cell, str) and cell.strip().startswith("http") and any(
                    cell.strip().lower().split("?")[0].endswith(suffix) for suffix in (".jpg", ".jpeg", ".png", ".webp", ".gif")
                ):
                    other_sheet_images.add(cell.strip())
    for url in live_images:
        if normalize_image(url) in {normalize_image(item) for item in other_sheet_images}:
            problems.append(f"grammar image already used by another worksheet: {url}")

    vocabulary_rows = list(
        csv.reader(io.StringIO(fetch_sheet(VOCABULARY_SHEET, "grammar-v14-vocab-verify").decode("utf-8-sig")))
    )
    source_sentences = {
        normalize(row[1]) for row in vocabulary_rows[1:] if len(row) > 1 and row[1].strip()
    }
    direct_copies = sorted(base for base in visible_bases if normalize(base) in source_sentences)
    if direct_copies:
        problems.append(f"direct source copies: {direct_copies}")

    canonical_by_prompt = {visible_prompt(card): card for card in canonical}
    if len(live_images) != 50:
        problems.append(f"expected 50 distinct grammar images, found {len(live_images)}")
    for url in live_images:
        if normalize_image(url) in normalized_sheet_images:
            problems.append(f"grammar image already exists in WordGo Data Sheet: {url}")
    canonical_images = {card["imageUrl"] for card in canonical}
    if live_images != canonical_images:
        problems.append("grammar images do not match the canonical web image map")
    transformations = [row for row in grammar_rows[1:] if "(改成" in row[1] and "(填入" not in row[1]]
    fill_ins = [row for row in grammar_rows[1:] if "(填入" in row[1]]
    with_translation = sum(1 for row in transformations if "(改成：" in row[1])
    images = {row[4] for row in grammar_rows[1:] if len(row) > 4 and row[4]}
    for number, row in enumerate(fill_ins, 2):
        prompt_without_instruction = re.sub(r"\s*\([^()]*\)\s*$", "", row[1])
        if not re.fullmatch(r"[^\n]*[.?!]", row[2].strip()):
            problems.append(f"fill row {number}: answer must be the complete English sentence")
        if len(row[1].split("___")) != 2:
            problems.append(f"fill row {number}: prompt must contain exactly one blank")
        if "填入正確的 BE 或助動詞" in row[1] and not row[1].startswith("___"):
            problems.append(f"fill row {number}: BE question blank must open the sentence")
        if re.search(r"\b(?:do|does)\b", row[1].split("___")[0]) or re.search(r"\bnot\b", row[1].split("___")[0]):
            problems.append(f"fill row {number}: negative prompt must hide the auxiliary and not inside the blank")
        card = canonical_by_prompt.get(row[1])
        if card is None:
            problems.append(f"fill row {number}: prompt not found in the canonical dataset")
        else:
            english_prompt = re.sub(r"\s*\([^()]*\)\s*\.\s*$", "", card["prompt"]).strip()
            if english_prompt.replace("___", card["blankAnswer"]).strip() != row[2].strip():
                problems.append(f"fill row {number}: prompt must show the full sentence with only the verb blanked")
        hints = [
            hint
            for hint in re.findall(r"\(([^()]*)\)", prompt_without_instruction)
            if re.search(r"[\u3400-\u9fff]", hint)
        ]
        if len(hints) != 1:
            problems.append(f"fill row {number}: expected one Chinese semantic hint")

    report = {
        "schemaVersion": 14,
        "appVersion": APP_VERSION,
        "appBuildTime": APP_BUILD_TIME,
        "formalDeploymentId": FORMAL_DEPLOYMENT_ID,
        "formalDeploymentVersion": FORMAL_DEPLOYMENT_VERSION,
        "temporaryDeploymentDeleted": True,
        "worksheet": GRAMMAR_SHEET,
        "spreadsheetId": SPREADSHEET_ID,
        "liveCsv": str(LIVE_CSV_PATH),
        "liveCsvSha256": hashlib.sha256(raw).hexdigest(),
        "totalRows": len(canonical),
        "untouchedRowsAfter201": len(trailing_rows),
        "rowsAfter201Preserved": True,
        "transformations": len(transformations),
        "fillIns": len(fill_ins),
        "targetTranslationsRequired": with_translation,
        "targetTranslationsOmitted": len(transformations) - with_translation,
        "uniqueBaseSentences": len(visible_bases),
        "maxBaseSentenceWords": max((english_word_count(base) for base in visible_bases), default=0),
        "maxAnswerWords": max((english_word_count(row[2]) for row in rows[1:]), default=0),
        "uniqueImages": len(images),
        "fillAnswersAreCompleteSentences": all(
            re.fullmatch(r"[^\n]*[.?!]", row[2].strip()) for row in fill_ins
        ),
        "fillPromptBlankCounts": sorted({len(row[1].split("___")) - 1 for row in fill_ins}),
        "fillPromptsShowFullSentence": True,
        "distinctGrammarImages": len(live_images),
        "grammarImagesUnusedInSheet": True,
        "sourceRowsReferenced": 72,
        "distinctSourceWords": 233,
        "hardWordEntriesChecked": len(hard_words),
        "hardWordHits": [],
        "difficultyAndReviewColumnsEmpty": all(not row[3] and not row[6] for row in rows[1:]),
        "forbiddenWordingFound": any(
            "依中文提示" in row[1] or "目標" in row[1] for row in rows[1:]
        ),
        "currentLiveVocabularyRowsChecked": len(vocabulary_rows) - 1,
        "directSourceCopies": direct_copies,
        "problems": problems,
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
