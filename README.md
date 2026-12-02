# Dive an Egg 🥚🌊

A **“Dive For Eggs” × “Steal an Egg”** mashup built twice from one design:

| Deliverable | Path | What it is |
| --- | --- | --- |
| **Browser game** | [`egg-dive.html`](egg-dive.html) | One self-contained file (three.js + game + the Bramble Mother sculpt, ~1.2 MB). Open it in any modern browser — no install, no server, works offline. |
| **Browser source** | [`src/`](src) | ES modules + esbuild pipeline that produces the file above. |
| **Roblox place** | [`EggDive.rbxlx`](EggDive.rbxlx) | Luau port of the same design ([`roblox/`](roblox)). Open it in Studio → **Play**. |

![island base](shots/70-island-spawn.png)

---

## 1. The pitch

Steal an Egg’s *speed treadmill* is replaced by a **swimming-pool treadmill**: a
stationary **Current Pool** on your island trains **Stamina**, and stamina is what
lets you swim out to further, richer reefs. Dive → steal glowing eggs → swim home →
hatch fish → earn coins → upgrade the pool and your gear → unlock the next reef.

### The map is an ocean with a land base in the middle

```
              ┌──── reef ring, r = 40 m ────┐
              │  Sunlit Shallows   0.95 rad  │
              │  Twilight Reef     2.20      │
              │  Midnight Kelp     3.45      │
              │  Abyss Rise        4.70      │
              │  The Egg Vault     5.95      │
              │  Bramble Hollow    1.575     │
              └──────────────┬───────────────┘
                    HUB: flat island, r = 24 m
             (grass plateau, beach lip, palms, south dock)
```

**On the island:** the **Current Pool** (10 upgrade tiers), three fenced
**aquarium pens** where hatched fish actually swim, the **HATCH EGGS** pad, four
upgrade **stations** (Rebirths · Money · Speed · Trails) with floating signs, and
a SAFE ZONE star at the spawn.

**Out at sea:** five shallow reef bowls, each a coloured sand bowl inside a rock
rim with kelp/coral/crystal props, ambient fish, bobbing buoys and a floating name
plate reading `TWILIGHT REEF / STAMINA 2 REQUIRED` — plus one **forest block**,
the Bramble Hollow (see §3).

| Site | Stamina | Hazard | Guardian speed | Eggs |
| --- | --- | --- | --- | --- |
| Sunlit Shallows | 0 | none | 3.2 | 16 |
| Twilight Reef | 2 | current drags you | 3.8 | 15 |
| Midnight Kelp | 4 | kelp slows you | 4.4 | 14 |
| Abyss Rise | 7 | darkness blinds you | 5.0 | 13 |
| The Egg Vault | 10 | storm gusts + push | 5.6 | 10 |
| Bramble Hollow 🜲 | 3 | brambles drag you | 4.6 | 12 |

80 eggs in total, plus one guarded **Big Egg** per site (hatches three fish).
Bramble Hollow is the one *forest* block: its Big Egg sits in a vine nest, and
stealing it wakes the Bramble Mother (`§3`).

### Progression

- **Stamina 1 → 10** — trained in the Current Pool (swim against the current).
  Each level: **+2 s oxygen**, **+1 % swim speed**.
- **Pool tiers 1 → 10** — bought with coins, multiply the stamina XP rate:
  `Rusty Bay ×1.0` → … → `Kraken Current ×9.2`
  (costs `350 … 22000`).
- **Pressure Suit** — rated to **12 / 17 / 22 / 27 / 32 m**. Every reef floor sits
  just inside its intended tier, so diving past your rating squeezes the hull and
  the HUD warns you off.
- **Fish** — earn coins per second forever; rarities common → legendary
  (`×1.0 … ×12.0` income), `DIVEIN`, `GLOWUP`, `EGGHUNT` codes, weather
  multipliers (Golden / Glow Storm), and **rebirths** every 6,000 lifetime coins
  for **+25 % fish income**.

## 2. The Bramble Hollow 🜲 (the forest block + the pet)

![bramble hollow](shots/75-bramble-hollow.png)

One block, not a biome family: a **drowned bramble grove** on the seafloor at
bearing 1.575 rad, between the Twilight and Midnight sites. Twisted trunks with
thorn canopies ring an open clearing, a root arch marks the way in, green spore
lamps light it, and the Big Egg rests in a **vine nest** on a mossy mound.

The guardian is the supplied sculpt — `bramble_mother_all.glb`
([`assets/bramble-mother.glb`](assets) after processing). The asset pipeline
striped the egg that was baked into the sculpt (`mat_13` / `mat_14`) so it cannot
double up with the stealable Big Egg, then simplified it to **16 105 tris /
320 KB**; `build.mjs` inlines it as a base64 data URI, so `egg-dive.html` stays a
single file.

She is **not** a lazy orbiting guardian:

| State | Behaviour |
| --- | --- |
| asleep | breathes beside the nest, the egg sits in it |
| robbed | `claimBigEgg` provokes her: toast **“⚠ The Bramble Mother is awake — SWIM!”**, red chase banner with the gap in metres, red screen edges |
| hunting | runs at `guardianSpeed × 1.12` (≈5.2 m/s) straight at the diver, turns to face you |
| contact | within **3.2 m** she rakes you for **12 hull** every 1.4 s and knocks you back |
| gives up | when you are **34 m** from the nest (or she strays that far); she walks home |
| reset | 420 s cooldown / the egg respawns — she goes back to sleep |

![the chase](shots/76-bramble-chase.png)

The sculpt's vine nest is split off the model at load time, so the nest stays put
on the mound while the creature itself runs, turns and stomps.

Rebuild the asset (needs `@gltf-transform/cli`, already a devDependency):

```bash
node tools/prepare-bramble.mjs     # assets/bramble-mother-src.glb -> assets/bramble-mother.glb
node build.mjs                     # inlines it into egg-dive.html
```

**Roblox parity:** Studio cannot ship a GLB as source, so
`SharedUtil.MakeBrambleMother` builds a procedural stand-in with the same
silhouette and palette (body, tusks, claws, black vine tail, green light) and the
server runs the same chase/leash/damage rules from `Config.Bramble`. The grove
block itself (moss floor, trunks, thorns, root arch, vine nest, spore lamps) is
built part-for-part in `buildBrambleGrove`. Upload the GLB as a MeshPart and swap
it in if you want the exact sculpt in Studio.

## 3. Controls (browser)

| Key | Action |
| --- | --- |
| `W A S D` | swim / walk |
| Mouse | look (click to lock the pointer) |
| `Space` / `Shift` | swim up / sprint |
| `Ctrl` | swim down |
| `E` | interact — hatch on the pad, steal a Big Egg, open a station |
| `B` | shop · `P` stamina/pool · `K` aquarium · `C` codes |
| `V` | third/first person · `M` mute |

## 4. Run it

```bash
node build.mjs     # bundle src/ → dist/ and rewrite egg-dive.html
node serve.mjs     # preview on http://localhost:4173/ (binds 0.0.0.0)
```

Requirements: Node 18+. `npm install` pulls `three` (bundled into the build),
`esbuild` and `playwright` (tests only).

## 5. Tests

```bash
node test.mjs          # 29 mechanic checks, fresh page per scenario
node test-stamina.mjs  # pool treadmill, level-up, stamina panel
node core-test.mjs     # island loop: spawn → pick → hatch → pen fish → tier → train
node errtrace.mjs      # page-error watchdog against a running server (port 4173)
node tools/shoot.mjs   # regenerate the screenshots in shots/
```

`test.mjs` and `core-test.mjs` spin up their own static server; `errtrace.mjs`
expects `node serve.mjs` to be running. Every suite launches Chromium with
`--use-angle=swiftshader`, so it works headless without a GPU.

**Offline sandboxes.** If Playwright’s browser download is blocked, either point
`CHROMIUM_PATH` at any Chromium/Chrome binary, or:

```bash
npm i --no-save @sparticuz/chromium
./tools/offline-browser/build.sh          # tiny libnss/libnspr ABI stubs
export LD_LIBRARY_PATH=$PWD/tools/offline-browser/out
node test.mjs
```

`tools/browser.mjs` picks whichever browser is available.

### Roblox test

There is no Studio in CI either, so the Luau is executed against a mocked Roblox
API ([`roblox/tests/mock_roblox.lua`](roblox/tests/mock_roblox.lua)):

```bash
pip install lupa     # any Lua runtime Python binding
python3 roblox/tests/smoke_test.py    # 43 checks: config, world build, gates, hazards, bramble chase
python3 roblox/luau2lua.py roblox/src/Config.lua > /dev/null   # Luau → Lua shim for syntax checks
```

It builds the whole place (80 eggs, 6 reef/forest blocks, island parts, the bramble stand-in),
joins a fake player, runs server frames and asserts the stamina gate, pool
training, pressure damage and pool-tier economy.

## 6. Rebuilding the Roblox place

```bash
cd roblox && python3 build_place.py     # → ../EggDive.rbxlx
```

Everything is generated at runtime, so the place file only contains five scripts:

```
ReplicatedStorage.EggDiveShared  Config · SharedUtil · Economy
ServerScriptService.EggDive_Main  island, reefs, eggs, economy, stamina gate
StarterPlayerScripts.EggDive_Client  HUD, site ladder, panels, touch controls
```

The Roblox port now matches the browser map: island base with pens and stations,
five reef bowls and the Bramble Hollow forest block on the r = 40 m ring,
stamina-gated entry, the five site hazards, pressure suits rated to the reef
floors, pool tiers 1–10, the site ladder HUD and the bramble chase.

## 7. Repo layout

```
egg-dive.html            single-file playable build (generated)
src/                     config · world · base · pool · player · ui · audio · main
roblox/                  Config/Economy/SharedUtil + server + client, place builder
roblox/tests/            mocked-Roblox smoke test
tools/                   browser launcher, offline browser stubs, screenshot tour
assets/                  bramble-mother.glb (processed pet sculpt)
shots/                   current screenshots
test*.mjs, core-test.mjs end-to-end mechanic suites
CONTINUATION.md          working notes: design decisions, what is done, what is next
```
