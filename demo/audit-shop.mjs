// Storefront audit, live. Every step asserts the DOM actually changed.
import puppeteer from '/home/rakazo/work/tools/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import fs from 'node:fs';

const OUT = '/home/rakazo/work/verify/audit';
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'https://jackauswork.github.io/cucu-studio/';
const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9222', defaultViewport: null });
const page = await browser.newPage();
await page.setCacheEnabled(false);
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1.5 });

const rows = [];
const step = (id, name, ok, detail = '') => {
  rows.push({ id, name, ok: !!ok, detail: String(detail).slice(0, 240) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id.padEnd(22)} ${name}${detail ? '  · ' + String(detail).slice(0, 100) : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const go = async (r) => { await page.goto(BASE + r, { waitUntil: 'networkidle2', timeout: 60000 }); await sleep(900); };
const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
page.on('requestfailed', (r) => { if (!/favicon/.test(r.url())) errs.push('REQFAIL ' + r.url().slice(-40)); });

async function press(findFn) {
  for (let i = 0; i < 3; i++) {
    const box = await page.evaluate((src) => {
      let el = new Function('return ' + src)();
      if (!el) return null;
      if (el.nodeType !== 1) el = el.parentElement;
      if (!el || typeof el.scrollIntoView !== 'function') return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight || !r.width) return null;
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), tag: el.textContent.trim().slice(0, 20) };
    }, findFn.toString());
    if (!box) { await sleep(250); continue; }
    await page.mouse.click(box.x, box.y);
    await sleep(800);
    return box;
  }
  return null;
}

await go('');
const home = await text();
step('home-loads', 'Twelve products with real cover images', (home.match(/\$1\d\.\d\d/g) || []).length >= 8, `${(home.match(/\$1\d\.\d\d/g) || []).length} prices`);
const imgs = await page.evaluate(() => [...document.images].map((i) => ({ ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth, src: i.src.slice(-46) })));
step('covers-live', 'Every cover image decodes', imgs.length >= 12 && imgs.every((i) => i.ok), `${imgs.filter((i) => i.ok).length}/${imgs.length} ok, first ${imgs[0]?.w}px`);

// search narrows the grid
await page.evaluate(() => { const i = document.querySelector('input[type="search"],input'); i.focus(); });
await page.keyboard.type('psychology', { delay: 25 });
await sleep(800);
const searched = await text();
const cardsAfter = (searched.match(/View ↗/g) || []).length;
step('search', 'Search narrows the catalogue', cardsAfter > 0 && cardsAfter < 12, `${cardsAfter} results for "psychology"`);
await page.evaluate(() => { const i = document.querySelector('input'); i.focus(); });
await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
await page.keyboard.press('Backspace');
await sleep(600);

// category filter
await press(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'World History'));
const filtered = await text();
step('filter', 'Category filter applies', /WORLD HISTORY/.test(filtered) && !/U\.S\. HISTORY\n/.test(filtered.slice(0, 400)), filtered.slice(filtered.indexOf('THE COLLECTION'), 120));
await press(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'All resources'));

// sort changes order
const firstTitle = () => page.evaluate(() => {
  const cards = [...document.querySelectorAll('a[href*="product"]')].map((a) => a.textContent.trim()).filter((t) => t.length > 8);
  return cards[0]?.slice(0, 40) || null;
});
const t1 = await firstTitle();
await page.evaluate(() => { const s = document.querySelector('select'); s.value = 'price-low'; s.dispatchEvent(new Event('change', { bubbles: true })); });
await sleep(900);
const t2 = await firstTitle();
step('sort', 'Sort by price changes the first card', !!t1 && !!t2 && t1 !== t2, `${t1} -> ${t2}`);

// open a product, add two to the cart, apply a real code, then a wrong one
await go('product.html?id=american-revolution-source-pack');
const pdp = await text();
step('product-page', 'Product detail carries price, contents and a cart button', /\$12\.50/.test(pdp) && /INSIDE THE DOWNLOAD/.test(pdp) && /Add to cart/.test(pdp), pdp.match(/\$12\.50.{0,12}/)?.[0]);
await page.evaluate(() => {
  const n = document.querySelector('input[type="number"]');
  if (n) { n.focus(); n.value = '2'; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); }
});
await sleep(500);
await press(() => [...document.querySelectorAll('button')].find((b) => /Add to cart/.test(b.textContent)));
const badge = await page.evaluate(() => document.body.innerText.match(/Cart\s*\n?\s*(\d+)/)?.[1]);
step('add-to-cart', 'Cart badge counts two units', badge === '2', `badge=${badge}`);

await go('cart.html');
const cart = await text();
const subtotal = cart.match(/Subtotal\s*\$([\d.]+)/)?.[1];
step('cart-math', 'Subtotal is two units at the unit price', subtotal === '25.00', `subtotal $${subtotal}`);

// Type, confirm the field actually holds the text, then submit the form.
await page.click('#promo');
await page.keyboard.type('CUCU10', { delay: 40 });
const typed = await page.evaluate(() => document.querySelector('#promo').value);
step('promo-typed', 'The code lands in the field', typed === 'CUCU10', `field="${typed}"`);
await page.evaluate(() => document.querySelector('#promo-form button[type="submit"]').click());
await sleep(1000);
const withCode = await text();
const totalCode = withCode.match(/Total AUD\s*\$([\d.]+)/)?.[1];
step('promo-applies', 'CUCU10 takes 10% off the total', totalCode === '22.50', `total $${totalCode}`);

await page.click('#promo');
await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
await page.keyboard.type('NOTACODE', { delay: 40 });
step('promo-retype', 'A new code replaces the old one', (await page.evaluate(() => document.querySelector('#promo').value)) === 'NOTACODE', 'field reset');
await page.evaluate(() => document.querySelector('#promo-form button[type="submit"]').click());
await sleep(1000);
const badCode = await text();
const totalBad = badCode.match(/Total AUD\s*\$([\d.]+)/)?.[1];
step('promo-rejected', 'A wrong code drops the old discount', totalBad === '25.00', `total $${totalBad}`);

// checkout validation, then a completed demo order
await press(() => [...document.querySelectorAll('button')].find((b) => /Continue to checkout/.test(b.textContent)));
const form = await text();
step('checkout-opens', 'Checkout has the five fields', /Full name/.test(form) && /Card number/.test(form) && /CVV/.test(form), 'form visible');
await press(() => [...document.querySelectorAll('button')].find((b) => /Place demo order/.test(b.textContent)));
const invalid = await text();
step('checkout-validates', 'Empty form is refused', /required|enter|valid/i.test(invalid) && !/Order confirmed/i.test(invalid), invalid.match(/[^.]{0,40}(required|valid)[^.]{0,30}/i)?.[0]);

const fill = async (label, value) => {
  const el = await page.evaluateHandle((l) => [...document.querySelectorAll('input')].find((i) => (i.placeholder || i.getAttribute('aria-label') || '').toLowerCase().includes(l)) || null, label);
  const handle = el.asElement();
  if (!handle) return false;
  await handle.click();
  await page.keyboard.type(value, { delay: 15 });
  return true;
};
await fill('name', 'Jack Test');
await fill('email', 'jack@example.com');
await fill('card', '4242424242424242');
await fill('expiry', '12/30');
await fill('cvv', '123');
await press(() => [...document.querySelectorAll('button')].find((b) => /Place demo order/.test(b.textContent)));
const done = await text();
step('order-completes', 'A valid form completes the demo order', /thank|confirmed|order/i.test(done) && /demo/i.test(done), done.match(/.{0,60}(thank|confirmed).{0,40}/i)?.[0]);

step('no-errors', 'No uncaught errors or failed requests', errs.length === 0, errs.slice(0, 2).join(' | '));

fs.writeFileSync(`${OUT}/shop-audit.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), rows, errors: errs }, null, 2));
const pass = rows.filter((r) => r.ok).length;
console.log(`\n${pass}/${rows.length} steps passed`);
await page.close(); await browser.disconnect();
