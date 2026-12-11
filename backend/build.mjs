// Bundles the TypeScript backend into one Code.js that Apps Script can run.
// Apps Script only finds functions declared at the top level, so every export of
// main.ts gets a small top-level wrapper.

import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'dist');
mkdirSync(out, { recursive: true });

const result = await build({
  entryPoints: [join(here, 'src/main.ts')],
  bundle: true,
  format: 'iife',
  globalName: '__budget',
  target: 'es2020',
  platform: 'neutral',
  write: false,
  legalComments: 'none',
});

const mainSrc = readFileSync(join(here, 'src/main.ts'), 'utf8');
const exportsOf = [...mainSrc.matchAll(/^export function (\w+)/gm)].map((m) => m[1]);
if (exportsOf.length === 0) throw new Error('No exports found in main.ts');

const wrappers = exportsOf
  .map((name) => `function ${name}() { return __budget.${name}.apply(this, arguments); }`)
  .join('\n');

const code = `${result.outputFiles[0].text}\n${wrappers}\n`;
writeFileSync(join(out, 'Code.js'), code);
copyFileSync(join(here, 'appsscript.json'), join(out, 'appsscript.json'));

// A .clasp.json pointing at dist/ is created by `clasp create` / `clasp clone` (see docs/SETUP.md).
console.log(`backend/dist/Code.js written (${(code.length / 1024).toFixed(1)} KB), entry points: ${exportsOf.join(', ')}`);
