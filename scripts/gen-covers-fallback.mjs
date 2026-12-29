// Fallback cover generator: used when the primary provider (Thinking Jack /
// thinkingJack8) refuses the request. Same output contract as gen-covers.mjs:
// public/covers-hi/<slug>.png at 1024x1024, and products.json pointed at it.
//
// usage:
//   node scripts/gen-covers-fallback.mjs              # all products
//   node scripts/gen-covers-fallback.mjs --only=cc-01 # one product
//   node scripts/gen-covers-fallback.mjs --force      # redo existing files

import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const productsPath = path.join(root, 'data/products.json');
const outputDir = path.join(root, 'public/covers-hi');

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const force = process.argv.includes('--force');
const GAP_MS = 48000; // free tier allows ~1 image / 45s per network
const SIZE = 1024;

const STYLE =
  'editorial poster illustration, muted olive and cream palette, letterpress grain, ' +
  'soft daylight, no text, no letters, no watermark';

const products = JSON.parse(await readFile(productsPath, 'utf8'));
const queue = only ? products.filter((p) => p.id === only || p.slug === only) : products;
if (queue.length === 0) throw new Error(`no product matched --only=${only}`);
await mkdir(outputDir, { recursive: true });

async function exists(file) {
  try {
    return (await stat(file)).size > 20000;
  } catch {
    return false;
  }
}

async function fetchImage(prompt, attempt = 1) {
  const url =
    'https://image.pollinations.ai/prompt/' +
    encodeURIComponent(prompt) +
    `?width=${SIZE}&height=${SIZE}&nologo=true&model=flux`;
  const res = await fetch(url, { signal: AbortSignal.timeout(180000) });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.startsWith('image/')) {
    const body = await res.text();
    throw new Error(`HTTP ${res.status} ${body.slice(0, 160)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

let generated = 0;
let skipped = 0;
let failed = 0;

for (const [i, product] of queue.entries()) {
  const out = path.join(outputDir, `${product.slug}.png`);
  if (!force && (await exists(out))) {
    skipped += 1;
    console.log(`[${i + 1}/${queue.length}] skip ${product.slug} (exists)`);
    continue;
  }

  const prompt = `${product.title}. ${product.blurb.slice(0, 120)} ${STYLE}`;
  let ok = false;
  for (let attempt = 1; attempt <= 4 && !ok; attempt += 1) {
    try {
      const buf = await fetchImage(prompt, attempt);
      await writeFile(out, buf);
      console.log(`[${i + 1}/${queue.length}] wrote ${product.slug}.png ${(buf.length / 1024).toFixed(0)} KB`);
      generated += 1;
      ok = true;
    } catch (err) {
      console.log(`[${i + 1}/${queue.length}] ${product.slug} attempt ${attempt} failed: ${err.message}`);
      if (attempt < 4) await new Promise((r) => setTimeout(r, 5000 * attempt + GAP_MS));
    }
  }
  if (!ok) failed += 1;
  // polite spacing between products even on success
  if (i < queue.length - 1) await new Promise((r) => setTimeout(r, 4500));
}

// point products.json at the raster covers we actually have
let changed = 0;
for (const product of products) {
  const rel = `/covers-hi/${product.slug}.png`;
  if (await exists(path.join(root, 'public', rel))) {
    if (product.cover !== rel) {
      product.cover = rel;
      changed += 1;
    }
  }
}
if (changed) {
  await writeFile(productsPath, `${JSON.stringify(products, null, 2)}\n`);
}

console.log(
  `\ndone: ${generated} generated, ${skipped} skipped, ${failed} failed, ${changed} product rows repointed`,
);
if (failed) process.exitCode = 1;
