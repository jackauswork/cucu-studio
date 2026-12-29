import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const products = JSON.parse(await readFile(path.join(root, 'data/products.json'), 'utf8'));
const font = execFileSync('fc-match', ['-f', '%{file}', 'Georgia:style=Bold'], { encoding: 'utf8' });
const sizes = [34, 28, 22, 18];
const coverWidth = 900;
const margin = 48;
const usableWidth = coverWidth - margin * 2;
const lineHeightFactor = 1.15;
const coverFiles = {
  'american-revolution-source-pack': 'american-revolution.svg', 'civil-war-perspectives': 'civil-war.svg',
  'civil-rights-movement-inquiry': 'civil-rights.svg', 'ancient-egypt-civilization': 'egypt.svg',
  'world-war-two-global-conflict': 'wwii.svg', 'silk-road-cultural-exchange': 'silk-road.svg',
  'social-psychology-classroom-lab': 'social-psychology.svg', 'brain-and-behavior-unit': 'brain.svg',
  'developmental-psychology-through-life': 'development.svg', 'psychology-exam-review-toolkit': 'exam-psych.svg',
  'u-s-history-exam-cram': 'exam-us.svg', 'world-history-exam-essentials': 'exam-world.svg',
};
const measure = (text, size) => Number(execFileSync('convert', [
  '-font', font, '-pointsize', String(size), `label:${text}`, '-format', '%w', 'info:',
], { encoding: 'utf8' }).trim());

function partitions(words, parts) {
  const found = [];
  function visit(start, lines) {
    if (lines.length === parts - 1) {
      found.push([...lines, words.slice(start).join(' ')]);
      return;
    }
    for (let end = start + 1; end <= words.length - (parts - lines.length - 1); end += 1) {
      visit(end, [...lines, words.slice(start, end).join(' ')]);
    }
  }
  visit(0, []);
  return found;
}
function xmlEscape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

const report = [];
for (const product of products) {
  const file = coverFiles[product.slug];
  if (!file) throw new Error(`Missing cover file mapping: ${product.slug}`);
  const filePath = path.join(root, 'public/covers', file);
  let svg = await readFile(filePath, 'utf8');
  const words = product.title.toUpperCase().split(/\s+/);
  let result;
  for (const fontSize of sizes) {
    const candidates = [];
    for (let count = 1; count <= Math.min(3, words.length); count += 1) {
      for (const lines of partitions(words, count)) {
        const widths = lines.map((line) => measure(line, fontSize));
        if (widths.every((width) => width <= usableWidth)) {
          candidates.push({ lines, widths, fontSize, maxWidth: Math.max(...widths) });
        }
      }
    }
    if (candidates.length) {
      candidates.sort((a, b) => a.maxWidth - b.maxWidth || a.lines.length - b.lines.length);
      result = candidates[0];
      break;
    }
  }
  if (!result) throw new Error(`FAIL: no 1-3 line layout fits: ${product.title}`);
  const titlePattern = /<text x="(?:48|450)" y="(?:278|[0-9.]+)"[^>]*font-size="(?:70|34|28|22|18)"[^>]*>.*?<\/text>/;
  const prior = svg.match(titlePattern)?.[0];
  if (!prior) throw new Error(`Could not find title element in ${file}`);
  const titleColor = prior.match(/\bfill="([^"]+)/)?.[1] ?? '#17201d';
  const lineHeight = result.fontSize * lineHeightFactor;
  const firstY = 250 - ((result.lines.length - 1) * lineHeight) / 2;
  const text = `<text x="450" y="${firstY}" text-anchor="middle" fill="${titleColor}" font-family="Georgia,serif" font-size="${result.fontSize}" font-weight="bold">${result.lines.map((line, index) => `<tspan x="450" dy="${index ? lineHeight : 0}">${xmlEscape(line)}</tspan>`).join('')}</text>`;
  svg = svg.replace(titlePattern, text);
  await writeFile(filePath, svg);
  result.width = Math.max(...result.widths);
  result.usableWidth = usableWidth;
  result.pass = result.width <= usableWidth;
  report.push({ title: product.title, ...result });
}

console.log(`Measurement: ImageMagick convert using ${font} (Georgia Bold fallback), title case uppercased, point size per row.`);
console.log('Title | Lines | Font | Measured width (px) | Usable width (px) | Result');
for (const item of report) {
  console.log(`${item.title} | ${item.lines.join(' / ')} | ${item.fontSize}px | ${item.width} | ${item.usableWidth} | ${item.pass ? 'PASS' : 'FAIL'}`);
}
if (report.some((item) => !item.pass)) process.exitCode = 1;
else console.log('MEASURED OK');
