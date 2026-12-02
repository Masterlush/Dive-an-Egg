// ---------------------------------------------------------------------------
// Save system — localStorage persistence with a resilient default shape
// ---------------------------------------------------------------------------

const KEY = 'egg-dive-save-v1';

export function defaultSave() {
  return {
    version: 1,
    coins: 0,
    totalCoins: 0,
    fish: [],           // { sid, name, rarity, income, zone }
    pendingEggs: [],    // eggs waiting to be hatched: { rarity, zone }
    upgrades: { tank: 0, fins: 0, glow: 0, bag: 0, suit: 0 },
    bigEggs: {},        // { '0': true, ... }
    codesUsed: [],
    rebirths: 0,
    staminaLevel: 0,
    poolTier: 1,
    staminaXp: 0,
    playTime: 0,
    muted: false,
  };
}

export function loadSave() {
  const base = defaultSave();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return base;
    const save = { ...base, ...data };
    save.upgrades = { ...base.upgrades, ...(data.upgrades || {}) };
    if (!Array.isArray(save.fish)) save.fish = [];
    if (!Array.isArray(save.pendingEggs)) save.pendingEggs = [];
    if (!Array.isArray(save.codesUsed)) save.codesUsed = [];
    if (typeof save.bigEggs !== 'object' || !save.bigEggs) save.bigEggs = {};
    save.fish = save.fish.filter((f) => f && typeof f.income === 'number');
    return save;
  } catch {
    return base;
  }
}

let saveTimer = null;
export function writeSave(save) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(save));
    } catch {
      /* storage may be unavailable in some sandboxed contexts */
    }
  }, 250);
}

export function wipeSave() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
