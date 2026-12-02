// ---------------------------------------------------------------------------
// EGG DIVE — game configuration & balance data
// ---------------------------------------------------------------------------

export const OCEAN = {
  surfaceY: 0,
  seabedY: -140,
  radius: 64, // horizontal play radius around center
  boatPos: { x: 0, y: 0.4, z: 0 },
  depositPos: { x: -6.5, y: 1.1, z: -12 },   // hatch point on the island deck
  depositRadius: 9,
  baseRadius: 24,                             // land plateau radius
  baseDeckY: 1.06,                            // walking surface height
};

// Five ocean biomes on the hub map. Each is a site out in the water: a shallow
// habitat with its own eggs, species and hazards, gated by STAMINA level.
export const ZONES = [
  {
    id: 0, name: 'Sunlit Shallows', short: 'Shallows',
    top: -34, bottom: -2, floorY: -8.5, depthLabel: '3-8m reef',
    color: 0x2bb3c9, fogColor: 0x2fa9c4, ambient: 0x9fe8ef,
    eggMul: 1.0, pressure: 0, suit: 0, staminaReq: 0, guardianSpeed: 3.2, count: 16,
    hazard: 'none', hazardPower: 0, intro: 'Easy pickings — learn to swim, grab and climb back out.',
  },
  {
    id: 1, name: 'Twilight Reef', short: 'Twilight',
    top: -58, bottom: -3, floorY: -11.5, depthLabel: '4-11m reef',
    color: 0x1a7f9f, fogColor: 0x1d6f92, ambient: 0x5fb8cc,
    eggMul: 1.6, pressure: 0, suit: 0, staminaReq: 2, guardianSpeed: 3.8, count: 15,
    hazard: 'current', hazardPower: 3.2, intro: 'Warm coral reef — a steady current drags you off the eggs.',
  },
  {
    id: 2, name: 'Midnight Kelp', short: 'Midnight',
    top: -80, bottom: -4, floorY: -14.5, depthLabel: '5-14m kelp',
    color: 0x10577f, fogColor: 0x14496b, ambient: 0x3f8fb3,
    eggMul: 2.5, pressure: 0, suit: 1, staminaReq: 4, guardianSpeed: 4.4, count: 14,
    hazard: 'kelp', hazardPower: 0.4, intro: 'A dark kelp forest that tangles and slows your swim.',
  },
  {
    id: 3, name: 'Abyss Rise', short: 'Abyss',
    top: -108, bottom: -4, floorY: -17.5, depthLabel: '6-17m rift',
    color: 0x26205c, fogColor: 0x211b52, ambient: 0x6f5fd0,
    eggMul: 4.0, pressure: 0, suit: 2, staminaReq: 7, guardianSpeed: 5.0, count: 13,
    hazard: 'dark', hazardPower: 0.35, intro: 'Pitch-dark water — your glow lure barely cuts it. Rare eggs.',
  },
  {
    id: 4, name: 'The Egg Vault', short: 'Vault',
    top: -130, bottom: -6, floorY: -21, depthLabel: '8-21m vault',
    color: 0x3a1c4a, fogColor: 0x2c1440, ambient: 0xc7a24a,
    eggMul: 6.0, pressure: 0, suit: 3, staminaReq: 10, guardianSpeed: 5.6, count: 10,
    hazard: 'storm', hazardPower: 0.55, intro: 'The legendary vault site: storms, elites, and the best eggs in the sea.',
  },
  // The bramble block: one grove of twisted thorns sitting between the
  // Twilight and Midnight sites. Its Big Egg lives in a vine nest and the
  // Bramble Mother herself naps beside it — steal it and she hunts you down.
  {
    id: 5, name: 'Bramble Hollow', short: 'Bramble', kind: 'forest',
    top: -90, bottom: -4, floorY: -12.5, depthLabel: '4-12m bramble',
    color: 0x2f7d4a, fogColor: 0x0f2d1e, ambient: 0x6fb073,
    eggMul: 3.0, pressure: 0, suit: 1, staminaReq: 3, guardianSpeed: 4.6, count: 12,
    hazard: 'bramble', hazardPower: 0.5,
    intro: 'A drowned bramble grove. The nest is guarded — steal the egg and she will chase you.',
  },
];

export function zoneAtDepth(y) {
  // legacy depth readout only — site membership is resolved by zoneAtSite()
  for (let i = ZONES.length - 1; i >= 0; i--) {
    if (y <= ZONES[i].top + 2) return ZONES[i];
  }
  return ZONES[0];
}

// Site membership: which biome cell contains this point (null = open ocean/hub).
export function zoneAtSite(x, z, y = 2) {
  if (y > 2.5) return null;
  let best = null;
  let bestD = Infinity;
  for (const z0 of ZONES) {
    const a = ZONE_ANGLES[z0.id] || 0;
    const r = 40;
    const dx = x - Math.cos(a) * r;
    const dz = z - Math.sin(a) * r;
    if (Math.abs(dx) < SITE_HALF && Math.abs(dz) < SITE_HALF) {
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = z0; }
    }
  }
  return best;
}

// Rarity table. `weight` is used for egg spawns inside a zone.
export const RARITIES = [
  { id: 'common',    name: 'Common',    color: '#e9eef2', glow: 0xcfe8ee, weight: 58, income: 1.0,  hatchCoins: 12  },
  { id: 'uncommon',  name: 'Uncommon',  color: '#6ee063', glow: 0x63e05b, weight: 26, income: 1.9,  hatchCoins: 26  },
  { id: 'rare',      name: 'Rare',      color: '#54b8ff', glow: 0x4fb4ff, weight: 11, income: 3.4,  hatchCoins: 60  },
  { id: 'epic',      name: 'Epic',      color: '#c77dff', glow: 0xb76bff, weight: 4,  income: 6.2,  hatchCoins: 150 },
  { id: 'legendary', name: 'Legendary', color: '#ffc93c', glow: 0xffc23a, weight: 1,  income: 12.0, hatchCoins: 320 },
];

export function rarityById(id) { return RARITIES.find((r) => r.id === id) || RARITIES[0]; }

// Fish species pools per zone. Colors feed the procedural fish meshes.
export const SPECIES = [
  { id: 'glimmerfin',  name: 'Glimmerfin',   zones: [0],        body: 0x7fd8e8, fin: 0x3fb3cc, shape: 'round'  },
  { id: 'sunnybream',  name: 'Sunny Bream',  zones: [0],        body: 0xffd166, fin: 0xf2a93b, shape: 'flat'   },
  { id: 'kelpkow',     name: 'Kelp Cowfish', zones: [0, 1],     body: 0x8fd694, fin: 0x4fa85a, shape: 'round'  },
  { id: 'lanternfin',  name: 'Lantern Fin',  zones: [1],        body: 0x4b8fd1, fin: 0x2f6ba3, shape: 'long'   },
  { id: 'puffjaw',     name: 'Puffjaw',      zones: [1, 2],     body: 0xe8a3c8, fin: 0xc06b97, shape: 'round'  },
  { id: 'trenchpike',  name: 'Trench Pike',  zones: [2],        body: 0x7a86b8, fin: 0x4c5687, shape: 'long'   },
  { id: 'glowmaw',     name: 'Glow Maw',     zones: [2, 3],     body: 0x3fe0c8, fin: 0x1fa392, shape: 'flat'   },
  { id: 'voidray',     name: 'Void Ray',     zones: [3],        body: 0x6b5bd6, fin: 0x43359e, shape: 'flat'   },
  { id: 'abysslurker', name: 'Abyss Lurker', zones: [3, 4],     body: 0x2f2a66, fin: 0x6b5bd6, shape: 'long'   },
  { id: 'goldeggkoi',  name: 'Golden Egg Koi', zones: [4],      body: 0xffd34e, fin: 0xff9f1c, shape: 'round'  },
  { id: 'vaultwyrm',   name: 'Vault Wyrm',   zones: [4],        body: 0xf1c40f, fin: 0x9a6b0a, shape: 'long'   },
  { id: 'bramblefin',  name: 'Bramblefin',   zones: [5],        body: 0x7fbf5f, fin: 0x3f7a34, shape: 'round'  },
  { id: 'thornjaw',    name: 'Thornjaw',     zones: [5],        body: 0x9acb6a, fin: 0x5d8f3c, shape: 'long'   },
  { id: 'nestkeeper',  name: 'Nest Keeper',  zones: [5, 2],     body: 0xc0d98a, fin: 0x7a9a4d, shape: 'flat'   },
];

export function speciesForZone(zoneId) {
  const pool = SPECIES.filter((s) => s.zones.includes(zoneId));
  return pool[Math.floor(Math.random() * pool.length)] || SPECIES[0];
}

// Big-egg guardians are named per zone for flavour.
export const GUARDIANS = [
  'Reef Warden', 'Twilight Maw', 'Trench Widow', 'Abyss Sovereign', 'Vault Keeper',
  'Bramble Mother',
];

// The Bramble Mother is the one guardian that is a real sculpted creature and
// that hunts you after the theft instead of circling its egg.
export const BRAMBLE_ZONE = 5;
// The Bramble Mother sculpt. `build.mjs` swaps this for an inlined data URI so
// egg-dive.html stays a single file; served dev builds just fetch the GLB.
export const BRAMBLE_MODEL = (typeof globalThis !== 'undefined' && globalThis.__BRAMBLE_GLB__)
  || '../assets/bramble-mother.glb';

export const CHASE = {
  leash: 34,        // metres from the nest before she gives up
  catchRadius: 3.2, // she has you
  speedMul: 1.12,   // x site guardianSpeed
  damage: 12,
  cooldown: 420,    // seconds before she can be provoked again by the same dive
};

// Upgrade definitions. Value at level L is base + step * L.
export const UPGRADES = {
  tank: {
    name: 'Air Tank', icon: 'tank', max: 10, base: 40,
    step: 'air', value: (l) => 45 + 12 * l,
    desc: (l) => `Oxygen capacity ${45 + 12 * l}s`,
  },
  fins: {
    name: 'Dive Fins', icon: 'fins', max: 8, base: 30,
    step: 'speed', value: (l) => 7.2 + 0.55 * l,
    desc: (l) => `Swim speed ${(7.2 + 0.55 * l).toFixed(1)}`,
  },
  glow: {
    name: 'Glow Lure', icon: 'glow', max: 6, base: 50,
    step: 'light', value: (l) => 13 + 5.5 * l,
    desc: (l) => `Light radius ${(13 + 5.5 * l).toFixed(0)}m`,
  },
  bag: {
    name: 'Egg Bag', icon: 'bag', max: 5, base: 45,
    step: 'bag', value: (l) => 3 + l,
    desc: (l) => `Carry ${3 + l} eggs per dive`,
  },
  suit: {
    name: 'Pressure Suit', icon: 'suit', max: 4, base: 140,
    step: 'suit', value: (l) => l,
    desc: (l) => ['Rated to 12m', 'Rated to 17m', 'Rated to 22m', 'Rated to 27m', 'Rated to 32m'][Math.min(4, l - 1)] || '',
  },
};

export function upgradeCost(key, level) {
  const u = UPGRADES[key];
  return Math.round(u.base * Math.pow(1.62, level));
}

export const AIR_DRAIN = { base: 1, zone: 0.14 }; // oxygen/s multiplier per zone index

// ---------------------------------------------------------------------------
// STAMINA — trained by swimming against the Current Pool (the dive-treadmill)
// ---------------------------------------------------------------------------
// Each ocean biome sits on its own compass bearing around the hub, so the map
// reads like a biome map: leave the base, follow the buoys, dive the site.
export const ZONE_ANGLES = [0.95, 2.2, 3.45, 4.7, 5.95, 1.575];

// Current Pool tiers 1..10 — the swim-treadmill. Higher tiers train stamina
// faster and look fancier (Steal an Egg's engine, underwater edition).
export const POOL_TIERS = [
  { tier: 1,  cost: 0,     rate: 1.0,  jets: 2, trim: 0x7de8ff, name: 'Rusty Bay' },
  { tier: 2,  cost: 350,   rate: 1.5,  jets: 2, trim: 0x7de8ff, name: 'Cold Spring' },
  { tier: 3,  cost: 800,   rate: 2.1,  jets: 3, trim: 0x6ee0c8, name: 'Reef Current' },
  { tier: 4,  cost: 1600,  rate: 2.8,  jets: 3, trim: 0x6ee0c8, name: 'Kelp Drift' },
  { tier: 5,  cost: 2800,  rate: 3.6,  jets: 4, trim: 0x54b8ff, name: 'Tidal Rush' },
  { tier: 6,  cost: 4600,  rate: 4.5,  jets: 4, trim: 0x54b8ff, name: 'Maelstrom' },
  { tier: 7,  cost: 7000,  rate: 5.5,  jets: 4, trim: 0xc77dff, name: 'Vortex' },
  { tier: 8,  cost: 10500, rate: 6.6,  jets: 5, trim: 0xc77dff, name: 'Deep Gyre' },
  { tier: 9,  cost: 15000, rate: 7.8,  jets: 5, trim: 0xffc93c, name: 'Riptide' },
  { tier: 10, cost: 22000, rate: 9.2,  jets: 6, trim: 0xffc93c, name: 'Kraken Current' },
];

export const STAMINA = {
  maxLevel: 10,
  baseCost: 15,
  growth: 1.38,
  oxygenPerLevel: 2,   // +2s max oxygen per stamina level
  speedPerLevel: 0.01, // +1% swim speed per level
  xpPerSec: 1.8,
};

export function staminaCost(level) {
  return Math.round(STAMINA.baseCost * Math.pow(STAMINA.growth, level));
}

// The floating "swim treadmill": a stationary pool with a current that pushes
// +X. Swim against it (face -X, hold W) to train. Open on the +X end.
export const POOL = {
  center: { x: 10.5, y: 1.06, z: 8.0 },
  halfX: 7,         // long axis = X; upstream wall at -X, open entry at +X
  halfZ: 4,
  current: 5.4,     // m/s downstream push (+X)
  wallTop: 1.25,
  floorY: 0.0,
};

export function poolTier(level) {
  return POOL_TIERS[Math.max(0, Math.min(POOL_TIERS.length - 1, (level || 1) - 1))];
}
export const MAX_DEPTH_LIMIT = -140;
export const SITE_HALF = 10; // half-size of the walled habitat cells (map grid)

export const CODES = {
  DIVEIN:  { coins: 500, label: '500 coins' },
  GLOWUP:  { egg: 'epic', label: '1 Epic egg' },
  EGGHUNT: { coins: 1200, label: '1,200 coins' },
};

export const WEATHERS = [
  { id: 'clear',  name: 'Clear Tides',  mul: 1.0, tint: 0xffffff, duration: 100 },
  { id: 'golden', name: 'Golden Tide',  mul: 2.0, tint: 0xffd27a, duration: 75 },
  { id: 'storm',  name: 'Glow Storm',   mul: 3.0, tint: 0xb98cff, duration: 60 },
];

export const REBIRTH_REQ = (r) => 6000 * (r + 1);
export const REBIRTH_BONUS = 0.25; // +25% fish income per rebirth
