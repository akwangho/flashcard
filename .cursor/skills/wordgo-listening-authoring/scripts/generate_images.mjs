#!/usr/bin/env node
/** Generate text-free 4:3 listening illustrations with local ComfyUI MiniMax H3. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function option(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
}
const manifestArg = option('--manifest', '');
const outputArg = option('--out-dir', '');
if (!manifestArg || !outputArg) throw new Error('Required: --manifest sentences.json --out-dir IMAGE_DIR');
const manifestPath = path.resolve(manifestArg);
const outputDir = path.resolve(outputArg);
const comfyUrl = option('--comfy-url', 'http://127.0.0.1:8188').replace(/\/$/, '');
const width = Number(option('--width', '1280'));
const height = Number(option('--height', '960'));
const maxBytes = Number(option('--max-bytes', '600000'));
const seedOffset = Number(option('--seed-offset', '0'));
const pythonPath = option('--python', '/Users/paul/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3');
const templatePath = path.resolve(option('--template', '/Users/paul/ComfyUI-Shared/MiniMax-H3-Image-M5-Pro-Edit-no-PE-api.json'));
const referencePath = path.resolve(option('--reference', '/Users/paul/Documents/monkey.png'));
if (!Number.isFinite(seedOffset)) throw new Error('--seed-offset must be a number');
if (width * 3 !== height * 4 || width < 640) throw new Error('Image dimensions must be 4:3 and at least 640px wide');
if (maxBytes < 10000 || maxBytes > 1000000) throw new Error('--max-bytes must be 10000..1000000; default 600000');
const payload = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const rows = Array.isArray(payload) ? payload : (payload.sentences || payload.selection || []);
if (!rows.length) throw new Error('Manifest has no sentences/selection rows');
const template = JSON.parse(fs.readFileSync(templatePath, 'utf8'));
const styles = [
  'soft watercolor children’s storybook illustration with visible paper texture',
  'cinematic photorealistic product photography with warm morning light',
  'paper-cut collage with layered handmade shapes and tactile edges',
  'whimsical gouache picture-book painting with a limited pastel palette',
  'detailed isometric miniature diorama with realistic toy materials',
  'classic ink and colored-pencil illustration with lively cross-hatching',
  'flat geometric vector-like shapes with bold color blocking, but no graphic symbols',
  'dreamy oil painting with soft impressionist brushwork',
  'cozy stop-motion felt-and-clay miniature scene photographed on a tiny set',
  'Japanese-inspired gentle animation background art with the reference subject remaining physical',
  'vintage linocut print texture with a cheerful restrained color palette',
  'high-detail 3D animated-family-film style with tactile materials',
  'chalk pastel drawing with soft smudges and hand-drawn contours',
  'bright mosaic and stained-glass-inspired color shapes without any lettering',
  'Scandinavian folk-art painting with decorative plants and simple patterns',
  'low-poly miniature world rendered in warm playful colors',
  'realistic macro photography of the reference subject in a carefully styled scene',
  'retro children’s magazine illustration with grainy offset-print texture',
  'delicate pencil and watercolor botanical illustration',
  'playful claymation scene with handmade props and expressive lighting'
];
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function suffix(id) { return String(id).padStart(3, '0'); }
function parseIds(value) {
  if (!value) return new Set(rows.map((_, index) => index + 1));
  const ids = new Set();
  for (const part of value.split(',')) {
    const match = part.trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!match) throw new Error(`Invalid --ids part: ${part}`);
    for (let id = Number(match[1]); id <= Number(match[2] || match[1]); id++) ids.add(id);
  }
  return ids;
}
function promptFor(row, style) {
  if (!String(row.visualScene || '').trim()) throw new Error(`Missing visualScene for ${row.id}`);
  return `TEXT-FREE IMAGE ONLY. Never draw or generate any text, letters, words, numbers, typography, captions, labels, signs, logos, watermarks, handwriting, or writing-like marks. All books, papers, screens, packages, and boards must be completely blank or absent. Use <Picture 1> as the exact character reference. The referenced subject is the unmistakable main subject, large and clearly visible. Preserve its identity, face, colors, body proportions, and material texture. Visual scene: ${row.visualScene.trim()} Artistic treatment: ${style}. Lettering-free props only within a 4:3 landscape composition. Vary the setting, camera angle, props, lighting, and composition. The final image must contain only visual scenery and characters, with zero text of any kind.`;
}

const referenceHash = sha256(referencePath);
const extension = path.extname(referencePath).toLowerCase() || '.png';
const inputName = `wordgo-listening-reference-${referenceHash.slice(0, 16)}${extension}`;
const comfyInput = path.join('/Users/paul/ComfyUI-Shared/input', inputName);
if (!fs.existsSync(comfyInput)) fs.copyFileSync(referencePath, comfyInput);
if (sha256(comfyInput) !== referenceHash) throw new Error(`Reference verification failed: ${comfyInput}`);
fs.mkdirSync(outputDir, { recursive: true });
fs.mkdirSync(path.join(outputDir, 'png'), { recursive: true });
fs.mkdirSync(path.join(outputDir, 'manifests'), { recursive: true });

async function generate(row) {
  const id = Number(row.id);
  const name = suffix(id);
  const finalPath = path.join(outputDir, `${name}.webp`);
  const pngPath = path.join(outputDir, 'png', `${name}.png`);
  const manifestOutput = path.join(outputDir, 'manifests', `${name}.json`);
  if (!args.includes('--force') && fs.existsSync(finalPath) && fs.existsSync(manifestOutput)) {
    console.log(`[${name}] already complete; skipped`);
    return;
  }
  const graph = JSON.parse(JSON.stringify(template.prompt || template));
  for (const node of ['43', '45', '32', '38', '9']) if (!graph[node]) throw new Error(`Unexpected workflow; missing node ${node}`);
  const style = String(row.style || '').trim() || styles[(id - 1) % styles.length];
  const prompt = promptFor(row, style);
  const seed = 731927 + id * 104729 + seedOffset;
  graph['43'].inputs.value = prompt;
  graph['45'].inputs.image = inputName;
  graph['32'].inputs.width = width;
  graph['32'].inputs.height = height;
  graph['32'].inputs['images.image_1'] = ['48', 0];
  graph['38'].inputs.seed = seed;
  graph['9'].inputs.filename_prefix = `wordgo-listening/${name}-${Date.now()}`;
  const clientId = `wordgo-listening-${name}-${Date.now()}`;
  const startedAt = new Date().toISOString();
  const response = await fetch(`${comfyUrl}/prompt`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: graph, client_id: clientId })
  });
  const responseText = await response.text();
  if (!response.ok) throw new Error(`[${name}] POST /prompt ${response.status}: ${responseText}`);
  const submission = JSON.parse(responseText);
  const promptId = submission.prompt_id;
  if (!promptId) throw new Error(`[${name}] no prompt_id: ${responseText}`);
  console.log(`[${name}] prompt_id=${promptId}; ${width}x${height}; ${style}`);
  const deadline = Date.now() + 45 * 60 * 1000;
  let historyEntry;
  while (Date.now() < deadline) {
    const historyResponse = await fetch(`${comfyUrl}/history/${encodeURIComponent(promptId)}`);
    if (!historyResponse.ok) throw new Error(`[${name}] history HTTP ${historyResponse.status}`);
    historyEntry = (await historyResponse.json())[promptId];
    if (historyEntry) {
      const status = historyEntry.status || {};
      if (status.completed || status.status_str === 'success') break;
      if (status.status_str === 'error') throw new Error(`[${name}] ComfyUI error: ${JSON.stringify(status)}`);
    }
    await sleep(5000);
  }
  const status = historyEntry?.status || {};
  if (!(status.completed || status.status_str === 'success')) throw new Error(`[${name}] incomplete; do not resubmit automatically (prompt_id=${promptId})`);
  const images = Object.values(historyEntry.outputs || {}).flatMap(output => output.images || []);
  if (!images.length) throw new Error(`[${name}] no output images`);
  const image = images[0];
  const query = new URLSearchParams({ filename: image.filename, subfolder: image.subfolder || '', type: image.type || 'output' });
  const imageResponse = await fetch(`${comfyUrl}/view?${query}`);
  if (!imageResponse.ok) throw new Error(`[${name}] download HTTP ${imageResponse.status}`);
  fs.writeFileSync(pngPath, Buffer.from(await imageResponse.arrayBuffer()));
  const compression = JSON.parse(execFileSync(pythonPath, [
    path.join(here, 'compress_image.py'), pngPath, finalPath,
    '--width', String(width), '--height', String(height), '--max-bytes', String(maxBytes)
  ], { encoding: 'utf8', maxBuffer: 1024 * 1024 }));
  const record = {
    id, english: row.text, chinese: row.zh, visualScene: row.visualScene,
    prompt, style, seed, promptId, startedAt, completedAt: new Date().toISOString(),
    output: finalPath, fullSizeOutput: pngPath, sourceReferenceSha256: referenceHash,
    generatedSize: { width, height }, compression, comfyOutput: image
  };
  fs.writeFileSync(manifestOutput, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`[${name}] complete: ${compression.bytes} bytes, q=${compression.quality}, ${compression.width}x${compression.height}`);
}
for (const id of parseIds(option('--ids', ''))) {
  const row = rows.find(item => Number(item.id) === id);
  if (!row) throw new Error(`Unknown sentence id ${id}`);
  await generate(row);
}
