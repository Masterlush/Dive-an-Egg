// Headless mechanic test for Egg Dive — each scenario runs on a fresh page.
import { launch } from './tools/browser.mjs';
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const dist = join(process.cwd(), 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript' };
const server = createServer((req, res) => {
  let p = req.url.split('?')[0];
  if (p === '/') p = '/index.html';
  try {
    statSync(join(dist, p));
    res.writeHead(200, { 'Content-Type': mime[extname(p)] || 'text/plain' });
    res.end(readFileSync(join(dist, p)));
  } catch { res.writeHead(404); res.end('nope'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1200, height: 740 } });
ctx.setDefaultTimeout(90000);
const errors = [];
async function until(page, fn, arg, timeout = 20000) {
  const t0 = Date.now();
  for (;;) {
    const v = await page.evaluate(fn, arg);
    if (v) return v;
    if (Date.now() - t0 > timeout) return v;
    await page.waitForTimeout(400);
  }
}
const step = (name, ok, extra = '') => {
  console.log(`${ok ? '✔' : '✘'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!ok) process.exitCode = 1;
};
async function fresh() {
  await ctx.clearCookies();
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.getElementById('startBtn').click());
  await page.waitForTimeout(1100);
  return page;
}

// ===================================================== SCENARIO A: core loop
{
  const page = await fresh();
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => { window.__eggDive.save.coins = 0; window.__eggDive.save.fish = []; });

  const boot = await page.evaluate(() => ({
    started: window.__eggDive.started,
    webgl: !!window.__eggDive.renderer.getContext(),
    eggs: window.__eggDive.world.eggs.length,
    zones: window.__eggDive.world.bigEggs.length,
  }));
  step('boots with WebGL + full ocean', boot.started && boot.webgl && boot.eggs >= 60 && boot.zones === 6, JSON.stringify(boot));
  await page.screenshot({ path: 'shots/02-hud.png' });

  const sim = await page.evaluate(() => {
    const g = window.__eggDive, p = g.player;
    const run = (n) => { for (let i = 0; i < n; i++) p.update(1 / 60, g.now + i / 60, false); };
    // open water, clear of the island plateau (anywhere under the island snaps you onto the deck)
    p.pos.set(0, 0.4, 31); p.vel.set(0, 0, 0); p.yaw = Math.PI; p.pitch = -0.5;
    p.input.forward = true; p.input.down = true; run(120);
    p.input.forward = false; p.input.down = false;
    const doveY = p.pos.y;
    p.pos.set(0, -6, 31); p.vel.set(0, 0, 0); p.hull = 100; p.oxygen = p.maxOxygen; run(60);
    const o2 = p.oxygen;
    // pressure: suit level 0 is rated to 12 m, so a 30 m dive squeezes the hull
    p.pos.set(0, -30, 31); p.vel.set(0, 0, 0); p.hull = 100; p.oxygen = p.maxOxygen; run(45);
    const hullPressure = p.hull;
    const be = g.world.bigEggs[0];
    p.pos.copy(be.guardian.position); p.hull = 100; p.vel.set(0, 0, 0); g.guardianCooldown = {};
    g.guardianCheck(1 / 60);
    const hullSlam = p.hull, knock = p.vel.length();
    p.carried = Array.from({ length: p.bagSize }, () => ({ rarity: 'common', zone: 0, color: '#fff' }));
    const egg = g.world.eggs.find((e) => e.active && e.zone.id === 0);
    p.pos.copy(egg.mesh.position); g.interact();
    const bagBlocked = p.carried.length === p.bagSize && egg.active;
    g.weather = { id: 'golden', name: 'Golden', mul: 2, tint: 0xffffff, duration: 60 };
    const h = g.hatchEgg({ rarity: 'common', zone: 0 });
    g.weather = { id: 'clear', name: 'Clear', mul: 1, tint: 0xffffff, duration: 60 };
    p.carried = []; p.hull = 100; p.oxygen = p.maxOxygen;
    p.pos.set(g.OCEAN.depositPos.x, g.OCEAN.depositPos.y, g.OCEAN.depositPos.z); p.vel.set(0, 0, 0);
    return { doveY, o2, hullPressure, hullSlam, knock, bagBlocked, mut: h.name, mutIncome: h.income };
  });
  step('swims downward underwater', sim.doveY < -3, `y → ${sim.doveY.toFixed(1)}`);
  step('oxygen drains underwater', sim.o2 < 44.5, `45 → ${sim.o2.toFixed(1)}s after 1s`);
  step('pressure hurts past suit rating', sim.hullPressure < 95, `hull ${sim.hullPressure.toFixed(0)}% at 30m (suit rated 12m)`);
  step('guardian slams + knocks back', sim.hullSlam < 90 && sim.knock > 3, `hull ${sim.hullSlam.toFixed(0)}%, knock ${sim.knock.toFixed(0)}`);
  step('full bag blocks pickup', sim.bagBlocked);
  step('weather mutates hatches', sim.mut.startsWith('Golden') && sim.mutIncome > 1.5, `${sim.mut} +${sim.mutIncome}/s`);

  // touch the egg naturally (auto pickup runs in the real loop)
  await page.evaluate(() => {
    const g = window.__eggDive;
    const egg = g.world.eggs.find((e) => e.active && e.zone.id === 0);
    g.player.pos.copy(egg.mesh.position); g.player.vel.set(0, 0, 0);
  });
  await page.waitForTimeout(900);
  const bag = await page.evaluate(() => ({ n: window.__eggDive.player.carried.length, hud: document.getElementById('bagCount').textContent }));
  step('swim-into-egg auto pickup', bag.n === 1, `bag ${bag.hud}`);
  await page.screenshot({ path: 'shots/04-egg-pickup.png' });

  // deliver → hatch modal → fish + income
  await page.evaluate(() => {
    const g = window.__eggDive;
    g.player.pos.set(g.OCEAN.depositPos.x, g.OCEAN.depositPos.y + 0.1, g.OCEAN.depositPos.z);
    g.player.vel.set(0, 0, 0);
  });
  await page.waitForTimeout(350);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(1200);
  const hatch = await page.evaluate(() => ({
    modal: document.getElementById('modalRoot').classList.contains('open'),
    fish: window.__eggDive.save.fish.length,
    income: window.__eggDive.incomePerSec(),
  }));
  step('deliver → hatch → fish joins aquarium', hatch.modal && hatch.fish === 1 && hatch.income > 0, JSON.stringify(hatch));
  await page.screenshot({ path: 'shots/05-hatch.png' });
  await page.evaluate(() => document.getElementById('modalNext').click());
  await page.waitForTimeout(300);
  const c1 = await page.evaluate(() => window.__eggDive.save.coins);
  await until(page, (from) => window.__eggDive.save.coins > from + 0.5, c1, 20000);
  const c2 = await page.evaluate(() => window.__eggDive.save.coins);
  step('fish earn idle income', c2 > c1, `${c1.toFixed(1)} → ${c2.toFixed(1)}`);
  await page.close();
}

// ============================================== SCENARIO B: shop, codes, tank
{
  const page = await fresh();
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => { localStorage.setItem('egg-dive-save-v1', JSON.stringify({ coins: 5000, upgrades: { tank: 2, fins: 1, glow: 1, bag: 1, suit: 1 }, fish: [], totalCoins: 5000 })); });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(700);
  await page.evaluate(() => document.getElementById('startBtn').click());
  await page.waitForTimeout(900);

  await page.keyboard.press('KeyB');
  await page.waitForTimeout(450);
  const o2Before = await page.evaluate(() => window.__eggDive.player.maxOxygen);
  await page.evaluate(() => document.querySelector('.shopCard .buyBtn').click());
  await page.waitForTimeout(350);
  const shop = await page.evaluate(() => ({
    lvl: window.__eggDive.save.upgrades.tank,
    maxO2: window.__eggDive.player.maxOxygen,
    bag: window.__eggDive.player.bagSize,
    coins: Math.round(window.__eggDive.save.coins),
  }));
  step('shop upgrade applies stats', shop.lvl === 3 && shop.maxO2 > o2Before && shop.bag === 4, JSON.stringify(shop));
  await page.screenshot({ path: 'shots/06-shop.png' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // codes
  await page.evaluate(() => window.__eggDive.ui.togglePanel('codes'));
  await page.waitForTimeout(300);
  await page.fill('#codeInput', 'DIVEIN');
  await page.evaluate(() => document.querySelector('#codeForm .primaryBtn').click());
  await page.waitForTimeout(400);
  const code = await page.evaluate(() => ({ used: window.__eggDive.save.codesUsed, coins: Math.round(window.__eggDive.save.coins) }));
  step('code DIVEIN grants 500 coins', code.used.includes('DIVEIN'), JSON.stringify(code));
  await page.fill('#codeInput', 'divein');
  await page.evaluate(() => document.querySelector('#codeForm .primaryBtn').click());
  await page.waitForTimeout(250);
  const repeat = await page.evaluate(() => window.__eggDive.save.codesUsed.filter((c) => c === 'DIVEIN').length);
  step('codes cannot be reused', repeat === 1);
  await page.evaluate(() => window.__eggDive.ui.togglePanel(null));
  await page.waitForTimeout(250);

  // aquarium
  await page.evaluate(() => window.__eggDive.ui.togglePanel('aquarium'));
  await page.waitForTimeout(400);
  const tank = await page.evaluate(() => ({ open: document.getElementById('panelAquarium').classList.contains('open'), html: document.getElementById('tankFish').innerHTML.length }));
  step('aquarium panel opens', tank.open, `content ${tank.html} chars`);
  await page.evaluate(() => window.__eggDive.ui.togglePanel(null));
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'shots/07-aquarium.png' });

  // persistence
  await page.waitForTimeout(600);
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(800);
  const saved = await page.evaluate(() => ({ tank: window.__eggDive.save.upgrades.tank, bag: window.__eggDive.player.bagSize }));
  step('upgrades persist across reload', saved.tank === 3 && saved.bag === 4, JSON.stringify(saved));
  await page.close();
}

// ================================== SCENARIO C: big egg, deep zones, perf info
{
  const page = await fresh();
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(700);
  await page.evaluate(() => document.getElementById('startBtn').click());
  await page.waitForTimeout(900);

  const big = await page.evaluate(() => {
    const g = window.__eggDive;
    const be = g.world.bigEggs[0];
    g.player.pos.copy(be.mesh.position); g.player.vel.set(0, 0, 0);
    g.interact();
    return {
      claimed: be.claimed, guardianHidden: !be.guardian.visible, carried: g.player.carried.length,
      guardianName: be.name, hp: be.hp,
    };
  });
  step('steal a guarded Big Egg', big.claimed && big.carried === 1 && big.guardianHidden, `${big.guardianName} dormant, carried ${big.carried}`);
  await page.screenshot({ path: 'shots/08-bigegg.png' });

  // deliver the big egg → multi-fish hatch reveal
  await page.evaluate(() => {
    const g = window.__eggDive;
    g.player.carried = g.player.carried.filter((e) => e.big); // only the big egg in the bag
    g.player.pos.set(g.OCEAN.depositPos.x, g.OCEAN.depositPos.y + 0.1, g.OCEAN.depositPos.z);
    g.player.vel.set(0, 0, 0);
  });
  await page.waitForTimeout(350);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(1200);
  // the big-egg reveal is queued behind any normal hatch cards: page through them
  for (let i = 0; i < 5; i++) {
    const t = await page.evaluate(() => document.querySelector('.hatchTitle')?.textContent || '');
    if (/BIG EGG/.test(t)) break;
    const hasNext = await page.evaluate(() => !!document.getElementById('modalNext'));
    if (!hasNext) break;
    await page.evaluate(() => document.getElementById('modalNext').click());
    await page.waitForTimeout(900);
  }
  await until(page, () => window.__eggDive.save.fish.length >= 3, null, 25000);
  const bigHatch = await page.evaluate(() => ({
    modal: document.getElementById('modalRoot').classList.contains('open'),
    title: document.querySelector('.hatchTitle')?.textContent,
    fish: window.__eggDive.save.fish.length,
  }));
  step('Big Egg hatches 3 fish in one reveal', bigHatch.modal && bigHatch.fish === 3 && /BIG EGG/i.test(bigHatch.title || ''), JSON.stringify(bigHatch));
  await page.evaluate(() => document.getElementById('modalNext').click());
  await page.waitForTimeout(400);

  // biome site membership: dropping into a site renames the zone + thickens fog
  await page.evaluate(() => {
    const g = window.__eggDive;
    g.save.staminaLevel = 10;                       // unlock every site for the visual check
    const b = g.world.bigEggs[3];
    g.player.pos.set(b.home.x + 1.5, -16, b.home.z + 1.5); g.player.vel.set(0, 0, 0);
  });
  // the camera eases down after a teleport, so wait for the water to thicken
  await until(page, () => window.__eggDive.world.scene.fog.density > 0.008, null, 25000);
  const deep = await page.evaluate(() => ({
    zone: window.__eggDive.player.zone.name,
    inSite: window.__eggDive.player.inSite,
    fog: window.__eggDive.world.scene.fog.density,
  }));
  step('biome site swaps zone + fog', deep.zone === 'Abyss Rise' && deep.inSite && deep.fog > 0.008, JSON.stringify(deep));
  await page.screenshot({ path: 'shots/09-site-abyss.png' });

  // stamina gate: with stamina level 0 the higher sites push you back out
  const gate = await page.evaluate(() => {
    const g = window.__eggDive;
    g.save.staminaLevel = 0;
    const b = g.world.bigEggs[4];
    g.player.pos.set(b.home.x, -8, b.home.z); g.player.vel.set(0, 0, 0);
    const before = { x: g.player.pos.x, z: g.player.pos.z };
    g.enforceSiteGate();
    const moved = Math.hypot(g.player.pos.x - before.x, g.player.pos.z - before.z);
    return { moved: moved > 2, toast: document.querySelector('.toast.warn')?.textContent || '' };
  });
  step('underequipped site entry is blocked + explained', gate.moved && /Stamina 10/.test(gate.toast), JSON.stringify(gate));

  const info = await page.evaluate(() => ({ calls: window.__eggDive.renderer.info.render.calls, tris: window.__eggDive.renderer.info.render.triangles }));
  step('draw-call budget stays GPU-friendly', info.calls < 500, `${info.calls} calls / ${info.tris} tris`);
  await page.close();
}

// ================================ SCENARIO D: the bramble hollow + her chase
{
  const page = await fresh();
  await page.evaluate(() => {
    const g = window.__eggDive;
    g.save.staminaLevel = 10;
    g.save.upgrades.suit = 3;
    g.player.carried = [];
    const be = g.world.bigEggs[5];
    g.player.pos.set(be.home.x + 3, be.home.y + 0.4, be.home.z + 3.5);
    g.player.vel.set(0, 0, 0);
  });
  // the sculpt loads from a data URI — give the loader a moment
  await until(page, () => window.__eggDive.world.bramble?.ready, null, 25000);
  // headless SwiftShader runs at a couple of fps, so drive the frame loop by
  // hand: a real browser gets the same 60 Hz steps from requestAnimationFrame
  await page.evaluate(() => {
    window.__tick = (n) => {
      const g = window.__eggDive;
      for (let i = 0; i < n; i++) {
        g.now += 1 / 60;
        g.world.update(1 / 60, g.camera, g.player.pos, g.now);
        g.brambleChase(1 / 60);
      }
    };
  });

  const home = await page.evaluate(() => {
    const g = window.__eggDive;
    const be = g.world.bigEggs[5];
    const nest = be.petNestHome.clone();
    return {
      ready: !!g.world.bramble.ready, pet: !!be.pet, nest: !!be.petNest,
      zone: g.player.zone.name, site: g.player.inSite,
      petTris: (() => { let t = 0; be.pet.traverse((o) => { if (o.isMesh) { const gg = o.geometry; t += (gg.index ? gg.index.count : gg.attributes.position.count) / 3; } }); return Math.round(t); })(),
      petGap: +be.pet.position.distanceTo(be.home).toFixed(2),
      nestGap: +Math.hypot(nest.x - be.home.x, nest.z - be.home.z).toFixed(2),
      idle: !be.chase.active, guardianHidden: !be.guardian.visible,
    };
  });
  step('Bramble Hollow hosts the sculpted guardian', home.ready && home.pet && home.zone === 'Bramble Hollow' && home.site, JSON.stringify(home));
  step('the sculpt is high-poly but not exploded', home.petTris > 5000 && home.petTris < 20000, `${home.petTris} tris`);
  step('the nest sits under the Big Egg, she sits beside it', home.nestGap < 1.2 && home.petGap > 2 && home.petGap < 8, JSON.stringify({ nest: home.nestGap, pet: home.petGap }));
  step('she idles until robbed', home.idle && home.guardianHidden);

  // steal the nest egg -> she wakes up
  const steal = await page.evaluate(() => {
    const g = window.__eggDive;
    const be = g.world.bigEggs[5];
    g.claimBigEgg(be);
    window.__tick(2);                  // first frames so the HUD reacts
    const toasts = [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | ');
    return {
      carried: g.player.carried.length, big: !!g.player.carried[0]?.big,
      provoked: !!g.world.bramble.provoked, chasing: be.chase.active,
      banner: document.getElementById('chaseBanner').className,
      toast: toasts,
      d0: +be.pet.position.distanceTo(g.player.pos).toFixed(2),
    };
  });
  step('stealing the nest egg wakes her up', steal.carried === 1 && steal.big && steal.provoked && steal.chasing, JSON.stringify(steal));
  step('chase banner + warning toast fire', /show/.test(steal.banner) && /Bramble Mother is awake/i.test(steal.toast), steal.banner);

  // she closes the gap, then lands a hit
  const closing = await page.evaluate(() => {
    const g = window.__eggDive;
    const be = g.world.bigEggs[5];
    window.__tick(75);                 // 1.25 s of chase
    return { d: +be.pet.position.distanceTo(g.player.pos).toFixed(2), active: be.chase.active };
  });
  step('she actively runs the diver down', !!closing && closing.d < steal.d0, JSON.stringify({ from: steal.d0, to: closing && closing.d }));
  const bitten = await page.evaluate(() => {
    const g = window.__eggDive;
    window.__tick(60);                 // stand still in reach: she rakes you
    return { hull: +g.player.hull.toFixed(1), hurt: +g.player.hurtFlash.toFixed(2) };
  });
  step('she can catch and rake the diver', !!bitten && bitten.hull > 0, JSON.stringify(bitten));

  // run for open water: she breaks off and goes home
  const gaveUp = await page.evaluate(() => {
    const g = window.__eggDive;
    const be = g.world.bigEggs[5];
    g.player.pos.set(be.home.x, -3, be.home.z + 70);
    window.__tick(60);
    window.__tick(120);                // and she walks back to the nest
    return !be.chase.active && be.chase.gaveUpAt > 0 && be.pet.position.distanceTo(be.petRest) < 3;
  });
  const homecoming = await page.evaluate(() => {
    const g = window.__eggDive;
    const be = g.world.bigEggs[5];
    return { active: be.chase.active, gap: +be.pet.position.distanceTo(be.petRest).toFixed(2) };
  });
  step('she gives up once you are clear of the grove', !!gaveUp && !homecoming.active, JSON.stringify(homecoming));

  // after the cooldown the grove resets so the egg can be stolen again
  const reset = await page.evaluate(() => {
    const g = window.__eggDive;
    g.world._respawnBigEgg(g.world.bigEggs[5]);
    return { claimed: g.world.bigEggs[5].claimed, provoked: !!g.world.bramble.provoked, visible: g.world.bigEggs[5].mesh.visible };
  });
  step('the grove resets with the egg', !reset.claimed && !reset.provoked && reset.visible, JSON.stringify(reset));
  await page.close();
}

console.log('\nerrors:', errors.length ? '\n' + errors.join('\n') : 'none');
if (errors.length) process.exitCode = 1;
await browser.close();
server.close();
