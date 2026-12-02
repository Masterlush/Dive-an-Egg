#!/usr/bin/env python3
"""Offline smoke test for the Roblox port.

There is no Roblox Studio in this sandbox, so this harness mocks the Roblox API
(tests/mock_roblox.lua), executes the real Config / SharedUtil / Economy modules
and the real server script, then drives simulated frames with a fake player.
It catches nil fields, bad types, typos and runtime errors in the world builder,
the stamina gate, hazards and pool training.

Run:  python3 roblox/tests/smoke_test.py
"""
import os
import subprocess
import sys

from lupa import LuaRuntime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CONVERT = os.path.join(ROOT, "luau2lua.py")

MODULE_FILES = {
    "Config": "src/Config.lua",
    "SharedUtil": "src/SharedUtil.lua",
    "Economy": "src/Economy.lua",
}

PRELUDE = """
function __clamp(v, lo, hi)
  if v < lo then return lo end
  if v > hi then return hi end
  return v
end
MODULES = {}
"""

checks = []


def check(name, ok, extra=""):
    checks.append((name, bool(ok)))
    print(("PASS " if ok else "FAIL ") + name + (f" — {extra}" if extra else ""))


def convert(rel_path):
    src = subprocess.run(
        [sys.executable, CONVERT, os.path.join(ROOT, rel_path)],
        capture_output=True, text=True, check=True,
    ).stdout
    # LuaJIT has no math.clamp; the harness shims it
    return src.replace("math.clamp(", "__clamp(")


def module_chunk(lua, rel_path):
    return lua.execute("return function(script)\n%s\nend" % convert(rel_path))


def main():
    lua = LuaRuntime(unpack_returned_tuples=True)
    lua.execute(PRELUDE)
    mock_src = open(os.path.join(HERE, "mock_roblox.lua"), encoding="utf-8").read()
    mock = lua.execute("return (function()\n" + mock_src + "\nend)()")
    g = lua.globals()
    mock.setup(g)  # installs Vector3 / CFrame / Instance / services as globals

    # ---------------------------------------------------- shared modules + require
    container = mock.Instance.new("Folder")
    container.Name = "EggDiveShared"
    container.Parent = g.ReplicatedStorage
    scripts = {}
    for name in MODULE_FILES:
        inst = mock.Instance.new("ModuleScript")
        inst.Name = name
        inst.Parent = container
        scripts[name] = inst

    g.require = lua.eval("function(inst) return MODULES[inst.Name] end")

    chunks = {name: module_chunk(lua, path) for name, path in MODULE_FILES.items()}
    for name in ("Config", "SharedUtil", "Economy"):
        try:
            mod = chunks[name](scripts[name])
            lua.execute("MODULES[...] = ...", None) if False else None
            g.MODULES[name] = mod
        except Exception as exc:  # noqa: BLE001
            check(f"module {name} loads", False, str(exc).split("\n")[0][:300])
            return 1
        print(f"  loaded module {name}")

    Config = g.MODULES["Config"]
    Economy = g.MODULES["Economy"]

    # --------------------------------------------------------------- config data
    check("six reef sites configured", len(list(Config.Zones.values())) == 6)
    check("pool has ten tiers", len(list(Config.PoolTiers.values())) == 10)
    check("stamina caps at level 10", Config.Stamina.maxLevel == 10)
    check("suit ratings are shallow-map sized",
          list(Config.SuitDepthLimit.values()) == [12, 17, 22, 27, 32])

    zone_at = Config.ZoneAtSite
    site0 = Config.SiteCenter(0)
    check("site 0 resolves at its own centre", zone_at(site0.X, site0.Z, -5).id == 0)
    check("open water resolves to nil", zone_at(0, 0, -5) is None)
    site4 = Config.SiteCenter(4)
    check("vault needs stamina 10", zone_at(site4.X, site4.Z, -5).staminaReq == 10)

    # ---------------------------------------------------------- pool tier economy
    data = Economy.NewData()
    check("new save starts at pool tier 1", data.poolTier == 1)
    data.coins = 5000
    good, msg = Economy.BuyPoolTier(data, 2)
    check("buying pool tier 2 works", good and data.poolTier == 2, str(msg))
    bad, _ = Economy.BuyPoolTier(data, 4)
    check("pool tiers must be bought in order", not bad)
    check("tier 2 pays 1.5x stamina xp", Economy.PoolRate(data) == 1.5)

    # ------------------------------------------------------------ run the server
    ok, err = True, ""
    try:
        lua.execute(convert("src/ServerScriptService_Main.server.lua"))
        print("  server script executed (world built)")
    except Exception as exc:  # noqa: BLE001
        ok, err = False, str(exc).split("\n")[0][:400]
    check("server builds the world without errors", ok, err)
    if not ok:
        return 1

    check("world made a lot of instances", mock.stats() > 300, f"{mock.stats()} instances")

    world = None
    for child in list(g.workspace._children.values()):
        if child.Name == "EggDive":
            world = child
    check("world folder exists", world is not None)
    if world is None:
        return 1

    def children_of(inst):
        return list(inst._children.values())

    eggs = 0
    bigs = 0
    parts = 0
    for f in children_of(world):
        if f.Name == "Eggs":
            eggs = len(children_of(f))
        elif f.Name == "BigEggs":
            bigs = len(children_of(f))
        parts += len(children_of(f))
    check("80 eggs scattered across the reefs", eggs == 80, f"{eggs} eggs")
    check("six big eggs placed", bigs == 6, f"{bigs} big eggs")
    check("world sub-folders are populated", parts > 100, f"{parts} direct children")

    island = next((f for f in children_of(world) if f.Name == "Island"), None)
    check("island model built", island is not None)
    if island:
        names = {c.Name for c in children_of(island)}
        check("island has pens, stations and a hatch pad",
              {"HatchPad", "IslandSpawn", "SafeZone"} <= names, ", ".join(sorted(names))[:160])

    reefs = next((f for f in children_of(world) if f.Name == "ReefSites"), None)
    check("six reef site folders built", reefs is not None and len(children_of(reefs)) == 6)

    # ----------------------------------------------------------- fake player run
    Players = g.Players
    player = mock.Instance.new("Player")
    player.Name = "Tester"
    player.UserId = 1
    player.DisplayName = "Tester"

    try:
        for fn in list(Players.PlayerAdded._fns.values()):
            fn(player)
        print("  simulated PlayerAdded")
    except Exception as exc:  # noqa: BLE001
        check("player can join", False, str(exc)[:300])
        return 1
    check("player joined with stamina attributes",
          player.GetAttribute(player, "StaminaLevel") == 0 and player.GetAttribute(player, "PoolTier") == 1)

    char = mock.Instance.new("Model")
    char.Name = "Tester"
    hrp = mock.Instance.new("Part")
    hrp.Name = "HumanoidRootPart"
    hrp.Parent = char
    hum = mock.Instance.new("Humanoid")
    hum.Parent = char
    char.Parent = g.workspace
    player.Character = char
    for fn in list(player.CharacterAdded._fns.values()):
        fn(char)

    heartbeat = g.RunService.Heartbeat
    frame_fns = list(heartbeat._fns.values())

    def run_frames(n=8, dt=1 / 30):
        for _ in range(n):
            for fn in frame_fns:
                fn(dt)

    try:
        run_frames()
        print("  ran 8 simulated server frames")
        check("server frames run clean", True)
    except Exception as exc:  # noqa: BLE001
        check("server frames run clean", False, str(exc)[:400])
        return 1

    # every reef site resolves to itself, and open water to nil
    fns_ok = True
    for zone_id in range(6):
        c = Config.SiteCenter(zone_id)
        if zone_at(c.X, c.Z, -4).id != zone_id:
            fns_ok = False
    check("all six sites resolve positionally", fns_ok)

    # balance guard: every reef floor sits inside its suit rating, so the site is
    # divable with the suit the design asks for
    floors_ok = True
    detail = []
    for z in Config.Zones.values():
        rating = Config.SuitDepthLimit[z.suit + 1]
        if abs(z.floorY) > rating:
            floors_ok = False
        detail.append(f"{z.short}:{-z.floorY:.1f}m/{rating}m")
    check("every reef floor fits its suit tier", floors_ok, " ".join(detail))

    # stamina treadmill: xp at the pool rate reaches level 1 in a sane time
    test_data = Economy.NewData()
    xp_per_sec = Config.Stamina.xpPerSec * Economy.PoolRate(test_data)
    need = Config.StaminaCost(0)
    seconds = need / xp_per_sec
    check("tier-1 pool trains a level in under 20s", 0 < seconds < 20, f"{seconds:.1f}s per level")

    # pool training through the real server loop: park the diver in the basin
    try:
        pool = Config.Pool
        hrp.Position = g.Vector3.new(pool.Center.X * Config.STUD, 1.0, pool.Center.Z * Config.STUD)
        hrp.AssemblyLinearVelocity = g.Vector3.new(1, 0, 0)
        run_frames(12, 1 / 30)
        training = player.GetAttribute(player, "Training")
        check("the pool registers an active training swim", training is True, f"Training={training}")
    except Exception as exc:  # noqa: BLE001
        check("the pool registers an active training swim", False, str(exc)[:300])

    # hazards are wired for the sites that declare them
    hazards = {z.hazard for z in Config.Zones.values()}
    check("site hazards cover current / kelp / dark / storm / bramble",
          {"current", "kelp", "dark", "storm", "bramble"} <= hazards, ", ".join(sorted(hazards)))

    # ------------------------------------------------ the bramble grove + chase
    grove_zone = Config.Zones[6]
    check("bramble hollow is the sixth site and a forest block",
          grove_zone.name == "Bramble Hollow" and grove_zone.kind == "forest", grove_zone.name)
    check("bramble chase config is wired",
          Config.Bramble.zoneId == 5 and Config.Bramble.leash > 0 and Config.Bramble.damage > 0,
          f"leash {Config.Bramble.leash}m / damage {Config.Bramble.damage}")
    bramble = Config.GuardianNames[6]
    check("the grove guardian is the Bramble Mother", bramble == "Bramble Mother", str(bramble))

    grove_folder = None
    for f in children_of(reefs):
        if f.Name == "BrambleSite":
            grove_folder = f
    grove_names = [c.Name for c in children_of(grove_folder)] if grove_folder else []
    for wanted in ("MossFloor", "VineNest", "BrambleTrunk", "RootArch", "SporeLamp"):
        check(f"grove has {wanted}", wanted in grove_names, ", ".join(sorted(set(grove_names)))[:180])

    # steal the grove egg through the real prompt path -> she must give chase
    grove_big = None
    for f in children_of(world):
        if f.Name == "BigEggs":
            for egg in children_of(f):
                if egg.Name == "BigEgg_5":
                    grove_big = egg
    check("the grove big egg exists in the world", grove_big is not None)

    bramble_model = None
    for f in children_of(world):
        if f.Name == "Guardians":
            for gmodel in children_of(f):
                if gmodel.Name == "Guardian_5":
                    bramble_model = gmodel
    check("the bramble stand-in is built", bramble_model is not None,
          ", ".join(c.Name for c in children_of(bramble_model))[:120] if bramble_model else "")

    def find_named(root, name, depth=4):
        for c in children_of(root):
            if c.Name == name:
                return c
            if depth > 0:
                got = find_named(c, name, depth - 1)
                if got is not None:
                    return got
        return None

    if grove_big is not None:
        prompt = find_named(grove_big, "StealPrompt")
        stolen = False
        try:
            for fn in list(g.ProximityPromptService.PromptTriggered._fns.values()):
                fn(prompt, player)
            stolen = True
        except Exception as exc:  # noqa: BLE001
            check("stealing the grove egg resolves", False, str(exc)[:300])
        check("stealing the grove egg resolves", stolen)
        check("the grove egg leaves the world when stolen", grove_big.Parent is None)

        # she must still be in the water (a parked guardian is unparented)
        guardians = next(f for f in children_of(world) if f.Name == "Guardians")
        still_there = any(c.Name == "Guardian_5" for c in children_of(guardians))
        check("the bramble mother stays awake after the steal", still_there)

        # park the diver in her reach and let the chase land a hit
        body = find_named(bramble_model, "Body")
        hull_before = player.GetAttribute(player, "Hull")
        frames_ok = True
        try:
            bp = body.Position
            hrp.Position = g.Vector3.new(bp.X + 3, bp.Y, bp.Z + 3)
            run_frames(30, 1 / 30)
        except Exception as exc:  # noqa: BLE001
            frames_ok = False
            check("chase frames run clean", False, str(exc)[:300])
        if frames_ok:
            check("chase frames run clean", True)
            hull_after = player.GetAttribute(player, "Hull")
            check("the bramble mother can rake the diver",
                  0 < hull_after < hull_before, f"hull {hull_before} -> {hull_after}")

        # fleeing the grove makes her break off and walk home
        try:
            c = Config.SiteCenter(5)
            hrp.Position = g.Vector3.new(c.X * Config.STUD, -6 * Config.STUD, c.Z * Config.STUD + 40 * Config.STUD)
            run_frames(20, 1 / 30)
            check("chase frames survive the diver fleeing", True)
        except Exception as exc:  # noqa: BLE001
            check("chase frames survive the diver fleeing", False, str(exc)[:300])

    print()
    failed = [n for n, ok in checks if not ok]
    print(f"{len(checks) - len(failed)}/{len(checks)} checks passed")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
