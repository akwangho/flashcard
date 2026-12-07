#!/usr/bin/env python3
"""Write a WordGo listening worksheet through a self-removing Apps Script bridge."""
from __future__ import annotations
import argparse
import json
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
    return f"""// TEMPORARY FILE — sheet_bridge.py removes this after verification.
var WORDGO_MEDIA_TOKEN = {json.dumps(token)};
var WORDGO_MEDIA_PAYLOAD = {data};
function wordgoMediaJson_(value) {{
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}}
function wordgoMediaVerify_() {{
  var p = WORDGO_MEDIA_PAYLOAD;
  var sheet = SpreadsheetApp.openById(p.spreadsheetId).getSheetByName(p.worksheet);
  if (!sheet) return {{ success: false, error: 'worksheet not found', worksheet: p.worksheet }};
  var count = Math.max(0, sheet.getLastRow() - 1);
  var failures = [];
  if (count !== p.rows.length) failures.push('rowCount ' + count + ' != ' + p.rows.length);
  if (Number(sheet.getRange(1, 1).getValue()) !== p.rows.length) failures.push('A1 count mismatch');
  var audioUrlCount = 0, imageUrlCount = 0;
  if (count > 0) {{
    var actual = sheet.getRange(2, 1, count, 9).getValues();
    var limit = Math.min(count, p.rows.length);
    for (var i = 0; i < limit; i++) {{
      var expected = p.rows[i];
      [1, 2, 4, 8].forEach(function(column) {{
        if (String(actual[i][column] || '') !== String(expected[column] || '')) failures.push('row ' + (i + 2) + ' column ' + (column + 1));
      }});
      if (actual[i][4]) imageUrlCount++;
      if (actual[i][8]) audioUrlCount++;
    }}
  }}
  return {{ success: failures.length === 0, spreadsheetName: SpreadsheetApp.openById(p.spreadsheetId).getName(), sheetName: p.worksheet, rowCount: count, a1Count: sheet.getRange(1, 1).getValue(), imageUrlCount: imageUrlCount, audioUrlCount: audioUrlCount, failures: failures.slice(0, 30) }};
}}
function wordgoMediaMaintenance_(e) {{
  try {{
    if (!e || !e.parameter || e.parameter.token !== WORDGO_MEDIA_TOKEN) return wordgoMediaJson_({{ success: false, error: 'invalid maintenance token' }});
    var mode = e.parameter.mode || 'verify';
    var p = WORDGO_MEDIA_PAYLOAD;
    var spreadsheet = SpreadsheetApp.openById(p.spreadsheetId);
    var sheet = spreadsheet.getSheetByName(p.worksheet);
    if (mode === 'backup') {{
      var oldValues = [];
      if (sheet && sheet.getLastRow() > 0) {{
        oldValues = sheet.getRange(1, 1, sheet.getLastRow(), 9).getValues().map(function(row) {{
          return row.map(function(value) {{ return Object.prototype.toString.call(value) === '[object Object]' ? '' : value; }});
        }});
      }}
      return wordgoMediaJson_({{ success: true, worksheetExisted: !!sheet, values: oldValues }});
    }}
    if (mode === 'verify') return wordgoMediaJson_(wordgoMediaVerify_());
    if (mode !== 'write') return wordgoMediaJson_({{ success: false, error: 'unknown mode' }});
    var existing = {{}};
    if (sheet && sheet.getLastRow() > 1) {{
      sheet.getRange(2, 1, sheet.getLastRow() - 1, 9).getValues().forEach(function(row) {{
        if (row[1]) existing[String(row[1]).trim().toLowerCase()] = [row[3], row[6]];
      }});
    }}
    if (!sheet) sheet = spreadsheet.insertSheet(p.worksheet);
    var rows = p.rows.map(function(row) {{
      var old = existing[String(row[1]).trim().toLowerCase()];
      var copy = row.slice();
      if (old) {{ copy[3] = old[0]; copy[6] = old[1]; }}
      return copy;
    }});
    sheet.clearContents();
    sheet.getRange(1, 1, 1, 9).setValues([[p.rows.length, '單字', '翻譯', '不熟程度', '圖片URL', '圖片', '最後複習日期', '標籤', '音檔URL']]);
    sheet.getRange(2, 1, rows.length, 9).setValues(rows);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, 9).setFontWeight('bold').setBackground('#d9eaf7');
    sheet.getRange(2, 2, rows.length, 8).setWrap(true).setVerticalAlignment('top');
    [70, 460, 360, 90, 300, 100, 130, 170, 390].forEach(function(width, index) {{ sheet.setColumnWidth(index + 1, width); }});
    return wordgoMediaJson_(wordgoMediaVerify_());
  }} catch (error) {{
    return wordgoMediaJson_({{ success: false, error: error.message, stack: error.stack }});
  }}
}}
"""


def clasp(repo: Path, *arguments: str) -> None:
    subprocess.run(["bash", "scripts/run-clasp.sh", *arguments], cwd=repo, check=True)


def deploy(repo: Path, deployment: str, description: str) -> None:
    clasp(repo, "push")
    clasp(repo, "deploy", "--deploymentId", deployment, "--description", description)


def request_json(deployment: str, token: str, mode: str) -> dict:
    query = urllib.parse.urlencode({"action": ACTION, "token": token, "mode": mode})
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
        request_json(args.deployment_id, token, "write")
        result = request_json(args.deployment_id, token, "verify")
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
