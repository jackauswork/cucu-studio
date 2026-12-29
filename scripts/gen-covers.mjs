import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const productsPath = path.join(root, 'data/products.json');
const outputDir = path.join(root, 'public/covers-hi');
const apiKey = process.env.THINKINGJACK_API_KEY;
const limitArg = process.argv.find((arg) => arg.startsWith('--limit='));
const separateLimitIndex = process.argv.indexOf('--limit');
const rawLimit = limitArg?.slice('--limit='.length)
  ?? (separateLimitIndex >= 0 ? process.argv[separateLimitIndex + 1] : undefined);
const limit = rawLimit === undefined ? Infinity : Number(rawLimit);

if (!apiKey) {
  throw new Error('THINKINGJACK_API_KEY is required');
}
if (rawLimit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
  throw new Error('--limit must be a positive integer');
}

const products = JSON.parse(await readFile(productsPath, 'utf8'));
const selected = products.slice(0, limit);
await mkdir(outputDir, { recursive: true });

for (const product of selected) {
  const prompt = `${product.title}, subject: ${product.subject}. Editorial poster, muted olive and cream palette, letterpress texture, no text.`;
  let imageData;
  let lastError;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch('https://thinkingjack.com/v1/images/generations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model: 'thinkingJack8', size: '1024x1024', prompt }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${await response.text()}`);
      }

      const payload = await response.json();
      imageData = payload.data?.[0]?.b64_json;
      if (typeof imageData !== 'string' || imageData.length === 0) {
        throw new Error('Response did not contain data[0].b64_json');
      }
      break;
    } catch (error) {
      lastError = error;
      if (attempt < 2) {
        console.warn(`retry ${product.slug} (${attempt + 1}/2): ${error.message}`);
      }
    }
  }

  if (!imageData) {
    throw new Error(`Failed to generate ${product.slug} after 3 attempts: ${lastError?.message}`);
  }

  await writeFile(path.join(outputDir, `${product.slug}.png`), Buffer.from(imageData, 'base64'));
  product.cover = `/covers-hi/${product.slug}.png`;
  console.log(`ok ${product.slug}`);
}

await writeFile(productsPath, `${JSON.stringify(products, null, 2)}\n`);
console.log(`Generated ${selected.length} of ${products.length} covers.`);
