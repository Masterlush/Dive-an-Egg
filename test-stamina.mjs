import { launch } from './tools/browser.mjs';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 740 } });
page.setDefaultTimeout(90000);
const errs = [];
page.on('pageerror', e => errs.push('pageerror: '+e.message));
page.on('console', m => { if (m.type()==='error') errs.push('console: '+m.text()); });
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'load' });
await page.waitForTimeout(900);
await page.evaluate(() => document.getElementById('startBtn').click());
await page.waitForTimeout(1200);
const res = await page.evaluate(() => {
  const g = window.__eggDive, p = g.player;
  const out = {};
  // baseline stats
  out.baseO2 = p.maxOxygen;
  out.baseSpeed = p.speed;
  // teleport into the current pool, face upstream (-X), hold W
  // inside the Current Pool basin, on the island deck
  p.pos.set(g.POOL.center.x, 0.4, g.POOL.center.z); p.vel.set(0,0,0);
  p.yaw = -Math.PI / 2;  // forward.x = sin(yaw) = -1 -> upstream (-X)
  p.pitch = 0;
  out.inside = g.pool.isInside(p.pos);
  // simulate 3 seconds of training with the current drag
  p.input.forward = true;
  let trainedTicks = 0;
  for (let i = 0; i < 180; i++) {
    const dt = 1/60;
    g.pool.update(dt, p, p.input, g.camera);
    g.pool.constrain(p);
    if (g.pool.isTraining(p, p.input)) { trainedTicks++; g.grantStaminaXp(1.8 * dt); }
  }
  p.input.forward = false;
  out.trainedTicks = trainedTicks;
  out.xpAfter = g.save.staminaXp;
  out.levelAfter = g.save.staminaLevel;
  out.o2After = p.maxOxygen;
  out.speedAfter = p.speed;
  out.need = g.staminaNeed();
  // force a level up + verify stat application
  g.save.staminaXp = g.staminaNeed();
  g.grantStaminaXp(0.01);
  out.level2 = g.save.staminaLevel;
  out.o2Level2 = p.maxOxygen;
  out.speedLevel2 = p.speed;
  // panel renders?
  g.ui.togglePanel('stamina');
  out.panelOpen = document.getElementById('panelStamina').classList.contains('open');
  out.panelHtmlLen = document.getElementById('staminaInfo').innerHTML.length;
  g.ui.togglePanel(null);
  return out;
});
console.log(JSON.stringify(res, null, 1));
await page.evaluate(() => {
  const g = window.__eggDive, p = g.player;
  p.pos.set(g.POOL.center.x + 9, 1.4, g.POOL.center.z + 2); p.vel.set(0,0,0); p.yaw = Math.PI * 0.8; p.pitch = -0.12;
});
await page.waitForTimeout(2200);
await page.screenshot({ path: 'shots/20-current-pool.png', timeout: 90000 });
await page.evaluate(() => {
  const g = window.__eggDive, p = g.player;
  p.pos.set(g.POOL.center.x, 0.35, g.POOL.center.z); p.vel.set(-2,0,0); p.yaw = -Math.PI/2; p.pitch = -0.05;
  p.input.forward = true;
});
await page.waitForTimeout(1800);
await page.screenshot({ path: 'shots/21-training.png', timeout: 90000 });
await page.evaluate(() => { window.__eggDive.player.input.forward = false; window.__eggDive.ui.togglePanel('stamina'); });
await page.waitForTimeout(700);
await page.screenshot({ path: 'shots/22-stamina-panel.png', timeout: 90000 });
console.log('errors:', errs.length ? errs.join(' | ') : 'none');
await browser.close();
