--!nocheck
-- ===========================================================================
-- SharedUtil — model builders + math helpers used by server and client
-- ===========================================================================
local Config = require(script.Parent.Config)
local SharedUtil = {}

-- deterministic-ish random helpers -----------------------------------------
function SharedUtil.Pick(list)
	return list[math.random(1, #list)]
end

function SharedUtil.WeightedRarity()
	local total = 0
	for _, r in ipairs(Config.Rarities) do
		total += r.weight
	end
	local roll = math.random() * total
	for _, r in ipairs(Config.Rarities) do
		roll -= r.weight
		if roll <= 0 then
			return r
		end
	end
	return Config.Rarities[1]
end

function SharedUtil.FishForZone(zoneId)
	local pool = {}
	for _, f in ipairs(Config.Fish) do
		for _, z in ipairs(f.zones) do
			if z == zoneId then
				table.insert(pool, f)
				break
			end
		end
	end
	if #pool == 0 then
		pool = { Config.Fish[1] }
	end
	return SharedUtil.Pick(pool)
end

function SharedUtil.Round(n)
	return math.floor(n + 0.5)
end

function SharedUtil.FormatNumber(n)
	local s = tostring(math.floor(n))
	local out = s:reverse():gsub("(%d%d%d)", "%1,"):reverse()
	if out:sub(1, 1) == "," then
		out = out:sub(2)
	end
	return out
end

-- make an egg model ---------------------------------------------------------
-- part settings tuned so the egg glows underwater without PointLights everywhere
function SharedUtil.MakeEgg(rarity, size)
	size = size or 1
	local model = Instance.new("Model")
	model.Name = "Egg_" .. rarity.id

	local body = Instance.new("Part")
	body.Name = "Body"
	body.Shape = Enum.PartType.Ball
	body.Size = Vector3.new(3.1, 4, 3.1) * size
	body.Color = rarity.color
	body.Material = Enum.Material.Neon
	body.Anchored = true
	body.CanCollide = false
	body.CanQuery = true
	body.CanTouch = false
	body.Transparency = 0.05
	body.TopSurface = Enum.SurfaceType.Smooth
	body.BottomSurface = Enum.SurfaceType.Smooth
	body.Parent = model

	local glow = Instance.new("PointLight")
	glow.Color = rarity.color
	glow.Range = 14 * size
	glow.Brightness = 1.6
	glow.Shadows = false
	glow.Parent = body

	local billboard = Instance.new("BillboardGui")
	billboard.Name = "Tag"
	billboard.Size = UDim2.fromOffset(120, 28)
	billboard.StudsOffset = Vector3.new(0, 3.2 * size, 0)
	billboard.AlwaysOnTop = false
	billboard.MaxDistance = 90
	billboard.Parent = body

	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = UDim2.fromScale(1, 1)
	label.Font = Enum.Font.GothamBold
	label.TextSize = 15
	label.TextColor3 = rarity.color
	label.TextStrokeTransparency = 0.4
	label.Text = rarity.name
	label.Parent = billboard

	return model, body
end

-- make a fish model (kept light: 3 parts + 1 tail) --------------------------
function SharedUtil.MakeFishModel(fishDef, scale)
	scale = scale or 1
	local model = Instance.new("Model")
	model.Name = "Fish_" .. fishDef.id

	local body = Instance.new("Part")
	body.Name = "Body"
	body.Shape = Enum.PartType.Ball
	local shape = { round = Vector3.new(2.1, 1.5, 0.9), flat = Vector3.new(2.0, 1.7, 0.45), long = Vector3.new(3.0, 0.9, 0.6) }
	body.Size = (shape[fishDef.shape] or shape.round) * scale
	body.Color = fishDef.body
	body.Material = Enum.Material.SmoothPlastic
	body.Anchored = true
	body.CanCollide = false
	body.CanQuery = false
	body.Parent = model

	local tail = Instance.new("WedgePart")
	tail.Name = "Tail"
	tail.Size = Vector3.new(0.9, 1.1, 0.15) * scale
	tail.Color = fishDef.fin
	tail.Anchored = true
	tail.CanCollide = false
	tail.CanQuery = false
	tail.CFrame = body.CFrame * CFrame.new(-1.3 * scale, 0, 0) * CFrame.Angles(0, 0, math.rad(90))
	tail.Parent = model

	local fin = Instance.new("Part")
	fin.Name = "Fin"
	fin.Size = Vector3.new(0.5, 0.5, 0.08) * scale
	fin.Color = fishDef.fin
	fin.Material = Enum.Material.SmoothPlastic
	fin.Anchored = true
	fin.CanCollide = false
	fin.CanQuery = false
	fin.CFrame = body.CFrame * CFrame.new(0, 0.9 * scale, 0, 0) * CFrame.Angles(0, 0, 0)
	fin.Parent = model

	return model, body
end

-- guardian sea monster ------------------------------------------------------
function SharedUtil.MakeGuardian(zone)
	local model = Instance.new("Model")
	model.Name = "Guardian_" .. zone.id

	local col = zone.guardianColor
	local body = Instance.new("Part")
	body.Name = "Body"
	body.Shape = Enum.PartType.Ball
	body.Size = Vector3.new(10, 7, 16)
	body.Color = col
	body.Material = Enum.Material.Neon
	body.Transparency = 0.15
	body.Anchored = true
	body.CanCollide = false
	body.CanQuery = false
	body.Parent = model

	local light = Instance.new("PointLight")
	light.Color = col
	light.Range = 40
	light.Brightness = 2
	light.Shadows = false
	light.Parent = body

	local tail = Instance.new("WedgePart")
	tail.Size = Vector3.new(8, 8, 1.5)
	tail.Color = col
	tail.Material = Enum.Material.Neon
	tail.Transparency = 0.3
	tail.Anchored = true
	tail.CanCollide = false
	tail.CanQuery = false
	tail.CFrame = body.CFrame * CFrame.new(-9, 0, 0)
	tail.Parent = model

	for _, side in ipairs({ -1, 1 }) do
		local eye = Instance.new("Part")
		eye.Shape = Enum.PartType.Ball
		eye.Size = Vector3.new(1.4, 1.4, 1.4)
		eye.Color = Color3.fromRGB(255, 243, 192)
		eye.Material = Enum.Material.Neon
		eye.Anchored = true
		eye.CanCollide = false
		eye.CanQuery = false
		eye.CFrame = body.CFrame * CFrame.new(4.2, 1.4, 2.4 * side)
		eye.Parent = model

		local pupil = Instance.new("Part")
		pupil.Shape = Enum.PartType.Ball
		pupil.Size = Vector3.new(0.7, 0.7, 0.7)
		pupil.Color = Color3.fromRGB(24, 12, 12)
		pupil.Material = Enum.Material.SmoothPlastic
		pupil.Anchored = true
		pupil.CanCollide = false
		pupil.CanQuery = false
		pupil.CFrame = body.CFrame * CFrame.new(4.85, 1.4, 2.4 * side)
		pupil.Parent = model
	end

	local billboard = Instance.new("BillboardGui")
	billboard.Name = "NameTag"
	billboard.Size = UDim2.fromOffset(220, 34)
	billboard.StudsOffset = Vector3.new(0, 6, 0)
	billboard.MaxDistance = 140
	billboard.Parent = body

	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = UDim2.fromScale(1, 1)
	label.Font = Enum.Font.GothamBlack
	label.TextSize = 20
	label.TextColor3 = col
	label.TextStrokeTransparency = 0.3
	label.Text = Config.GuardianNames[zone.id + 1] or "Guardian"
	label.Parent = billboard

	return model, body
end

return SharedUtil
