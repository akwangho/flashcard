#!/usr/bin/env python3
"""Align candidate sentences with anchored MMS_FA CTC word spans.

Inputs are a mono 16-bit/16 kHz WAV and candidate JSON. Candidate times are
search hints, never the output cut times. See the parent SKILL.md for thresholds.
"""
from __future__ import annotations
import argparse
import json
import re
import sys
import wave
from pathlib import Path
import numpy as np

SR = 16000
STRIDE = 0.02
CHUNK_SEC = 30.0
PAD_SEC = 0.6


def words_for(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+(?:'[a-z0-9]+)?", text.lower().replace("’", "'"))


def chars_for(text: str, dictionary: dict) -> list[str]:
    return [c for c in text.lower() if c in dictionary and c not in ("-", "*")]


def load_pcm(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as wav:
        if (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) != (SR, 1, 2):
            raise ValueError("WAV must be mono 16-bit 16 kHz PCM")
        return np.frombuffer(wav.readframes(wav.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0


def load_json_rows(path: Path) -> list[dict]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(payload, dict):
        payload = payload.get("sentences", payload.get("candidates", []))
    rows = []
    for i, row in enumerate(payload):
        row = dict(row)
        row["source_index"] = int(row.get("source_index", row.get("sourceIndex", i)))
        row["start"] = float(row["start"]); row["end"] = float(row["end"])
        rows.append(row)
    return sorted(rows, key=lambda r: r["start"])


def load_tsv_rows(path: Path | None, candidates: list[dict]) -> list[dict]:
    if not path:
        return candidates
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        parts = line.split("\t")
        if len(parts) < 5:
            continue
        try:
            rows.append({"source_index": int(parts[0]), "start": float(parts[1]),
                         "end": float(parts[2]), "text": parts[-1].strip()})
        except (ValueError, IndexError):
            continue
    return sorted(rows, key=lambda r: r["start"])


def compute_emission(model, pcm: np.ndarray):
    import torch
    total = len(pcm) / SR
    pieces = []
    for core_start in np.arange(0, total, CHUNK_SEC):
        core_end = min(total, float(core_start + CHUNK_SEC))
        a = max(0.0, float(core_start) - PAD_SEC)
        b = min(total, core_end + PAD_SEC)
        waveform = torch.from_numpy(pcm[int(a * SR):int(b * SR)]).unsqueeze(0)
        with torch.inference_mode():
            emission, _ = model(waveform)
        emission = emission[0]
        left = int(round((core_start - a) / STRIDE))
        length = int(round((core_end - core_start) / STRIDE))
        pieces.append(emission[left:left + length])
        print(f"emission {core_end:.1f}/{total:.1f}s", file=sys.stderr, flush=True)
    return torch.cat(pieces, dim=0)


def rms(pcm: np.ndarray, start: float, end: float) -> float:
    a, b = max(0, int(start * SR)), min(len(pcm), int(end * SR))
    return float(np.sqrt(np.mean(pcm[a:b] ** 2) + 1e-12)) if b > a else 0.0


def align_candidate(candidate: dict, previous: dict | None, following: dict | None,
                    emission, dictionary: dict, pcm: np.ndarray) -> dict:
    import torch
    import torchaudio.functional as F
    total = len(pcm) / SR
    if previous and candidate["start"] - previous["end"] > 1.4:
        previous = None
    if following and following["start"] - candidate["end"] > 1.4:
        following = None
    segments = [row for row in (previous, candidate, following) if row]
    window_start = max(0.0, min(row["start"] for row in segments) - .70)
    window_end = min(total, max(row["end"] for row in segments) + .70)
    f0 = max(0, int(round(window_start / STRIDE)))
    f1 = min(emission.shape[0], int(round(window_end / STRIDE)))
    chars, owners = [], []
    for owner, row in enumerate(segments):
        for char in chars_for(row["text"], dictionary):
            chars.append(char); owners.append(owner)
    if not chars:
        return {**candidate, "ok": False, "reason": "no alignable characters"}
    target = torch.tensor([[dictionary[c] for c in chars]], dtype=torch.int32)
    try:
        aligned, scores = F.forced_align(emission[f0:f1].unsqueeze(0), target, blank=0)
    except Exception as exc:
        return {**candidate, "ok": False, "reason": f"align error: {exc}"}
    spans = F.merge_tokens(aligned[0], scores[0].exp())
    if len(spans) != len(chars):
        return {**candidate, "ok": False, "reason": "span mismatch"}
    probabilities = scores[0].exp().clamp(min=1e-8)
    by_owner: dict[int, list[dict]] = {i: [] for i in range(len(segments))}
    cursor = 0
    for owner, row in enumerate(segments):
        for word in words_for(row["text"]):
            n = len(chars_for(word, dictionary))
            if not n:
                continue
            span, probs = spans[cursor:cursor + n], probabilities[cursor:cursor + n]
            cursor += n
            by_owner[owner].append({
                "word": word,
                "start": round(window_start + float(span[0].start) * STRIDE, 4),
                "end": round(window_start + float(span[-1].end) * STRIDE, 4),
                "score": round(float(probs.mean()), 4),
            })
    current_owner = 1 if previous else 0
    words = by_owner[current_owner]
    if not words:
        return {**candidate, "ok": False, "reason": "no word spans"}
    first, last = words[0], words[-1]
    previous_words = by_owner.get(0, []) if previous else []
    next_words = by_owner.get(current_owner + 1, []) if following else []
    previous_end = previous_words[-1]["end"] if previous_words else None
    next_start = next_words[0]["start"] if next_words else None
    gap_before = first["start"] - previous_end if previous_end is not None else None
    gap_after = next_start - last["end"] if next_start is not None else None
    clip_start, clip_end = max(0.0, first["start"] - .055), min(total, last["end"] + .075)
    start_safe = end_safe = True
    if previous_end is not None:
        start_safe = clip_start >= previous_end + .015
        clip_start = max(clip_start, previous_end + .015)
    if next_start is not None:
        end_safe = clip_end <= next_start - .025
        clip_end = min(clip_end, next_start - .025)
    if clip_end < last["end"] + .01:
        end_safe = False
        clip_end = last["end"] + .01
    before = rms(pcm, first["start"] - .30, first["start"] - .08)
    after = rms(pcm, last["end"] + .06, last["end"] + .32)
    inside = rms(pcm, first["start"], last["end"])
    return {
        **candidate, "ok": True, "words": words,
        "aligned_start": first["start"], "aligned_end": last["end"],
        "clip_start": round(clip_start, 4), "clip_end": round(clip_end, 4),
        "aligned_duration": round(last["end"] - first["start"], 4),
        "clip_duration": round(clip_end - clip_start, 4),
        "ctc_score": round(float(np.mean([w["score"] for w in words])), 4),
        "first_word_score": first["score"], "last_word_score": last["score"],
        "before_ratio": round(before / max(inside, .001), 3),
        "after_ratio": round(after / max(inside, .001), 3),
        "previous_text": previous["text"] if previous else None,
        "next_text": following["text"] if following else None,
        "previous_end": previous_end, "next_start": next_start,
        "gap_before": round(gap_before, 4) if gap_before is not None else None,
        "gap_after": round(gap_after, 4) if gap_after is not None else None,
        "start_safe": start_safe, "end_safe": end_safe,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wav", type=Path, required=True)
    parser.add_argument("--candidates", type=Path, required=True)
    parser.add_argument("--rows", type=Path, help="Optional complete sentence TSV for anchors")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--reuse-emission", action="store_true")
    args = parser.parse_args()
    import torch
    import torchaudio
    args.out.mkdir(parents=True, exist_ok=True)
    candidates = load_json_rows(args.candidates)
    if args.limit:
        candidates = candidates[:args.limit]
    rows = load_tsv_rows(args.rows, candidates)
    by_source = {row["source_index"]: i for i, row in enumerate(rows)}
    pcm = load_pcm(args.wav)
    bundle = torchaudio.pipelines.MMS_FA
    dictionary = bundle.get_dict()
    model = bundle.get_model().eval()
    emission_path = args.out / "emission.pt"
    if args.reuse_emission and emission_path.exists():
        emission = torch.load(emission_path, weights_only=True)
    else:
        emission = compute_emission(model, pcm)
        torch.save(emission, emission_path)
    report = []
    for i, candidate in enumerate(candidates, 1):
        position = by_source.get(candidate["source_index"])
        if position is None:
            position = min(range(len(rows)), key=lambda j: abs(rows[j]["start"] - candidate["start"]))
        previous = rows[position - 1] if position > 0 else None
        following = rows[position + 1] if position + 1 < len(rows) else None
        result = align_candidate(candidate, previous, following, emission, dictionary, pcm)
        report.append(result)
        if result.get("ok"):
            print(f"{i:3}/{len(candidates)} ctc={result['ctc_score']:.3f} "
                  f"gaps={result['gap_before']}/{result['gap_after']} "
                  f"safe={result['start_safe']}/{result['end_safe']} {candidate['text']}", flush=True)
        else:
            print(f"{i:3}/{len(candidates)} FAIL {result['reason']} {candidate['text']}", flush=True)
    report_path = args.out / "alignment-report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {report_path} ({len(report)} rows)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
