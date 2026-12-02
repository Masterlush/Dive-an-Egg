import { launch } from './browser.mjs';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
page.setDefaultTimeout(120000);
page.on('pageerror', (e) => console.log('ERR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
await page.goto('http://127.0.0.1:4173/tools/model-preview.html', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready || window.__error, null, { timeout: 60000 }).catch(() => {});
const err = await page.evaluate(() => window.__error || null);
if (err) { console.log('load error:', err); process.exit(1); }
console.log(JSON.stringify(await page.evaluate(() => window.__modelInfo), null, 1));
const views = [[35, 12, 'a'], [125, 8, 'b'], [270, 20, 'c']];
for (const [az, el, name] of views) {
  await page.evaluate(([a, e]) => window.__shot(a, e, 11), [az, el]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `shots/model-${name}.png`, timeout: 120000 });
}
await browser.close();
