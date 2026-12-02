# Egg Dive — Continuation Notes

_Last updated: 2026-12-02 (session 2). Hand this file to any new session to resume work without re-deriving anything._

---

## 1. What this project is

A **“Dive For Eggs” / Steal-an-Egg mashup** built twice from one design:

| Deliverable | Path | Status |
| --- | --- | --- |
| **Browser game** (three.js, single self-contained file) | `egg-dive.html` (~1.2 MB incl. the pet GLB) | ✅ working, all suites green |
| **Browser source** (ES modules + esbuild) | `src/` | ✅ builds clean |
| **Roblox place** (Luau + `.rbxlx`) | `roblox/` + `EggDive.rbxlx` (126 KB) | ✅ island + reefs + bramble grove + chase |

**Core theme:** the *speed treadmill* from Steal an Egg is replaced by a
**swimming-pool treadmill (Current Pool)** that trains **Stamina**, which gates how
far out you can dive.

---

## 2. The design the user settled on

### Map = ocean with a land base in the middle

```
                    ┌── reef sites ring (r = 40) ──┐
                    │  Sunlit Shallows   (angle 0.95)│
                    │  Twilight Reef     (2.20)      │
                    │  Midnight Kelp     (3.45)      │
                    │  Abyss Rise        (4.70)      │
                    │  The Egg Vault     (5.95)      │
                    │  Bramble Hollow    (1.575) 🜲   │
                    └───────────────┬───────────────┘
                        HUB: island base at r = 0
                  (grass plateau radius 24, deck height y = 1.06)
```

- **The hub is LAND, above the water.** Grassy/sandy island plateau with beach lip,
  rocks, palm trees, a south dock pier you dive off, and a **SAFE ZONE** star.
- On the island: **Current Pool** basin (inset), **3 fenced aquarium pens** where
  hatched fish actually swim, **HATCH EGGS** pad, and four upgrade stations with
  floating signs: **REBIRTHS · MONEY · SPEED · TRAILS**.
- Out at sea: 5 shallow **reef bowl** sites (~8–21 m deep) inside rock rims, with
  kelp/coral/crystal props, ambient fish, floating name plates
  (“TWILIGHT REEF / STAMINA 2 REQUIRED”) and bobbing buoys at the rim.
- Reference image the user gave: a Roblox “Growing Up”-style base — green land,
  fenced pens, upgrade pedestals, big text labels. **Match that vibe.**

### Progression

| Site | Stamina req | Hazard | Guardian speed |
| --- | --- | --- | --- |
| Sunlit Shallows | 0 | none | 3.2 |
| Twilight Reef | 2 | current drags you | 3.8 |
| Midnight Kelp | 4 | kelp slows you | 4.4 |
| Abyss Rise | 7 | darkness blinds you | 5.0 |
| The Egg Vault | 10 | storm gusts + push | 5.6 |

**Stamina** = the treadmill stat. Level 1→10 from swimming against the pool
current. Each level: **+2 s oxygen**, **+1 % swim speed**.

**Pool tiers 1→10** (cost / stamina-XP rate):
`[0, 350, 800, 1600, 2800, 4600, 7000, 10500, 15000, 22000]`
rates `[1.0, 1.5, 2.1, 2.8, 3.6, 4.5, 5.5, 6.6, 7.8, 9.2]`
names: Rusty Bay → Coral Basin → Tidal Gym → Jet Stream → Riptide Tank →
Whirlpool → Maelstrom → Deep Blue → Tsunami Run → Kraken Current.
Buy with `game.buyPoolTier()` (browser) or the `BuyPoolTier` remote (Roblox).

Full loop: dive → grab glowing eggs → swim back → hatch on island pad → fish in pens
earn coins/sec → buy upgrades/rebirths → train stamina → unlock further reefs →
steal guarded Big Eggs.

---

### The Bramble Hollow (the one forest block) — session 3

- Sixth site, `id 5`, `kind:'forest'`, angle **1.575 rad**, `floorY -12.5`,
  `staminaReq 3`, `suit 1`, `guardianSpeed 4.6`, `eggMul 3.0`, `count 12`,
  hazard `bramble` (thorns drag you, harder while she is awake).
- Built by `World._buildBrambleGrove()`: moss floor + nest mound, 14 instanced
  twisted trunks with 2 thorn canopies each, 34 hanging vines, 60 thorn stems,
  a root arch on the +z face, 60 glowing spores, 7 dim green halos. All instanced
  → the whole grove is ~8 draw calls.
- **The pet**: the user's sculpt `bramble_mother_all.glb` (Drive id
  `1xmo-CXW-RBQUHxQfQNpI_aMkHWnuOQeT`) → `tools/prepare-bramble.mjs` strips the
  baked-in egg prims (`mat_13`/`mat_14`) and runs gltf-transform
  (`--compress quantize --simplify true --simplify-error 0.0012`) →
  `assets/bramble-mother.glb` (320 KB, 3 meshes, 16 105 tris). `build.mjs`
  inlines it as a base64 data URI into `egg-dive.html`
  (`window.__BRAMBLE_GLB__`, read by `config.BRAMBLE_MODEL`).
- At load, `World._loadBramblePet()` **splits the sculpted vine nest** out of the
  mesh (triangle test in the box x 1.40–2.85, y<1.15, z 0.05–1.45, the only
  region where the nest lives) so the nest stays on the mound while the creature
  moves. Body centre is re-origined, scale S = 2.0 (≈6.4 m beast), feet on the
  mound, body 4.1 m −x of the nest.
- Zone-5 Big Egg is a **nest egg**: scale 0.95 (vs 3.4), centre `floorY + 2.83`,
  so it rests on the coil. `be.pet`, `be.petNest`, `be.petNestHome`, `be.petRest`,
  `be.chase = {active, dist, lastHit, gaveUpAt}`.
- **Chase** (`CHASE` in config, `World._updateBramble` + `Game.brambleChase`):
  provoke on `claimBigEgg` → toast + banner + `sound.growl()`; runs at
  `guardianSpeed * 1.12` (≈5.2 m/s) at the diver, turns to face them; contact
  inside `catchRadius 3.2 m` costs `damage 12` hull every 1.4 s + knockback 18;
  gives up when the diver (or she) is `leash 34 m` from the nest; `cooldown 420 s`;
  egg respawn resets her. HUD: `#chaseBanner` (`ui.setChase`), red vignette
  strength from the gap, chase toasts.
- Roblox: `buildBrambleGrove()` builds the block part-for-part;
  `SharedUtil.MakeBrambleMother()` is a procedural stand-in (Studio cannot ship a
  GLB as source); `stepBrambleChase()` runs the same leash/catch/damage rules and
  pushes `ChaseDist` to the client HUD banner.

## 3. Current file inventory

```
├── egg-dive.html          ← THE browser deliverable (single file)
├── dist/                  ← build output (index.html + app.js)  [git-ignored]
├── build.mjs              ← esbuild bundle → dist/ + inline → egg-dive.html
├── serve.mjs              ← static server, 0.0.0.0:4173
├── src/
│   ├── index.html         ← markup + all CSS (HUD, panels, site ladder, start screen)
│   ├── config.js          ← ALL balance data: OCEAN, ZONES (6 sites), ZONE_ANGLES,
│   │                        BRAMBLE_ZONE, BRAMBLE_MODEL, CHASE,
│   │                        SITE_HALF, POOL_TIERS, poolTier(), STAMINA, POOL,
│   │                        zoneAtSite(), RARITIES, SPECIES, CODES…
│   ├── save.js            ← localStorage save/load
│   ├── world.js           ← ocean, reef bowls, eggs, big eggs + guardians, fish,
│   │                        particles, bramble grove + pet loader/chase AI,
│   │                        siteCenter(), makeEggMesh(), makeFishMesh()
│   ├── base.js            ← the island (plateau, pens, stations, signs, fish school)
│   ├── pool.js            ← CurrentPool: basin (tiers), pier, trails, totems, buoys,
│   │                        site name plates, tier sign
│   ├── player.js          ← swim physics, island walking (onLand), oxygen/hull,
│   │                        pressure suit rating, camera
│   ├── ui.js              ← HUD, site ladder, panels (shop/aquarium/stamina/codes),
│   │                        toasts, hatch modal
│   ├── audio.js           ← procedural WebAudio sfx
│   └── main.js            ← Game class: loop, interactions, stamina XP, tiers,
│                            hazards, site gating (enforceSiteGate), debug handle
├── roblox/
│   ├── build_place.py     ← builds EggDive.rbxlx from the .lua sources
│   ├── luau2lua.py        ← Luau→Lua shim (run before any syntax check)
│   ├── tests/
│   │   ├── mock_roblox.lua ← mocked Roblox API (Vector3/CFrame/Instance/services…)
│   │   └── smoke_test.py   ← 43-check offline run of the real server scripts
│   └── src/{Config,Economy,SharedUtil,ServerScriptService_Main,Client}.lua
├── assets/
│   ├── bramble-mother-src.glb ← raw Drive sculpt (1.85 MB, keeps its own egg)
│   └── bramble-mother.glb     ← egg-stripped + optimised pet (320 KB, inlined)
├── EggDive.rbxlx          ← Roblox place (island + reefs + bramble grove)
├── tools/
│   ├── browser.mjs        ← shared Playwright launcher (CHROMIUM_PATH / sparticuz)
│   ├── prepare-bramble.mjs ← pet asset pipeline (strip egg → quantize/simplify)
│   ├── preview-model.mjs  ← headless GLB turntable → shots/model-*.png
│   ├── offline-browser/   ← libnss/libnspr stubs so headless Chromium starts offline
│   └── shoot.mjs          ← screenshot tour → shots/
├── test.mjs               ← 29 mechanic checks (incl. the bramble chase)
├── test-stamina.mjs       ← stamina treadmill suite
├── core-test.mjs          ← island end-to-end check
├── errtrace.mjs           ← pageerror watchdog (needs serve.mjs on :4173)
├── README.md              ← rewritten for the island + reef design
└── shots/                 ← 70-island-spawn, 71-island-aerial, 72-aquarium-pens,
                             73-twilight-reef, 74-current-pool,
                             75-bramble-hollow, 76-bramble-chase, model-*
```

---

## 4. Environment / commands

```bash
node build.mjs          # rebuild dist/ + egg-dive.html (ALWAYS after editing src/)
node serve.mjs          # preview on http://0.0.0.0:4173/
node test.mjs           # 19 mechanic checks (own server on a random port)
node test-stamina.mjs   # pool training checks (needs serve.mjs on :4173)
node core-test.mjs      # island loop: spawn → pick → hatch → pen fish → tier → train
node errtrace.mjs       # fails loudly on any pageerror/console.error
node tools/shoot.mjs    # regenerate shots/

python3 roblox/tests/smoke_test.py   # 27 checks, mocked Roblox API
cd roblox && python3 build_place.py  # rebuild EggDive.rbxlx
```

**Offline sandbox (this environment).** `npx playwright install` is blocked
(only github/npm/pypi reachable), so the browser suites run on
`@sparticuz/chromium` plus ABI stubs for the missing NSS libs:

```bash
npm i --no-save @sparticuz/chromium
./tools/offline-browser/build.sh
export LD_LIBRARY_PATH=$PWD/tools/offline-browser/out
node test.mjs
```

`tools/browser.mjs` uses `CHROMIUM_PATH`, else `@sparticuz/chromium`, else
Playwright’s own download. `lupa` (pypi, `--break-system-packages`) provides the
Lua runtime for the Roblox smoke test.

**Playwright pitfalls (still true)**
- SwiftShader software GL is slow (2–9 fps). Never assert on real-time physics;
  drive deterministic `player.update()` loops, and poll with `until()` helpers
  instead of fixed waits.
- `page.click()` on HUD elements can hang under pointer lock → use
  `page.evaluate(el.click())` or `page.keyboard.press()`.
- Screenshots need `timeout: 90000` and ≤1200 px wide.

---

## 5. What is DONE and verified

**Browser**
- ✅ Island base (spawn standing on land at y = 1.06, walk, dive off pier/beach).
- ✅ Pens hold live fish, hatch pad deposit, station signs, SAFE ZONE.
- ✅ Current Pool on the island with 10 tiers, tier sign, training XP
  (verified 3 xp / 3 s; tier purchase syncs visuals next frame).
- ✅ 5 reef sites on the r = 40 ring, positional membership via `zoneAtSite()`.
- ✅ Stamina gates push underequipped divers back out + explain
  (fixed this session: dead-centre entries had no push direction).
- ✅ Site ladder HUD (widened to 138 px; short names + `STAMINA n` / `OPEN`).
- ✅ **Pressure Suit fixed**: it was rated to 160–780 m in a map whose floors are
  8.5–21 m (dead upgrade). Now `depthLimit = 12 + suit*5` (12/17/22/27/32 m) with
  damage `3 + excess*2` /s and a live HUD warning. Every reef floor fits its tier.
- ✅ Visual tuning: egg halos shrunk/dimmed and Big Egg emissive scaled down (the
  compact reef bowls were blooming to white), exposure 1.06 → 0.98, pool sign
  smaller and moved back.
- ✅ `test.mjs` 19/19, `test-stamina.mjs` green, `core-test.mjs` green (now with
  real assertions), `errtrace.mjs` clean, no console errors anywhere.

**Bramble Hollow (session 3)**
- ✅ Sixth forest block at 1.575 rad, grove visuals, nest mound, arch, spores.
- ✅ Pet sculpt processed (egg stripped) and inlined into the single-file build.
- ✅ Nest split off the mesh so it stays under the egg; she idles beside it.
- ✅ Chase AI: provoke on steal, 5.2 m/s pursuit, 3.2 m catch for 12 hull every
  1.4 s + knockback, 34 m leash, 420 s cooldown, home reset on respawn.
- ✅ HUD banner + red vignette + toasts; `test.mjs` scenario D (10 steps) green.
- ✅ Roblox: grove builder, bramble stand-in, chase + `ChaseDist` HUD;
  `smoke_test.py` 43/43 (hull 100 → 88 on contact).
- ⚠️ The sculpt's texture-less flat colours read pale under the grove's ambient
  light; `color.multiplyScalar(0.8)` + `roughness 0.95` was applied to keep her
  from blowing out. Revisit if the user wants her darker.

**Roblox**
- ✅ Config rewritten for the new map: island metres + `STUD = 2.6`, five sites
  with `angle/floorY/staminaReq/hazard/suit`, `ZoneAtSite()`, `SiteCenter()`,
  10 pool tiers, stamina max 10, suit ratings 12–32 m, island/pen/station layout.
- ✅ `Economy`: `poolTier`, `BuyPoolTier()`, `PoolRate()` (kept through rebirth
  reset rules, stamina survives).
- ✅ Server: `buildIsland()` (plateau, beach, rocks, palms, dock, safe zone,
  hatch pad + prompt, 3 pen fences with fish, 4 station pedestals with billboard
  signs, spawn), `buildSeabed()`, `buildReefs()` (bowls, rock rims, props, buoys,
  name plates), pool rebuilt from metres, big eggs at site centres, eggs spawn
  inside bowls, stamina gate + hazards + suit pressure in `stepPlayer`,
  `BuyPoolTier` remote, station prompts fire a client event.
- ✅ Client: site ladder HUD with locks, island/hatch-pad prompts, pool-tier shop
  row in the stamina panel, station prompts open the shop, `math.atan` instead of
  `atan2`, HUD zone from `ZoneAtSite`.
- ✅ `EggDive.rbxlx` regenerated (108 KB) and validated as XML.
- ⚠️ **Not tested inside real Studio** — verified only by the mocked-API smoke
  test (`roblox/tests/smoke_test.py`, 27/27). First thing to do when a Studio
  session exists: Play, walk the island, dive a site, train the pool.

---

## 6. What still needs doing (priority order)

1. **Playtest in a browser with a real GPU.** The chase AI was tuned headless
   (SwiftShader runs the frame loop at ~1-2 fps); check the 5.2 m/s pace, the
   3.2 m catch radius and the 34 m leash feel right on a real frame rate, and
   that the Bramble Mother's size reads as "monster" rather than "stuck".
2. **Playtest the Roblox place in Studio.** Expect to tune: island part scaling
  vs. the Humanoid, swim feel, ProximityPrompt distances, and the pen fish display.
3. **Balance pass** after playtest: XP curve, tier costs, eggs per site, oxygen
   drain in shallow water, pressure ramp (`3 + excess*2`).
4. **Visual polish** in the browser build: at an upward camera angle the ocean
   surface reads as hard blue triangles near a site; the bowls could use more rim
   rocks so the sand disc does not read as a plate.
5. **Roblox client parity**: the browser has a full shop/panel flow; the Roblox
   shop is still the older list layout (values already match).
6. **Second map picture** the user mentioned (monster dens / territories) is still
   pending — nothing has been built for it.

---

## 7. Key numbers cheat-sheet

```js
OCEAN = { surfaceY: 0, seabedY: -140, radius: 64, depositRadius: 9,
          baseRadius: 24, baseDeckY: 1.06,
          depositPos: { x: -6.5, y: 1.1, z: -12 } }

POOL = { center: { x: 10.5, y: 1.06, z: 8.0 }, halfX: 7, halfZ: 4,
         current: 5.4, wallTop: 1.25, floorY: 0.0 }

STAMINA = { maxLevel: 10, baseCost: 15, growth: 1.38,
            oxygenPerLevel: 2, speedPerLevel: 0.01, xpPerSec: 1.8 }

depthLimit = 12 + suit * 5   →  12 / 17 / 22 / 27 / 32 m

ZONES[0] Sunlit Shallows  floorY -8.5   staminaReq 0   hazard none
ZONES[1] Twilight Reef    floorY -11.5  staminaReq 2   hazard current (3.2)
ZONES[2] Midnight Kelp    floorY -14.5  staminaReq 4   hazard kelp   (0.4)
ZONES[3] Abyss Rise       floorY -17.5  staminaReq 7   hazard dark   (0.35)
ZONES[4] The Egg Vault    floorY -21    staminaReq 10  hazard storm  (0.55)
ZONES[5] Bramble Hollow   floorY -12.5  staminaReq 3   hazard bramble(0.5) kind 'forest'

BRAMBLE_ZONE = 5     BRAMBLE_MODEL = window.__BRAMBLE_GLB__ || '../assets/bramble-mother.glb'
CHASE = { leash: 34, catchRadius: 3.2, speedMul: 1.12, damage: 12, cooldown: 420 }
pet transform: S = 2.0, NEST (2.05, 0.35, 0.72), BODY (0, 1.4, 0.2), feet at floorY + 0.9

SITE_HALF = 10   SITE_RADIUS = 40   ZONE_ANGLES = [0.95, 2.2, 3.45, 4.7, 5.95, 1.575]
ZONE_EGG_COUNTS = [16, 15, 14, 13, 10, 12]   (80 eggs total)
Roblox: STUD = 2.6 studs per metre
```

Codes: `DIVEIN`, `GLOWUP`, `EGGHUNT`. Rebirth at 6,000 lifetime coins per level →
+25 % fish income. Rarities: common 58 / uncommon 26 / rare 11 / epic 4 /
legendary 1 (weights), income 1.0 → 12.0.

---

## 8. Design constraints the user stated (do not violate)

- Theme is **“Dive an Egg”** mirroring **Steal an Egg**; the treadmill equivalent is
  the **stationary Current Pool** training **Stamina**.
- The map must look like **Steal an Egg's biome map**.
- The pool treadmill must **level 1 → 10**.
- **The map stays ocean** — no dry-biome art out in the play area.
- **The base must be land, above the ocean** — “the pens make it look like an
  aquarium”; the base should read as a proper land base.
- A **second map picture is still incoming** for the monster dens/territories where
  eggs live — pending the user's upload.
- **Use the uploaded pet model as-is** (`bramble_mother_all.glb`) and don't let its
  baked-in egg double up with the stealable Big Egg.
- **Only one forest block**, not a whole biome family; it stays a drowned grove on
  the seafloor (the map stays ocean).
- The pet **must chase the player after the egg is stolen**.
