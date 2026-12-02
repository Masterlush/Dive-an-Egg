// Build script — bundles src/main.js with three.js into a single app.js
// and copies the HTML shell, producing a fully self-contained preview in dist/.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');
mkdirSync(dist, { recursive: true });

// The Bramble Mother sculpt rides along as a base64 data URI so the single
// file build never needs a fetch. (assets/bramble-mother.glb, ~320 KB)
const glb = readFileSync(join(root, 'assets', 'bramble-mother.glb')).toString('base64');
const glbTag = `<script>window.__BRAMBLE_GLB__="data:model/gltf-binary;base64,${glb}";</script>`;

const result = await build({
  entryPoints: [join(root, 'src', 'main.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  globalName: 'EggDive',
  target: ['es2020'],
  outfile: join(dist, 'app.js'),
  legalComments: 'none',
  logLevel: 'info',
});

// inline the bundle into the html so the preview stays fully self-contained
const html = readFileSync(join(root, 'src', 'index.html'), 'utf8');
const js = readFileSync(join(dist, 'app.js'), 'utf8');
const inlined = html
  .replace('<script src="app.js"></script>', () => `<script>\n${js}\n</script>`)
  .replace('<head>', () => `<head>\n${glbTag}`);
writeFileSync(join(dist, 'index.html'), inlined);

// keep a standalone html file as the main deliverable
copyFileSync(join(dist, 'index.html'), join(root, 'egg-dive.html'));

const kb = (js.length / 1024).toFixed(0);
console.log(`\n✔ dist/index.html + dist/app.js built (app.js ≈ ${kb} KB)`);
console.log('✔ egg-dive.html (single-file build) written to the project root');
