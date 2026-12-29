#!/usr/bin/env python3
"""Append a WordGo listening worksheet through a self-removing Apps Script bridge."""
from __future__ import annotations
import argparse
import json
import re
import secrets
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

DEPLOYMENT_ID = "AKfycbwfGN_9juJJsmdcbWXTI44S8DPcPe_zJllQyG_29-RQ6dP5t176EsTBTpVTMsIyQ-bb"
ACTION = "wordgo-media-maintenance"
MARKER = "      var action = e && e.parameter ? e.parameter.action : null;\n"


def inject_do_get(source: str) -> str:
    if "wordgoMediaMaintenance_" in source:
        raise RuntimeError("code.gs already contains a media maintenance bridge")
    if source.count(MARKER) != 1:
        raise RuntimeError("Expected exactly one doGet action declaration in code.gs")
    return source.replace(MARKER, MARKER + f"      if (action === '{ACTION}') {{ return wordgoMediaMaintenance_(e); }}\n", 1)


def render_gas(payload: dict, token: str) -> str:
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    template = """// TEMPORARY FILE — sheet_bridge.py removes this after verification.
var WORDGO_MEDIA_TOKEN = __WORDGO_TOKEN__;
var WORDGO_MEDIA_PAYLOAD = __WORDGO_PAYLOAD__;
function wordgoMediaJson_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
function wordgoMediaCleanValues_(values) {
  return values.map(function(row) {
    return row.map(function(value) { return Object.prototype.toString.call(value) === '[object Object]' ? '' : value; });
  });
}
function wordgoMediaHash_(values) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(values), Utilities.Charset.UTF_8);
  return digest.map(function(value) { return ('0' + ((value + 256) % 256).toString(16)).slice(-2); }).join('');
}
function wordgoMediaPrefixHash_(sheet, rowCount) {
  if (rowCount <= 0) return wordgoMediaHash_([]);
  return wordgoMediaHash_(wordgoMediaCleanValues_(sheet.getRange(2, 1, rowCount, 9).getValues()));
}
function wordgoMediaVerify_(previousRowCount, previousHash) {
  var p = WORDGO_MEDIA_PAYLOAD;
  var sheet = SpreadsheetApp.openById(p.spreadsheetId).getSheetByName(p.worksheet);
  if (!sheet) return { success: false, error: 'worksheet not found', worksheet: p.worksheet };
  var count = Math.max(0, sheet.getLastRow() - 1);
  var expectedTotal = previousRowCount + p.rows.length;
  var failures = [];
  if (count !== expectedTotal) failures.push('rowCount ' + count + ' != ' + expectedTotal);
  if (Number(sheet.getRange(1, 1).getValue()) !== expectedTotal) failures.push('A1 count mismatch');
  if (wordgoMediaPrefixHash_(sheet, previousRowCount) !== previousHash) failures.push('existing rows changed');
  var appendedStartRow = previousRowCount + 2;
  var appendedAudioUrlCount = 0, appendedImageUrlCount = 0, appendedEnglishCount = 0;
  var totalAudioUrlCount = 0, totalImageUrlCount = 0, totalEnglishCount = 0;
  if (count > 0) {
    wordgoMediaCleanValues_(sheet.getRange(2, 1, count, 9).getValues()).forEach(function(row) {
      if (row[1]) totalEnglishCount++;
      if (row[4]) totalImageUrlCount++;
      if (row[8]) totalAudioUrlCount++;
    });
  }
  var actual = wordgoMediaCleanValues_(sheet.getRange(appendedStartRow, 1, p.rows.length, 9).getValues());
  for (var i = 0; i < p.rows.length; i++) {
    var expected = p.rows[i];
    [1, 2, 4, 8].forEach(function(column) {
      if (String(actual[i][column] || '') !== String(expected[column] || '')) failures.push('row ' + (appendedStartRow + i) + ' column ' + (column + 1));
    });
    if (actual[i][1]) appendedEnglishCount++;
    if (actual[i][4]) appendedImageUrlCount++;
    if (actual[i][8]) appendedAudioUrlCount++;
  }
  if (appendedEnglishCount !== p.rows.length) failures.push('appended English count mismatch');
  if (appendedImageUrlCount !== p.rows.length) failures.push('appended image URL count mismatch');
  if (appendedAudioUrlCount !== p.rows.length) failures.push('appended audio URL count mismatch');
  return {
    success: failures.length === 0,
    appendVerified: failures.length === 0,
    spreadsheetName: SpreadsheetApp.openById(p.spreadsheetId).getName(),
    sheetName: p.worksheet,
    rowCount: count,
    previousRowCount: previousRowCount,
    appendedRowCount: p.rows.length,
    appendedStartRow: appendedStartRow,
    a1Count: sheet.getRange(1, 1).getValue(),
    imageUrlCount: appendedImageUrlCount,
    audioUrlCount: appendedAudioUrlCount,
    englishCount: appendedEnglishCount,
    totalImageUrlCount: totalImageUrlCount,
    totalAudioUrlCount: totalAudioUrlCount,
    totalEnglishCount: totalEnglishCount,
    failures: failures.slice(0, 30)
  };
}
function wordgoMediaMaintenance_(e) {
  try {
    if (!e || !e.parameter || e.parameter.token !== WORDGO_MEDIA_TOKEN) return wordgoMediaJson_({ success: false, error: 'invalid maintenance token' });
    var mode = e.parameter.mode || 'verify';
    var p = WORDGO_MEDIA_PAYLOAD;
    var spreadsheet = SpreadsheetApp.openById(p.spreadsheetId);
    var sheet = spreadsheet.getSheetByName(p.worksheet);
    if (mode === 'backup') {
      var oldValues = [];
      if (sheet && sheet.getLastRow() > 0) oldValues = wordgoMediaCleanValues_(sheet.getRange(1, 1, sheet.getLastRow(), 9).getValues());
      var backedUpRowCount = sheet ? Math.max(0, sheet.getLastRow() - 1) : 0;
      return wordgoMediaJson_({
        success: true,
        worksheetExisted: !!sheet,
        previousRowCount: backedUpRowCount,
        previousHash: wordgoMediaHash_(oldValues.slice(1)),
        values: oldValues
      });
    }
    var previousRowCount = Number(e.parameter.previousRowCount);
    var previousHash = String(e.parameter.previousHash || '');
    if (!Number.isFinite(previousRowCount) || previousRowCount < 0 || Math.floor(previousRowCount) !== previousRowCount || !/^[0-9a-f]{64}$/.test(previousHash)) {
      return wordgoMediaJson_({ success: false, error: 'invalid append verification state' });
    }
    if (mode === 'verify') return wordgoMediaJson_(wordgoMediaVerify_(previousRowCount, previousHash));
    if (mode !== 'write') return wordgoMediaJson_({ success: false, error: 'unknown mode' });
    if (sheet) {
      if (Math.max(0, sheet.getLastRow() - 1) !== previousRowCount || wordgoMediaPrefixHash_(sheet, previousRowCount) !== previousHash) {
        throw new Error('Worksheet changed after backup; refusing to append');
      }
    } else if (previousRowCount !== 0) {
      throw new Error('Worksheet disappeared after backup');
    }
    var existing = {};
    if (sheet && previousRowCount > 0) {
      sheet.getRange(2, 1, previousRowCount, 9).getValues().forEach(function(row) {
        if (row[1]) existing[String(row[1]).trim().toLowerCase()] = [row[3], row[6]];
      });
    }
    if (!sheet) sheet = spreadsheet.insertSheet(p.worksheet);
    var rows = p.rows.map(function(row) {
      var old = existing[String(row[1]).trim().toLowerCase()];
      var copy = row.slice();
      if (old) { copy[3] = old[0]; copy[6] = old[1]; }
      return copy;
    });
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, 9).setValues([[0, '單字', '翻譯', '不熟程度', '圖片URL', '圖片', '最後複習日期', '標籤', '音檔URL']]);
    }
    var appendedStartRow = previousRowCount + 2;
    sheet.getRange(appendedStartRow, 1, rows.length, 9).setValues(rows);
    sheet.getRange(1, 1).setValue(previousRowCount + rows.length);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, 9).setFontWeight('bold').setBackground('#d9eaf7');
    sheet.getRange(appendedStartRow, 2, rows.length, 8).setWrap(true).setVerticalAlignment('top');
    [70, 460, 360, 90, 300, 100, 130, 170, 390].forEach(function(width, index) { sheet.setColumnWidth(index + 1, width); });
    return wordgoMediaJson_(wordgoMediaVerify_(previousRowCount, previousHash));
  } catch (error) {
    return wordgoMediaJson_({ success: false, error: error.message, stack: error.stack });
  }
}
"""
    return template.replace("__WORDGO_TOKEN__", json.dumps(token)).replace("__WORDGO_PAYLOAD__", data)


def clasp(repo: Path, *arguments: str) -> None:
    subprocess.run(["bash", "scripts/run-clasp.sh", *arguments], cwd=repo, check=True)


def deploy(repo: Path, deployment: str, description: str) -> None:
    clasp(repo, "push")
    clasp(repo, "deploy", "--deploymentId", deployment, "--description", description)


def request_json(deployment: str, token: str, mode: str, parameters: dict | None = None) -> dict:
    query_values = {"action": ACTION, "token": token, "mode": mode}
    if parameters:
        query_values.update(parameters)
    query = urllib.parse.urlencode(query_values)
    url = f"https://script.google.com/macros/s/{deployment}/exec?{query}"
    last = None
    for attempt in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "WordGo-listening-authoring/1.0"}), timeout=120) as response:
                body = response.read().decode("utf-8")
            result = json.loads(body)
            if not result.get("success"):
                raise RuntimeError(f"Sheet bridge {mode} failed: {result}")
            return result
        except Exception as exc:
            last = exc
            if attempt < 5:
                time.sleep(10)
    raise RuntimeError(f"Sheet bridge {mode} failed after retries: {last}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--payload", type=Path, required=True)
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[4])
    parser.add_argument("--deployment-id", default=DEPLOYMENT_ID)
    parser.add_argument("--dry-run", action="store_true", help="Validate locally without changing Apps Script or Sheets")
    args = parser.parse_args()
    payload = json.loads(args.payload.read_text(encoding="utf-8"))
    if not payload.get("worksheet", "").startswith("聽力"):
        raise ValueError("worksheet must begin with 聽力 so the app recognizes real-audio cards")
    if not payload.get("onlineVerified"):
        raise ValueError("Public media URLs must be verified before worksheet writing")
    if not payload.get("rows") or payload.get("rowCount") != len(payload["rows"]):
        raise ValueError("Invalid or empty sheet rows")
    repo = args.repo.resolve()
    code_path = repo / "code.gs"
    temporary_path = repo / "wordgoMediaMaintenance.gs"
    original = code_path.read_text(encoding="utf-8")
    injected = inject_do_get(original)
    if temporary_path.exists():
        raise RuntimeError(f"Refusing to overwrite existing {temporary_path}")
    if args.dry_run:
        print(json.dumps({"ok": True, "dryRun": True, "worksheet": payload["worksheet"], "rows": len(payload["rows"]), "repo": str(repo)}, ensure_ascii=False, indent=2))
        return 0
    token = secrets.token_urlsafe(32)
    backup_path = args.payload.parent / "sheet-backup.json"
    code_backup_path = args.payload.parent / "code.gs.before-media-bridge"
    result_path = args.payload.parent / "sheet-result.json"
    code_backup_path.write_text(original, encoding="utf-8")
    primary_error = None
    result = None
    try:
        code_path.write_text(injected, encoding="utf-8")
        temporary_path.write_text(render_gas(payload, token), encoding="utf-8")
        deploy(repo, args.deployment_id, "Temporary WordGo media worksheet maintenance")
        backup = request_json(args.deployment_id, token, "backup")
        backup_path.write_text(json.dumps(backup, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        old_values = backup.get("values", [])
        previous_row_count = int(backup.get("previousRowCount", max(0, len(old_values) - 1)))
        previous_hash = str(backup.get("previousHash", ""))
        if not re.fullmatch(r"[0-9a-f]{64}", previous_hash):
            raise RuntimeError("Backup did not return a valid existing-row hash")
        append_state = {"previousRowCount": previous_row_count, "previousHash": previous_hash}
        request_json(args.deployment_id, token, "write", append_state)
        result = request_json(args.deployment_id, token, "verify", append_state)
        expected_total = previous_row_count + len(payload["rows"])
        expected_fields = {
            "appendVerified": True,
            "rowCount": expected_total,
            "previousRowCount": previous_row_count,
            "appendedRowCount": len(payload["rows"]),
            "a1Count": expected_total,
            "englishCount": len(payload["rows"]),
            "imageUrlCount": len(payload["rows"]),
            "audioUrlCount": len(payload["rows"]),
        }
        mismatches = [f"{key}: {result.get(key)!r} != {value!r}" for key, value in expected_fields.items() if result.get(key) != value]
        if mismatches:
            raise RuntimeError("Sheet append verification metadata failed: " + "; ".join(mismatches))
    except Exception as exc:
        primary_error = exc
    cleanup_error = None
    try:
        if code_path.read_text(encoding="utf-8") != injected:
            raise RuntimeError("code.gs changed concurrently; refusing to overwrite it during cleanup")
        code_path.write_text(original, encoding="utf-8")
        temporary_path.unlink(missing_ok=True)
        deploy(repo, args.deployment_id, "Flashcard app release")
        query = urllib.parse.urlencode({"action": ACTION, "token": token, "mode": "verify"})
        with urllib.request.urlopen(f"https://script.google.com/macros/s/{args.deployment_id}/exec?{query}", timeout=120) as response:
            body = response.read().decode("utf-8", "replace")
        try:
            leftover = json.loads(body)
        except json.JSONDecodeError:
            leftover = None
        if leftover is not None or "wordgoMediaMaintenance_" in code_path.read_text(encoding="utf-8") or temporary_path.exists():
            raise RuntimeError("Temporary maintenance endpoint did not pass cleanup verification")
    except Exception as exc:
        cleanup_error = exc
    if primary_error or cleanup_error:
        raise RuntimeError(f"primary={primary_error}; cleanup={cleanup_error}")
    result["temporaryBridgeRemoved"] = True
    result["backup"] = str(backup_path)
    result["appsScriptBackup"] = str(code_backup_path)
    result_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
