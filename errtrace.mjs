import { launch } from './tools/browser.mjs';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
page.on('pageerror', e => console.log('ERR:', e.message, '\n', (e.stack||'').split('\n').slice(0,6).join('\n')));
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.evaluate(() => document.getElementById('startBtn').click());
await page.waitForTimeout(1500);
await browser.close();
