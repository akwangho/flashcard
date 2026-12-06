#!/usr/bin/env node
/** Copy only fully validated 1024px WebP listening images to the GitHub Pages repo. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'artifacts/listening-h3');
const targetRepo = process.env.WORDGO_SITE_REPO || '/Users/paul/my_github/akwangho.github.io';
const targetDir = path.join(targetRepo, 'images');
const dryRun = process.argv.includes('--dry-run');
const cards = JSON.parse(fs.readFileSync(path.join(root, 'data/listening-review-cards.json'), 'utf8'));
const validationPath = path.join(source, 'review/validation.json');
if (!fs.existsSync(validationPath)) throw new Error('Run build-listening-contact-sheets.py --require-complete first');
const validation = JSON.parse(fs.readFileSync(validationPath, 'utf8'));
if (!validation.ok || validation.validated !== 100 || validation.missing.length || validation.errors.length) {
  throw new Error(`Image validation is not complete: ${JSON.stringify(validation)}`);
}
if (!fs.existsSync(path.join(targetRepo, '.git'))) throw new Error(`Not a git repository: ${targetRepo}`);

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

let copied = 0;
let identical = 0;
let bytes = 0;
const actions = [];
for (const card of cards) {
  const name = `listening-${String(card.id).padStart(3, '0')}.webp`;
  const input = path.join(source, name);
  const output = path.join(targetDir, name);
  if (!fs.existsSync(input)) throw new Error(`Missing source: ${input}`);
  if (fs.existsSync(output)) {
    if (sha256(input) !== sha256(output)) throw new Error(`Refusing to overwrite different file: ${output}`);
    identical++;
    actions.push(`IDENTICAL ${name}`);
    continue;
  }
  copied++;
  bytes += fs.statSync(input).size;
  actions.push(`COPY ${name}`);
  if (!dryRun) fs.copyFileSync(input, output, fs.constants.COPYFILE_EXCL);
}

console.log(JSON.stringify({ dryRun, validated: cards.length, copied, identical, bytes }, null, 2));
if (dryRun) console.log(actions.join('\n'));
if (!dryRun) {
  const status = execFileSync('git', ['status', '--short', '--', 'images'], {
    cwd: targetRepo,
    encoding: 'utf8'
  });
  console.log(status);
}
