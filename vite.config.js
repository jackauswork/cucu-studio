import { defineConfig } from 'vite';
import { resolve } from 'node:path';
export default defineConfig({
  // the site is served from https://jackauswork.github.io/cucu-studio/
  base: process.env.SHOP_BASE || '/',
  build: { rollupOptions: { input: { catalogue: resolve(process.cwd(), 'index.html'), product: resolve(process.cwd(), 'product.html'), cart: resolve(process.cwd(), 'cart.html') } } } });
