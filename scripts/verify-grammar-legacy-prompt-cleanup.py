#!/usr/bin/env python3
"""Verify the live WordGo 文法句型轉換 legacy prompt cleanup.

The immediate pre-change CSV is the source of truth for preservation. Rows
2–201 must remain byte-for-byte identical. In rows 202+, only column B may
change, and its expected value is the original prompt with the trailing
full-sentence fill instruction (and its immediately preceding period)
removed.
"""

from __future__ import annotations

import argparse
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
ROOT = Path(__file__).resolve().parents[1]
DEFAULT_BACKUP = ROOT / "artifacts" / "wordgo" / "文法句型轉換-before-prompt-cleanup-20261217-2150.csv"
LIVE_CSV_PATH = ROOT / "artifacts" / "wordgo" / "grammar-v15-live.csv"
REPORT_PATH = ROOT / "artifacts" / "wordgo" / "grammar-v15-live-validation.json"
FILL_INSTRUCTION_PATTERN = re.compile(
    r"\s*\.?\s*\(填入正確(?:的 BE 或助動詞|動詞形式)\)\s*$"
)


def fetch_sheet(sheet_name: str) -> bytes:
    query = urllib.parse.urlencode({"tqx": "out:csv", "sheet": sheet_name})
    url = f"https://docs.google.com/spreadsheets/d/{SPREADSHEET_ID}/gviz/tq?{query}"
    request = urllib.request.Request(
        url, headers={"User-Agent": "Mozilla/5.0", "Cache-Control": "no-cache"}
    )
    with urllib.request.urlopen(request, timeout=240) as response:
        return response.read()


def read_csv_bytes(raw: bytes) -> list[list[str]]:
    return list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))


def clean_legacy_prompt(prompt: str) -> str:
    return FILL_INSTRUCTION_PATTERN.sub("", prompt)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--backup", type=Path, default=DEFAULT_BACKUP)
    args = parser.parse_args()

    problems: list[str] = []
    if not args.backup.exists():
        problems.append(f"backup not found: {args.backup}")
        backup_rows: list[list[str]] = []
    else:
        backup_rows = read_csv_bytes(args.backup.read_bytes())

    live_raw = fetch_sheet(GRAMMAR_SHEET)
    LIVE_CSV_PATH.parent.mkdir(parents=True, exist_ok=True)
    LIVE_CSV_PATH.write_bytes(live_raw)
    live_rows = read_csv_bytes(live_raw)

    if len(live_rows) != 401:
        problems.append(f"expected 401 CSV rows, found {len(live_rows)}")
    if live_rows and live_rows[0][0].strip() != "200":
        problems.append(f"A1 should be 200, found {live_rows[0][0]!r}")

    canonical_changed = 0
    trailing_changed = 0
    unexpected_trailing = 0
    if backup_rows:
        if len(backup_rows) != len(live_rows):
            problems.append(
                f"backup/live row counts differ: {len(backup_rows)} != {len(live_rows)}"
            )
        comparison_rows = min(len(backup_rows), len(live_rows))
        for index in range(1, comparison_rows):
            before = backup_rows[index]
            after = live_rows[index]
            width = max(len(before), len(after))
            before += [""] * (width - len(before))
            after += [""] * (width - len(after))
            sheet_row = index + 1
            if sheet_row <= 201:
                if before != after:
                    canonical_changed += 1
                continue

            expected = before.copy()
            expected[1] = clean_legacy_prompt(before[1])
            if expected != after:
                unexpected_trailing += 1
            if before[1] != after[1]:
                trailing_changed += 1

    canonical_fill_instructions = sum(
        1 for row in live_rows[1:201] if len(row) > 1 and "(填入正確" in row[1]
    )
    trailing_fill_instructions = sum(
        1 for row in live_rows[201:] if len(row) > 1 and "(填入正確" in row[1]
    )
    trailing_blank_prompts = sum(
        1 for row in live_rows[201:] if len(row) > 1 and "___" in row[1]
    )

    if canonical_changed:
        problems.append(f"{canonical_changed} canonical row(s) in rows 2–201 changed")
    if trailing_changed != 100:
        problems.append(f"expected 100 changed legacy prompts, found {trailing_changed}")
    if unexpected_trailing:
        problems.append(
            f"{unexpected_trailing} legacy row(s) differ outside the expected column-B cleanup"
        )
    if canonical_fill_instructions != 100:
        problems.append(
            f"expected 100 retained canonical fill instructions, found {canonical_fill_instructions}"
        )
    if trailing_fill_instructions != 0:
        problems.append(
            f"expected no legacy fill instructions, found {trailing_fill_instructions}"
        )
    if trailing_blank_prompts != 100:
        problems.append(f"expected 100 legacy blank prompts, found {trailing_blank_prompts}")

    report = {
        "schemaVersion": 15,
        "worksheet": f"WordGo Data Sheet / {GRAMMAR_SHEET}",
        "spreadsheetId": SPREADSHEET_ID,
        "backup": str(args.backup),
        "liveCsv": str(LIVE_CSV_PATH),
        "liveCsvSha256": hashlib.sha256(live_raw).hexdigest(),
        "canonicalRows": 200,
        "legacyRows": 200,
        "canonicalRowsChanged": canonical_changed,
        "legacyFillPromptsChanged": trailing_changed,
        "canonicalFillInstructionsRetained": canonical_fill_instructions,
        "legacyFillInstructionsRemaining": trailing_fill_instructions,
        "legacyBlankPrompts": trailing_blank_prompts,
        "problems": problems,
    }
    REPORT_PATH.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
