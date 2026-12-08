#!/usr/bin/env python3
"""Offline integration tests for the WordGo listening-authoring utilities."""
from __future__ import annotations
import functools
import http.server
import io
import json
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest import mock
import wave
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent


def run(script: str, *arguments: object) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, str(ROOT / script), *map(str, arguments)], text=True, capture_output=True, check=True)


def aligned_row(index: int, start: float, text: str, ctc: float = .99) -> dict:
    end = start + 1.2
    return {
        "ok": True, "source_index": index, "text": text,
        "aligned_start": start, "aligned_end": end,
        "clip_start": start - .055, "clip_end": end + .075,
        "aligned_duration": 1.2, "clip_duration": 1.33,
        "ctc_score": ctc, "first_word_score": .9, "last_word_score": .9,
        "gap_before": .5, "gap_after": .5, "start_safe": True, "end_safe": True,
    }


class ListeningToolsTest(unittest.TestCase):
    def test_candidate_and_selection_flow(self):
        from transcribe_candidates import candidates_from, sentence_rows
        from select_sentences import eligible
        text = "This is a complete sentence. Is this clear?"
        spoken = []
        cursor = 0.0
        for token in text.split():
            spoken.append({"word": token, "start": cursor, "end": cursor + .3})
            cursor += .4
        rows = sentence_rows([{"words": spoken}])
        self.assertEqual(len(rows), 2)
        self.assertEqual(len(candidates_from(rows)), 2)
        self.assertTrue(eligible(aligned_row(1, 1.0, "This is clear."))[0])
        bad = aligned_row(2, 3.0, "This is bad.")
        bad["end_safe"] = False
        self.assertFalse(eligible(bad)[0])
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            alignment = root / "alignment.json"
            alignment.write_text(json.dumps([aligned_row(1, 1.0, "This is clear."), aligned_row(2, 3.0, "This is safe.")]))
            draft = root / "draft.json"
            run("select_sentences.py", "--alignment", alignment, "--out", draft, "--count", 2)
            payload = json.loads(draft.read_text())
            for row in payload["selection"]:
                row["zh"] = "測試翻譯"
                row["visualScene"] = "A plush monkey demonstrates the sentence with safe visual props."
            draft.write_text(json.dumps(payload))
            final = root / "final.json"
            run("select_sentences.py", "--alignment", alignment, "--content-from", draft, "--require-content", "--out", final, "--count", 2)
            self.assertTrue(json.loads(final.read_text())["contentComplete"])

    def test_media_publish_and_sheet_bridge(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            wav = root / "source.wav"
            rate = 16000
            time = np.arange(rate * 4, dtype=np.float32) / rate
            # Leave decoder headroom: high-level pure tones can overshoot after AAC even when input does not clip.
            samples = (np.sin(2 * np.pi * 440 * time) * 3000).astype(np.int16)
            with wave.open(str(wav), "wb") as output:
                output.setnchannels(1); output.setsampwidth(2); output.setframerate(rate)
                output.writeframes(samples.tobytes())
            selection = root / "selection.json"
            rows = []
            for ident, start in ((1, .2), (2, 2.0)):
                rows.append({"id": ident, "sourceIndex": ident, "text": f"This is sentence {ident}.", "zh": f"這是句子 {ident}。", "visualScene": "A plush monkey with vegetables.", "source": {"start": start, "end": start + 1}, "clip": {"start": start - .055, "end": start + 1.075}, "duration": 1.13, "quality": {"ctc": .99, "gapBefore": .5, "gapAfter": .5}})
            selection.write_text(json.dumps({"selection": rows}))
            media = root / "media"
            run("build_clips.py", "--wav", wav, "--selection", selection, "--out-dir", media, "--title", "test")
            validated = run("validate_clips.py", "--manifest", media / "sentences.json", "--expected", 2, "--require-m4a", "--require-volume-gain", 7.943282)
            self.assertTrue(json.loads(validated.stdout)["ok"])
            volume = run("validate_volume.py", "--wav", wav, "--manifest", media / "sentences.json", "--report", root / "volume-validation.json")
            self.assertTrue(json.loads((root / "volume-validation.json").read_text())["ok"])
            self.assertEqual(json.loads((media / "sentences.json").read_text())["audioVolume"]["gain"], 7.943282)
            noise = np.random.default_rng(42).integers(0, 255, (960, 1280, 3), dtype=np.uint8)
            source_image = root / "noise.png"
            Image.fromarray(noise).save(source_image)
            from compress_image import compress
            images = root / "images"
            records = []
            for ident in (1, 2):
                result = compress(source_image, images / f"{ident:03d}.webp", 1280, 960, 600000)
                self.assertLess(result["bytes"], 600000)
                self.assertTrue(result["lossy"])
                with Image.open(images / f"{ident:03d}.webp") as image:
                    self.assertEqual(image.format, "WEBP")
                    self.assertEqual(image.width * 3, image.height * 4)
                (images / "manifests").mkdir(exist_ok=True)
                record = {"promptId": f"prompt-{ident}", "compression": result}
                (images / "manifests" / f"{ident:03d}.json").write_text(json.dumps(record))
                records.append(result)
            report = run("validate_images.py", "--manifest", media / "sentences.json", "--images-dir", images, "--max-bytes", 600000)
            self.assertTrue(json.loads(report.stdout)["ok"])
            site = root / "site"
            (site / ".git").mkdir(parents=True)
            publish = run("publish_media.py", "--manifest", media / "sentences.json", "--images-dir", images, "--worksheet", "聽力測試", "--slug", "offline-test", "--site-repo", site)
            self.assertIn('"rows": 2', publish.stdout)
            payload_path = media / "sheet-payload.json"
            payload = json.loads(payload_path.read_text())
            self.assertEqual(payload["rowCount"], 2)
            self.assertTrue((site / "assets/offline-test/audio/001.webm").is_file())
            self.assertTrue((site / "images/offline-test/001.webp").is_file())
            payload["onlineVerified"] = True
            payload_path.write_text(json.dumps(payload))
            code = root / "code.gs"
            code.write_text("function doGet(e) {\n  try {\n      var action = e && e.parameter ? e.parameter.action : null;\n    } catch (error) {}\n}\n")
            from sheet_bridge import inject_do_get, render_gas
            original_code = code.read_text()
            injected = inject_do_get(original_code)
            self.assertIn("wordgo-media-maintenance", injected)
            gas = render_gas(payload, "test-token")
            self.assertIn("wordgoMediaMaintenance_", gas)
            self.assertIn("聽力測試", gas)
            self.assertNotIn("sheet.clearContents()", gas)
            self.assertIn("previousHash", gas)
            self.assertIn("appendedStartRow = previousRowCount + 2", gas)
            gas_path = root / "bridge.js"
            gas_path.write_text(gas)
            subprocess.run(["node", "--check", str(gas_path)], check=True, capture_output=True)
            code.write_text(injected)
            code.write_text(original_code)
            dry = run("sheet_bridge.py", "--payload", payload_path, "--repo", root, "--dry-run")
            self.assertTrue(json.loads(dry.stdout)["dryRun"])
            revised = site / "assets/offline-test/audio/001.webm"
            original_bytes = revised.read_bytes()
            revised.write_bytes(b"user-authorized-revision-test")
            run("publish_media.py", "--manifest", media / "sentences.json", "--images-dir", images, "--worksheet", "聽力測試", "--slug", "offline-test", "--site-repo", site, "--allow-overwrite")
            self.assertEqual(revised.read_bytes(), original_bytes)

    def test_sheet_bridge_mocked_lifecycle_cleans_up(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            original = "function doGet(e) {\n  try {\n      var action = e && e.parameter ? e.parameter.action : null;\n    } catch (error) {}\n}\n"
            (root / "code.gs").write_text(original)
            payload_path = root / "sheet-payload.json"
            payload = {"spreadsheetId": "sheet", "worksheet": "聽力測試", "rowCount": 1, "onlineVerified": True, "rows": [[0, "A sentence.", "一句話。", 10, "https://example.com/1.webp", "", "", "聽力測驗,test", "https://example.com/1.webm"]]}
            payload_path.write_text(json.dumps(payload))
            import sheet_bridge
            old_values = [["count", "單字", "翻譯", "不熟程度", "圖片URL", "圖片", "最後複習日期", "標籤", "音檔URL"]] + [[0, f"Old {i}.", "舊句", 10, "old.webp", "", "", "聽力測驗,old", "old.webm"] for i in range(3)]
            append_state = {"previousRowCount": 3, "previousHash": "a" * 64}
            responses = [
                {"success": True, "values": old_values, **append_state},
                {"success": True},
                {"success": True, "appendVerified": True, "rowCount": 4, "previousRowCount": 3, "appendedRowCount": 1, "a1Count": 4, "englishCount": 1, "imageUrlCount": 1, "audioUrlCount": 1},
            ]
            argv = ["sheet_bridge.py", "--payload", str(payload_path), "--repo", str(root)]
            with mock.patch.object(sys, "argv", argv), \
                 mock.patch.object(sheet_bridge, "deploy") as deploy, \
                 mock.patch.object(sheet_bridge, "request_json", side_effect=responses) as request, \
                 mock.patch.object(sheet_bridge.urllib.request, "urlopen", return_value=io.BytesIO(b"<html>clean</html>")):
                self.assertEqual(sheet_bridge.main(), 0)
            self.assertEqual(request.call_args_list[1].args[3], append_state)
            self.assertEqual(request.call_args_list[2].args[3], append_state)
            self.assertEqual(deploy.call_count, 2)
            self.assertEqual((root / "code.gs").read_text(), original)
            self.assertFalse((root / "wordgoMediaMaintenance.gs").exists())
            result = json.loads((root / "sheet-result.json").read_text())
            self.assertTrue(result["temporaryBridgeRemoved"])
            self.assertTrue(result["appendVerified"])
            self.assertEqual(result["previousRowCount"], 3)
            self.assertEqual(result["appendedRowCount"], 1)
            self.assertEqual(result["rowCount"], 4)

    def test_prepare_source_from_direct_url(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "input.wav"
            with wave.open(str(source), "wb") as output:
                output.setnchannels(1); output.setsampwidth(2); output.setframerate(44100)
                output.writeframes(np.zeros(4410, dtype=np.int16).tobytes())
            handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root))
            server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                out = root / "out"
                result = run("prepare_source.py", "--url", f"http://127.0.0.1:{server.server_port}/input.wav", "--out-dir", out)
                metadata = json.loads((out / "source.json").read_text())
                self.assertEqual(metadata["probe"]["streams"][0]["sample_rate"], "16000")
                self.assertEqual(metadata["probe"]["streams"][0]["channels"], 1)
                self.assertIn("source.wav", result.stdout)
            finally:
                server.shutdown(); thread.join(); server.server_close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
