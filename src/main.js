// ---------------------------------------------------------------------------
// EGG DIVE — main game controller
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { OCEAN, ZONES, RARITIES, rarityById, UPGRADES, upgradeCost, SPECIES, speciesForZone,
  CODES, WEATHERS, REBIRTH_REQ, REBIRTH_BONUS, zoneAtDepth, STAMINA, staminaCost, POOL,
  POOL_TIERS, poolTier, MAX_DEPTH_LIMIT, SITE_HALF, BRAMBLE_ZONE, CHASE } from './config.js';
import { siteCenter } from './world.js';
import { ZONE_ANGLES } from './config.js';
import { CurrentPool } from './pool.js';
import { World } from './world.js';
import { Player } from './player.js';
import { UI } from './ui.js';
import { loadSave, writeSave, wipeSave } from './save.js';
import { Sound } from './audio.js';

class Game {
  constructor() {
    this.save = loadSave();
    this.sound = new Sound();
    this.sound._mutedFlag = this.save.muted;
    this.started = false;
    this.paused = false;
    this.lastT = performance.now();
    this.now = 0;

    // --- renderer / scene / camera ---
    const canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x1e93ad, 0.007);
    this.scene.background = new THREE.Color(0x1e93ad);

    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.1, 1700);
    this.camera.position.set(0, 8, 16);

    // --- world / player / ui ---
    this.world = new World(this.scene);
    this.pool = new CurrentPool(this.scene);
    this._appliedPoolTier = 1;
    this.player = new Player(this.scene, this.camera, this.sound);
    this.ui = new UI(this);
    this.player.onBubble = (p) => this.world.bubble(p);
    this.applyStats();

    this.weatherIdx = 0;
    this.weather = WEATHERS[0];
    this.weatherTimer = 65;
    this.weatherCycle();

    this.guardianCooldown = {};
    this._perf = { frames: 0, t: 0, scale: 1 };
    this.depositCooldown = 0;
    this.autosaveTimer = 0;

    this._bindInput();
    window.addEventListener('resize', () => this._resize());
    this._resize();

    // preview HUD values
    this.ui.update(0.016);
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);

    // expose for debugging / automated tests
    this.OCEAN = OCEAN;
    this.POOL = POOL;
    this.ZONES = ZONES;
    this.POOL_TIERS = POOL_TIERS;
    window.__eggDive = this;
  }

  // -------------------------------------------------------------------------
  stats() {
    const u = this.save.upgrades;
    const st = this.save.staminaLevel || 0;
    return {
      // stamina is the dive-treadmill stat: more oxygen + a little speed
      oxygenMax: UPGRADES.tank.value(u.tank) + st * STAMINA.oxygenPerLevel,
      speed: UPGRADES.fins.value(u.fins) * (1 + st * STAMINA.speedPerLevel),
      lightRadius: UPGRADES.glow.value(u.glow),
      bagSize: UPGRADES.bag.value(u.bag),
      suit: UPGRADES.suit.value(u.suit),
      staminaLevel: st,
    };
  }

  // XP needed for the next stamina level
  staminaNeed() { return staminaCost(this.save.staminaLevel || 0); }

  grantStaminaXp(amount) {
    const maxed = (this.save.staminaLevel || 0) >= STAMINA.maxLevel;
    if (maxed) return;
    this.save.staminaXp += amount;
    while (this.save.staminaXp >= this.staminaNeed() && (this.save.staminaLevel || 0) < STAMINA.maxLevel) {
      this.save.staminaXp -= this.staminaNeed();
      this.save.staminaLevel = (this.save.staminaLevel || 0) + 1;
      this.applyStats();
      this.sound.hatch(false);
      this.ui.toast(`Stamina Level ${this.save.staminaLevel}! +${STAMINA.oxygenPerLevel}s oxygen, +${STAMINA.speedPerLevel * 100}% speed`, 'good', 4200);
      this.world.burst(this.player.pos, 0x8ff5ff, 40, 10);
      writeSave(this.save);
    }
  }

  applyStats() {
    this.player.setStats(this.stats());
    this.ui.el.bagRow.innerHTML = '';
    this.ui._bagRendered = -1;
  }

  incomePerSec() {
    const base = this.save.fish.reduce((s, f) => s + (f.income || 0), 0);
    let mul = 1 + this.save.rebirths * REBIRTH_BONUS;
    mul *= this.weather.mul; // golden ×2 / storm ×3 while the event lasts
    return base * mul;
  }

  // -------------------------------------------------------------------------
  start() {
    this.started = true;
    this.sound.init();
    this.sound.resume();
    this.weatherCycle(true);
    this.requestLock();
    this.ui.toast('Swim into glowing eggs to collect them!', 'info', 3400);
    setTimeout(() => this.ui.toast('Swim back to the island and hatch them on the HATCH EGGS pad.', 'info', 3800), 2200);
  }

  requestLock() {
    if (this.ui.touchMode) return;
    if (this.ui.panel || this.ui.modalOpen) return;
    const c = this.renderer.domElement;
    if (document.pointerLockElement !== c) {
      try { c.requestPointerLock(); } catch { /* ignore */ }
    }
  }

  setPaused(v) {
    this.paused = v;
    if (v && document.pointerLockElement) document.exitPointerLock();
    if (!v && this.started) setTimeout(() => this.requestLock(), 30);
  }

  toggleSound() {
    this.save.muted = !this.save.muted;
    this.sound.setMuted(this.save.muted);
    writeSave(this.save);
    if (!this.save.muted) { this.sound.init(); this.sound.resume(); this.sound.click(); }
    this.ui.update(0.016);
  }

  goToPool() {
    // stand on the island beside the pool and face the upstream wall (-X)
    this.player.pos.set(POOL.center.x + POOL.halfX + 2.4, OCEAN.baseDeckY, POOL.center.z);
    this.player.vel.set(0, 0, 0);
    this.player.yaw = Math.PI;
    this.player.pitch = -0.08;
    this.sound.splash();
    this.ui.toast('Dive into the pool, face the back wall and hold W to fight the current.', 'info', 4200);
  }

  toggleCamera() {
    this.player.cameraMode = this.player.cameraMode === 'third' ? 'first' : 'third';
    this.sound.click();
    this.ui.update(0.016);
  }

  // -------------------------------------------------------------------------
  _bindInput() {
    const p = this.player;
    const keymap = {
      KeyW: 'forward', ArrowUp: 'forward',
      KeyS: 'back', ArrowDown: 'back',
      KeyA: 'left', ArrowLeft: 'left',
      KeyD: 'right', ArrowRight: 'right',
      Space: 'up',
      KeyQ: 'down',
      ShiftLeft: 'sprint', ShiftRight: 'sprint',
    };
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const k = keymap[e.code];
      if (k) { p.input[k] = true; if (e.code === 'Space') e.preventDefault(); }
      if (e.code === 'KeyE') this.interact();
      if (e.code === 'KeyC') this.toggleCamera();
      if (e.code === 'KeyB') this.ui.togglePanel('shop');
      if (e.code === 'KeyN') this.ui.togglePanel('aquarium');
      if (e.code === 'KeyP') this.ui.togglePanel('stamina');
      if (e.code === 'KeyM') this.toggleSound();
      if (e.code === 'Escape') this.ui.closePanel();
    });
    window.addEventListener('keyup', (e) => {
      const k = keymap[e.code];
      if (k) p.input[k] = false;
    });
    window.addEventListener('blur', () => {
      for (const k of Object.keys(p.input)) if (typeof p.input[k] === 'boolean') p.input[k] = false;
    });

    const canvas = this.renderer.domElement;
    canvas.addEventListener('click', () => {
      if (!this.started) return;
      if (this.ui.panel || this.ui.modalOpen) return;
      this.requestLock();
    });

    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas) p.look(e.movementX, e.movementY);
    });

    canvas.addEventListener('wheel', (e) => {
      p.cameraDist = THREE.MathUtils.clamp(p.cameraDist + e.deltaY * 0.01, 4.2, 15);
    }, { passive: true });

    // drag look when pointer lock isn't available
    let dragging = false;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') dragging = true;
    });
    window.addEventListener('pointerup', () => { dragging = false; });
    window.addEventListener('pointermove', (e) => {
      if (!dragging || document.pointerLockElement) return;
      if (this.ui.panel || this.ui.modalOpen) return;
      if (e.buttons & 1) p.look(e.movementX, e.movementY);
    });

    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement && this.started) this.sound.resume();
    });
  }

  _resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  // -------------------------------------------------------------------------
  weatherCycle(silent = false) {
    const roll = Math.random();
    this.weatherIdx = roll < 0.6 ? 0 : roll < 0.88 ? 1 : 2;
    this.weather = WEATHERS[this.weatherIdx];
    this.weatherTimer = this.weather.duration;
    if (!silent) {
      if (this.weather.id === 'golden') this.ui.toast('☀ Golden Tide! Fish earn ×2 — new hatches get Golden mutations.', 'gold', 4200);
      if (this.weather.id === 'storm') this.ui.toast('⚡ Glow Storm! Fish earn ×3 — new hatches get Storm mutations.', 'purple', 4200);
      if (this.weather.id === 'clear') this.ui.toast('Clear tides — calm waters.', 'info', 2600);
    }
  }

  // -------------------------------------------------------------------------
  updateWeather(dt) {
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) this.weatherCycle();
    // tint the water slightly by weather
    if (this.world.fogColor) {
      const tint = new THREE.Color(this.weather.tint);
      const mix = this.weather.id === 'clear' ? 0 : 0.18;
      this.world.scene.fog.color.lerp(tint, mix * 0.06);
    }
  }

  // -------------------------------------------------------------------------
  interact() {
    if (!this.started || this.paused) return;
    const p = this.player;

    // deliver on the island deck
    const dx = p.pos.x - OCEAN.depositPos.x;
    const dz = p.pos.z - OCEAN.depositPos.z;
    if (Math.hypot(dx, dz) < 8 && p.pos.y > -3 && p.pos.y < 6) {
      this.depositEggs();
      return;
    }
    // island stations
    if (p.onLand) {
      for (const st of this.world.base.stations) {
        if (Math.hypot(p.pos.x - st.x, p.pos.z - st.z) < 3.4) {
          if (st.id === 'trails') this.ui.togglePanel('stamina');
          else this.ui.togglePanel('shop');
          return;
        }
      }
    }
    // steal big egg
    for (const be of this.world.bigEggs) {
      if (be.claimed) continue;
      if (p.pos.distanceTo(be.mesh.position) < be.radius * 0.38 + 4) {
        this.claimBigEgg(be);
        return;
      }
    }
    // manual pickup of nearest egg (touch friendliness)
    let best = null; let bestD = 3.6;
    for (const egg of this.world.eggs) {
      if (!egg.active) continue;
      const d = p.pos.distanceTo(egg.mesh.position);
      if (d < bestD) { bestD = d; best = egg; }
    }
    if (best) {
      if (p.bagFull) { this.ui.toast('Bag full! Swim back to the island to hatch.', 'warn'); this.sound.deny(); }
      else this.pickupEgg(best);
    }
  }

  pickupEgg(egg) {
    const p = this.player;
    if (p.bagFull) return;
    const rar = egg.rarity;
    p.carried.push({ rarity: rar.id, zone: egg.zone.id, color: rar.color });
    this.world.takeEgg(egg, this.now);
    this.world.burst(egg.mesh.position, rar.glow, 26, 9);
    const idx = RARITIES.findIndex((r) => r.id === rar.id);
    this.sound.pickup(idx);
    if (idx >= 3) this.ui.toast(`${rar.name} egg collected!`, rar.id === 'legendary' ? 'gold' : 'purple', 2400);
    this.ui._bagRendered = -1;
  }

  claimBigEgg(be) {
    const p = this.player;
    const rar = rarityById('legendary');
    // big eggs count as 1 slot but hatch into multiple fish
    if (p.bagFull) { this.ui.toast('Bag full! Deliver first, then come back for the Big Egg.', 'warn'); this.sound.deny(); return; }
    p.carried.push({ rarity: 'legendary', zone: be.zone, color: '#ffd76a', big: true });
    this.world.claimBigEgg(be, this.now);
    this.sound.bigEgg();
    // the bramble grove has a keeper: steal her egg and she wakes up
    if (be.zone === BRAMBLE_ZONE && this.world.startBrambleChase(be)) {
      this.world.bramble.provoked = true;
      this.world.bramble.provokedAt = this.now;
      this.ui.toast('⚠ The Bramble Mother is awake — SWIM!', 'warn', 4200);
      this.sound.growl();
      this.world.burst(be.home, 0x9ef07a, 60, 18);
    } else {
      this.ui.toast(`You stole the ${be.name}'s Big Egg!`, 'gold', 3600);
    }
    this.ui._bagRendered = -1;
  }

  depositEggs() {
    const p = this.player;
    if (!p.carried.length) {
      this.ui.toast('No eggs to deliver — dive down and grab some!', 'info');
      return;
    }
    const eggs = [...p.carried];
    p.carried = [];
    this.ui._bagRendered = -1;
    this.world.burst(this.world.depositPoint, 0x8fffd0, 50, 12);
    this.sound.splash();
    const bigEggs = eggs.filter((e) => e.big);
    const normal = eggs.filter((e) => !e.big);
    if (normal.length) this.ui.showHatch(normal, false);
    for (const big of bigEggs) {
      // a big egg yields three fish, first guaranteed epic+
      const three = [{ rarity: 'legendary', zone: big.zone, big: true },
        { rarity: Math.random() < 0.5 ? 'epic' : 'legendary', zone: big.zone },
        { rarity: ['rare', 'epic', 'legendary'][Math.floor(Math.random() * 3)], zone: big.zone }];
      this.ui.showHatch(three, true);
    }
  }

  // called from UI
  hatchEgg(eggSpec) {
    const zoneId = eggSpec.zone ?? 0;
    const species = speciesForZone(zoneId);
    let rarity = rarityById(eggSpec.rarity);
    if (eggSpec.big && rarity.id !== 'legendary') rarity = rarityById('epic');
    const rarityIdx = RARITIES.findIndex((r) => r.id === rarity.id);

    // weather mutation
    let mutation = null;
    let mul = 1;
    if (this.weather.id === 'golden') { mutation = 'Golden'; mul = 1.6; }
    else if (this.weather.id === 'storm') { mutation = 'Storm'; mul = 2.2; }
    else if (Math.random() < 0.06) { mutation = 'Glowing'; mul = 1.35; }

    const zoneMul = 1 + zoneId * 0.32;
    const income = +(rarity.income * zoneMul * mul).toFixed(1);
    const name = (mutation ? mutation + ' ' : '') + species.name;
    const coins = rarity.hatchCoins;
    this.save.coins += coins;
    this.save.totalCoins += coins;
    this.sound.coin();
    return { species, rarity, rarityIdx, income, name, coins, mutation };
  }

  addFish(r) {
    this.save.fish.push({
      sid: r.species.id, name: r.name, rarity: r.rarity.id,
      income: r.income, zone: 0, mutation: r.mutation || null,
    });
    writeSave(this.save);
    if (this.world.base) this.world.base.syncFish(this.save.fish);
    if (this.ui.panel === 'aquarium') this.ui.renderAquarium();
  }

  // -------------------------------------------------------------------------
  buyUpgrade(key) {
    const u = UPGRADES[key];
    const lvl = this.save.upgrades[key];
    if (lvl >= u.max) return;
    const cost = upgradeCost(key, lvl);
    if (this.save.coins < cost) { this.sound.deny(); return; }
    this.save.coins -= cost;
    this.save.upgrades[key] += 1;
    this.applyStats();
    this.sound.buy();
    this.ui.toast(`${u.name} upgraded to Lv ${this.save.upgrades[key]}!`, 'good');
    writeSave(this.save);
  }

  buyPoolTier() {
    const cur = this.save.poolTier || 1;
    if (cur >= POOL_TIERS.length) return;
    const next = poolTier(cur + 1);
    if (this.save.coins < next.cost) { this.sound.deny(); return; }
    this.save.coins -= next.cost;
    this.save.poolTier = cur + 1;
    this.applyStats();
    this.sound.buy();
    this.ui.toast(`Current Pool upgraded to Tier ${next.tier} — ${next.name}! Stamina ×${next.rate}`, 'gold', 4200);
    writeSave(this.save);
    if (this.ui.panel === 'stamina') this.ui.renderStamina();
    if (this.ui.panel === 'shop') this.ui.renderShop();
  }

  redeemCode(raw) {
    const code = String(raw || '').trim().toUpperCase();
    if (!code) return;
    const def = CODES[code];
    if (!def) { this.ui.toast(`"${code}" isn't a valid code.`, 'warn'); this.sound.deny(); return; }
    if (this.save.codesUsed.includes(code)) { this.ui.toast('You already used that code.', 'warn'); this.sound.deny(); return; }
    this.save.codesUsed.push(code);
    if (def.coins) {
      this.save.coins += def.coins;
      this.save.totalCoins += def.coins;
      this.sound.coin();
      this.ui.toast(`Code redeemed: +${def.coins.toLocaleString()} coins!`, 'good', 3200);
    }
    if (def.egg) {
      this.sound.hatch(false);
      this.ui.togglePanel(null);
      setTimeout(() => this.ui.showHatch([{ rarity: def.egg, zone: 1 }], false), 80);
      this.ui.toast('Code redeemed: Epic egg!', 'gold', 3000);
    }
    writeSave(this.save);
    this.ui.renderCodes();
    if (this.ui.panel === 'shop') this.ui.renderShop();
  }

  doRebirth() {
    const next = this.save.rebirths + 1;
    const keep = {
      codesUsed: this.save.codesUsed,
      muted: this.save.muted,
      playTime: this.save.playTime,
    };
    this.save.coins = 0;
    this.save.totalCoins = 0;
    this.save.fish = [];
    this.save.pendingEggs = [];
    this.save.upgrades = { tank: 0, fins: 0, glow: 0, bag: 0, suit: 0 };
    this.save.bigEggs = {};
    this.save.rebirths = next;
    Object.assign(this.save, keep);
    this.player.teleportToBoat();
    this.applyStats();
    this.sound.bigEgg();
    this.ui.togglePanel(null);
    this.ui.toast(`Rebirth ${next}! Fish now earn +${Math.round(next * 25)}% extra.`, 'gold', 4500);
    writeSave(this.save);
  }

  // -------------------------------------------------------------------------
  handleWashed() {
    const p = this.player;
    const lost = p.carried.length;
    p.carried = [];
    p.teleportToBoat();
    this.ui._bagRendered = -1;
    this.ui.washed(lost);
  }

  guardianCheck(dt) {
    const p = this.player;
    for (const be of this.world.bigEggs) {
      if (be.claimed) continue;
      const d = p.pos.distanceTo(be.home);
      if (d < 30) be.aggro = Math.max(be.aggro, 0.4);
      if (d < 26 && Math.random() < dt * 0.8) be.aggro = 1.6;
      const gd = p.pos.distanceTo(be.guardian.position);
      const cd = this.guardianCooldown[be.zone] || 0;
      if (gd < 4.6 && this.now > cd) {
        this.guardianCooldown[be.zone] = this.now + 1.5;
        p.damage(13);
        p.knockback(be.guardian.position, 13);
        this.sound.hurt();
        this.ui.toast(`${be.name} slams you!`, 'warn');
        this.world.burst(p.pos, 0xff6a4d, 24, 10);
      }
    }
  }

  // The Bramble Mother does not orbit: once her egg is gone she runs you down.
  brambleChase(dt) {
    const p = this.player;
    const be = this.world.bigEggs[BRAMBLE_ZONE];
    const br = this.world.bramble;
    if (!be || !be.chase || !br || !br.ready) { this.ui.setChase(null); return; }
    const ch = be.chase;
    if (ch.active) this.ui.setChase(p.pos.distanceTo(be.pet.position));

    // a long chase ends: she gives up and trudges home
    if (!ch.active && br.provoked && ch.gaveUpAt && this.now - ch.gaveUpAt < 0.4 && !this._gaveUpToast) {
      this._gaveUpToast = true;
      this.ui.toast('She loses your scent and sinks back to the nest.', 'info', 3200);
      setTimeout(() => { this._gaveUpToast = false; }, 6000);
    }
    if (br.provoked && this.now - (br.provokedAt || 0) > CHASE.cooldown) {
      br.provoked = false;
      ch.active = false;
    }
    if (!ch.active) { this.ui.setChase(null); return; }

    // contact damage, once every 1.4 s
    const d = p.pos.distanceTo(be.pet.position);
    if (d < CHASE.catchRadius && this.now > (ch.lastHit || 0) + 1.4) {
      ch.lastHit = this.now;
      p.damage(CHASE.damage);
      p.knockback(be.pet.position, 18);
      this.sound.hurt();
      this.world.burst(p.pos, 0xff6a4d, 30, 12);
      this.ui.flashChase?.();
      if (this.now - (this._lastBrambleToast || -99) > 6) {
        this._lastBrambleToast = this.now;
        this.ui.toast('The Bramble Mother rakes you — keep swimming!', 'warn', 2600);
      }
    }
  }

  interactionPrompts() {
    const p = this.player;
    if (!this.started || this.paused) { this.ui.setPrompt(null); return; }
    let prompt = null;

    const dx = p.pos.x - OCEAN.depositPos.x;
    const dz = p.pos.z - OCEAN.depositPos.z;
    const nearDeposit = Math.hypot(dx, dz) < 9 && p.pos.y > -4;
    if (nearDeposit) {
      prompt = p.carried.length
        ? `Press E / ACT to hatch ${p.carried.length} egg${p.carried.length > 1 ? 's' : ''} on the island`
        : 'Dive off the pier for eggs — then hatch them here';
    }
    if (!prompt && p.onLand) {
      // upgrade stations + pool prompts
      for (const st of this.world.base.stations) {
        const d = Math.hypot(p.pos.x - st.x, p.pos.z - st.z);
        if (d < 3.4) {
          prompt = st.id === 'trails'
            ? 'Press E to open the Current Pool tiers (P)'
            : st.id === 'speed'
              ? 'Press E to open the Shop (B) — fins + tank'
              : st.id === 'rebirth'
                ? 'Press E to open Rebirth'
                : 'Press E for the Shop — spend your coins';
          this._stationHint = st.id;
          break;
        }
      }
    }

    if (!prompt) {
      for (const be of this.world.bigEggs) {
        if (!be.claimed && p.pos.distanceTo(be.mesh.position) < be.radius * 0.5 + 5) {
          prompt = `Press E / ACT to steal the BIG EGG! (guarded)`;
          break;
        }
      }
    }
    if (!prompt && p.bagFull && p.inWater) prompt = 'Bag full — return to the island to hatch!';

    // nearest egg hint when close
    if (!prompt) {
      let best = null; let bestD = 4.5;
      for (const egg of this.world.eggs) {
        if (!egg.active) continue;
        const d = p.pos.distanceTo(egg.mesh.position);
        if (d < bestD) { bestD = d; best = egg; }
      }
      if (best) prompt = p.bagFull ? null : `Swim into the ${best.rarity.name} egg to collect`;
    }
    this.ui.setPrompt(prompt);
  }

  // current / kelp / dark / storm pressure per biome site
  applyBiomeHazards(dt) {
    const p = this.player;
    const zone = p.zone;
    if (!p.inWater) return;
    const c = siteCenter(zone.id);
    const insideSite =
      Math.abs(p.pos.x - c.x) < SITE_HALF && Math.abs(p.pos.z - c.z) < SITE_HALF &&
      p.pos.y > zone.floorY - 1.5 && p.pos.y < 2;

    if (!insideSite) return;
    if (zone.hazard === 'current') {
      // steady drag away from the egg cluster
      const ang = ZONE_ANGLES[zone.id];
      p.vel.x += Math.cos(ang) * zone.hazardPower * dt;
      p.vel.z += Math.sin(ang) * zone.hazardPower * dt;
    } else if (zone.hazard === 'kelp') {
      p.vel.multiplyScalar(1 - Math.min(0.6, zone.hazardPower) * dt * 3);
    } else if (zone.hazard === 'bramble') {
      // thorns snag your fins: slow going while she is awake (she is the real hazard)
      const awake = this.world.bramble && this.world.bramble.provoked;
      const drag = (awake ? zone.hazardPower * 1.6 : zone.hazardPower * 0.5);
      p.vel.multiplyScalar(1 - Math.min(0.75, drag) * dt * 2.4);
      if (awake && Math.random() < dt * 2.5) this.world.burst(p.pos, 0x6f9a3a, 4, 4);
    } else if (zone.hazard === 'storm') {
      const t = this.now;
      p.vel.x += Math.sin(t * 1.7) * zone.hazardPower * dt * 6;
      p.vel.z += Math.cos(t * 1.3) * zone.hazardPower * dt * 6;
      if (Math.random() < dt * 0.6) this.world.burst(p.pos, 0xc8fbff, 8, 6);
    }
  }

  // biome sites are gated by STAMINA level (swim-treadmill progression)
  enforceSiteGate() {
    const p = this.player;
    const zone = p.zone;
    const need = zone.staminaReq || 0;
    const have = this.save.staminaLevel || 0;
    if (have >= need) return;
    const c = siteCenter(zone.id);
    const inside =
      Math.abs(p.pos.x - c.x) < SITE_HALF && Math.abs(p.pos.z - c.z) < SITE_HALF && p.pos.y < 1;
    if (!inside) return;
    // push the diver back out of the locked biome — if they are dead on the
    // site centre, shove them outward along the ring instead of nowhere
    let ox = p.pos.x - c.x;
    let oz = p.pos.z - c.z;
    let d = Math.hypot(ox, oz);
    if (d < 0.01) {
      const cr = Math.hypot(c.x, c.z) || 1;
      ox = c.x / cr; oz = c.z / cr; d = 1;
    }
    p.pos.x = c.x + (ox / d) * (SITE_HALF + 4);
    p.pos.z = c.z + (oz / d) * (SITE_HALF + 4);
    this.gateCooldown = (this.gateCooldown || 0) - 1;
    if (this.gateCooldown <= 0) {
      this.gateCooldown = 180; // frames
      this.sound.deny();
      this.ui.toast(`${zone.name} needs Stamina ${need} — train in the Current Pool!`, 'warn', 3600);
    }
  }

  autoPickup() {
    const p = this.player;
    if (p.bagFull) return;
    for (const egg of this.world.eggs) {
      if (!egg.active) continue;
      if (p.pos.distanceTo(egg.mesh.position) < 2.3) {
        this.pickupEgg(egg);
        break;
      }
    }
  }

  // -------------------------------------------------------------------------
  loop(ts) {
    requestAnimationFrame(this.loop);
    const dtRaw = Math.min(0.05, (ts - this.lastT) / 1000 || 0.016);
    this.lastT = ts;
    const dt = this.paused ? 0 : dtRaw;
    this.now += dtRaw;

    // player
    const pausedForPlayer = this.paused || !this.started;
    const washed = this.player.update(dtRaw, this.now, pausedForPlayer);
    if (washed === 'washed') this.handleWashed();

    // current pool (dive treadmill): drag, walls, streaks + stamina XP
    this.pool.update(dtRaw, this.player, this.player.input, this.camera);
    const wantedTier = this.save.poolTier || 1;
    if (wantedTier !== this._appliedPoolTier) {
      this.pool.setTier(wantedTier);
      this._appliedPoolTier = wantedTier;
    }
    if (!pausedForPlayer) {
      this.pool.constrain(this.player);
      if (this.pool.isTraining(this.player, this.player.input)) {
        this.staminaTraining = true;
        const tier = poolTier(this.save.poolTier || 1);
        this.grantStaminaXp(STAMINA.xpPerSec * tier.rate * dtRaw);
      } else {
        this.staminaTraining = false;
      }
      this.applyBiomeHazards(dtRaw);
      this.enforceSiteGate();
      this.autoPickup();
      this.guardianCheck(dtRaw);
      this.brambleChase(dtRaw);
      this.interactionPrompts();
    } else {
      this.ui.setPrompt(null);
    }
    this.world.update(dt, this.camera, this.player.pos, this.now);
    this.updateWeather(dtRaw);

    // economy
    const rate = this.incomePerSec();
    if (rate > 0 && this.started) {
      const gain = rate * dtRaw;
      this.save.coins += gain;
      this.save.totalCoins += gain;
    }

    // autosave
    this.autosaveTimer += dtRaw;
    if (this.autosaveTimer > 8) {
      this.autosaveTimer = 0;
      writeSave(this.save);
    }

    // adaptive resolution — keeps weak / integrated GPUs smooth
    this._perf.frames++;
    this._perf.t += dtRaw;
    if (this._perf.t > 2.5 && this.started) {
      const fps = this._perf.frames / this._perf.t;
      if (fps < 32 && this._perf.scale > 0.62) {
        this._perf.scale = Math.max(0.62, this._perf.scale - 0.14);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75) * this._perf.scale);
      }
      this._perf.frames = 0;
      this._perf.t = 0;
    }

    this.ui.update(dtRaw);
    this.renderer.render(this.scene, this.camera);
  }
}

// boot
const game = new Game();
export default game;
