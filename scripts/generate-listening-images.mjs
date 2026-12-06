#!/usr/bin/env node
/** Generate real local ComfyUI MiniMax-H3 edit images for listening cards. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
function option(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
}
const idsOption = option('--ids', '1');
const outputDir = path.resolve(option('--output-dir', path.join(root, 'artifacts/listening-h3')));
const comfyUrl = option('--comfy-url', 'http://127.0.0.1:8188').replace(/\/$/, '');
const size = Number(option('--size', '2048'));
const finalSize = Number(option('--final-size', '1024'));
const pythonPath = option('--python', '/Users/paul/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3');
const templatePath = option('--template', '/Users/paul/ComfyUI-Shared/MiniMax-H3-Image-M5-Pro-Edit-no-PE-api.json');
const monkeyPath = '/Users/paul/Documents/monkey.png';
const inputName = 'listening-h3-monkey-source.png';
const comfyInput = path.join('/Users/paul/ComfyUI-Shared/input', inputName);
const cards = JSON.parse(fs.readFileSync(path.join(root, 'data/listening-review-cards.json'), 'utf8'));
const scenes = JSON.parse(fs.readFileSync(path.join(root, 'data/listening-image-scenes.json'), 'utf8'));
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
  'Japanese-inspired gentle anime background art with the doll remaining a physical plush toy',
  'vintage linocut print texture with a cheerful restrained color palette',
  'high-detail 3D animated-family-film style with subsurface fabric and fur',
  'chalk pastel drawing with soft smudges and hand-drawn contours',
  'bright mosaic and stained-glass-inspired color shapes without any lettering',
  'Scandinavian folk-art painting with decorative plants and simple patterns',
  'low-poly miniature world rendered in warm playful colors',
  'realistic macro photography of the plush doll in a carefully styled scene',
  'retro children’s magazine illustration with grainy offset-print texture',
  'delicate pencil and watercolor botanical illustration',
  'playful claymation scene with handmade props and expressive lighting'
];

function parseIds(value) {
  const ids = new Set();
  for (const part of value.split(',')) {
    const match = part.trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!match) throw new Error(`Invalid --ids part: ${part}`);
    const start = Number(match[1]);
    const end = Number(match[2] || match[1]);
    for (let id = start; id <= end; id++) ids.add(id);
  }
  return [...ids].sort((a, b) => a - b);
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function suffix(id) { return String(id).padStart(3, '0'); }
function promptFor(card, style) {
  const scene = scenes[String(card.id)];
  if (!scene) throw new Error(`Missing reviewed visual scene for card ${card.id}`);
  return `TEXT-FREE IMAGE ONLY. Never draw or generate any text, letters, words, numbers, typography, captions, labels, signs, logos, watermarks, handwriting, or writing-like marks. All books, papers, screens, packages, and boards must be completely blank or absent. Use <Picture 1> as the exact character reference. The same plush monkey doll from the reference is the unmistakable main subject, large and clearly visible. Preserve its face, eyes, fur colors, body proportions, stitched seams, and soft toy texture; it must remain a monkey doll, not a live monkey or a human. Visual scene: ${scene} Artistic treatment: ${style}. Vary the setting, camera angle, props, lighting, and composition. Square image. The final image must contain only visual scenery and characters, with zero text of any kind.`;
}

fs.mkdirSync(outputDir, { recursive: true });
if (!fs.existsSync(comfyInput) || sha256(comfyInput) !== sha256(monkeyPath)) {
  if (fs.existsSync(comfyInput)) throw new Error(`Refusing to overwrite different input: ${comfyInput}`);
  fs.copyFileSync(monkeyPath, comfyInput);
}
if (sha256(comfyInput) !== sha256(monkeyPath)) throw new Error('Monkey input verification failed');

async function generate(card, index) {
  const name = `listening-${suffix(card.id)}`;
  const finalPath = path.join(outputDir, `${name}.webp`);
  const pngPath = path.join(outputDir, `${name}.png`);
  const manifestPath = path.join(outputDir, `${name}.json`);
  if (fs.existsSync(finalPath) && fs.existsSync(manifestPath)) {
    console.log(`[${name}] already complete; skipped`);
    return;
  }

  const graph = JSON.parse(JSON.stringify(template.prompt || template));
  if (!graph['43'] || !graph['45'] || !graph['32'] || !graph['38'] || !graph['9']) {
    throw new Error('Unexpected MiniMax workflow template node layout');
  }
  const style = styles[(card.id - 1) % styles.length];
  const prompt = promptFor(card, style);
  const seed = 731927 + card.id * 104729;
  graph['43'].inputs.value = prompt;
  graph['45'].inputs.image = inputName;
  graph['32'].inputs.width = size;
  graph['32'].inputs.height = size;
  graph['32'].inputs['images.image_1'] = ['48', 0];
  graph['38'].inputs.seed = seed;
  graph['9'].inputs.filename_prefix = `listening-h3/${name}`;

  const clientId = `listening-h3-${name}-${Date.now()}`;
  const startedAt = new Date().toISOString();
  console.log(`[${name}] submit once; ${size}x${size}; ${style}`);
  const response = await fetch(`${comfyUrl}/prompt`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: graph, client_id: clientId })
  });
  const responseText = await response.text();
  if (!response.ok) throw new Error(`[${name}] POST /prompt ${response.status}: ${responseText}`);
  const submission = JSON.parse(responseText);
  const promptId = submission.prompt_id;
  if (!promptId) throw new Error(`[${name}] no prompt_id: ${responseText}`);
  console.log(`[${name}] prompt_id=${promptId}`);

  const deadline = Date.now() + 45 * 60 * 1000;
  let historyEntry;
  let lastLog = 0;
  while (Date.now() < deadline) {
    const historyResponse = await fetch(`${comfyUrl}/history/${encodeURIComponent(promptId)}`);
    if (!historyResponse.ok) throw new Error(`[${name}] history HTTP ${historyResponse.status}`);
    const history = await historyResponse.json();
    historyEntry = history[promptId];
    if (historyEntry) {
      const status = historyEntry.status || {};
      if (status.completed || status.status_str === 'success') break;
      if (status.status_str === 'error') throw new Error(`[${name}] ComfyUI error: ${JSON.stringify(status)}`);
    }
    if (Date.now() - lastLog >= 30000) {
      console.log(`[${name}] waiting ${Math.round((Date.now() - Date.parse(startedAt)) / 1000)}s`);
      lastLog = Date.now();
    }
    await sleep(5000);
  }
  if (!historyEntry) throw new Error(`[${name}] no history entry; do not resubmit automatically (prompt_id=${promptId})`);
  const status = historyEntry.status || {};
  if (!(status.completed || status.status_str === 'success')) {
    throw new Error(`[${name}] generation did not complete; do not resubmit automatically: ${JSON.stringify(status)}`);
  }

  const images = [];
  for (const [nodeId, output] of Object.entries(historyEntry.outputs || {})) {
    for (const image of output.images || []) images.push({ nodeId, ...image });
  }
  if (!images.length) throw new Error(`[${name}] no output images in history`);
  const image = images[0];
  const query = new URLSearchParams({
    filename: image.filename,
    subfolder: image.subfolder || '',
    type: image.type || 'output'
  });
  const imageResponse = await fetch(`${comfyUrl}/view?${query}`);
  if (!imageResponse.ok) throw new Error(`[${name}] download HTTP ${imageResponse.status}`);
  fs.writeFileSync(pngPath, Buffer.from(await imageResponse.arrayBuffer()));
  execFileSync(pythonPath, [
    '-c',
    'from PIL import Image; import sys; im=Image.open(sys.argv[1]).convert("RGB"); im=im.resize((int(sys.argv[3]),int(sys.argv[3])),Image.Resampling.LANCZOS); im.save(sys.argv[2],"WEBP",quality=88,method=6)',
    pngPath, finalPath, String(finalSize)
  ]);
  const manifest = {
    id: card.id,
    english: card.english,
    chinese: card.chinese,
    prompt,
    visualScene: scenes[String(card.id)],
    style,
    seed,
    promptId,
    startedAt,
    completedAt: new Date().toISOString(),
    output: finalPath,
    fullSizeOutput: pngPath,
    sourceMonkeySha256: sha256(monkeyPath),
    generatedSize: size,
    finalSize,
    comfyOutput: image
  };
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`[${name}] complete: ${finalPath}`);
}

for (const id of parseIds(idsOption)) {
  const card = cards.find(item => item.id === id);
  if (!card) throw new Error(`Unknown card id ${id}`);
  await generate(card, id);
}
