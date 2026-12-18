#!/usr/bin/env python3
"""Verify the live 文法句型轉換 semantic-logic corrections.

The immediate pre-change CSV is used to prove that only the audited B/C cells
changed. The correction manifest supplies the exact expected values.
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


ROOT = Path(__file__).resolve().parents[1]
SPREADSHEET_ID = "1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM"
GRAMMAR_SHEET = "文法句型轉換"
MANIFEST_PATH = ROOT / "data" / "grammar-semantic-corrections.json"
DEFAULT_BACKUP = ROOT / "artifacts" / "wordgo" / "文法句型轉換-before-semantic-fix-20261218-2055.csv"
LIVE_CSV_PATH = ROOT / "artifacts" / "wordgo" / "grammar-semantic-corrections-live.csv"
REPORT_PATH = ROOT / "artifacts" / "wordgo" / "grammar-semantic-corrections-validation.json"
INVALID_BARE_BENEFIT_SUBJECT = re.compile(
    r"^(?:fruit|fruits|vegetable|vegetables|food|foods|rice|water)\s+"
    r"(?:is|was|are|were|will be)\s+(?:healthy|good|important|bad)\s+"
    r"for\s+(?:our|your)\s+(?:body|health)\b",
    re.IGNORECASE,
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


def normalize_row(row: list[str], width: int) -> list[str]:
    return row + [""] * (width - len(row))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--backup", type=Path, default=DEFAULT_BACKUP)
    args = parser.parse_args()

    problems: list[str] = []
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    corrections = manifest["corrections"]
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
        problems.append(f"expected 401 CSV records, found {len(live_rows)}")
    if live_rows and live_rows[0][0].strip() != "200":
        problems.append(f"A1 should be 200, found {live_rows[0][0]!r}")

    changed_cells = 0
    unexpected_changes = 0
    if backup_rows:
        if len(backup_rows) != len(live_rows):
            problems.append(
                f"backup/live record counts differ: {len(backup_rows)} != {len(live_rows)}"
            )
        comparison_rows = min(len(backup_rows), len(live_rows))
        for index in range(1, comparison_rows):
            sheet_row = index + 1
            before = normalize_row(backup_rows[index], max(len(backup_rows[index]), len(live_rows[index])))
            after = normalize_row(live_rows[index], max(len(backup_rows[index]), len(live_rows[index])))
            correction = next((item for item in corrections if item["row"] == sheet_row), None)
            expected = before.copy()
            if correction:
                expected[1] = correction["newPrompt"]
                expected[2] = correction["newAnswer"]
                changed_cells += sum(1 for column in range(len(expected)) if before[column] != after[column])
            if expected != after:
                unexpected_changes += 1
                problems.append(f"row {sheet_row} contains changes outside the audited correction")
    for correction in corrections:
        row_number = correction["row"]
        if row_number >= len(live_rows):
            problems.append(f"correction row {row_number} is outside the live worksheet")
            continue
        live = live_rows[row_number - 1]
        if len(live) < 3 or live[1] != correction["newPrompt"] or live[2] != correction["newAnswer"]:
            problems.append(f"row {row_number} does not contain the expected corrected B/C values")

    bare_benefit_hits = []
    for row_number, row in enumerate(live_rows[1:], 2):
        prompt = row[1] if len(row) > 1 else ""
        answer = row[2] if len(row) > 2 else ""
        if INVALID_BARE_BENEFIT_SUBJECT.search(prompt) or INVALID_BARE_BENEFIT_SUBJECT.search(answer):
            bare_benefit_hits.append(row_number)
    if bare_benefit_hits:
        problems.append(
            "bare food subjects remain in human-health benefit predicates at rows "
            + ", ".join(map(str, bare_benefit_hits))
        )

    report = {
        "schemaVersion": manifest["schemaVersion"],
        "worksheet": f"WordGo Data Sheet / {GRAMMAR_SHEET}",
        "spreadsheetId": SPREADSHEET_ID,
        "backup": str(args.backup),
        "liveCsv": str(LIVE_CSV_PATH),
        "liveCsvSha256": hashlib.sha256(live_raw).hexdigest(),
        "auditedCorrections": len(corrections),
        "correctedRows": len(corrections),
        "changedCells": changed_cells,
        "unexpectedChangedRows": unexpected_changes,
        "bareBenefitSubjectRows": bare_benefit_hits,
        "problems": problems,
    }
    REPORT_PATH.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
