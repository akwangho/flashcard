#!/usr/bin/env python3
"""Validate generated listening images and build 20-per-page visual review sheets."""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser()
parser.add_argument('--input-dir', default=str(ROOT / 'artifacts/listening-h3'))
parser.add_argument('--require-complete', action='store_true')
args = parser.parse_args()
source = Path(args.input_dir)
review = source / 'review'
review.mkdir(parents=True, exist_ok=True)

cards = json.loads((ROOT / 'data/listening-review-cards.json').read_text())
monkey_hash = hashlib.sha256(Path('/Users/paul/Documents/monkey.png').read_bytes()).hexdigest()
records = []
missing = []
errors = []
prompt_ids = set()
for card in cards:
    name = f"listening-{card['id']:03d}"
    image_path = source / f'{name}.webp'
    manifest_path = source / f'{name}.json'
    if not image_path.exists() or not manifest_path.exists():
        missing.append(card['id'])
        continue
    try:
        manifest = json.loads(manifest_path.read_text())
        with Image.open(image_path) as image:
            if image.size != (1024, 1024):
                errors.append(f'{name}: unexpected size {image.size}')
        if manifest.get('sourceMonkeySha256') != monkey_hash:
            errors.append(f'{name}: source monkey hash mismatch')
        prompt_id = manifest.get('promptId')
        if not prompt_id:
            errors.append(f'{name}: missing promptId')
        elif prompt_id in prompt_ids:
            errors.append(f'{name}: duplicate promptId {prompt_id}')
        prompt_ids.add(prompt_id)
        records.append((card['id'], image_path, manifest))
    except Exception as exc:
        errors.append(f'{name}: {exc}')

if args.require_complete and (missing or errors):
    print(json.dumps({'ok': False, 'missing': missing, 'errors': errors}, ensure_ascii=False, indent=2))
    raise SystemExit(1)

for old in review.glob('contact-*.jpg'):
    old.unlink()
for start in range(0, len(records), 20):
    chunk = records[start:start + 20]
    first_id = chunk[0][0]
    last_id = chunk[-1][0]
    sheet = Image.new('RGB', (5 * 256, 4 * 286), 'white')
    draw = ImageDraw.Draw(sheet)
    for index, (card_id, image_path, _) in enumerate(chunk):
        with Image.open(image_path) as image:
            thumb = image.convert('RGB').resize((256, 256), Image.Resampling.LANCZOS)
        x = (index % 5) * 256
        y = (index // 5) * 286
        sheet.paste(thumb, (x, y + 30))
        draw.text((x + 8, y + 7), f'{card_id:03d}', fill='black')
    output = review / f'contact-{first_id:03d}-{last_id:03d}.jpg'
    sheet.save(output, 'JPEG', quality=90)
    print(output)

summary = {
    'ok': not errors and not (args.require_complete and missing),
    'validated': len(records),
    'missing': missing,
    'errors': errors,
    'uniquePromptIds': len(prompt_ids),
}
(review / 'validation.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(summary, ensure_ascii=False, indent=2))
if errors:
    raise SystemExit(1)
