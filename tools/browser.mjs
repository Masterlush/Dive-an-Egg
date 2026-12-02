// Shared Playwright launcher for the Egg Dive test suites.
//
// Normally `npx playwright install chromium` is all you need and this file just
// forwards to Playwright. In offline sandboxes where that download is blocked,
// point CHROMIUM_PATH at any Chromium/Chrome binary, or `npm i --no-save
// @sparticuz/chromium` and it is picked up automatically.
import { chromium } from 'playwright';

const ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--disable-dev-shm-usage',
  '--no-sandbox',
];

let cachedPath;
async function executablePath() {
  if (cachedPath !== undefined) return cachedPath;
  if (process.env.CHROMIUM_PATH) return (cachedPath = process.env.CHROMIUM_PATH);
  try {
    const mod = await import('@sparticuz/chromium');
    cachedPath = await mod.default.executablePath();
  } catch {
    cachedPath = null;
  }
  return cachedPath;
}

export async function launch(opts = {}) {
  const exe = await executablePath();
  try {
    return await chromium.launch({ args: ARGS, ...(exe ? { executablePath: exe } : {}), ...opts });
  } catch (err) {
    if (!exe) throw err;
    return chromium.launch({ args: ARGS, ...opts });
  }
}
