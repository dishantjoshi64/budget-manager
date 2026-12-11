import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// GitHub Pages serves the site at /<repo-name>/.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: process.env.PAGES_BASE ?? '/budget-manager/',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2020' },
});
