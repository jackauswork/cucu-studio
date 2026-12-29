import { defineConfig } from 'vite';
import { resolve } from 'node:path';
export default defineConfig({ build: { rollupOptions: { input: { catalogue: resolve(process.cwd(), 'index.html'), product: resolve(process.cwd(), 'product.html'), cart: resolve(process.cwd(), 'cart.html') } } } });
