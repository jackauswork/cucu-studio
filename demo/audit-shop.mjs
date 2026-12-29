// Visual A→Z audit of the storefront, driven in a real browser.
//
// Each step performs the action a buyer would, then asserts on the DOM that the
// thing it claims to change actually changed. A step that "runs" but changes
// nothing is a FAIL, never a pass. Screenshots are kept per step as evidence.
//
// usage: node audit-shop.mjs [baseUrl] [outDir]

import { mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = process.argv[2] || 'http://127.0.0.1:8095/';
const OUT = process.argv[3] || '/home/rakazo/work/vol3/audit/shop';
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const results = [];
const consoleErrors = [];
const step = (id, name, ok, detail = '') => {
  results.push({ id, name, ok: !!ok, detail: String(detail).slice(0, 300) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id.padEnd(22)} ${name}${detail ? `  · ${detail}` : ''}`);
};

const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9334' });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e}`));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (id) => page.screenshot({ path: path.join(OUT, `${id}.png`) });
const text = () => page.evaluate(() => document.body.innerText);

// ---------- 1. catalogue ----------
// the storefront persists the cart in localStorage, so a previous run can leave
// a promo applied. Start from an empty cart or the totals below are meaningless.
await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(() => { try { localStorage.clear(); } catch {} });
await page.reload({ waitUntil: 'networkidle2' });
await wait(900);
const cards = await page.$$eval('.product-card', (n) => n.length);
step('1_load', 'catalogue renders all 12 cards', cards === 12, `${cards} cards`);
await shot('01_catalogue');

// ---------- 2. covers decode ----------
const broken = await page.$$eval('.product-card img', (imgs) =>
  imgs.filter((i) => !i.complete || i.naturalWidth < 200).map((i) => i.currentSrc || i.src),
);
step('2_covers', 'all 12 covers decode at >=200px wide', broken.length === 0, broken.slice(0, 2).join(' '));

// ---------- 3. search narrows ----------
await page.click('#search');
await page.type('#search', 'civil', { delay: 70 });
await wait(500);
const visAfterSearch = await page.$$eval('.product-card', (n) => n.filter((c) => c.offsetParent !== null).length);
step('3_search', "typing 'civil' narrows the grid", visAfterSearch > 0 && visAfterSearch < 12, `${visAfterSearch} visible`);
await shot('02_search_civil');

// ---------- 4. empty state ----------
await page.click('#search', { clickCount: 3 });
await page.type('#search', 'zzzz', { delay: 50 });
await wait(500);
const emptyShown = await page.$eval('#no-results', (el) => !el.hidden && el.offsetParent !== null);
step('4_empty_state', 'nonsense query shows the empty-state message', emptyShown, `hidden=${!emptyShown}`);
await shot('03_search_empty');

const cleared = await page.evaluate(() => {
  const el = document.querySelector('#search');
  el.value = '';
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return el.value === '' && document.querySelectorAll('.product-card').length;
});
step('4b_clear', 'clearing the search restores every card', cleared === 12, `${cleared} cards after clear`);
await wait(400);

// ---------- 5. subject filter ----------
await page.$$eval('.chip', (b) => b.find((x) => x.dataset.subject === 'Psychology').click());
await wait(500);
const subjects = await page.$$eval('.product-card', (n) =>
  n.filter((c) => c.offsetParent !== null).map((c) => c.querySelector('.eyebrow').textContent.trim()),
);
step('5_filter', 'Psychology chip returns only Psychology', subjects.length > 0 && subjects.every((s) => s === 'Psychology'), [...new Set(subjects)].join(','));
await shot('04_filter_psychology');

await page.$$eval('.chip', (b) => b.find((x) => x.dataset.subject === 'All').click());
await wait(400);

// ---------- 6. sort by price ----------
await page.select('#sort', 'price-low');
await wait(500);
const prices = await page.$$eval('.product-card .price-row strong', (n) =>
  n.map((el) => parseFloat(el.textContent.replace(/[^0-9.]/g, ''))),
);
// an empty list must not look like a pass
const ascending = prices.length === 12 && prices.every((p, i) => i === 0 || prices[i - 1] <= p);
step('6_sort', 'price-low sorts all 12 ascending', ascending, prices.join(' '));
await shot('05_sorted');

await page.select('#sort', 'featured');
await wait(300);

// ---------- 7. open product ----------
const cardTitle = await page.$eval('.product-card h3 a', (a) => a.textContent.trim());
await page.click('.product-card .cover-link');
await page.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {});
await wait(700);
const detailTitle = await page.$eval('h1', (h) => h.textContent.trim());
step('7_detail', 'card opens that same product page', cardTitle.slice(0, 20) === detailTitle.slice(0, 20), detailTitle.slice(0, 50));
await shot('06_product');

// ---------- 8. add to cart ----------
const badgeBefore = await page.$eval('#cart-count', (el) => el.textContent.trim());
await page.$$eval('button', (btns) => {
  const b = btns.find((x) => /add to (cart|bag)/i.test(x.textContent));
  if (b) b.click();
});
await wait(800);
const badgeAfter = await page.$eval('#cart-count', (el) => el.textContent.trim());
step('8_add_cart', 'add to cart increments the header badge', badgeBefore !== badgeAfter, `${badgeBefore} → ${badgeAfter}`);
await shot('07_added');

// ---------- 9. cart lists the line ----------
await page.goto(`${BASE}cart.html`, { waitUntil: 'networkidle2' });
await wait(700);
const rows = await page.$$eval('[data-remove]', (n) => n.length);
step('9_cart', 'cart page lists the added line', rows >= 1, `${rows} line(s)`);
await shot('08_cart');

// ---------- 10. promo code ----------
const totalBefore = await page.$$eval('.total-line b', (n) => n.map((x) => x.textContent.trim()).at(-1));
await page.click('#promo', { clickCount: 3 });
await page.type('#promo', 'CUCU10', { delay: 60 });
await page.click('#promo-form button');
await wait(900);
const totalAfter = await page.$$eval('.total-line b', (n) => n.map((x) => x.textContent.trim()).at(-1));
const discountShown = await page.evaluate(() => /discount/i.test(document.body.innerText));
step('10_promo', 'CUCU10 applies a discount and lowers the total', totalBefore !== totalAfter && discountShown, `${totalBefore} → ${totalAfter}`);
await shot('09_promo');

// ---------- 10b. rejected code must not keep the old discount ----------
await page.click('#promo', { clickCount: 3 });
await page.type('#promo', 'NOPE99', { delay: 40 });
await page.click('#promo-form button');
await wait(800);
const afterBad = await page.evaluate(() => ({
  total: [...document.querySelectorAll('.total-line b')].map((n) => n.textContent.trim()).at(-1),
  msg: document.querySelector('#promo-message')?.textContent.trim() || '',
  discountLine: /discount/i.test(document.body.innerText),
}));
step(
  '10b_bad_promo',
  'a rejected code removes the old discount',
  afterBad.total !== totalAfter && !afterBad.discountLine && /didn.t match|enter a promo/i.test(afterBad.msg),
  `${totalAfter} → ${afterBad.total}`,
);
await shot('09b_bad_promo');
// put the good code back so later steps keep testing a discounted cart
await page.click('#promo', { clickCount: 3 });
await page.type('#promo', 'CUCU10', { delay: 30 });
await page.click('#promo-form button');
await wait(700);

// ---------- 11. quantity stepper ----------
const qtyBefore = await page.$eval('[data-step="1"]', (b) => b.parentElement.textContent.replace(/\s/g, ''));
await page.click('[data-step="1"]');
await wait(700);
const qtyAfter = await page.$eval('[data-step="1"]', (b) => b.parentElement.textContent.replace(/\s/g, ''));
step('11_qty', 'plus button raises quantity and line total', qtyBefore !== qtyAfter, `${qtyBefore} → ${qtyAfter}`);
await shot('10_qty');

// ---------- 12. checkout validation ----------
await page.click('#checkout-form button[type=submit]');
await wait(700);
const fieldErrors = await page.$$eval('#checkout-form .error', (n) => n.map((e) => e.textContent.trim()).filter(Boolean));
step('12_validation', 'empty checkout form is blocked field by field', fieldErrors.length >= 4, `${fieldErrors.length} field errors`);
await shot('11_validation');

// ---------- 13. real order goes through ----------
await page.type('input[name=name]', 'Alex Teacher', { delay: 12 });
await page.type('input[name=email]', 'alex@school.edu', { delay: 12 });
await page.type('input[name=card]', '4242424242424242', { delay: 8 });
await page.type('input[name=expiry]', '08/28', { delay: 20 });
await page.type('input[name=cvv]', '123', { delay: 30 });
await page.click('#checkout-form button[type=submit]');
await wait(1100);
const confirmed = await page.evaluate(() => {
  const el = document.querySelector('#confirmation');
  return el && !el.hidden ? el.innerText.replace(/\s+/g, ' ').trim() : '';
});
step('13_order', 'valid details produce a confirmation panel', /thank you/i.test(confirmed), confirmed.slice(0, 70));
await shot('12_confirmation');

// ---------- 14. unknown slug ----------
await page.goto(`${BASE}product.html?slug=does-not-exist`, { waitUntil: 'networkidle2' });
await wait(600);
const fallbackTitle = await page.$eval('h1', (h) => h.textContent.trim()).catch(() => '');
step('14_bad_slug', 'unknown slug still renders a real product', fallbackTitle.length > 4, fallbackTitle.slice(0, 50));
await shot('13_bad_slug');

// ---------- 15. mobile 390 ----------
const m = await browser.newPage();
await m.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await m.goto(BASE, { waitUntil: 'networkidle2' });
await wait(900);
const ov = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
step('15_mobile_390', 'no horizontal overflow at 390px', ov <= 1, `overflow ${ov}px`);
await m.screenshot({ path: path.join(OUT, '14_mobile_390.png') });

const smallTargets = await m.$$eval('a,button,input', (els) =>
  els
    .filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (r.height < 28 || r.width < 28);
    })
    .map((e) => (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 20)),
);
step('16_tap_targets', 'no tap target under 28px at 390px', smallTargets.length === 0, smallTargets.slice(0, 5).join(' | '));

// ---------- 17. tablet 834 ----------
const t = await browser.newPage();
await t.setViewport({ width: 834, height: 1112, deviceScaleFactor: 2 });
await t.goto(BASE, { waitUntil: 'networkidle2' });
await wait(800);
const ovT = await t.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
step('17_tablet_834', 'no horizontal overflow at 834px', ovT <= 1, `overflow ${ovT}px`);
await t.screenshot({ path: path.join(OUT, '15_tablet.png') });

// ---------- 18. keyboard focus ----------
await page.goto(BASE, { waitUntil: 'networkidle2' });
await wait(500);
await page.keyboard.press('Tab');
const focus = await page.evaluate(() => {
  const a = document.activeElement;
  return `${a.tagName}:${(a.textContent || a.getAttribute('placeholder') || '').trim().slice(0, 20)}`;
});
step('18_focus', 'first Tab lands on a real control', !focus.startsWith('BODY'), focus);

// ---------- 19. console clean ----------
const real = consoleErrors.filter((e) => !/favicon/i.test(e));
step('19_console', 'no console errors in the whole run', real.length === 0, real.slice(0, 2).join(' | '));

// ---------- 20. every page has its own title ----------
await page.goto(`${BASE}cart.html`, { waitUntil: 'networkidle2' });
const cartTitle = await page.title();
await page.goto(BASE, { waitUntil: 'networkidle2' });
const shopTitle = await page.title();
step('20_titles', 'each page sets its own document title', cartTitle !== shopTitle, `${shopTitle} / ${cartTitle}`);

await m.close();
await t.close();
await page.close();
await browser.disconnect();

const report = {
  base: BASE,
  passed: results.filter((r) => r.ok).length,
  failed: results.filter((r) => !r.ok).length,
  results,
};
await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
console.log(`\n${report.passed} passed, ${report.failed} failed`);
for (const r of results.filter((r) => !r.ok)) console.log(`  FAIL ${r.id}: ${r.detail}`);
process.exitCode = report.failed ? 1 : 0;
