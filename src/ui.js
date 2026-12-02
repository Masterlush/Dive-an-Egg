// ---------------------------------------------------------------------------
// UI — HUD, panels, modals, toasts, touch controls.
// ---------------------------------------------------------------------------
import { RARITIES, rarityById, UPGRADES, upgradeCost, SPECIES, ZONES, REBIRTH_REQ, CODES, STAMINA, POOL_TIERS, poolTier, CHASE } from './config.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n).toLocaleString('en-US');

export class UI {
  constructor(game) {
    this.game = game;
    this.panel = null;
    this.modalQueue = [];
    this.modalOpen = false;
    this.toastCount = 0;
    this.coinDisplay = 0;
    this.lastZone = -1;
    this.bannerTimer = 0;
    this.promptText = null;
    this.hatchTimer = null;

    this.el = {
      coins: $('coinsValue'),
      rate: $('rateValue'),
      weather: $('weatherPill'),
      zoneName: $('zoneName'),
      depthNow: $('depthNow'),
      oxygenFill: $('oxygenFill'),
      oxygenText: $('oxygenText'),
      hullFill: $('hullFill'),
      hullText: $('hullText'),
      bagRow: $('bagRow'),
      bagCount: $('bagCount'),
      depthMarker: $('depthMarker'),
      depthFill: $('depthFill'),
      prompt: $('prompt'),
      banner: $('zoneBanner'),
      toasts: $('toasts'),
      crosshair: $('crosshair'),
      pressure: $('pressureWarning'),
      chase: $('chaseBanner'),
      hurt: $('hurtFlash'),
      joystick: $('joystick'),
      joystickKnob: $('joystickKnob'),
      modalRoot: $('modalRoot'),
      startScreen: $('startScreen'),
      startBtn: $('startBtn'),
      staminaFill: $('staminaFill'),
      staminaText: $('staminaText'),
      staminaLvl: $('staminaLvl'),
      trainTag: $('trainTag'),
      soundBtn: $('btnSound'),
      camBtn: $('btnCam'),
    };
    this.touchMode = matchMedia('(pointer: coarse)').matches;
    if (this.touchMode) document.body.classList.add('touch');
    this._buildDepthGauge();
    this._bind();
  }

  _bind() {
    const g = this.game;
    $('btnShop').addEventListener('click', () => this.togglePanel('shop'));
    $('btnTank').addEventListener('click', () => this.togglePanel('aquarium'));
    $('btnCodes').addEventListener('click', () => this.togglePanel('codes'));
    $('btnHelp').addEventListener('click', () => this.togglePanel('help'));
    $('btnPool').addEventListener('click', () => this.togglePanel('stamina'));
    $('btnCloseShop').addEventListener('click', () => this.togglePanel(null));
    $('btnCloseTank').addEventListener('click', () => this.togglePanel(null));
    $('btnCloseCodes').addEventListener('click', () => this.togglePanel(null));
    $('btnCloseHelp').addEventListener('click', () => this.togglePanel(null));
    $('btnCloseStamina').addEventListener('click', () => this.togglePanel(null));
    $('btnTrain').addEventListener('click', () => {
      this.togglePanel(null);
      this.game.goToPool();
    });
    this.el.soundBtn.addEventListener('click', () => g.toggleSound());
    this.el.camBtn.addEventListener('click', () => g.toggleCamera());

    $('startBtn').addEventListener('click', () => {
      this.el.startScreen.classList.add('hidden');
      g.start();
    });

    $('codeForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('codeInput').value;
      g.redeemCode(v);
      $('codeInput').value = '';
    });

    $('btnRebirth').addEventListener('click', () => this.confirmRebirth());
    $('btnWipe').addEventListener('click', () => this.confirmWipe());

    this._bindTouch();
  }

  _bindTouch() {
    const g = this.game;
    const joy = this.el.joystick;
    if (!joy) return;
    let active = false;
    let id = null;
    const R = 46;
    const set = (dx, dy) => {
      const len = Math.hypot(dx, dy);
      const k = len > R ? R / len : 1;
      this.el.joystickKnob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      g.player.input.joyX = (dx * k) / R;
      g.player.input.joyY = (-dy * k) / R;
    };
    joy.addEventListener('pointerdown', (e) => {
      active = true; id = e.pointerId; joy.setPointerCapture(id);
      const r = joy.getBoundingClientRect();
      set(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    });
    joy.addEventListener('pointermove', (e) => {
      if (!active || e.pointerId !== id) return;
      const r = joy.getBoundingClientRect();
      set(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    });
    const end = () => {
      active = false;
      this.el.joystickKnob.style.transform = 'translate(0,0)';
      g.player.input.joyX = 0; g.player.input.joyY = 0;
    };
    joy.addEventListener('pointerup', end);
    joy.addEventListener('pointercancel', end);

    const up = $('touchUp'); const down = $('touchDown');
    const bindHold = (el, key) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('active'); g.player.input[key] = true; });
      const off = () => { el.classList.remove('active'); g.player.input[key] = false; };
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    bindHold(up, 'touchUp');
    bindHold(down, 'touchDown');
    const act = $('touchAct');
    if (act) act.addEventListener('click', () => g.interact());
    const cam = $('touchCam');
    if (cam) cam.addEventListener('click', () => g.toggleCamera());
  }

  _buildDepthGauge() {
    // The gauge is now a site ladder: five biome rows, each showing the
    // stamina level it needs. The bottom segment tracks your dive depth.
    const bands = this.el.depthMarker.parentElement;
    const ladder = document.createElement('div');
    ladder.className = 'siteLadder';
    ZONES.forEach((z) => {
      const row = document.createElement('div');
      row.className = 'siteRow';
      row.dataset.zone = z.id;
      row.style.setProperty('--zc', '#' + z.color.toString(16).padStart(6, '0'));
      const stars = z.staminaReq ? '★'.repeat(Math.ceil(z.staminaReq / 2)) : '★';
      const gate = z.staminaReq ? `STAMINA ${z.staminaReq}` : 'OPEN';
      row.innerHTML = `<i></i><span class="lbl"><span class="nm">${z.short || z.name}</span>` +
        `<span class="rq">${gate}</span></span><em>${stars}</em>`;
      ladder.appendChild(row);
    });
    bands.insertBefore(ladder, this.el.depthMarker);
    this.ladderRows = [...ladder.querySelectorAll('.siteRow')];
  }

  // --- HUD frame update -----------------------------------------------------
  update(dt) {
    const g = this.game;
    const p = g.player;
    const save = g.save;

    // animated coin counter
    const target = save.coins;
    this.coinDisplay += (target - this.coinDisplay) * Math.min(1, dt * 8);
    if (Math.abs(target - this.coinDisplay) < 0.6) this.coinDisplay = target;
    this.el.coins.textContent = fmt(this.coinDisplay);
    this.el.rate.textContent = '+' + g.incomePerSec().toFixed(1) + '/s';

    // oxygen + hull
    const o = p.oxygen / p.maxOxygen;
    this.el.oxygenFill.style.width = (o * 100).toFixed(1) + '%';
    this.el.oxygenFill.classList.toggle('low', o < 0.25);
    this.el.oxygenFill.classList.toggle('empty', o <= 0.001);
    this.el.oxygenText.textContent = Math.ceil(p.oxygen) + 's';
    this.el.hullFill.style.width = p.hull.toFixed(1) + '%';
    this.el.hullFill.classList.toggle('low', p.hull < 35);
    this.el.hullText.textContent = Math.round(p.hull) + '%';

    // stamina (the dive-treadmill stat)
    const g2 = this.game;
    const lvl = save.staminaLevel || 0;
    const need = g2.staminaNeed();
    const xp = save.staminaXp || 0;
    const frac = lvl >= STAMINA.maxLevel ? 1 : Math.min(1, xp / need);
    if (this.el.staminaFill) {
      this.el.staminaFill.style.width = (frac * 100).toFixed(1) + '%';
      this.el.staminaFill.classList.toggle('maxed', lvl >= STAMINA.maxLevel);
      this.el.staminaFill.classList.toggle('training', !!g2.staminaTraining);
      this.el.staminaText.textContent = lvl >= STAMINA.maxLevel ? 'MAX' : `${Math.floor(xp)}/${need}`;
      this.el.staminaLvl.textContent = 'Lv ' + lvl;
      this.el.trainTag.classList.toggle('show', !!g2.staminaTraining);
    }

    // depth + zone
    const depth = Math.round(p.depth);
    this.el.depthNow.textContent = depth + 'm';
    const zoneNow = p.zone;
    const atSite = p.inSite;
    this.el.zoneName.textContent = atSite ? zoneNow.name : 'Open Water';
    this.el.depthFill.style.height = (Math.min(1, depth / 24) * 100).toFixed(1) + '%';
    this.el.depthMarker.style.bottom = (Math.min(1, depth / 24) * 100).toFixed(1) + '%';
    this.el.depthMarker.style.setProperty('--zc', '#' + zoneNow.color.toString(16).padStart(6, '0'));
    if (this.ladderRows) {
      for (const row of this.ladderRows) {
        const zid = +row.dataset.zone;
        const need = ZONES[zid].staminaReq;
        row.classList.toggle('here', atSite && zid === zoneNow.id);
        row.classList.toggle('locked', (g.save.staminaLevel || 0) < need);
      }
    }
    // damage / chase vignette: red creeps in as she closes the gap
    if (this.el.hurt) {
      const chaseGlow = this.chaseDist == null ? 0
        : Math.max(0, Math.min(1, 1 - this.chaseDist / 22)) * 0.55;
      this.el.hurt.style.opacity = Math.max(p.hurtFlash * 0.75, chaseGlow).toFixed(3);
    }
    this.el.pressure.classList.toggle('show', p.overPressure);
    if (p.overPressure) this.el.pressure.textContent = `⚠ PRESSURE — suit rated to ${p.depthLimit}m, you are at ${p.depth.toFixed(0)}m!`;

    // bag
    if (p.carried.length !== this._bagRendered) {
      this._bagRendered = p.carried.length;
      this.el.bagRow.innerHTML = '';
      for (let i = 0; i < p.bagSize; i++) {
        const slot = document.createElement('div');
        slot.className = 'bagSlot';
        const egg = p.carried[i];
        if (egg) {
          slot.classList.add('filled');
          slot.style.setProperty('--egg', egg.color);
          const e = document.createElement('div');
          e.className = 'miniEgg';
          slot.appendChild(e);
        }
        this.el.bagRow.appendChild(slot);
      }
      this.el.bagCount.textContent = `${p.carried.length}/${p.bagSize}`;
      this.el.bagRow.classList.toggle('full', p.bagFull);
    }

    // zone banner (site entry only — the open-water hub is not a zone)
    const bannerId = atSite ? zoneNow.id : -1;
    if (bannerId !== this.lastZone) {
      if (bannerId !== -1) {
        const need = zoneNow.staminaReq;
        this.showBanner(zoneNow.name, zoneNow.id, need);
      }
      this.lastZone = bannerId;
    }

    // weather
    const w = g.weather;
    this.el.weather.textContent = `${w.name}${w.mul > 1 ? ' ×' + w.mul : ''}`;
    this.el.weather.className = 'pill weather ' + w.id;
    this.el.weather.style.opacity = w.mul > 1 ? 1 : 0.75;

    // prompt
    if (this.promptText) {
      this.el.prompt.textContent = this.promptText;
      this.el.prompt.classList.add('show');
    } else {
      this.el.prompt.classList.remove('show');
    }

    this.el.crosshair.style.display = g.player.cameraMode === 'first' ? 'block' : 'none';
    this.el.camBtn.textContent = g.player.cameraMode === 'first' ? '1st Person' : '3rd Person';
    this.el.soundBtn.textContent = g.sound.muted ? 'Sound Off' : 'Sound On';

    // toast cleanup
    const toasts = this.el.toasts.children;
    for (let i = toasts.length - 1; i >= 0; i--) {
      if (toasts[i].dataset.done === '1') toasts[i].remove();
    }
  }

  setPrompt(text) { this.promptText = text; }

  // Bramble Mother chase HUD: pass the gap in metres, or null to clear.
  setChase(dist) {
    this.chaseDist = dist;
    if (!this.el.chase) return;
    if (dist == null) { this.el.chase.classList.remove('show', 'near'); return; }
    this.el.chase.classList.add('show');
    this.el.chase.classList.toggle('near', dist < CHASE.catchRadius * 3);
    this.el.chase.textContent = `⚠ BRAMBLE MOTHER — ${Math.max(1, Math.round(dist))} m`;
  }

  showBanner(name, zoneId, need = 0) {
    const req = need > 0 ? ` · STAMINA ${need}` : ' · OPEN';
    this.el.banner.innerHTML = `<span class="bannerZone">SITE ${zoneId + 1}${req}</span><strong>${name}</strong>`;
    this.el.banner.classList.add('show');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => this.el.banner.classList.remove('show'), 2600);
  }

  toast(text, type = 'info', ms = 2600) {
    const t = document.createElement('div');
    t.className = 'toast ' + type;
    t.textContent = text;
    this.el.toasts.appendChild(t);
    while (this.el.toasts.children.length > 5) this.el.toasts.firstChild.remove();
    setTimeout(() => { t.dataset.done = '1'; }, ms);
  }

  // --- panels ---------------------------------------------------------------
  togglePanel(name) {
    if (this.modalOpen) return;
    if (this.panel === name) name = null;
    this.panel = name;
    for (const p of ['shop', 'aquarium', 'codes', 'help', 'stamina']) {
      $('panel' + p[0].toUpperCase() + p.slice(1)).classList.toggle('open', this.panel === p);
    }
    if (name === 'shop') this.renderShop();
    if (name === 'aquarium') this.renderAquarium();
    if (name === 'codes') this.renderCodes();
    if (name === 'stamina') this.renderStamina();
    this.game.setPaused(!!name);
  }

  closePanel() { if (this.panel) this.togglePanel(null); }

  renderShop() {
    const g = this.game;
    const save = g.save;
    const list = $('shopList');
    list.innerHTML = '';
    for (const key of Object.keys(UPGRADES)) {
      const u = UPGRADES[key];
      const lvl = save.upgrades[key];
      const maxed = lvl >= u.max;
      const cost = upgradeCost(key, lvl);
      const can = !maxed && save.coins >= cost;
      const card = document.createElement('div');
      card.className = 'shopCard' + (maxed ? ' maxed' : '');
      card.innerHTML = `
        <div class="shopIcon ${key}">${this._icon(key)}</div>
        <div class="shopInfo">
          <div class="shopName">${u.name} <span class="lvl">Lv ${lvl}/${u.max}</span></div>
          <div class="shopDesc">${maxed ? 'Fully upgraded' : u.desc(lvl + 1)}</div>
          <div class="shopPips">${Array.from({ length: u.max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>
        </div>
        <button class="buyBtn ${can ? '' : 'disabled'}" ${can ? '' : 'disabled'} data-key="${key}">
          ${maxed ? 'MAX' : `<span class="coinIcon">●</span>${fmt(cost)}`}
        </button>`;
      if (can) {
        card.querySelector('.buyBtn').addEventListener('click', () => {
          g.buyUpgrade(key);
          this.renderShop();
        });
      }
      list.appendChild(card);
    }

    const nextReq = REBIRTH_REQ(save.rebirths);
    const progress = Math.min(1, save.totalCoins / nextReq);
    $('rebirthInfo').innerHTML = `
      <div class="rebirthTitle">Rebirth ${save.rebirths + 1}</div>
      <div class="rebirthDesc">Reset coins, upgrades, fish & eggs — keep a permanent <b>+${Math.round((save.rebirths + 1) * 25)}%</b> fish income.</div>
      <div class="rebirthBar"><div style="width:${(progress * 100).toFixed(1)}%"></div></div>
      <div class="rebirthReq">${fmt(Math.min(save.totalCoins, nextReq))} / ${fmt(nextReq)} lifetime coins</div>`;
    $('btnRebirth').disabled = save.totalCoins < nextReq;
    $('btnRebirth').classList.toggle('disabled', save.totalCoins < nextReq);

    $('coinBank').innerHTML = `<span class="coinIcon">●</span> ${fmt(save.coins)}`;
  }

  _icon(key) {
    const icons = {
      tank: '<svg viewBox="0 0 24 24"><rect x="7" y="4" width="10" height="16" rx="5" fill="currentColor" opacity=".85"/><rect x="10" y="2" width="4" height="3" rx="1" fill="currentColor"/></svg>',
      fins: '<svg viewBox="0 0 24 24"><path d="M4 18 C8 6 14 4 20 4 C18 10 16 14 8 18 Z" fill="currentColor" opacity=".85"/></svg>',
      glow: '<svg viewBox="0 0 24 24"><circle cx="12" cy="10" r="5" fill="currentColor" opacity=".9"/><rect x="11" y="14" width="2" height="6" fill="currentColor"/><path d="M8 21 h8" stroke="currentColor" stroke-width="2"/></svg>',
      bag: '<svg viewBox="0 0 24 24"><path d="M5 8 h14 l-1.5 12 h-11 Z" fill="currentColor" opacity=".85"/><path d="M8 8 a4 4 0 0 1 8 0" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
      suit: '<svg viewBox="0 0 24 24"><path d="M12 2 l7 3 v6 c0 5-3 9-7 11 c-4-2-7-6-7-11 V5 Z" fill="currentColor" opacity=".85"/></svg>',
    };
    return icons[key] || '';
  }

  renderAquarium() {
    const g = this.game;
    const save = g.save;
    $('tankTotal').innerHTML = `<span><b>${save.fish.length}</b> fish in your aquarium</span><span>+<b class="gold">${g.incomePerSec().toFixed(1)}</b> coins/sec</span>`;
    const wrap = $('tankFish');
    wrap.innerHTML = '';
    if (!save.fish.length) {
      wrap.innerHTML = `<div class="emptyTank">
        <div class="emptyFish">🐟</div>
        <div>Your aquarium is empty.<br/>Dive, grab glowing eggs and deposit them at the boat!</div>
      </div>`;
      return;
    }
    const sorted = [...save.fish].sort((a, b) => b.income - a.income);
    for (const f of sorted) {
      const sp = SPECIES.find((s) => s.id === f.sid) || SPECIES[0];
      const r = rarityById(f.rarity);
      const card = document.createElement('div');
      card.className = 'fishCard';
      card.style.setProperty('--rc', r.color);
      card.innerHTML = `
        <div class="fishArt" style="--body:#${sp.body.toString(16).padStart(6, '0')};--fin:#${sp.fin.toString(16).padStart(6, '0')}">
          <svg viewBox="0 0 64 40">
            <ellipse cx="28" cy="20" rx="16" ry="10" fill="var(--body)"/>
            <path d="M12 20 L2 12 L4 20 L2 28 Z" fill="var(--fin)"/>
            <path d="M26 10 L32 3 L38 10 Z" fill="var(--fin)"/>
            <circle cx="38" cy="17" r="2.4" fill="#0a1020"/>
            <circle cx="38.8" cy="16.4" r="0.9" fill="#fff"/>
          </svg>
        </div>
        <div class="fishMeta">
          <div class="fishName">${f.name}</div>
          <div class="fishRar" style="color:${r.color}">${r.name}</div>
        </div>
        <div class="fishInc">+${f.income.toFixed(1)}<span>/s</span></div>`;
      wrap.appendChild(card);
    }
  }

  renderStamina() {
    const g = this.game;
    const save = g.save;
    const tierLvl = save.poolTier || 1;
    const tier = poolTier(tierLvl);
    const nextTier = POOL_TIERS[tierLvl]; // undefined when maxed
    const lvl = save.staminaLevel || 0;
    const need = g.staminaNeed();
    const maxed = lvl >= STAMINA.maxLevel;
    const stats = g.stats();
    const oxygenBase = g.player.maxOxygen - lvl * STAMINA.oxygenPerLevel;
    $('staminaInfo').innerHTML = `
      <div class="stamHead">
        <div class="stamLevel">Stamina <b>Lv ${lvl}</b><span>/${STAMINA.maxLevel}</span></div>
        <div class="stamXp">${maxed ? 'Maxed out!' : `${Math.floor(save.staminaXp || 0)} / ${need} xp`}</div>
      </div>
      <div class="stamBar"><div style="width:${maxed ? 100 : Math.min(100, ((save.staminaXp || 0) / need) * 100).toFixed(1)}%"></div></div>
      <div class="stamStats">
        <div><span>Max oxygen</span><b>+${lvl * STAMINA.oxygenPerLevel}s</b></div>
        <div><span>Swim speed</span><b>+${lvl * STAMINA.speedPerLevel * 100}%</b></div>
        <div><span>Oxygen now</span><b>${Math.floor(g.player.maxOxygen)}s</b></div>
        <div><span>Speed now</span><b>${stats.speed.toFixed(1)}</b></div>
      </div>
      <div class="tierCard">
        <div class="tierHead">
          <div><span class="tierBadge">T${tier.tier}</span> <b>${tier.name}</b></div>
          <div class="tierRate">stamina ×${tier.rate}</div>
        </div>
        <div class="tierPips">${POOL_TIERS.map((t) => `<i class="${t.tier <= tierLvl ? 'on' : ''}" title="Tier ${t.tier}"></i>`).join('')}</div>
        ${nextTier ? `
          <button class="primaryBtn tierBuy ${save.coins >= nextTier.cost ? '' : 'disabled'}" id="btnTierBuy" ${save.coins >= nextTier.cost ? '' : 'disabled'}>
            Upgrade to Tier ${nextTier.tier} · ${nextTier.name} — <span class="coinIcon">●</span>${nextTier.cost.toLocaleString('en-US')}
          </button>
          <div class="tierNext">Trains stamina at <b>×${nextTier.rate}</b> instead of ×${tier.rate}</div>` : `<div class="tierNext">Maximum tier reached — Kraken Current.</div>`}
      </div>
      <div class="stamHow">
        <b>How to train:</b> swim to the glowing <b style="color:#8ff5ff">CURRENT POOL</b> on the dock,
        dive in, face the upstream wall and hold <kbd>W</kbd>. Fighting the current fills the
        stamina bar — every level gives <b>+${STAMINA.oxygenPerLevel}s oxygen</b> and
        <b>+${STAMINA.speedPerLevel * 100}% speed</b>. Higher pool tiers train <b>faster</b>.
      </div>`;
    const buy = $('btnTierBuy');
    if (buy) buy.addEventListener('click', () => { g.buyPoolTier(); });
  }

  renderCodes() {
    const save = this.game.save;
    $('codeList').innerHTML = Object.keys(CODES).map((c) => {
      const used = save.codesUsed.includes(c);
      return `<div class="codeRow ${used ? 'used' : ''}"><code>${c}</code><span>${used ? 'used' : CODES[c].label}</span></div>`;
    }).join('');
  }

  // --- modals ---------------------------------------------------------------
  _openModal(html, klass = '') {
    this.modalOpen = true;
    const root = this.el.modalRoot;
    root.innerHTML = `<div class="modalCard ${klass}">${html}</div>`;
    root.classList.add('open');
    return root.querySelector('.modalCard');
  }
  _closeModal() {
    this.modalOpen = false;
    this.el.modalRoot.classList.remove('open');
    this.el.modalRoot.innerHTML = '';
    this.game.setPaused(false);
  }

  // queue hatch reveals: eggs = [{rarity, zone}]
  showHatch(eggs, bigEgg = false) {
    this.game.setPaused(true);
    this.modalQueue.push({ type: 'hatch', eggs, bigEgg });
    this._drainModalQueue();
  }

  _drainModalQueue() {
    if (this.modalOpen || !this.modalQueue.length) return;
    const job = this.modalQueue.shift();
    if (job.type === 'hatch') this._renderHatch(job);
    else if (job.type === 'washed') this._renderWashed(job);
  }

  _renderHatch(job) {
    const g = this.game;
    const results = job.eggs.map((e) => g.hatchEgg(e));
    for (const r of results) g.addFish(r);
    const best = results.reduce((a, b) => (b.rarityIdx > a.rarityIdx ? b : a), results[0]);
    const r = rarityById(best.rarity);
    const sp = best.species;
    const totalCoins = results.reduce((s, x) => s + x.coins, 0);

    const card = this._openModal(`
      <div class="hatchStage">
        <div class="hatchEgg" style="--egg:${r.color};--glow:${r.glow}">
          <div class="eggShape"></div>
          <div class="hatchCrack"></div>
        </div>
      </div>
      <div class="hatchTitle">${job.bigEgg ? '★ BIG EGG HATCHED ★' : 'Egg Hatched!'}</div>
      <div class="hatchFish" style="--body:#${sp.body.toString(16).padStart(6, '0')};--fin:#${sp.fin.toString(16).padStart(6, '0')}">
        <svg viewBox="0 0 64 40">
          <ellipse cx="28" cy="20" rx="16" ry="10" fill="var(--body)"/>
          <path d="M12 20 L2 12 L4 20 L2 28 Z" fill="var(--fin)"/>
          <path d="M26 10 L32 3 L38 10 Z" fill="var(--fin)"/>
          <circle cx="38" cy="17" r="2.4" fill="#0a1020"/>
          <circle cx="38.8" cy="16.4" r="0.9" fill="#fff"/>
        </svg>
      </div>
      <div class="hatchFishName">${sp.name}</div>
      <div class="rarityChip" style="border-color:${r.color};color:${r.color}">${r.name}</div>
      <div class="hatchIncome">+${best.income.toFixed(1)} coins/sec</div>
      ${results.length > 1 ? `<div class="hatchMore">+ ${results.length - 1} more fish in your aquarium</div>` : ''}
      ${totalCoins > 0 ? `<div class="hatchCoins">Bonus <span class="coinIcon">●</span> ${fmt(totalCoins)}</div>` : ''}
      <button class="primaryBtn" id="modalNext">${this.modalQueue.length ? 'Next' : 'Nice!'}</button>
    `, r.id === 'legendary' ? 'legendary' : '');

    card.querySelector('.hatchEgg').classList.add('cracking');
    card.querySelector('.hatchFish').classList.add('revealed');
    this.game.sound.hatch(best.rarityIdx >= 2);
    if (job.bigEgg) this.game.sound.bigEgg();

    card.querySelector('#modalNext').addEventListener('click', () => {
      this._closeModal();
      setTimeout(() => this._drainModalQueue(), 60);
    });
  }

  _renderWashed(job) {
    const card = this._openModal(`
      <div class="washedArt">🌊</div>
      <div class="hatchTitle">Washed Back to the Boat</div>
      <div class="hatchMore">You blacked out at depth and lost <b>${job.lost}</b> egg${job.lost === 1 ? '' : 's'}.</div>
      <div class="hatchMore">Upgrade your <b>Pressure Suit</b> and <b>Air Tank</b> to dive deeper and stay longer.</div>
      <button class="primaryBtn" id="modalNext">Back to the Boat</button>
    `, 'washed');
    card.querySelector('#modalNext').addEventListener('click', () => {
      this._closeModal();
      setTimeout(() => this._drainModalQueue(), 60);
    });
    this.game.sound.hurt();
  }

  confirmRebirth() {
    const g = this.game;
    const nextReq = REBIRTH_REQ(g.save.rebirths);
    if (g.save.totalCoins < nextReq) return;
    const card = this._openModal(`
      <div class="hatchTitle">Rebirth ${g.save.rebirths + 1}?</div>
      <div class="hatchMore">You will lose all coins, upgrades, fish and eggs.</div>
      <div class="hatchMore">Your fish income gets a permanent <b>+${Math.round((g.save.rebirths + 1) * 25)}%</b> boost.</div>
      <div class="rowBtns">
        <button class="ghostBtn" id="modalCancel">Cancel</button>
        <button class="primaryBtn" id="modalOk">Rebirth</button>
      </div>
    `);
    card.querySelector('#modalCancel').addEventListener('click', () => {
      this._closeModal();
      setTimeout(() => this._drainModalQueue(), 60);
    });
    card.querySelector('#modalOk').addEventListener('click', () => {
      this._closeModal();
      g.doRebirth();
      setTimeout(() => this._drainModalQueue(), 60);
    });
  }

  confirmWipe() {
    const card = this._openModal(`
      <div class="hatchTitle">Reset everything?</div>
      <div class="hatchMore">This deletes your save from this browser. This cannot be undone.</div>
      <div class="rowBtns">
        <button class="ghostBtn" id="modalCancel">Cancel</button>
        <button class="primaryBtn danger" id="modalOk">Reset Save</button>
      </div>
    `);
    card.querySelector('#modalCancel').addEventListener('click', () => this._closeModal());
    card.querySelector('#modalOk').addEventListener('click', () => {
      wipeAndReload();
    });
  }

  washed(lost) {
    this.game.setPaused(true);
    this.modalQueue.push({ type: 'washed', lost });
    this._drainModalQueue();
  }
}

function wipeAndReload() {
  try { localStorage.removeItem('egg-dive-save-v1'); } catch { /* ignore */ }
  location.reload();
}
