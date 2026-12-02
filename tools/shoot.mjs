// Screenshot tour of the current build — used for the README/docs.
//   export LD_LIBRARY_PATH=$PWD/tools/offline-browser/out   (offline sandboxes)
//   node serve.mjs &  node tools/shoot.mjs
import { launch } from './browser.mjs';

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(120000);
page.on('pageerror', (e) => console.log('ERR:', e.message));

await page.goto('http://127.0.0.1:4173/', { waitUntil: 'load' });
await page.waitForTimeout(900);
await page.evaluate(() => document.getElementById('startBtn').click());
await page.waitForTimeout(1500);

const shot = async (name) => {
  await page.screenshot({ path: `shots/${name}.png`, timeout: 120000 });
  console.log('✔', name);
};

// 1. spawn on the island, looking across the base
await page.evaluate(() => {
  const g = window.__eggDive;
  g.player.pos.set(2, 1.06, 14);
  g.player.vel.set(0, 0, 0);
  g.player.yaw = Math.PI * 0.05;
  g.player.pitch = -0.12;
});
await page.waitForTimeout(2600);
await shot('70-island-spawn');

// 2. aerial of the island base
await page.evaluate(() => {
  const g = window.__eggDive;
  g.player.pos.set(0, 26, 40);
  g.player.vel.set(0, 0, 0);
  g.player.yaw = Math.PI;
  g.player.pitch = -0.62;
});
await page.waitForTimeout(3000);
await shot('71-island-aerial');

// 3. the aquarium pens
await page.evaluate(() => {
  const g = window.__eggDive;
  g.save.fish = [
    { sid: 'glimmerfin', name: 'Glimmerfin', rarity: 'common', income: 1, zone: 0 },
    { sid: 'sunnybream', name: 'Sunny Bream', rarity: 'uncommon', income: 1.9, zone: 0 },
    { sid: 'kelpkow', name: 'Kelp Cowfish', rarity: 'rare', income: 3.4, zone: 0 },
  ];
  g.world.base.syncFish(g.save.fish);
  g.player.pos.set(-3, 1.06, 4);
  g.player.vel.set(0, 0, 0);
  g.player.yaw = -Math.PI * 0.5;
  g.player.pitch = -0.1;
});
await page.waitForTimeout(2600);
await shot('72-aquarium-pens');

// 4. inside a reef bowl, swimming at the big egg
await page.evaluate(() => {
  const g = window.__eggDive;
  g.save.staminaLevel = 10;
  const a = g.ZONES[1].angle ?? 2.2;
  const cx = Math.cos(a) * 40;
  const cz = Math.sin(a) * 40;
  g.player.pos.set(cx - 7, -7.5, cz - 7);
  g.player.vel.set(0, 0, 0);
  g.player.yaw = a + Math.PI * 0.75;
  g.player.pitch = -0.12;
});
await page.waitForTimeout(3000);
await shot('73-twilight-reef');

// 5. the Current Pool while training
await page.evaluate(() => {
  const g = window.__eggDive;
  g.player.pos.set(g.POOL.center.x, 0.35, g.POOL.center.z);
  g.player.vel.set(-2, 0, 0);
  g.player.yaw = -Math.PI / 2;
  g.player.pitch = -0.05;
  g.player.input.forward = true;
});
await page.waitForTimeout(2200);
await shot('74-current-pool');

await page.evaluate(() => { window.__eggDive.player.input.forward = false; });
await browser.close();
console.log('done');
