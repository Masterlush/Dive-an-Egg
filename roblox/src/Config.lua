--!nocheck
-- ===========================================================================
-- EGG DIVE — shared configuration (server + client)
-- Mirrors the balance data of the browser version so both play the same.
-- ===========================================================================

local Config = {}

Config.EGG_DIVE_VERSION = "1.0"

-- ---------------------------------------------------------------- world
-- All geometry below is authored in METRES (same numbers as the browser build)
-- and multiplied by Config.STUD when it is placed in Roblox studs.
Config.STUD = 2.6 -- studs per metre

Config.Ocean = {
	SurfaceY = 0,
	SeabedY = -140,
	Radius = 64,
	BaseRadius = 24,                     -- island plateau radius (m)
	BaseDeckY = 1.06,                    -- walking height on the island (m)
	DepositPos = Vector3.new(-6.5, 1.1, -12), -- hatch pad on the island (m)
	DepositRadius = 9,
	SiteRadius = 40,                     -- reef sites sit on this ring (m)
	SiteHalf = 10,                       -- half-size of each reef bowl (m)
}

-- ---------------------------------------------------------------- zones
-- Six reef sites out on the ring, all shallow bowls. `staminaReq` gates entry
-- (the dive-treadmill stat), `suit` is the pressure-suit tier each floor needs.
-- angle is the compass angle of the site on the ring (same as the browser).
Config.Zones = {
	{
		id = 0, name = "Sunlit Shallows", short = "Shallows", angle = 0.95,
		floorY = -8.5, depthLabel = "3-8m reef", color = Color3.fromRGB(43, 179, 201),
		fogColor = Color3.fromRGB(47, 169, 196), ambient = Color3.fromRGB(159, 232, 239),
		eggMul = 1.0, suit = 0, staminaReq = 0, guardianSpeed = 3.2, count = 16,
		guardianColor = Color3.fromRGB(94, 226, 240),
		hazard = "none", hazardPower = 0,
		intro = "Easy pickings — learn to swim, grab and climb back out.",
	},
	{
		id = 1, name = "Twilight Reef", short = "Twilight", angle = 2.20,
		floorY = -11.5, depthLabel = "4-11m reef", color = Color3.fromRGB(26, 127, 159),
		fogColor = Color3.fromRGB(29, 111, 146), ambient = Color3.fromRGB(95, 184, 204),
		eggMul = 1.6, suit = 0, staminaReq = 2, guardianSpeed = 3.8, count = 15,
		guardianColor = Color3.fromRGB(72, 178, 210),
		hazard = "current", hazardPower = 3.2,
		intro = "Warm coral reef — a steady current drags you off the eggs.",
	},
	{
		id = 2, name = "Midnight Kelp", short = "Midnight", angle = 3.45,
		floorY = -14.5, depthLabel = "5-14m kelp", color = Color3.fromRGB(16, 87, 127),
		fogColor = Color3.fromRGB(20, 73, 107), ambient = Color3.fromRGB(63, 143, 179),
		eggMul = 2.5, suit = 1, staminaReq = 4, guardianSpeed = 4.4, count = 14,
		guardianColor = Color3.fromRGB(58, 138, 172),
		hazard = "kelp", hazardPower = 0.4,
		intro = "A dark kelp forest that tangles and slows your swim.",
	},
	{
		id = 3, name = "Abyss Rise", short = "Abyss", angle = 4.70,
		floorY = -17.5, depthLabel = "6-17m rift", color = Color3.fromRGB(38, 32, 92),
		fogColor = Color3.fromRGB(33, 27, 82), ambient = Color3.fromRGB(111, 95, 208),
		eggMul = 4.0, suit = 2, staminaReq = 7, guardianSpeed = 5.0, count = 13,
		guardianColor = Color3.fromRGB(140, 120, 236),
		hazard = "dark", hazardPower = 0.35,
		intro = "Pitch-dark water — your glow lure barely cuts it. Rare eggs.",
	},
	{
		id = 4, name = "The Egg Vault", short = "Vault", angle = 5.95,
		floorY = -21, depthLabel = "8-21m vault", color = Color3.fromRGB(58, 28, 74),
		fogColor = Color3.fromRGB(44, 20, 64), ambient = Color3.fromRGB(199, 162, 74),
		eggMul = 6.0, suit = 3, staminaReq = 10, guardianSpeed = 5.6, count = 10,
		guardianColor = Color3.fromRGB(236, 198, 96),
		hazard = "storm", hazardPower = 0.55,
		intro = "The legendary vault site: storms, elites and the best eggs in the sea.",
	},
	-- The bramble block: one grove of twisted thorns between Twilight and
	-- Midnight. Its Big Egg sits in a vine nest and the Bramble Mother sleeps
	-- beside it — steal the egg and she hunts you down (see Config.Bramble).
	{
		id = 5, name = "Bramble Hollow", short = "Bramble", angle = 1.575, kind = "forest",
		floorY = -12.5, depthLabel = "4-12m bramble", color = Color3.fromRGB(47, 125, 74),
		fogColor = Color3.fromRGB(15, 45, 30), ambient = Color3.fromRGB(111, 176, 115),
		eggMul = 3.0, suit = 1, staminaReq = 3, guardianSpeed = 4.6, count = 12,
		guardianColor = Color3.fromRGB(150, 214, 130),
		hazard = "bramble", hazardPower = 0.5,
		intro = "A drowned bramble grove. The nest is guarded — steal the egg and she will chase you.",
	},
}

-- The Bramble Mother never orbits her egg: once it is stolen she runs the
-- diver down, hits on contact and gives up when the diver leaves the grove.
-- (The browser build uses the sculpted GLB; Roblox gets the procedural stand-in
-- from SharedUtil.MakeBrambleMother because meshes cannot be shipped in source.)
Config.Bramble = {
	zoneId = 5,
	leash = 34,          -- metres from the nest before she breaks off
	catchRadius = 3.2,   -- metres: she has you
	speedMul = 1.12,
	damage = 12,
	cooldown = 420,
	hitDelay = 1.4,
}

function Config.SiteCenter(zoneId)
	local zone = Config.Zones[zoneId + 1]
	return Vector3.new(math.cos(zone.angle) * Config.Ocean.SiteRadius, 0, math.sin(zone.angle) * Config.Ocean.SiteRadius)
end

-- Which reef site contains this point? nil = open water around the island.
-- x, z, y are in metres.
function Config.ZoneAtSite(x, z, y)
	if y and y > 2.5 then
		return nil
	end
	local best, bestD = nil, math.huge
	for _, zone in ipairs(Config.Zones) do
		local cx = math.cos(zone.angle) * Config.Ocean.SiteRadius
		local cz = math.sin(zone.angle) * Config.Ocean.SiteRadius
		local dx, dz = x - cx, z - cz
		if math.abs(dx) < Config.Ocean.SiteHalf and math.abs(dz) < Config.Ocean.SiteHalf then
			local d = dx * dx + dz * dz
			if d < bestD then
				bestD, best = d, zone
			end
		end
	end
	return best
end

-- legacy depth readout (only used for cosmetic depth labels)
function Config.ZoneAtDepth(y)
	return Config.Zones[1]
end

-- ---------------------------------------------------------------- rarities
-- weight = spawn chance inside a zone; income = base coins/sec for a fish
Config.Rarities = {
	{ id = "common", name = "Common", color = Color3.fromRGB(233, 238, 242), weight = 58, income = 1.0, hatchCoins = 12 },
	{ id = "uncommon", name = "Uncommon", color = Color3.fromRGB(110, 224, 99), weight = 26, income = 1.9, hatchCoins = 26 },
	{ id = "rare", name = "Rare", color = Color3.fromRGB(84, 184, 255), weight = 11, income = 3.4, hatchCoins = 60 },
	{ id = "epic", name = "Epic", color = Color3.fromRGB(199, 125, 255), weight = 4, income = 6.2, hatchCoins = 150 },
	{ id = "legendary", name = "Legendary", color = Color3.fromRGB(255, 201, 60), weight = 1, income = 12.0, hatchCoins = 320 },
}

function Config.RarityById(id)
	for _, r in ipairs(Config.Rarities) do
		if r.id == id then
			return r
		end
	end
	return Config.Rarities[1]
end

-- ---------------------------------------------------------------- fish
Config.Fish = {
	{ id = "glimmerfin", name = "Glimmerfin", zones = { 0 }, body = Color3.fromRGB(127, 216, 232), fin = Color3.fromRGB(63, 179, 204), shape = "round" },
	{ id = "sunnybream", name = "Sunny Bream", zones = { 0 }, body = Color3.fromRGB(255, 209, 102), fin = Color3.fromRGB(242, 169, 59), shape = "flat" },
	{ id = "kelpkow", name = "Kelp Cowfish", zones = { 0, 1 }, body = Color3.fromRGB(143, 214, 148), fin = Color3.fromRGB(79, 168, 90), shape = "round" },
	{ id = "lanternfin", name = "Lantern Fin", zones = { 1 }, body = Color3.fromRGB(75, 143, 209), fin = Color3.fromRGB(47, 107, 163), shape = "long" },
	{ id = "puffjaw", name = "Puffjaw", zones = { 1, 2 }, body = Color3.fromRGB(232, 163, 200), fin = Color3.fromRGB(192, 107, 151), shape = "round" },
	{ id = "trenchpike", name = "Trench Pike", zones = { 2 }, body = Color3.fromRGB(122, 134, 184), fin = Color3.fromRGB(76, 86, 135), shape = "long" },
	{ id = "glowmaw", name = "Glow Maw", zones = { 2, 3 }, body = Color3.fromRGB(63, 224, 200), fin = Color3.fromRGB(31, 163, 146), shape = "flat" },
	{ id = "voidray", name = "Void Ray", zones = { 3 }, body = Color3.fromRGB(107, 91, 214), fin = Color3.fromRGB(67, 53, 158), shape = "flat" },
	{ id = "abysslurker", name = "Abyss Lurker", zones = { 3, 4 }, body = Color3.fromRGB(47, 42, 102), fin = Color3.fromRGB(107, 91, 214), shape = "long" },
	{ id = "goldeggkoi", name = "Golden Egg Koi", zones = { 4 }, body = Color3.fromRGB(255, 211, 78), fin = Color3.fromRGB(255, 159, 28), shape = "round" },
	{ id = "bramblefin", name = "Bramblefin", zones = { 5 }, body = Color3.fromRGB(127, 191, 95), fin = Color3.fromRGB(63, 122, 52), shape = "round" },
	{ id = "thornjaw", name = "Thornjaw", zones = { 5 }, body = Color3.fromRGB(154, 203, 106), fin = Color3.fromRGB(93, 143, 60), shape = "long" },
	{ id = "nestkeeper", name = "Nest Keeper", zones = { 5, 2 }, body = Color3.fromRGB(192, 217, 138), fin = Color3.fromRGB(122, 154, 77), shape = "flat" },
	{ id = "vaultwyrm", name = "Vault Wyrm", zones = { 4 }, body = Color3.fromRGB(241, 196, 15), fin = Color3.fromRGB(154, 107, 10), shape = "long" },
}

Config.GuardianNames = { "Reef Warden", "Twilight Maw", "Trench Widow", "Abyss Sovereign", "Vault Keeper", "Bramble Mother" }

-- ---------------------------------------------------------------- upgrades
Config.Upgrades = {
	tank = { name = "Air Tank", max = 10, base = 40, value = function(l) return 45 + 12 * l end, desc = function(l) return string.format("Oxygen capacity %ds", 45 + 12 * l) end },
	fins = { name = "Dive Fins", max = 8, base = 30, value = function(l) return 7.2 + 0.55 * l end, desc = function(l) return string.format("Swim speed %.1f", 7.2 + 0.55 * l) end },
	glow = { name = "Glow Lure", max = 6, base = 50, value = function(l) return 13 + 5.5 * l end, desc = function(l) return string.format("Light radius %dm", 13 + 5.5 * l) end },
	bag = { name = "Egg Bag", max = 5, base = 45, value = function(l) return 3 + l end, desc = function(l) return string.format("Carry %d eggs per dive", 3 + l) end },
	suit = { name = "Pressure Suit", max = 4, base = 140, value = function(l) return l end, desc = function(l) return "Rated to " .. ({ [0] = 12, 17, 22, 27, 32 })[l] .. "m" end },
}

function Config.UpgradeCost(key, level)
	return math.floor(Config.Upgrades[key].base * (1.62 ^ level) + 0.5)
end

-- Pressure-suit rating in metres: 12 / 17 / 22 / 27 / 32.
-- Every reef floor sits just under its intended tier, so all five sites dive clean.
Config.SuitDepthLimit = { 12, 17, 22, 27, 32 }

-- ---------------------------------------------------------------- codes
Config.Codes = {
	DIVEIN = { coins = 500 },
	GLOWUP = { egg = "epic" },
	EGGHUNT = { coins = 1200 },
}

-- ---------------------------------------------------------------- weather
Config.Weathers = {
	{ id = "clear", name = "Clear Tides", mul = 1.0, duration = 100 },
	{ id = "golden", name = "Golden Tide", mul = 2.0, duration = 75 },
	{ id = "storm", name = "Glow Storm", mul = 3.0, duration = 60 },
}

-- ---------------------------------------------------------------- rebirth
Config.RebirthReq = function(r) return 6000 * (r + 1) end
Config.RebirthBonus = 0.25

-- ---------------------------------------------------------------- stamina
-- Trained by swimming against the Current Pool (the dive-treadmill).
-- Every level: +2s max oxygen, +1% swim speed.
Config.Stamina = {
	maxLevel = 10,
	baseCost = 15,
	growth = 1.38,
	oxygenPerLevel = 2,
	speedPerLevel = 0.01,
	xpPerSec = 1.8,
}

function Config.StaminaCost(level)
	return math.floor(Config.Stamina.baseCost * (Config.Stamina.growth ^ level) + 0.5)
end

-- Current Pool: stationary walled swim-pool on the island deck, long axis X,
-- current pushes +X, open entry at +X, upstream wall at -X. Authored in metres.
Config.Pool = {
	Center = Vector3.new(10.5, 1.06, 8.0),
	HalfX = 7,
	HalfZ = 4,
	Current = 5.4,   -- m/s downstream push
	WallTop = 1.25,
	FloorY = 0,
}

-- Fish-pen / station layout on the island (metres). Kept here so both the
-- server builder and the client prompts agree.
Config.Island = {
	PenCenters = { Vector3.new(-13, 1.06, 6), Vector3.new(-13, 1.06, -2), Vector3.new(-13, 1.06, -10) },
	PenSize = Vector3.new(9, 3.4, 6),
	Stations = {
		{ key = "Rebirths", pos = Vector3.new(4, 1.06, 16), color = Color3.fromRGB(199, 125, 255) },
		{ key = "Money", pos = Vector3.new(9, 1.06, 16), color = Color3.fromRGB(120, 255, 160) },
		{ key = "Speed", pos = Vector3.new(14, 1.06, 16), color = Color3.fromRGB(80, 225, 255) },
		{ key = "Trails", pos = Vector3.new(19, 1.06, 16), color = Color3.fromRGB(255, 209, 102) },
	},
	Dock = { start = Vector3.new(0, 1.06, -20), finish = Vector3.new(0, 1.06, -33.5) },
}

-- ---------------------------------------------------------------- pool tiers
-- The treadmill upgrade track (1 -> 10). Buying a tier makes pool training
-- earn stamina XP faster. cost = coins, rate = XP multiplier, name = flavour.
Config.PoolTiers = {
	{ cost = 0, rate = 1.0, name = "Rusty Bay" },
	{ cost = 350, rate = 1.5, name = "Coral Basin" },
	{ cost = 800, rate = 2.1, name = "Tidal Gym" },
	{ cost = 1600, rate = 2.8, name = "Jet Stream" },
	{ cost = 2800, rate = 3.6, name = "Riptide Tank" },
	{ cost = 4600, rate = 4.5, name = "Whirlpool" },
	{ cost = 7000, rate = 5.5, name = "Maelstrom" },
	{ cost = 10500, rate = 6.6, name = "Deep Blue" },
	{ cost = 15000, rate = 7.8, name = "Tsunami Run" },
	{ cost = 22000, rate = 9.2, name = "Kraken Current" },
}

function Config.PoolTier(level)
	return Config.PoolTiers[math.clamp(level or 1, 1, #Config.PoolTiers)]
end

-- ---------------------------------------------------------------- misc
Config.AirDrainBase = 1
Config.AirDrainPerZone = 0.14
Config.MaxDepth = -140
Config.EggRespawnSeconds = 7
Config.BigEggRespawnSeconds = 240
Config.GuardianDamage = 13
Config.PressureDamagePerSecond = 12
Config.DistanceUnit = 2.6 -- studs per "meter" for display

return Config
