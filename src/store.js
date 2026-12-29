const KEY = 'cucu-studio-cart-v1';
let state = read();
const listeners = new Set();
function read() { try { const v = JSON.parse(localStorage.getItem(KEY)); return { items: Array.isArray(v?.items) ? v.items : [], promo: v?.promo === 'CUCU10' ? 'CUCU10' : '' }; } catch { return { items: [], promo: '' }; } }
function save() { localStorage.setItem(KEY, JSON.stringify(state)); listeners.forEach(fn => fn(getState())); }
export function getState() { return structuredClone(state); }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function add(product, qty = 1) { const row = state.items.find(x => x.id === product.id); if (row) row.qty = Math.min(99, row.qty + qty); else state.items.push({ id: product.id, slug: product.slug, title: product.title, cover: product.cover, price: product.price, qty: Math.max(1, Math.min(99, qty)) }); save(); }
export function remove(id) { state.items = state.items.filter(x => x.id !== id); save(); }
export function setQty(id, qty) { const row = state.items.find(x => x.id === id); if (!row) return; if (qty <= 0) remove(id); else { row.qty = Math.min(99, qty); save(); } }
export function clear() { state = { items: [], promo: '' }; save(); }
export function applyPromo(code) { const normalized = String(code || '').trim().toUpperCase(); if (normalized === 'CUCU10') { state.promo = normalized; save(); return { ok: true, message: 'CUCU10 applied — 10% off your order.' }; } if (state.promo) { state.promo = ''; save(); }
  return { ok: false, message: normalized ? 'That code didn’t match. Try CUCU10.' : 'Enter a promo code first.' }; }
export function totals() { const subtotal = state.items.reduce((sum, item) => sum + item.price * item.qty, 0); const discount = state.promo === 'CUCU10' ? subtotal * .1 : 0; return { subtotal, discount, total: subtotal - discount, count: state.items.reduce((n, item) => n + item.qty, 0) }; }
