--!nocheck
-- ===========================================================================
-- EGG DIVE — server main
-- Builds the ocean world, runs the dive simulation, eggs, guardians, and the
-- economy. Mirrors the browser version's mechanics.
--
-- PLACEMENT (also handled by the generated place file):
--   ServerScriptService  > EggDive_Main (Script)        <- this script
--   ReplicatedStorage    > Config, SharedUtil, Economy  <- ModuleScripts
-- ===========================================================================
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")
local RunService = game:GetService("RunService")
local ProximityPromptService = game:GetService("ProximityPromptService")
local Lighting = game:GetService("Lighting")
local DataStoreService = game:GetService("DataStoreService")

-- ---------------------------------------------------------------- modules
local function shared(name)
	local container = ReplicatedStorage:FindFirstChild("EggDiveShared") or ReplicatedStorage
	local mod = container:FindFirstChild(name) or container:WaitForChild(name, 15)
	if not mod then
		error("Egg Dive: missing shared module " .. name)
	end
	return require(mod)
end

local Config = shared("Config")
local SharedUtil = shared("SharedUtil")
local Economy = shared("Economy")

-- ---------------------------------------------------------------- remotes
local remotes = ReplicatedStorage:FindFirstChild("EggDiveRemotes")
if not remotes then
	remotes = Instance.new("Folder")
	remotes.Name = "EggDiveRemotes"
	remotes.Parent = ReplicatedStorage
end
local function remote(className, name)
	local r = remotes:FindFirstChild(name)
	if not r then
		r = Instance.new(className)
		r.Name = name
		r.Parent = remotes
	end
	return r
end
local HatchReveal = remote("RemoteEvent", "HatchReveal")
local Toast = remote("RemoteEvent", "Toast")
local GameEvent = remote("RemoteEvent", "GameEvent")
local BuyUpgradeFn = remote("RemoteFunction", "BuyUpgrade")
local SnapshotFn = remote("RemoteFunction", "GetSnapshot")
local RedeemCodeFn = remote("RemoteFunction", "RedeemCode")
local RebirthFn = remote("RemoteFunction", "Rebirth")
local BuyPoolTierFn = remote("RemoteFunction", "BuyPoolTier")

-- ---------------------------------------------------------------- state
local players = {} -- [player] = { data, character, lastSave, dmgCooldown }
local weather = Config.Weathers[1]
local weatherTimer = 60
local worldFolder

local STUD = Config.STUD or 2.6 -- studs per in-game "meter"
local function hypot(a, b)
	return math.sqrt(a * a + b * b)
end
local sessionSaves = {} -- fallback when DataStore is unavailable (studio)

local storeOk, coinStore = pcall(function()
	return DataStoreService:GetDataStore("EggDiveCoins_v1")
end)

local function saveData(player, state)
	local payload = state.data
	sessionSaves[player.UserId] = payload
	if not storeOk or not coinStore then
		return
	end
	pcall(function()
		coinStore:SetAsync("player_" .. player.UserId, payload)
	end)
end

local function loadData(player)
	if sessionSaves[player.UserId] then
		local cached = sessionSaves[player.UserId]
		cached.carried = {}
		return cached
	end
	if storeOk and coinStore then
		local ok, result = pcall(function()
			return coinStore:GetAsync("player_" .. player.UserId)
		end)
		if ok and type(result) == "table" then
			local data = Economy.NewData()
			for k, v in pairs(result) do
				data[k] = v
			end
			data.upgrades = data.upgrades or { tank = 0, fins = 0, glow = 0, bag = 0, suit = 0 }
			for key, def in pairs(Config.Upgrades) do
				if type(data.upgrades[key]) ~= "number" then
					data.upgrades[key] = 0
				end
			end
			data.fish = type(data.fish) == "table" and data.fish or {}
			data.carried = {}
			return data
		end
	end
	return Economy.NewData()
end

-- ===========================================================================
-- WORLD
-- ===========================================================================
local function part(props)
	local p = Instance.new("Part")
	p.Anchored = true
	p.CanCollide = false
	p.CanQuery = false
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	for k, v in pairs(props) do
		p[k] = v
	end
	return p
end

local function setupLighting()
	Lighting.Ambient = Color3.fromRGB(70, 110, 130)
	Lighting.OutdoorAmbient = Color3.fromRGB(90, 140, 160)
	Lighting.Brightness = 2.2
	Lighting.ClockTime = 14
	Lighting.GeographicLatitude = 12
	Lighting.EnvironmentDiffuseScale = 0.4
	Lighting.EnvironmentSpecularScale = 0.3
	local fog = Lighting:FindFirstChildOfClass("Atmosphere")
	if not fog then
		fog = Instance.new("Atmosphere")
		fog.Parent = Lighting
	end
	fog.Density = 0.34
	fog.Offset = 0.1
	fog.Color = Color3.fromRGB(190, 225, 235)
	fog.Decay = Color3.fromRGB(70, 120, 150)
	fog.Glare = 0.3
	fog.Haze = 1.4
	Lighting.FogEnd = 900
	Lighting.FogStart = 120
	Lighting.FogColor = Color3.fromRGB(30, 120, 140)

	local bloom = Lighting:FindFirstChildOfClass("BloomEffect")
	if not bloom then
		bloom = Instance.new("BloomEffect")
		bloom.Parent = Lighting
	end
	bloom.Intensity = 0.8
	bloom.Size = 30
	bloom.Threshold = 1.1
end

local eggList = {}     -- { model, body, rarity, zone, active, respawnAt, home }
local staminaZone = nil
local bigEggs = {}     -- { model, body, guardianModel, guardianBody, zone, home, radius, angle, claimed, respawnAt, attacked }

-- the grove's egg record (nil when it has been stolen and is respawning)
local function brambleOf(zone)
	for _, big in ipairs(bigEggs) do
		if big.zone.id == zone.id then
			return big
		end
	end
	return nil
end


local function spawnEggModel(rarity, zone, position)
	local model, body = SharedUtil.MakeEgg(rarity, 1)
	body.Position = position
	model.Parent = worldFolder.Eggs

	local entry = {
		model = model,
		body = body,
		rarity = rarity,
		zone = zone,
		home = position,
		active = true,
		respawnAt = 0,
		phase = math.random() * math.pi * 2,
	}
	table.insert(eggList, entry)
	return entry
end

-- eggs sit on the floor of a reef bowl, spread across the site footprint
local function randomEggPosition(zone, avoid)
	local M = Config.STUD
	local center = Config.SiteCenter(zone.id)
	local half = Config.Ocean.SiteHalf
	local best = nil
	for _ = 1, 30 do
		local ox = (math.random() * 2 - 1) * (half - 2.5)
		local oz = (math.random() * 2 - 1) * (half - 2.5)
		local y = zone.floorY + 1.4 + math.random() * 2.4
		local pos = Vector3.new((center.X + ox) * M, y * M, (center.Z + oz) * M)
		if not avoid or not avoid(pos) then
			return pos
		end
		best = best or pos
	end
	return best
end

local function placeEgg(entry)
	local rarity = SharedUtil.WeightedRarity()
	entry.rarity = rarity
	entry.body.Color = rarity.color
	entry.home = randomEggPosition(entry.zone, function(pos)
		for _, other in ipairs(eggList) do
			if other ~= entry and other.active and (other.home - pos).Magnitude < 9 * STUD then
				return true
			end
		end
		return false
	end)
	entry.body.Position = entry.home

	local tag = entry.body:FindFirstChild("Tag")
	local label = tag and tag:FindFirstChildOfClass("TextLabel")
	if label then
		label.Text = rarity.name
		label.TextColor3 = rarity.color
	end
	entry.active = true
	entry.model.Parent = worldFolder.Eggs
end

local function sign(parent, text, subText, size, color)
	local board = part({ Name = "Sign", Size = size, Color = Color3.fromRGB(4, 24, 40), Material = Enum.Material.SmoothPlastic, Transparency = 0.05 })
	board.Parent = parent
	local gui = Instance.new("BillboardGui")
	gui.Size = UDim2.fromOffset(360, 130)
	gui.StudsOffsetWorldSpace = Vector3.new(0, 0, 0)
	gui.AlwaysOnTop = true
	gui.MaxDistance = 260
	gui.Parent = board
	local title = Instance.new("TextLabel")
	title.BackgroundTransparency = 1
	title.Size = UDim2.fromScale(1, subText and 0.6 or 1)
	title.Font = Enum.Font.GothamBlack
	title.TextScaled = true
	title.TextStrokeTransparency = 0.4
	title.TextColor3 = color or Color3.fromRGB(168, 244, 255)
	title.Text = text
	title.Parent = gui
	if subText then
		local sub = Instance.new("TextLabel")
		sub.BackgroundTransparency = 1
		sub.Position = UDim2.fromScale(0, 0.6)
		sub.Size = UDim2.fromScale(1, 0.4)
		sub.Font = Enum.Font.GothamBold
		sub.TextScaled = true
		sub.TextColor3 = Color3.fromRGB(255, 215, 106)
		sub.Text = subText
		sub.Parent = gui
	end
	return board
end

local function buildIsland()
	local M = Config.STUD
	local island = Instance.new("Model")
	island.Name = "Island"
	island.Parent = worldFolder

	local deckY = Config.Ocean.BaseDeckY * M
	local radius = Config.Ocean.BaseRadius * M

	-- grass plateau (a cylinder disc standing in for the land mass)
	local plateau = part({
		Name = "Plateau",
		Shape = Enum.PartType.Cylinder,
		Size = Vector3.new(6, radius * 2, radius * 2),
		Color = Color3.fromRGB(104, 168, 96),
		Material = Enum.Material.Grass,
		CanCollide = true,
	})
	plateau.CFrame = CFrame.new(0, deckY - 3, 0) * CFrame.Angles(0, 0, math.rad(90))
	plateau.Parent = island

	-- beach lip just under the grass edge
	local beach = part({
		Name = "Beach",
		Shape = Enum.PartType.Cylinder,
		Size = Vector3.new(4, radius * 2 + 5, radius * 2 + 5),
		Color = Color3.fromRGB(232, 214, 168),
		Material = Enum.Material.Sand,
		CanCollide = true,
	})
	beach.CFrame = CFrame.new(0, deckY - 4.4, 0) * CFrame.Angles(0, 0, math.rad(90))
	beach.Parent = island

	-- sand skirt dropping into the sea so the island does not float
	local skirt = part({
		Name = "Skirt",
		Shape = Enum.PartType.Cylinder,
		Size = Vector3.new(26, radius * 2 + 1, radius * 2 + 1),
		Color = Color3.fromRGB(198, 178, 138),
		Material = Enum.Material.Sand,
		CanCollide = false,
	})
	skirt.CFrame = CFrame.new(0, deckY - 17, 0) * CFrame.Angles(0, 0, math.rad(90))
	skirt.Parent = island

	-- rocks around the shoreline
	for i = 1, 26 do
		local a = (i / 26) * math.pi * 2 + math.random() * 0.1
		local r = radius - 1 + math.random() * 3
		local size = 2 + math.random() * 4
		local rock = part({
			Name = "IslandRock",
			Size = Vector3.new(size, size * (0.6 + math.random() * 0.5), size),
			CFrame = CFrame.new(math.cos(a) * r, deckY - 0.4, math.sin(a) * r)
				* CFrame.Angles(math.random() * 3, math.random() * 3, math.random() * 3),
			Color = Color3.fromHSV(0.08, 0.12, 0.36 + math.random() * 0.14),
			Material = Enum.Material.Rock,
			CanCollide = true,
		})
		rock.Parent = island
	end

	-- palm trees
	for i = 1, 9 do
		local a = (i / 9) * math.pi * 2 + 0.5
		local r = radius * 0.62 + math.random() * 6
		local base = Vector3.new(math.cos(a) * r, deckY, math.sin(a) * r)
		local trunk = part({
			Name = "PalmTrunk",
			Size = Vector3.new(1.4, 14 + math.random() * 4, 1.4),
			CFrame = CFrame.new(base + Vector3.new(0, 7, 0)) * CFrame.Angles(math.rad(math.random() * 6 - 3), 0, math.rad(math.random() * 6 - 3)),
			Color = Color3.fromRGB(122, 92, 58),
			Material = Enum.Material.Wood,
			CanCollide = true,
		})
		trunk.Parent = island
		for k = 1, 5 do
			local leaf = part({
				Name = "PalmLeaf",
				Size = Vector3.new(7, 0.4, 2.4),
				CFrame = CFrame.new(base + Vector3.new(0, 14, 0)) * CFrame.Angles(0, (k / 5) * math.pi * 2, math.rad(-16)),
				Color = Color3.fromRGB(76, 158, 92),
				Material = Enum.Material.Grass,
			})
			leaf.Parent = island
		end
	end

	-- south dock pier (dive-off point)
	local dock = Config.Island.Dock
	local startZ, endZ = dock.start.Z * M, dock.finish.Z * M
	local length = math.abs(endZ - startZ)
	for i = 0, math.floor(length / 4) do
		local plank = part({
			Name = "DockPlank",
			Size = Vector3.new(7.2, 0.5, 3.9),
			CFrame = CFrame.new(0, deckY - 0.05, startZ - i * 4 - 2),
			Color = Color3.fromRGB(154, 112, 68),
			Material = Enum.Material.WoodPlanks,
			CanCollide = true,
		})
		plank.Parent = island
	end
	for _, side in ipairs({ -1, 1 }) do
		local rail = part({
			Name = "DockRail",
			Size = Vector3.new(0.5, 3, length),
			CFrame = CFrame.new(side * 3.4, deckY + 1.4, (startZ + endZ) / 2),
			Color = Color3.fromRGB(122, 92, 58),
			Material = Enum.Material.Wood,
			CanCollide = false,
		})
		rail.Parent = island
	end

	-- SAFE ZONE star near spawn
	local safe = part({
		Name = "SafeZone",
		Shape = Enum.PartType.Ball,
		Size = Vector3.new(3.4, 3.4, 3.4),
		CFrame = CFrame.new(0, deckY + 6, 6 * M),
		Color = Color3.fromRGB(255, 226, 120),
		Material = Enum.Material.Neon,
	})
	safe.Parent = island
	sign(safe, "SAFE ZONE", "no hazards on the island", Vector3.new(1, 1, 1), Color3.fromRGB(255, 226, 120))

	-- hatch pad (deliver eggs here)
	local padPos = Config.Ocean.DepositPos * M
	local pad = part({
		Name = "HatchPad",
		Shape = Enum.PartType.Cylinder,
		Size = Vector3.new(0.6, 12, 12),
		CFrame = CFrame.new(padPos) * CFrame.Angles(0, 0, math.rad(90)),
		Color = Color3.fromRGB(143, 255, 208),
		Material = Enum.Material.Neon,
		Transparency = 0.25,
		CanQuery = true,
	})
	pad.Parent = island
	sign(pad, "HATCH EGGS", "press E to hatch", Vector3.new(1, 1, 1))

	local deliverPrompt = Instance.new("ProximityPrompt")
	deliverPrompt.Name = "DeliverPrompt"
	deliverPrompt.ActionText = "Deliver Eggs"
	deliverPrompt.ObjectText = "Hatch Pad"
	deliverPrompt.KeyboardKeyCode = Enum.KeyCode.E
	deliverPrompt.HoldDuration = 0
	deliverPrompt.MaxActivationDistance = Config.Ocean.DepositRadius * M
	deliverPrompt.RequiresLineOfSight = false
	deliverPrompt.Parent = pad

	-- fenced aquarium pens full of fish
	local penFolder = Instance.new("Folder")
	penFolder.Name = "Pens"
	penFolder.Parent = island
	for i, center in ipairs(Config.Island.PenCenters) do
		local c = center * M
		local size = Config.Island.PenSize * M
		local water = part({
			Name = "PenWater",
			Size = Vector3.new(size.X, 1.2, size.Z),
			CFrame = CFrame.new(c + Vector3.new(0, 1.4, 0)),
			Color = Color3.fromRGB(64, 196, 224),
			Material = Enum.Material.Glass,
			Transparency = 0.45,
		})
		water.Parent = penFolder
		for _, s in ipairs({ -1, 1 }) do
			local wallZ = part({ Name = "PenFence", Size = Vector3.new(size.X, 3.6, 0.5), CFrame = CFrame.new(c + Vector3.new(0, 1.8, s * size.Z / 2)), Color = Color3.fromRGB(226, 234, 240), Material = Enum.Material.Metal, CanCollide = true })
			wallZ.Parent = penFolder
			local wallX = part({ Name = "PenFence", Size = Vector3.new(0.5, 3.6, size.Z), CFrame = CFrame.new(c + Vector3.new(s * size.X / 2, 1.8, 0)), Color = Color3.fromRGB(226, 234, 240), Material = Enum.Material.Metal, CanCollide = true })
			wallX.Parent = penFolder
		end
		-- a few coloured fish swimming inside the pen
		for k = 1, 6 do
			local fish = part({
				Name = "PenFish",
				Shape = Enum.PartType.Ball,
				Size = Vector3.new(1.5, 0.9, 0.7),
				CFrame = CFrame.new(c + Vector3.new(math.random() * size.X * 0.6 - size.X * 0.3, 1.8, math.random() * size.Z * 0.5 - size.Z * 0.25)),
				Color = Color3.fromHSV(math.random(), 0.6, 0.95),
				Material = Enum.Material.Neon,
			})
			fish.Parent = penFolder
		end
		sign(water, i == 1 and "AQUARIUM PENS" or "PEN " .. i, nil, Vector3.new(1, 1, 1))
	end

	-- upgrade stations in a row
	for _, st in ipairs(Config.Island.Stations) do
		local p = st.pos * M
		local base = part({
			Name = "Station_" .. st.key,
			Shape = Enum.PartType.Cylinder,
			Size = Vector3.new(2.4, 5, 5),
			CFrame = CFrame.new(p + Vector3.new(0, 1.2, 0)) * CFrame.Angles(0, 0, math.rad(90)),
			Color = Color3.fromRGB(38, 54, 70),
			Material = Enum.Material.Slate,
			CanCollide = true,
			CanQuery = true,
		})
		base.Parent = island
		local gem = part({
			Name = "StationGem",
			Shape = Enum.PartType.Ball,
			Size = Vector3.new(2.6, 2.6, 2.6),
			CFrame = CFrame.new(p + Vector3.new(0, 5.6, 0)),
			Color = st.color,
			Material = Enum.Material.Neon,
		})
		gem.Parent = island
		sign(gem, string.upper(st.key), "walk up + press E", Vector3.new(1, 1, 1), st.color)
		local prompt = Instance.new("ProximityPrompt")
		prompt.Name = "Station_" .. st.key
		prompt.ActionText = "Open " .. st.key
		prompt.ObjectText = st.key
		prompt.KeyboardKeyCode = Enum.KeyCode.E
		prompt.HoldDuration = 0
		prompt.MaxActivationDistance = 12
		prompt.RequiresLineOfSight = false
		prompt.Parent = base
	end

	-- spawn pad on the beach
	local spawn = Instance.new("SpawnLocation")
	spawn.Name = "IslandSpawn"
	spawn.Size = Vector3.new(9, 1, 9)
	spawn.Transparency = 0.65
	spawn.Color = Color3.fromRGB(143, 245, 255)
	spawn.Material = Enum.Material.Neon
	spawn.Anchored = true
	spawn.CanCollide = true
	spawn.CFrame = CFrame.new(0, deckY + 0.6, 6 * M)
	spawn.Parent = island

	-- ocean surface sheet (no terrain water so dive physics stay scripted)
	local surface = part({ Name = "Surface", Size = Vector3.new(Config.Ocean.Radius * M * 2 + 60, 0.4, Config.Ocean.Radius * M * 2 + 60), Color = Color3.fromRGB(42, 178, 202), Material = Enum.Material.Glass, Transparency = 0.45 })
	surface.CFrame = CFrame.new(0, 0, 0)
	surface.Parent = worldFolder

	return island
end

-- The one forest block: a drowned bramble grove rather than a reef bowl.
-- Trunks, thorns, a root arch and a vine nest around the Big Egg.
local function buildBrambleGrove(zone, center, floorY, siteFolder)
	local M = Config.STUD
	local moss = Color3.fromRGB(43, 90, 52)
	local bark = Color3.fromRGB(60, 44, 31)
	local thorn = Color3.fromRGB(143, 174, 78)
	local half = Config.Ocean.SiteHalf * M

	-- mossy floor swallowing the sand bowl
	local floorPart = part({
		Name = "MossFloor", Shape = Enum.PartType.Cylinder,
		Size = Vector3.new(2.4, 22 * M, 22 * M),
		CFrame = CFrame.new(center.X, floorY - 0.6, center.Z) * CFrame.Angles(0, 0, math.rad(90)),
		Color = moss, Material = Enum.Material.Grass, CanCollide = true,
	})
	floorPart.Parent = siteFolder
	local mound = part({
		Name = "NestMound", Shape = Enum.PartType.Cylinder,
		Size = Vector3.new(3.2, 12 * M, 12 * M),
		CFrame = CFrame.new(center.X, floorY + 0.8, center.Z) * CFrame.Angles(0, 0, math.rad(90)),
		Color = moss, Material = Enum.Material.Grass, CanCollide = true,
	})
	mound.Parent = siteFolder

	-- twisted trunks + thorn canopies around the clearing (+Z face left open)
	for i = 1, 16 do
		local a = (i / 16) * math.pi * 2
		local open = math.max(0, math.cos(a - math.pi / 2))
		local r = (6 + math.random() * 3.2) * M * (1 + open * 0.12)
		local h = (7 + math.random() * 4) * M
		local x, z = center.X + math.cos(a) * r, center.Z + math.sin(a) * r
		local trunk = part({
			Name = "BrambleTrunk", Shape = Enum.PartType.Cylinder,
			Size = Vector3.new(h, 1.5, 1.5),
			CFrame = CFrame.new(x, floorY + h / 2, z)
				* CFrame.Angles(0, math.random() * 3, math.rad(90) + math.rad(math.random() * 12 - 6)),
			Color = bark, Material = Enum.Material.Wood, CanCollide = false,
		})
		trunk.Parent = siteFolder
		for k = 1, 2 do
			local canopy = part({
				Name = "ThornCanopy", Shape = Enum.PartType.Ball,
				Size = Vector3.new(5 + math.random() * 3, 4 + math.random() * 2, 5 + math.random() * 3),
				CFrame = CFrame.new(x + (math.random() - 0.5) * 2, floorY + h + k * 1.6, z + (math.random() - 0.5) * 2),
				Color = thorn, Material = Enum.Material.Grass, CanCollide = false,
			})
			canopy.Parent = siteFolder
		end
	end

	-- thorn stems pushing out of the moss
	for i = 1, 40 do
		local a = math.random() * math.pi * 2
		local r = (3 + math.random() * 6) * M
		local spike = part({
			Name = "Thorn", Shape = Enum.PartType.Cylinder,
			Size = Vector3.new(2 + math.random() * 3, 0.5, 0.5),
			CFrame = CFrame.new(center.X + math.cos(a) * r, floorY + 1, center.Z + math.sin(a) * r)
				* CFrame.Angles(math.random() * 0.8, math.random() * 3, math.rad(90)),
			Color = thorn, Material = Enum.Material.Grass, CanCollide = false,
		})
		spike.Parent = siteFolder
	end

	-- root arch over the way in (+Z)
	for _, side in ipairs({ -1, 1 }) do
		local leg = part({
			Name = "RootArch", Shape = Enum.PartType.Cylinder,
			Size = Vector3.new(7 * M, 1.6, 1.6),
			CFrame = CFrame.new(center.X + side * 6 * M, floorY + 3.4 * M, center.Z + 6 * M)
				* CFrame.Angles(0, 0, math.rad(90 - 26 * side)),
			Color = Color3.fromRGB(74, 53, 36), Material = Enum.Material.Wood, CanCollide = false,
		})
		leg.Parent = siteFolder
	end
	local lintel = part({
		Name = "RootArch", Shape = Enum.PartType.Cylinder,
		Size = Vector3.new(9 * M, 1.5, 1.5),
		CFrame = CFrame.new(center.X, floorY + 6.4 * M, center.Z + 6 * M) * CFrame.Angles(0, math.rad(90), math.rad(90)),
		Color = Color3.fromRGB(74, 53, 36), Material = Enum.Material.Wood, CanCollide = false,
	})
	lintel.Parent = siteFolder

	-- the vine nest the Big Egg sits in
	for i = 1, 10 do
		local a = (i / 10) * math.pi * 2
		local coil = part({
			Name = "VineNest", Shape = Enum.PartType.Cylinder,
			Size = Vector3.new(2.4, 0.7, 0.7),
			CFrame = CFrame.new(center.X + math.cos(a) * 1.9 * M, floorY + 1.8 * M, center.Z + math.sin(a) * 1.9 * M)
				* CFrame.Angles(0, -a, math.rad(90)),
			Color = Color3.fromRGB(96, 156, 52), Material = Enum.Material.Grass, CanCollide = false,
		})
		coil.Parent = siteFolder
	end

	-- green spore lamps: the only light in the grove
	for i = 1, 7 do
		local a = (i / 7) * math.pi * 2
		local r = (4 + math.random() * 4) * M
		local glow = part({
			Name = "SporeLamp", Shape = Enum.PartType.Ball,
			Size = Vector3.new(0.9, 0.9, 0.9),
			CFrame = CFrame.new(center.X + math.cos(a) * r, floorY + (3 + math.random() * 5) * M, center.Z + math.sin(a) * r),
			Color = Color3.fromRGB(150, 232, 118), Material = Enum.Material.Neon, Transparency = 0.25, CanCollide = false,
		})
		glow.Parent = siteFolder
		local l = Instance.new("PointLight")
		l.Color = Color3.fromRGB(160, 236, 130)
		l.Range = 26
		l.Brightness = 0.9
		l.Shadows = false
		l.Parent = glow
	end
end

local function buildReefs()
	local M = Config.STUD
	local reefs = Instance.new("Model")
	reefs.Name = "ReefSites"
	reefs.Parent = worldFolder

	for _, zone in ipairs(Config.Zones) do
		local center = Config.SiteCenter(zone.id) * M
		local floorY = zone.floorY * M
		local siteFolder = Instance.new("Folder")
		siteFolder.Name = zone.short .. "Site"
		siteFolder.Parent = reefs

		-- sandy bowl
		local bowl = part({
			Name = "Bowl",
			Shape = Enum.PartType.Cylinder,
			Size = Vector3.new(1.6, 30 * M, 30 * M),
			CFrame = CFrame.new(center.X, floorY, center.Z) * CFrame.Angles(0, 0, math.rad(90)),
			Color = zone.color:Lerp(Color3.fromRGB(226, 208, 164), 0.72),
			Material = Enum.Material.Sand,
			CanCollide = true,
		})
		bowl.Parent = siteFolder

		-- rock rim
		for i = 1, 18 do
			local a = (i / 18) * math.pi * 2
			local r = (13 + math.random() * 3) * M
			local size = (2.4 + math.random() * 3.4) * M
			local rock = part({
				Name = "RimRock",
				Size = Vector3.new(size, size * (0.7 + math.random() * 0.6), size),
				CFrame = CFrame.new(center.X + math.cos(a) * r, floorY + size * 0.35, center.Z + math.sin(a) * r)
					* CFrame.Angles(math.random() * 3, math.random() * 3, math.random() * 3),
				Color = zone.color:Lerp(Color3.fromRGB(40, 52, 62), 0.55),
				Material = Enum.Material.Rock,
			})
			rock.Parent = siteFolder
		end

		if zone.kind == "forest" then
			buildBrambleGrove(zone, center, floorY, siteFolder)
		end

		-- themed props
		local propName = ({ "Coral", "Coral", "Kelp", "Crystal", "Crystal", "Bramble" })[zone.id + 1]
		for i = 1, (zone.kind == "forest" and 0 or 16) do
			local a = math.random() * math.pi * 2
			local r = math.random() * 10 * M
			local h = (propName == "Kelp") and (6 + math.random() * 9) * M or (2 + math.random() * 4) * M
			local prop = part({
				Name = propName,
				Size = Vector3.new(propName == "Coral" and 2.2 or 1.2, h, propName == "Coral" and 2.2 or 1.2),
				CFrame = CFrame.new(center.X + math.cos(a) * r, floorY + h / 2, center.Z + math.sin(a) * r),
				Color = propName == "Kelp" and Color3.fromRGB(63, 156, 98) or zone.color:Lerp(Color3.fromRGB(255, 255, 255), 0.35),
				Material = propName == "Kelp" and Enum.Material.Grass or Enum.Material.Neon,
				Transparency = propName == "Kelp" and 0.15 or 0.05,
			})
			prop.Parent = siteFolder
		end

		-- bobbing buoys at the rim
		for i = 1, 4 do
			local a = (i / 4) * math.pi * 2 + zone.angle
			local buoy = part({
				Name = "Buoy",
				Shape = Enum.PartType.Ball,
				Size = Vector3.new(2.4, 2.4, 2.4),
				CFrame = CFrame.new(center.X + math.cos(a) * 13 * M, 0.4, center.Z + math.sin(a) * 13 * M),
				Color = zone.color,
				Material = Enum.Material.Neon,
				Transparency = 0.2,
			})
			buoy.Parent = siteFolder
		end

		-- floating name plate
		local anchor = part({ Name = "NamePlate", Size = Vector3.new(1, 1, 1), CFrame = CFrame.new(center.X, 7, center.Z), Transparency = 1, CanCollide = false })
		anchor.Parent = siteFolder
		local gui = Instance.new("BillboardGui")
		gui.Size = UDim2.fromOffset(520, 150)
		gui.AlwaysOnTop = true
		gui.MaxDistance = 700
		gui.Parent = anchor
		local title = Instance.new("TextLabel")
		title.BackgroundTransparency = 1
		title.Size = UDim2.fromScale(1, 0.58)
		title.Font = Enum.Font.GothamBlack
		title.TextScaled = true
		title.TextStrokeTransparency = 0.35
		title.TextColor3 = Color3.fromRGB(255, 255, 255)
		title.Text = string.upper(zone.name)
		title.Parent = gui
		local sub = Instance.new("TextLabel")
		sub.BackgroundTransparency = 1
		sub.Position = UDim2.fromScale(0, 0.58)
		sub.Size = UDim2.fromScale(1, 0.42)
		sub.Font = Enum.Font.GothamBold
		sub.TextScaled = true
		sub.TextColor3 = Color3.fromRGB(255, 215, 106)
		sub.Text = zone.staminaReq > 0 and ("STAMINA " .. zone.staminaReq .. " REQUIRED") or (zone.depthLabel .. " · NO STAMINA NEEDED")
		sub.Parent = gui
	end

	return reefs
end

local function buildSeabed()
	local M = Config.STUD
	local seabed = part({ Name = "Seabed", Size = Vector3.new(Config.Ocean.Radius * M * 2 + 80, 6, Config.Ocean.Radius * M * 2 + 80), Color = Color3.fromRGB(48, 58, 70), Material = Enum.Material.Sand })
	seabed.CFrame = CFrame.new(0, Config.Ocean.SeabedY * M - 3, 0)
	seabed.Parent = worldFolder

	-- scattered deep-water rocks between the sites
	for i = 1, 40 do
		local a = math.random() * math.pi * 2
		local r = (Config.Ocean.BaseRadius + 4 + math.random() * 30) * M
		local size = (2 + math.random() * 5) * M
		local rock = part({
			Name = "DeepRock",
			Size = Vector3.new(size, size * (0.6 + math.random()), size),
			CFrame = CFrame.new(math.cos(a) * r, (Config.Ocean.SeabedY + 2) * M, math.sin(a) * r)
				* CFrame.Angles(math.random() * 3, math.random() * 3, math.random() * 3),
			Color = Color3.fromHSV(0.56 + math.random() * 0.06, 0.2, 0.2 + math.random() * 0.14),
			Material = Enum.Material.Rock,
		})
		rock.Parent = worldFolder
	end
end

local function buildCurrentPool()
	local M = Config.STUD
	local c = Config.Pool
	local pool = Instance.new("Model")
	pool.Name = "CurrentPool"
	pool.Parent = worldFolder

	local stone = Color3.fromRGB(93, 116, 130)
	local stoneDark = Color3.fromRGB(61, 78, 92)
	local glow = Color3.fromRGB(125, 232, 255)
	local cx, cz = c.Center.X * M, c.Center.Z * M
	local halfX, halfZ = c.HalfX * M, c.HalfZ * M
	local floorY = c.FloorY * M
	local wallTop = c.WallTop * M

	local function box(name, size, cframe, color, material, transparency, collide)
		local p = part({
			Name = name,
			Size = size,
			CFrame = cframe,
			Color = color or stone,
			Material = material or Enum.Material.Slate,
			Transparency = transparency or 0,
			CanCollide = collide ~= false,
		})
		p.Parent = pool
		return p
	end

	-- basin floor + water sheet (inset into the island deck)
	box("Basin", Vector3.new(halfX * 2, 1.2, halfZ * 2), CFrame.new(cx, floorY - 0.6, cz), stoneDark)
	box("Water", Vector3.new(halfX * 2 - 0.8, 0.3, halfZ * 2 - 0.8), CFrame.new(cx, floorY + 1.0, cz), Color3.fromRGB(41, 182, 214), Enum.Material.Glass, 0.55, false)

	-- side walls (long axis X); +X end stays open as the entry
	for _, side in ipairs({ -1, 1 }) do
		box("SideWall", Vector3.new(halfX * 2, 2.4, 1.4), CFrame.new(cx, wallTop - 0.6, cz + side * halfZ), stone)
		box("Trim", Vector3.new(halfX * 2, 0.25, 0.4), CFrame.new(cx, wallTop + 0.2, cz + side * (halfZ - 0.5)), glow, Enum.Material.Neon, 0, false)
	end
	box("UpstreamWall", Vector3.new(1.4, 4.4, halfZ * 2), CFrame.new(cx - halfX, wallTop + 0.4, cz), stone)

	-- corner lanterns
	for _, sx in ipairs({ -1, 1 }) do
		for _, sz in ipairs({ -1, 1 }) do
			box("Post", Vector3.new(0.8, 4.6, 0.8), CFrame.new(cx + sx * halfX, wallTop + 1.6, cz + sz * halfZ), stoneDark)
			local lamp = box("Lamp", Vector3.new(1.1, 1.1, 1.1), CFrame.new(cx + sx * halfX, wallTop + 4.1, cz + sz * halfZ), Color3.fromRGB(168, 244, 255), Enum.Material.Neon, 0, false)
			lamp.Shape = Enum.PartType.Ball
		end
	end

	-- current jets behind the upstream wall
	for i = 1, 4 do
		local z = cz - halfZ + 3 + (i - 1) * ((halfZ * 2 - 6) / 3)
		local jet = part({ Name = "Jet", Shape = Enum.PartType.Ball, Size = Vector3.new(1.6, 1.6, 1.6), CFrame = CFrame.new(cx - halfX + 0.6, floorY + 0.6, z), Color = glow, Material = Enum.Material.Neon, Transparency = 0.25 })
		jet.Parent = pool
		local light = Instance.new("PointLight")
		light.Color = glow
		light.Range = 18
		light.Brightness = 1.4
		light.Parent = jet
	end

	-- sign over the pool
	local signPart = part({ Name = "PoolSign", Size = Vector3.new(22, 5, 0.4), CFrame = CFrame.new(cx, wallTop + 7, cz - halfZ - 3), Color = Color3.fromRGB(4, 24, 40), Material = Enum.Material.SmoothPlastic })
	signPart.Parent = pool
	sign(signPart, "CURRENT POOL", "swim against the current → STAMINA", Vector3.new(1, 1, 1))

	-- stamina training trigger volume
	local zone = part({ Name = "StaminaZone", Size = Vector3.new(halfX * 2 - 1.5, 5, halfZ * 2 - 1.5), CFrame = CFrame.new(cx, floorY + 1.4, cz), Color = glow, Transparency = 1, CanCollide = false, CanQuery = false })
	zone.Parent = pool

	return { model = pool, zone = zone }
end

local function buildBigEggs()
	local M = Config.STUD
	for _, zone in ipairs(Config.Zones) do
		local center = Config.SiteCenter(zone.id)
		local home = Vector3.new(center.X * M, (zone.floorY + 2.4) * M, center.Z * M)

		local bigRarity = { id = "big", name = "BIG EGG", color = Color3.fromRGB(255, 215, 106) }
		local isGrove = zone.kind == "forest"
		local model, body = SharedUtil.MakeEgg(bigRarity, isGrove and 1.1 or 3.2)
		body.Position = home
		model.Name = "BigEgg_" .. zone.id
		model.Parent = worldFolder.BigEggs

		local guardianModel, guardianBody
		if isGrove then
			-- sits beside the nest on the moss, not floating over the egg
			guardianModel, guardianBody = SharedUtil.MakeBrambleMother(zone)
			guardianBody.Position = home + Vector3.new(-11, -3 * M, -2)
		else
			guardianModel, guardianBody = SharedUtil.MakeGuardian(zone)
			guardianBody.Position = home + Vector3.new(0, 9, 0)
		end
		guardianModel.Parent = worldFolder.Guardians

		local prompt = Instance.new("ProximityPrompt")
		prompt.Name = "StealPrompt"
		prompt.ActionText = "Steal the BIG EGG"
		prompt.ObjectText = Config.GuardianNames[zone.id + 1] or "Guardian"
		prompt.KeyboardKeyCode = Enum.KeyCode.E
		prompt.MaxActivationDistance = 22
		prompt.RequiresLineOfSight = false
		prompt.Parent = body

		table.insert(bigEggs, {
			model = model,
			body = body,
			guardianModel = guardianModel,
			guardianBody = guardianBody,
			zone = zone,
			home = home,
			restPos = guardianBody.Position,
			radius = 6 * M,
			angle = math.random() * math.pi * 2,
			claimed = false,
			respawnAt = 0,
			attacked = {},
		})
	end
end

local function buildWorld()
	worldFolder = Instance.new("Folder")
	worldFolder.Name = "EggDive"
	worldFolder.Parent = workspace
	for _, folderName in ipairs({ "Eggs", "BigEggs", "Guardians" }) do
		local f = Instance.new("Folder")
		f.Name = folderName
		f.Parent = worldFolder
	end

	setupLighting()
	buildIsland()
	buildSeabed()
	buildReefs()
	local poolInfo = buildCurrentPool()
	staminaZone = poolInfo.zone
	buildBigEggs()

	-- scatter eggs inside the reef bowls
	for _, zone in ipairs(Config.Zones) do
		for _ = 1, zone.count do
			local entry = spawnEggModel(Config.Rarities[1], zone, randomEggPosition(zone))
			placeEgg(entry)
		end
	end
end

-- ===========================================================================
-- PLAYERS
-- ===========================================================================
local function setAttributes(player, state)
	local data = state.data
	local stats = Economy.Stats(data)
	player:SetAttribute("Coins", math.floor(data.coins))
	player:SetAttribute("IncomeRate", math.floor(Economy.IncomePerSec(data, weather.mul) * 10 + 0.5) / 10)
	player:SetAttribute("Oxygen", math.floor(data.oxygen))
	player:SetAttribute("MaxOxygen", math.floor(stats.oxygenMax))
	player:SetAttribute("Hull", math.floor(data.hull))
	player:SetAttribute("BagSize", stats.bagSize)
	player:SetAttribute("Suit", stats.suit)
	player:SetAttribute("Rebirths", data.rebirths)
	player:SetAttribute("StaminaLevel", data.staminaLevel or 0)
	player:SetAttribute("StaminaXp", math.floor((data.staminaXp or 0) * 10 + 0.5) / 10)
	player:SetAttribute("StaminaNeed", Config.StaminaCost(data.staminaLevel or 0))
	player:SetAttribute("StaminaMax", Config.Stamina.maxLevel)
	player:SetAttribute("PoolTier", data.poolTier or 1)
	local tier = Config.PoolTier(data.poolTier or 1)
	player:SetAttribute("PoolName", tier.name)
	player:SetAttribute("PoolRate", tier.rate)
	player:SetAttribute("SuitRating", Config.SuitDepthLimit[math.clamp(stats.suit, 0, 4) + 1])
	player:SetAttribute("SwimSpeed", stats.speed)
	player:SetAttribute("Weather", weather.id)
	player:SetAttribute("WeatherMul", weather.mul)
	player:SetAttribute("WeatherName", weather.name)
	local ids = {}
	for _, egg in ipairs(data.carried) do
		table.insert(ids, egg.rarity)
	end
	player:SetAttribute("CarriedCount", #data.carried)
	player:SetAttribute("CarriedList", table.concat(ids, ","))

	local leaderstats = player:FindFirstChild("leaderstats")
	if leaderstats then
		leaderstats.Coins.Value = math.floor(data.coins)
		leaderstats.Rebirths.Value = data.rebirths
	end
end

local function spawnCharacter(player, state)
	local char = player.Character
	local hrp = char and char:FindFirstChild("HumanoidRootPart")
	if not hrp then
		return
	end
	char:PivotTo(CFrame.new(0, Config.Ocean.BaseDeckY * STUD + 6, 6 * STUD))

	local hum = char:FindFirstChildOfClass("Humanoid")
	if hum then
		hum.MaxHealth = 100
		hum.Health = 100
		hum.BreakJointsOnDeath = false
		hum.WalkSpeed = 20
		hum.JumpPower = 50
		hum.PlatformStand = false
	end

	-- buoyancy: swim motion is driven by the client; the server settles the
	-- diver at the surface when they stop swimming (real server physics, no
	-- client velocity teleports).
	if state.breathThread then
		task.cancel(state.breathThread)
	end
	state.breathThread = task.spawn(function()
		while char.Parent and state.character == char do
			task.wait(0.2)
			local r = char:FindFirstChild("HumanoidRootPart")
			if not r then
				break
			end
			if r.Position.Y < -4 then
				local vel = r.AssemblyLinearVelocity
				if math.abs(vel.Y) < 2.5 and math.abs(vel.X) < 2.5 and math.abs(vel.Z) < 2.5 then
					-- gentle upward drift so an idle diver rises slowly
					r.AssemblyLinearVelocity = Vector3.new(vel.X, 4, vel.Z)
				end
			end
		end
	end)
end

local function onCharacterAdded(player, character)
	local state = players[player]
	if not state then
		return
	end
	state.character = character
	task.wait(0.2)
	spawnCharacter(player, state)
end

local function onPlayerAdded(player)
	local data = loadData(player)
	local state = {
		data = data,
		character = nil,
		lastSave = os.clock(),
		slamCooldown = 0,
		incomeCarry = 0,
	}
	players[player] = state

	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"
	local coins = Instance.new("IntValue")
	coins.Name = "Coins"
	leaderstats.Parent = player

	local rebirths = Instance.new("IntValue")
	rebirths.Name = "Rebirths"
	rebirths.Parent = leaderstats
	setAttributes(player, state)

	player.CharacterAdded:Connect(function(char)
		onCharacterAdded(player, char)
	end)
	if player.Character then
		onCharacterAdded(player, player.Character)
	end

	Toast:FireClient(player, { text = "Welcome to EGG DIVE! Dive for glowing eggs.", kind = "info" })
end

local function onPlayerRemoving(player)
	local state = players[player]
	if state then
		saveData(player, state)
		players[player] = nil
	end
end

-- ===========================================================================
-- GAME LOOP
-- ===========================================================================
local function broadcast(text, kind)
	for _, player in ipairs(Players:GetPlayers()) do
		Toast:FireClient(player, { text = text, kind = kind or "info" })
	end
end

local function rotateWeather()
	local roll = math.random()
	local picked
	if roll < 0.6 then
		picked = Config.Weathers[1]
	elseif roll < 0.88 then
		picked = Config.Weathers[2]
	else
		picked = Config.Weathers[3]
	end
	weather = picked
	weatherTimer = picked.duration
	GameEvent:FireAllClients({ kind = "weather", id = picked.id, name = picked.name, mul = picked.mul })
	if picked.id == "golden" then
		broadcast("GOLDEN TIDE! Fish earn x2 and hatches get Golden mutations.", "gold")
	elseif picked.id == "storm" then
		broadcast("GLOW STORM! Fish earn x3 and hatches get Storm mutations.", "purple")
	end
	for player, state in pairs(players) do
		setAttributes(player, state)
	end
end

local function deliverEggs(player, state)
	local data = state.data
	if #data.carried == 0 then
		Toast:FireClient(player, { text = "No eggs to deliver — dive down and grab some!", kind = "info" })
		return
	end
	local eggs = data.carried
	data.carried = {}
	local results = {}
	local bigResults = {}

	for _, spec in ipairs(eggs) do
		if spec.big then
			for i = 1, 3 do
				local rarity = (i == 1) and "legendary" or ((i == 2) and (math.random() < 0.5 and "epic" or "legendary") or SharedUtil.Pick({ "rare", "epic", "legendary" }))
				local result = Economy.RollHatch({ rarity = rarity, zone = spec.zone, big = true }, weather)
				Economy.AddFish(data, result)
				table.insert(bigResults, result)
			end
		else
			local result = Economy.RollHatch(spec, weather)
			Economy.AddFish(data, result)
			table.insert(results, result)
		end
	end

	if #results > 0 then
		HatchReveal:FireClient(player, { results = results, big = false })
	end
	if #bigResults > 0 then
		HatchReveal:FireClient(player, { results = bigResults, big = true })
	end
	setAttributes(player, state)
	saveData(player, state)
end

local function collectEgg(player, state, entry)
	local data = state.data
	local stats = Economy.Stats(data)
	if #data.carried >= stats.bagSize then
		Toast:FireClient(player, { text = "Bag full! Deliver your eggs at the boat.", kind = "warn" })
		return
	end
	table.insert(data.carried, { rarity = entry.rarity.id, zone = entry.zone.id })
	entry.active = false
	entry.model.Parent = nil
	entry.respawnAt = os.clock() + Config.EggRespawnSeconds + math.random() * 5
	setAttributes(player, state)
	Toast:FireClient(player, { text = entry.rarity.name .. " egg collected!", kind = "good" })
end

local function stealBigEgg(player, state, big)
	local data = state.data
	local stats = Economy.Stats(data)
	if big.claimed then
		return
	end
	if #data.carried >= stats.bagSize then
		Toast:FireClient(player, { text = "Bag full! Deliver first, then come back for the Big Egg.", kind = "warn" })
		return
	end
	table.insert(data.carried, { rarity = "legendary", zone = big.zone.id, big = true })
	big.claimed = true
	big.respawnAt = os.clock() + Config.BigEggRespawnSeconds
	big.model.Parent = nil
	setAttributes(player, state)
	broadcast(player.DisplayName .. " stole the " .. (Config.GuardianNames[big.zone.id + 1] or "Guardian") .. "'s BIG EGG!", "gold")
	GameEvent:FireAllClients({ kind = "bigegg", zone = big.zone.id })

	-- the bramble grove has a keeper: she does not orbit, she hunts
	if big.zone.id == Config.Bramble.zoneId then
		big.provoked = true
		big.provokedAt = os.clock()
		big.chase = { active = true, gaveUpAt = 0, lastHit = 0 }
	else
		big.guardianModel.Parent = nil
	end
end

local function washedAway(player, state)
	local data = state.data
	local lost = #data.carried
	data.carried = {}
	data.hull = 100
	data.oxygen = Economy.Stats(data).oxygenMax
	local char = player.Character
	if char and char:FindFirstChild("HumanoidRootPart") then
		char:PivotTo(CFrame.new(0, Config.Ocean.BaseDeckY * STUD + 5, 6 * STUD))
	end
	Toast:FireClient(player, { text = string.format("You blacked out and lost %d egg(s)! Upgrades will take you deeper.", lost), kind = "warn" })
	setAttributes(player, state)
end

-- remotes -------------------------------------------------------------
BuyUpgradeFn.OnServerInvoke = function(player, key)
	local state = players[player]
	if not state then
		return false, "No data yet."
	end
	if type(key) ~= "string" or not Config.Upgrades[key] then
		return false, "Unknown upgrade."
	end
	local ok, msg = Economy.BuyUpgrade(state.data, key)
	if ok then
		setAttributes(player, state)
		Toast:FireClient(player, { text = msg, kind = "good" })
	end
	return ok, msg
end

SnapshotFn.OnServerInvoke = function(player)
	local state = players[player]
	if not state then
		return nil
	end
	local data = state.data
	local upgrades = {}
	for key, lvl in pairs(data.upgrades) do
		upgrades[key] = lvl
	end
	local fish = {}
	for _, f in ipairs(data.fish) do
		table.insert(fish, f)
	end
	return {
		coins = math.floor(data.coins),
		totalCoins = math.floor(data.totalCoins),
		income = Economy.IncomePerSec(data, weather.mul),
		upgrades = upgrades,
		fish = fish,
		rebirths = data.rebirths,
		rebirthReq = Config.RebirthReq(data.rebirths),
		staminaLevel = data.staminaLevel or 0,
		staminaXp = data.staminaXp or 0,
		staminaNeed = Config.StaminaCost(data.staminaLevel or 0),
		staminaMax = Config.Stamina.maxLevel,
		poolTier = data.poolTier or 1,
		poolTiers = Config.PoolTiers,
		sites = Config.Zones,
		staminaLevelForSite = data.staminaLevel or 0,
		codesUsed = data.codesUsed,
		weather = { id = weather.id, name = weather.name, mul = weather.mul },
	}
end

RedeemCodeFn.OnServerInvoke = function(player, code)
	local state = players[player]
	if not state then
		return false, "No data yet."
	end
	local ok, msg = Economy.RedeemCode(state.data, code)
	if ok then
		setAttributes(player, state)
		Toast:FireClient(player, { text = msg, kind = "gold" })
	end
	return ok, msg
end

BuyPoolTierFn.OnServerInvoke = function(player, tierIndex)
	local state = players[player]
	if not state then
		return false, "No data yet."
	end
	local ok, msg = Economy.BuyPoolTier(state.data, tonumber(tierIndex) or 0)
	if ok then
		setAttributes(player, state)
		saveData(player, state)
		Toast:FireClient(player, { text = msg, kind = "gold" })
	end
	return ok, msg
end

RebirthFn.OnServerInvoke = function(player)
	local state = players[player]
	if not state then
		return false, "No data yet."
	end
	if not Economy.CanRebirth(state.data) then
		return false, "You need more lifetime coins to rebirth."
	end
	Economy.DoRebirth(state.data)
	setAttributes(player, state)
	Toast:FireClient(player, { text = "REBIRTH! Fish now earn +" .. math.floor(state.data.rebirths * 25 + 0.5) .. "% extra.", kind = "gold" })
	return true
end

-- prompts -------------------------------------------------------------
ProximityPromptService.PromptTriggered:Connect(function(prompt, player)
	local state = players[player]
	if not state then
		return
	end
	if prompt.Name == "DeliverPrompt" then
		deliverEggs(player, state)
	elseif string.sub(prompt.Name, 1, 8) == "Station_" then
		GameEvent:FireClient(player, { kind = "station", station = string.sub(prompt.Name, 9) })
	elseif prompt.Name == "StealPrompt" then
		for _, big in ipairs(bigEggs) do
			if prompt.Parent == big.body and not big.claimed then
				stealBigEgg(player, state, big)
				break
			end
		end
	end
end)

-- main loop -----------------------------------------------------------
local function stepPlayer(player, state, dt, now)
	local char = state.character
	local hrp = char and char:FindFirstChild("HumanoidRootPart")
	if not hrp then
		return
	end
	local data = state.data
	local stats = Economy.Stats(data)
	local pos = hrp.Position

	-- clamp to the trench bounds (light anti-glitch)
	local flat = Vector3.new(pos.X, 0, pos.Z)
	local radius = flat.Magnitude
	local maxRadius = (Config.Ocean.Radius - 3) * STUD
	if radius > maxRadius then
		hrp.CFrame = CFrame.new(flat.Unit * maxRadius + Vector3.new(0, pos.Y, 0))
	end
	local minY = (Config.Ocean.SeabedY + 2.4) * STUD
	if pos.Y < minY then
		hrp.CFrame = CFrame.new(pos.X, minY, pos.Z)
	end
	local maxY = 9
	if pos.Y > maxY then
		hrp.CFrame = CFrame.new(pos.X, maxY, pos.Z)
	end
	if pos.Y < Config.MaxDepth * STUD + 4 then
		hrp.CFrame = CFrame.new(pos.X, Config.MaxDepth * STUD + 4, pos.Z)
	end

	local depth = math.max(0, -pos.Y / STUD)
	local mx, mz, my = pos.X / STUD, pos.Z / STUD, pos.Y / STUD
	local zone = Config.ZoneAtSite(mx, mz, my)
	local zoneName = zone and zone.name or "Open Water"
	local inWater = pos.Y < -1.5
	local onIsland = pos.Y > Config.Ocean.BaseDeckY * STUD - 3 and hypot(mx, mz) < Config.Ocean.BaseRadius

	-- biome sites are gated by STAMINA (the dive-treadmill progression)
	if zone and zone.staminaReq > (data.staminaLevel or 0) then
		local center = Config.SiteCenter(zone.id)
		local ox, oz = mx - center.X, mz - center.Z
		local d = hypot(ox, oz)
		if d < 0.01 then
			local cr = hypot(center.X, center.Z)
			ox, oz, d = center.X / cr, center.Z / cr, 1
		end
		local push = (Config.Ocean.SiteHalf + 4) / d
		hrp.CFrame = CFrame.new((center.X + ox * push) * STUD, pos.Y, (center.Z + oz * push) * STUD)
		pos = hrp.Position
		state.gateWarnAt = state.gateWarnAt or 0
		if now > state.gateWarnAt then
			state.gateWarnAt = now + 4
			Toast:FireClient(player, { text = zone.name .. " needs Stamina " .. zone.staminaReq .. " — train in the Current Pool!", kind = "warn" })
		end
	end

	-- oxygen / hull
	if inWater then
		data.oxygen = math.max(0, data.oxygen - dt * Config.AirDrainBase)
		if data.oxygen <= 0 then
			data.hull = math.max(0, data.hull - dt * 9)
		end
	else
		data.oxygen = math.min(stats.oxygenMax, data.oxygen + dt * 16)
		data.hull = math.min(100, data.hull + dt * 4)
	end

	-- pressure: the suit is rated to a working depth, deeper squeezes the hull
	local limit = Config.SuitDepthLimit[math.clamp(stats.suit, 0, 4) + 1]
	local excess = depth - limit
	if excess > 2 then
		data.hull = math.max(0, data.hull - dt * (3 + excess * 2))
		state.pressureWarnAt = state.pressureWarnAt or 0
		if now > state.pressureWarnAt then
			state.pressureWarnAt = now + 4
			Toast:FireClient(player, { text = string.format("PRESSURE! Suit rated to %dm — you are at %dm.", limit, math.floor(depth)), kind = "warn" })
		end
	end

	-- site hazards
	if zone and inWater and not onIsland then
		local vel = hrp.AssemblyLinearVelocity
		if zone.hazard == "current" then
			hrp.AssemblyLinearVelocity = vel + Vector3.new(zone.hazardPower * STUD * dt, 0, 0)
		elseif zone.hazard == "kelp" then
			hrp.AssemblyLinearVelocity = Vector3.new(vel.X * 0.97, vel.Y, vel.Z * 0.97)
		elseif zone.hazard == "dark" then
			-- handled by the client light falloff; the server just nags
		elseif zone.hazard == "bramble" then
			local awake = brambleOf(zone) and brambleOf(zone).chase and brambleOf(zone).chase.active
			local drag = awake and 0.9 or 0.25
			hrp.AssemblyLinearVelocity = Vector3.new(vel.X * (1 - drag * dt), vel.Y, vel.Z * (1 - drag * dt))
		elseif zone.hazard == "storm" then
			hrp.AssemblyLinearVelocity = vel + Vector3.new(math.sin(now * 1.7) * zone.hazardPower * STUD * dt * 6, 0, math.cos(now * 1.3) * zone.hazardPower * STUD * dt * 6)
		end
	end

	if data.hull <= 0 then
		washedAway(player, state)
	end

	-- egg pickup (swim into glowing eggs)
	if inWater and #data.carried < stats.bagSize then
		for _, egg in ipairs(eggList) do
			if egg.active and (pos - egg.home).Magnitude < 7 then
				collectEgg(player, state, egg)
				break
			end
		end
	end

	-- guardian damage + movement handled in world step
	for _, big in ipairs(bigEggs) do
		local brambleHit = big.zone.id == Config.Bramble.zoneId and big.chase and big.chase.active
		local reach = brambleHit and (Config.Bramble.catchRadius * STUD) or 13
		local ready = brambleHit and (now > (state.brambleHitAt or 0)) or (not big.claimed and now > state.slamCooldown)
		if ready and (pos - big.guardianBody.Position).Magnitude < reach then
			if brambleHit then
				state.brambleHitAt = now + Config.Bramble.hitDelay
				data.hull = math.max(0, data.hull - Config.Bramble.damage)
				Toast:FireClient(player, { text = "The Bramble Mother rakes you — keep swimming!", kind = "warn" })
			else
				state.slamCooldown = now + 1.5
				data.hull = math.max(0, data.hull - Config.GuardianDamage)
				Toast:FireClient(player, { text = (Config.GuardianNames[big.zone.id + 1] or "The Guardian") .. " slams you!", kind = "warn" })
			end
			local dir = (pos - big.guardianBody.Position)
			dir = Vector3.new(dir.X, math.abs(dir.Y) + 4, dir.Z)
			if dir.Magnitude > 0.1 then
				dir = dir.Unit
			else
				dir = Vector3.new(0, 1, 0)
			end
			local vel = hrp.AssemblyLinearVelocity
			hrp.AssemblyLinearVelocity = Vector3.new(vel.X + dir.X * 60, vel.Y + dir.Y * 60, vel.Z + dir.Z * 60)
		end
	end

	-- HUD: how far away the bramble mother is (-1 when she is asleep)
	local bramble = brambleOf(Config.Zones[Config.Bramble.zoneId + 1])
	if bramble and bramble.chase and bramble.chase.active then
		local gap = (pos - bramble.guardianBody.Position).Magnitude / STUD
		player:SetAttribute("ChaseDist", gap)
	else
		player:SetAttribute("ChaseDist", -1)
	end

	-- ---------------------------------------------------------- stamina training
	-- inside the current pool? then fight the current by swimming toward -X
	if staminaZone then
		local zpos = staminaZone.Position
		local inside = math.abs(pos.X - zpos.X) < Config.Pool.HalfX * STUD - 1
			and math.abs(pos.Z - zpos.Z) < Config.Pool.HalfZ * STUD - 1
			and pos.Y < Config.Pool.WallTop * STUD + 2 and pos.Y > Config.Pool.FloorY * STUD
		if inside then
			local vel = hrp.AssemblyLinearVelocity
			if pos.Y < -2.5 or vel.Magnitude > 0.5 then
				-- treat as swimming: award XP and push downstream
				hrp.AssemblyLinearVelocity = Vector3.new(vel.X + Config.Pool.Current * STUD * dt, vel.Y, vel.Z)
				local levelUps = Economy.GrantStaminaXp(data, Config.Stamina.xpPerSec * Economy.PoolRate(data) * dt)
				if levelUps > 0 then
					setAttributes(player, state)
					Toast:FireClient(player, {
						text = string.format("STAMINA LEVEL %d! +%ds oxygen, +%d%% swim speed", data.staminaLevel, Config.Stamina.oxygenPerLevel, math.floor(Config.Stamina.speedPerLevel * 100)),
						kind = "gold",
					})
				end
				player:SetAttribute("Training", true)
			else
				player:SetAttribute("Training", false)
			end
		else
			player:SetAttribute("Training", false)
		end
	end

	-- stats + income
	state.incomeCarry += Economy.IncomePerSec(data, weather.mul) * dt
	if state.incomeCarry >= 1 then
		local whole = math.floor(state.incomeCarry)
		state.incomeCarry -= whole
		data.coins += whole
		data.totalCoins += whole
	end

	-- replicate a few times per second
	state.attrTimer = (state.attrTimer or 0) + dt
	if state.attrTimer > 0.25 then
		state.attrTimer = 0
		player:SetAttribute("Oxygen", math.floor(data.oxygen))
		player:SetAttribute("MaxOxygen", math.floor(stats.oxygenMax))
		player:SetAttribute("Hull", math.floor(data.hull))
		player:SetAttribute("Depth", math.floor(depth))
		player:SetAttribute("ZoneName", zoneName)
		setAttributes(player, state)
	end

	if now - state.lastSave > 60 then
		state.lastSave = now
		saveData(player, state)
	end
end

local function stepEggs(dt, now)
	for _, egg in ipairs(eggList) do
		if egg.active then
			local bob = math.sin(now * 1.5 + egg.phase) * 1.2
			egg.body.Position = egg.home + Vector3.new(0, bob, 0)
			local spin = CFrame.Angles(0, now * 0.6 + egg.phase, 0)
			egg.body.CFrame = CFrame.new(egg.body.Position) * spin
		elseif now >= egg.respawnAt then
			placeEgg(egg)
		end
	end
end

-- nearest diver to a point, in metres
local function nearestDiver(posStuds)
	local best, bestD = nil, math.huge
	for player, state in pairs(players) do
		local char = state.character
		local hrp = char and char:FindFirstChild("HumanoidRootPart")
		if hrp then
			local d = (hrp.Position - posStuds).Magnitude
			if d < bestD then
				bestD, best = d, hrp
			end
		end
	end
	return best, bestD
end

local function stepBrambleChase(big, dt, now)
	local target, gap = nearestDiver(big.guardianBody.Position)
	local home = big.home
	local body = big.guardianBody
	local b = Config.Bramble
	local leash = b.leash * STUD

	if not target then
		big.chase.active = false
	end
	if big.chase.active and target then
		local toTarget = target.Position - body.Position
		local flat = Vector3.new(toTarget.X, 0, toTarget.Z)
		local speed = big.zone.guardianSpeed * b.speedMul * STUD
		if flat.Magnitude > b.catchRadius * STUD * 0.8 then
			local step = flat.Unit * speed * dt
			body.CFrame = CFrame.new(body.Position + step) * CFrame.Angles(0, math.atan(flat.X, flat.Z), 0)
		end
		local playerAway = hypot((target.Position.X - home.X) / STUD, (target.Position.Z - home.Z) / STUD)
		local strayed = hypot((body.Position.X - home.X) / STUD, (body.Position.Z - home.Z) / STUD)
		if playerAway > b.leash or strayed > b.leash or now - big.provokedAt > b.cooldown then
			big.chase.active = false
			big.chase.gaveUpAt = now
			big.provoked = false
			big.guardianModel.Parent = nil
		end
	elseif big.provoked then
		-- walked home: fade her back into the nest area
		local back = big.home + Vector3.new(-11, -3 * STUD, -2)
		local delta = back - body.Position
		if delta.Magnitude < 4 then
			body.CFrame = CFrame.new(back)
			big.provoked = false
			big.guardianModel.Parent = nil
		else
			body.CFrame = CFrame.new(body.Position + delta.Unit * big.zone.guardianSpeed * STUD * dt)
		end
	end
end

local function stepBigEggs(dt, now)
	for _, big in ipairs(bigEggs) do
		if big.chase then
			stepBrambleChase(big, dt, now)
		end
		if big.claimed then
			if now >= big.respawnAt then
				big.claimed = false
				big.provoked = false
				if big.chase then
					big.chase.active = false
					big.guardianBody.CFrame = CFrame.new(big.restPos)
				end
				placeEggBig(big)
			end
		else
			local bob = math.sin(now * 1.2 + big.zone.id) * 1.6
			big.body.CFrame = CFrame.new(big.home + Vector3.new(0, bob, 0)) * CFrame.Angles(0, now * 0.3, 0)
			-- guardian circle (the bramble mother just breathes beside her nest)
			if big.zone.kind ~= "forest" then
				big.angle += (big.zone.guardianSpeed * STUD / big.radius) * dt * 0.55
				local gx = big.home.X + math.cos(big.angle) * big.radius
				local gz = big.home.Z + math.sin(big.angle) * big.radius
				local gy = big.home.Y + 9 + math.sin(now * 1.3 + big.zone.id) * 3
				local look = math.atan(big.home.Z - gz, big.home.X - gx)
				big.guardianBody.CFrame = CFrame.new(gx, gy, gz) * CFrame.Angles(0, -look + math.pi / 2, 0)
			end
		end
	end
end

function placeEggBig(big)
	big.model.Parent = worldFolder.BigEggs
	big.guardianModel.Parent = worldFolder.Guardians
end

-- boot -----------------------------------------------------------------
buildWorld()

Players.PlayerAdded:Connect(onPlayerAdded)
Players.PlayerRemoving:Connect(onPlayerRemoving)

weatherTimer = Config.Weathers[1].duration

RunService.Heartbeat:Connect(function(dt)
	local now = os.clock()
	stepEggs(dt, now)
	stepBigEggs(dt, now)

	weatherTimer -= dt
	if weatherTimer <= 0 then
		rotateWeather()
	end

	for player, state in pairs(players) do
		stepPlayer(player, state, dt, now)
	end
end)

-- periodic auto-save
task.spawn(function()
	while true do
		task.wait(120)
		for player, state in pairs(players) do
			saveData(player, state)
		end
	end
end)
