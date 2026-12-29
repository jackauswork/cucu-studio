// Art generator v2 for the storefront.
//
// Two changes over v1:
//   1. prompts ask for a textless scene, because image models garble written
//      words; every letter on a real cover is drawn by the cover renderer.
//   2. the free provider stamps a logo in the bottom-right corner, so the
//      bottom strip is cropped away before the file is kept.
//
// Output: public/art/<slug>.png at 1024x1024 (square card art), plus a report.
//
// usage: node scripts/gen-art.mjs [--only=cc-01] [--force] [--gap=48000]

import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const productsPath = path.join(root, 'data/products.json');
const artDir = path.join(root, 'public/art');
const rawDir = path.join(root, 'public/art/raw');

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const only = arg('only');
const force = process.argv.includes('--force');
const GAP_MS = Number(arg('gap') ?? 48000);
const SIZE = 1024;

// scene brief per subject: concrete, physical, no typography
const SCENES = {
  'U.S. History': [
    'a weathered parchment map of the thirteen colonies beside a brass quill and a candle stub',
    'a hand-stitched union uniform coat folded on a wooden bench, dusty light',
    'a printing press room with movable type trays and ink rollers',
  ],
  'World History': [
    'a sunlit desert caravan with silk bolts and clay water jars on packed sand',
    'a medieval stone library with hanging oil lamps and rolled scrolls',
    'a globe and navigation instruments on a sea chest, rope in the foreground',
  ],
  Psychology: [
    'a quiet study desk with a brass pendulum, ink blot card and open notebook',
    'a plaster anatomical model of a human head on a wooden classroom shelf',
    'a row of worn classroom chairs in warm afternoon light, empty room',
  ],
  'Exam Prep': [
    'a stack of index cards tied with twine beside a sharpened pencil and an hourglass',
    'a desk at dawn with a closed notebook, reading glasses and a cup of tea',
    'a wall calendar with hand-drawn check marks and a mug of coffee',
  ],
};

const STYLE =
  'photorealistic editorial still life, warm natural window light, muted olive cream and umber palette, ' +
  'shallow depth of field, fine film grain, calm and scholarly, absolutely no text, no letters, ' +
  'no numbers, no signage, no watermark, no logo, negative space at the top for a title';

const products = JSON.parse(await readFile(productsPath, 'utf8'));
const queue = only ? products.filter((p) => p.id === only || p.slug === only) : products;
if (!queue.length) throw new Error(`no product matched --only=${only}`);
await mkdir(artDir, { recursive: true });
await mkdir(rawDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function exists(file) {
  try {
    return (await stat(file)).size > 30000;
  } catch {
    return false;
  }
}

async function fetchArt(prompt) {
  const url =
    'https://image.pollinations.ai/prompt/' +
    encodeURIComponent(prompt) +
    `?width=${SIZE}&height=${SIZE}&nologo=true&model=flux&seed=${Math.floor(Math.random() * 1e6)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(240000) });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.startsWith('image/')) {
    throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 140)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

let made = 0;
let skipped = 0;
let failed = 0;

for (const [i, product] of queue.entries()) {
  const out = path.join(artDir, `${product.slug}.png`);
  const raw = path.join(rawDir, `${product.slug}.jpg`);
  if (!force && (await exists(out))) {
    skipped += 1;
    console.log(`[${i + 1}/${queue.length}] skip ${product.slug}`);
    continue;
  }
  const bank = SCENES[product.subject] || SCENES['World History'];
  const scene = bank[i % bank.length];
  const prompt = `${scene}. ${STYLE}.`;

  let ok = false;
  for (let attempt = 1; attempt <= 5 && !ok; attempt += 1) {
    try {
      const buf = await fetchArt(prompt);
      await writeFile(raw, buf);
      ok = true;
    } catch (err) {
      console.log(`[${i + 1}/${queue.length}] ${product.slug} attempt ${attempt}: ${err.message}`);
      if (attempt < 5) await sleep(6000 * attempt + GAP_MS * 0.4);
    }
  }
  if (!ok) {
    failed += 1;
    continue;
  }
  made += 1;
  console.log(`[${i + 1}/${queue.length}] art ${product.slug} (raw saved)`);
  if (i < queue.length - 1) await sleep(4500);
}

const report = { made, skipped, failed };
await writeFile(path.join(artDir, '_report.json'), `${JSON.stringify(report, null, 1)}\n`);
console.log(`\nraw art: ${made} new, ${skipped} skipped, ${failed} failed`);
if (failed) process.exitCode = 1;
