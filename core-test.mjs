// quick end-to-end loop test on the island base
import { launch } from './tools/browser.mjs';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 660 } });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'load' });
await page.waitForTimeout(900);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(700);
await page.evaluate(() => document.getElementById('startBtn').click());
await page.waitForTimeout(1100);
const res = await page.evaluate(() => {
  const g = window.__eggDive, p = g.player;
  const out = {};
  // 1. spawn on the island (standing, not swimming)
  out.spawn = { y: +p.pos.y.toFixed(2), onLand: p.onLand };
  // 2. grab an egg from a reef
  const egg = g.world.eggs.find(e => e.active && e.zone.id === 0);
  p.pos.set(egg.pos.x, egg.pos.y, egg.pos.z); p.vel.set(0,0,0);
  g.autoPickup();
  out.picked = p.carried.length;
  // 3. walk to the hatch pad and deliver
  p.pos.set(-6.5, 1.6, -12); p.vel.set(0,0,0);
  g.interact();
  out.fish = g.save.fish.length;
  out.penFish = g.world.base.fishMeshes.filter(f => f.mesh.visible).length;
  // 4. tier purchase updates the pool visuals
  g.save.coins = 9999;
  g.buyPoolTier();
  out.tier = { save: g.save.poolTier, visual: g.pool.tier }; // pool visuals sync on the next frame
  // 5. pool training inside the basin
  p.pos.set(12.5, 0.5, 9.0); p.vel.set(0,0,0); p.yaw = -Math.PI/2; p.input.forward = true;
  const before = g.save.staminaXp;
  for (let i = 0; i < 180; i++) {
    p.update(1/60, g.now + i/60, false);
    g.pool.update(1/60, p, p.input, g.camera);
    g.pool.constrain(p);
    if (g.pool.isTraining(p, p.input)) g.grantStaminaXp(1/60);
  }
  p.input.forward = false;
  out.train = { inside: g.pool.isInside(p.pos), xpGain: +(g.save.staminaXp - before).toFixed(1) };
  return out;
});
await page.waitForTimeout(500);
const sync = await page.evaluate(() => ({ save: window.__eggDive.save.poolTier, visual: window.__eggDive.pool.tier }));
const checks = {
  'spawns standing on the island deck': res.spawn.onLand && Math.abs(res.spawn.y - 1.06) < 0.2,
  'reef egg can be picked up': res.picked >= 1,
  'deliver hatches a fish into a pen': res.fish >= 1 && res.penFish >= 1,
  'pool tier purchase applies to the pool visuals': sync.visual === sync.save && sync.save === 2,
  'pool training inside the basin grants xp': res.train.inside && res.train.xpGain > 0,
};
for (const [name, ok] of Object.entries(checks)) {
  console.log(`${ok ? '✔' : '✘'} ${name}`);
  if (!ok) process.exitCode = 1;
}
console.log('tier sync after frame:', JSON.stringify(sync));
console.log(JSON.stringify(res));
console.log('errors:', errs.length ? errs.slice(0,3).join(' | ') : 'none');
if (errs.length) process.exitCode = 1;
await browser.close();
