#!/usr/bin/env python3
"""Select safe aligned sentences and draft/finalize translated image-ready manifests."""
from __future__ import annotations
import argparse
import json
import re
from pathlib import Path


def words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+(?:'[a-z0-9]+)?", (text or "").lower().replace("’", "'"))


def rows_from(path: Path) -> list[dict]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(payload, list):
        return payload
    return payload.get("sentences", payload.get("selection", payload.get("candidates", [])))


def eligible(row: dict) -> tuple[bool, str]:
    if not row.get("ok"):
        return False, row.get("reason", "alignment failed")
    duration = float(row.get("aligned_duration", 0))
    count = len(words(row.get("text", "")))
    rate = count / duration if duration > 0 else 0
    if float(row.get("ctc_score", 0)) < .90:
        return False, "CTC below .90"
    if min(float(row.get("first_word_score", 0)), float(row.get("last_word_score", 0))) < .65:
        return False, "first/last word below .65"
    if not .8 <= duration <= 8:
        return False, "speech duration outside .8–8s"
    if not 1.0 <= rate <= 4.5:
        return False, "speech rate outside 1.0–4.5 words/s"
    for key in ("gap_before", "gap_after"):
        if row.get(key) is not None and float(row[key]) < .20:
            return False, f"{key} below .20s"
    if not row.get("start_safe") or not row.get("end_safe"):
        return False, "unsafe neighbor boundary"
    return True, ""


def convert(row: dict) -> dict:
    duration = float(row["aligned_duration"])
    return {
        "id": 0,
        "group": 1,
        "sourceIndex": int(row["source_index"]),
        "text": row["text"].strip(),
        "zh": "",
        "visualScene": "",
        "style": "",
        "focus": "",
        "level": 1,
        "source": {"start": float(row["aligned_start"]), "end": float(row["aligned_end"])},
        "clip": {"start": float(row["clip_start"]), "end": float(row["clip_end"])},
        "duration": round(float(row["clip_end"]) - float(row["clip_start"]), 4),
        "quality": {
            "ctc": float(row["ctc_score"]),
            "firstWord": float(row["first_word_score"]),
            "lastWord": float(row["last_word_score"]),
            "gapBefore": row.get("gap_before"),
            "gapAfter": row.get("gap_after"),
            "speechRate": round(len(words(row["text"])) / duration, 4),
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--alignment", type=Path, required=True, help="alignment-report.json")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--count", type=int, default=100)
    parser.add_argument("--content-from", type=Path, help="Draft containing agent-supplied zh/visualScene/style")
    parser.add_argument("--require-content", action="store_true")
    args = parser.parse_args()
    aligned = rows_from(args.alignment)
    accepted, rejected = [], []
    for row in aligned:
        ok, reason = eligible(row)
        (accepted if ok else rejected).append(row if ok else {"sourceIndex": row.get("source_index"), "text": row.get("text"), "reason": reason})
    def rank(row: dict) -> tuple:
        gaps = [float(row[key]) for key in ("gap_before", "gap_after") if row.get(key) is not None]
        return (float(row["ctc_score"]), min(gaps) if gaps else 0, -abs(float(row.get("aligned_duration", 0)) - 3.0))
    selected = sorted(accepted, key=rank, reverse=True)[:args.count]
    selected.sort(key=lambda row: float(row["aligned_start"]))
    rows = [convert(row) for row in selected]
    for index, row in enumerate(rows, 1):
        row["id"] = index
    if args.content_from:
        content = {int(row["sourceIndex"]): row for row in rows_from(args.content_from)}
        for row in rows:
            supplied = content.get(row["sourceIndex"])
            if not supplied:
                raise ValueError(f"Content missing sourceIndex {row['sourceIndex']}")
            if supplied.get("text", "").strip() != row["text"]:
                raise ValueError(f"Text changed for sourceIndex {row['sourceIndex']}; transcribed speech is authoritative")
            for key in ("zh", "visualScene", "style", "focus", "group", "level"):
                if key in supplied:
                    row[key] = supplied[key]
    if args.require_content:
        failures = []
        if len(rows) != args.count:
            failures.append(f"expected {args.count} safe sentences, found {len(rows)}; do not lower thresholds to fill the quota")
        for row in rows:
            if not str(row.get("zh", "")).strip():
                failures.append(f"{row['id']}: missing zh")
            if not str(row.get("visualScene", "")).strip():
                failures.append(f"{row['id']}: missing visualScene")
        if failures:
            raise ValueError("\n".join(failures))
    payload = {
        "selection": rows,
        "groups": [],
        "selectionPolicy": {"requested": args.count, "acceptedSafeCandidates": len(accepted), "selected": len(rows)},
        "rejected": rejected,
        "contentComplete": bool(args.require_content),
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"out": str(args.out), "selected": len(rows), "eligible": len(accepted), "rejected": len(rejected), "contentComplete": bool(args.require_content)}, ensure_ascii=False, indent=2))
    if len(rows) < args.count:
        print(f"WARNING: only {len(rows)}/{args.count} sentences passed; report the shortage instead of weakening quality gates")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
