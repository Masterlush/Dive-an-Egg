--!nocheck
-- ===========================================================================
-- EGG DIVE — client
-- Swimming + oxygen HUD + depth zone tinting + shop / aquarium / codes UI
-- + hatch reveals + touch controls. Place in StarterPlayer > StarterPlayerScripts
-- as a LocalScript named "EggDive_Client".
-- ===========================================================================
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")
local Lighting = game:GetService("Lighting")
local TweenService = game:GetService("TweenService")
local GuiService = game:GetService("GuiService")

local player = Players.LocalPlayer
local playerGui = player:WaitForChild("PlayerGui")

local function shared(name)
	local container = ReplicatedStorage:FindFirstChild("EggDiveShared") or ReplicatedStorage
	local mod = container:FindFirstChild(name) or container:WaitForChild(name, 15)
	if not mod then
		error("Egg Dive: missing shared module " .. name)
	end
	return require(mod)
end

local Config = shared("Config")

local remotes = ReplicatedStorage:WaitForChild("EggDiveRemotes")
local BuyUpgradeFn = remotes:WaitForChild("BuyUpgrade")
local SnapshotFn = remotes:WaitForChild("GetSnapshot")
local RedeemCodeFn = remotes:WaitForChild("RedeemCode")
local RebirthFn = remotes:WaitForChild("Rebirth")
local BuyPoolTierFn = remotes:WaitForChild("BuyPoolTier")
local HatchReveal = remotes:WaitForChild("HatchReveal")
local ToastEvent = remotes:WaitForChild("Toast")
local GameEvent = remotes:WaitForChild("GameEvent")

-- ===========================================================================
-- helpers
-- ===========================================================================
local STUD = Config.DistanceUnit
local function round(n) return math.floor(n + 0.5) end
local function fmt(n)
	local s = tostring(math.floor(n))
	local pos = #s % 3
	local out = s:sub(1, pos)
	for i = pos + 1, #s, 3 do
		out = out .. (out == "" and "" or ",") .. s:sub(i, i + 2)
	end
	return out
end

local colors = {
	bg = Color3.fromRGB(6, 26, 42),
	bg2 = Color3.fromRGB(10, 40, 62),
	stroke = Color3.fromRGB(143, 245, 255),
	text = Color3.fromRGB(233, 250, 255),
	dim = Color3.fromRGB(143, 200, 220),
	gold = Color3.fromRGB(255, 215, 106),
	good = Color3.fromRGB(125, 255, 201),
	warn = Color3.fromRGB(255, 130, 100),
	purple = Color3.fromRGB(199, 125, 255),
}

local function newFrame(parent, props)
	local f = Instance.new("Frame")
	f.BackgroundColor3 = colors.bg
	f.BorderSizePixel = 0
	f.Parent = parent
	for k, v in pairs(props or {}) do
		f[k] = v
	end
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 12)
	corner.Parent = f
	return f
end

local function newLabel(parent, props)
	local l = Instance.new("TextLabel")
	l.BackgroundTransparency = 1
	l.Font = Enum.Font.GothamBold
	l.TextColor3 = colors.text
	l.TextSize = 16
	l.Parent = parent
	for k, v in pairs(props or {}) do
		l[k] = v
	end
	return l
end

local function newButton(parent, props)
	local b = Instance.new("TextButton")
	b.BackgroundColor3 = Color3.fromRGB(255, 215, 106)
	b.BorderSizePixel = 0
	b.AutoButtonColor = true
	b.Font = Enum.Font.GothamBlack
	b.TextColor3 = Color3.fromRGB(58, 36, 0)
	b.TextSize = 16
	b.Parent = parent
	for k, v in pairs(props or {}) do
		b[k] = v
	end
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 10)
	corner.Parent = b
	return b
end

-- ===========================================================================
-- GUI skeleton
-- ===========================================================================
local gui = Instance.new("ScreenGui")
gui.Name = "EggDiveHUD"
gui.ResetOnSpawn = false
gui.IgnoreGuiInset = false
gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
gui.Parent = playerGui

-- ---------------------------------------------------------------- HUD top left
local topLeft = newFrame(gui, { Position = UDim2.fromOffset(14, 14), Size = UDim2.fromOffset(250, 78), BackgroundTransparency = 1 })
local coinPill = newFrame(topLeft, { Size = UDim2.fromOffset(230, 44) })
newLabel(coinPill, { Position = UDim2.fromOffset(12, 0), Size = UDim2.fromOffset(22, 44), Text = "●", TextColor3 = colors.gold, TextSize = 22 })
local coinsLabel = newLabel(coinPill, { Position = UDim2.fromOffset(36, 0), Size = UDim2.fromOffset(120, 44), Text = "0", TextXAlignment = Enum.TextXAlignment.Left, TextSize = 22, Font = Enum.Font.GothamBlack })
local rateLabel = newLabel(coinPill, { Position = UDim2.fromOffset(150, 0), Size = UDim2.fromOffset(74, 44), Text = "+0/s", TextColor3 = colors.good, TextSize = 13 })
local weatherLabel = newLabel(topLeft, { Position = UDim2.fromOffset(0, 50), Size = UDim2.fromOffset(230, 24), Text = "Clear Tides", TextXAlignment = Enum.TextXAlignment.Left, TextSize = 13, TextColor3 = colors.dim })

-- ---------------------------------------------------------------- depth / zone
local zoneFrame = newFrame(gui, { Position = UDim2.new(0.5, -150, 0, 14), Size = UDim2.fromOffset(300, 54), BackgroundTransparency = 0.25 })
local zoneNameLabel = newLabel(zoneFrame, { Position = UDim2.fromOffset(0, 4), Size = UDim2.fromOffset(300, 26), Text = "Sunlit Shallows", TextSize = 20, Font = Enum.Font.GothamBlack })
local depthLabel = newLabel(zoneFrame, { Position = UDim2.fromOffset(0, 28), Size = UDim2.fromOffset(300, 22), Text = "0m", TextSize = 14, TextColor3 = colors.dim })

-- ---------------------------------------------------------------- right buttons
local buttonBar = newFrame(gui, { Position = UDim2.new(1, -420, 0, 14), Size = UDim2.fromOffset(406, 44), BackgroundTransparency = 1 })
local function barButton(text, x, width, color)
	return newButton(buttonBar, {
		Position = UDim2.fromOffset(x, 0), Size = UDim2.fromOffset(width, 44),
		Text = text, TextSize = 14, BackgroundColor3 = color or colors.bg2, TextColor3 = colors.text,
	})
end
local poolBtn = barButton("Stamina", 0, 92, Color3.fromRGB(120, 90, 30))
local shopBtn = barButton("Shop", 100, 80)
local tankBtn = barButton("Aquarium", 188, 100)
local codesBtn = barButton("Codes", 296, 80)
local camBtn = barButton("Camera", 384, 0)
camBtn.Visible = false
buttonBar.Size = UDim2.fromOffset(476, 44)
buttonBar.Position = UDim2.new(1, -490, 0, 14)
camBtn.Size = UDim2.fromOffset(0, 44)

-- ---------------------------------------------------------------- vitals
local vitals = newFrame(gui, { Position = UDim2.new(0, 14, 1, -104), Size = UDim2.fromOffset(300, 90), BackgroundTransparency = 1 })
local function bar(y, name, color)
	local label = newLabel(vitals, { Position = UDim2.fromOffset(0, y), Size = UDim2.fromOffset(52, 22), Text = name, TextSize = 13, TextColor3 = colors.dim, TextXAlignment = Enum.TextXAlignment.Left })
	local track = newFrame(vitals, { Position = UDim2.fromOffset(56, y + 2), Size = UDim2.fromOffset(190, 18), BackgroundColor3 = Color3.fromRGB(2, 12, 22), BackgroundTransparency = 0.2 })
	local fill = Instance.new("Frame")
	fill.BackgroundColor3 = color
	fill.BorderSizePixel = 0
	fill.Size = UDim2.fromScale(1, 1)
	fill.Parent = track
	local fc = Instance.new("UICorner")
	fc.CornerRadius = UDim.new(0, 8)
	fc.Parent = fill
	local num = newLabel(vitals, { Position = UDim2.fromOffset(252, y), Size = UDim2.fromOffset(48, 22), Text = "100s", TextSize = 13, TextXAlignment = Enum.TextXAlignment.Right })
	return fill, num
end
local oxygenFill, oxygenNum = bar(0, "OXYGEN", Color3.fromRGB(80, 225, 255))
local hullFill, hullNum = bar(30, "HULL", Color3.fromRGB(120, 255, 160))
local staminaFill, staminaNum = bar(60, "STAMINA", Color3.fromRGB(255, 209, 102))
staminaFill.BackgroundColor3 = Color3.fromRGB(255, 209, 102)

-- ---------------------------------------------------------------- bag
local bagFrame = newFrame(gui, { Position = UDim2.new(0.5, -130, 1, -70), Size = UDim2.fromOffset(260, 54), BackgroundTransparency = 0.3 })
local bagLabel = newLabel(bagFrame, { Position = UDim2.fromOffset(0, 4), Size = UDim2.fromOffset(260, 20), Text = "EGG BAG 0/3", TextSize = 13, TextColor3 = colors.dim })
local bagDots = {}
for i = 1, 8 do
	local dot = newFrame(bagFrame, { Position = UDim2.fromOffset(18 + (i - 1) * 28, 24), Size = UDim2.fromOffset(22, 22), BackgroundColor3 = Color3.fromRGB(0, 10, 18), BackgroundTransparency = 0.35 })
	local c = Instance.new("UICorner"); c.CornerRadius = UDim.new(0, 6); c.Parent = dot
	bagDots[i] = dot
end

-- ---------------------------------------------------------------- prompt / toasts
local promptLabel = newLabel(gui, { Position = UDim2.new(0.5, -260, 1, -150), Size = UDim2.fromOffset(520, 32), Text = "", TextSize = 15, BackgroundColor3 = colors.bg, BackgroundTransparency = 0.15 })
local c1 = Instance.new("UICorner"); c1.CornerRadius = UDim.new(0, 10); c1.Parent = promptLabel

local toastFrame = newFrame(gui, { Position = UDim2.new(0.5, -220, 0, 120), Size = UDim2.fromOffset(440, 200), BackgroundTransparency = 1 })
local function toast(text, kind)
	local l = newLabel(toastFrame, {
		Position = UDim2.fromOffset(0, 0), Size = UDim2.fromOffset(440, 30),
		Text = text, TextSize = 14,
		TextColor3 = kind == "gold" and colors.gold or (kind == "warn" and colors.warn or (kind == "purple" and colors.purple or colors.text)),
	})
	local tween = TweenService:Create(l, TweenInfo.new(0.25), { Position = UDim2.fromOffset(0, -6) })
	tween:Play()
	task.delay(3.2, function()
		local fade = TweenService:Create(l, TweenInfo.new(0.4), { TextTransparency = 1 })
		fade:Play()
		task.delay(0.5, function() l:Destroy() end)
	end)
end

-- crosshair (first person)
-- ---------------------------------------------------------------- site ladder
-- Right-hand column: the five reef sites, greyed out until your stamina covers them.
local ladder = newFrame(gui, { Position = UDim2.new(1, -232, 0, 70), Size = UDim2.fromOffset(218, 190), BackgroundColor3 = colors.bg, BackgroundTransparency = 0.35 })
local lc = Instance.new("UICorner"); lc.CornerRadius = UDim.new(0, 10); lc.Parent = ladder
newLabel(ladder, { Position = UDim2.fromOffset(12, 6), Size = UDim2.fromOffset(194, 18), Text = "REEF SITES", TextSize = 11, TextColor3 = colors.dim, TextXAlignment = Enum.TextXAlignment.Left })
local ladderRows = {}
for i, zone in ipairs(Config.Zones) do
	local row = newFrame(ladder, { Position = UDim2.fromOffset(8, 26 + (i - 1) * 31), Size = UDim2.fromOffset(202, 27), BackgroundColor3 = colors.bg2, BackgroundTransparency = 0.25 })
	local c = Instance.new("UICorner"); c.CornerRadius = UDim.new(0, 6); c.Parent = row
	local name = newLabel(row, { Position = UDim2.fromOffset(10, 0), Size = UDim2.fromOffset(120, 27), Text = zone.short, TextSize = 13, TextColor3 = colors.text, TextXAlignment = Enum.TextXAlignment.Left })
	local req = newLabel(row, { Position = UDim2.fromOffset(130, 0), Size = UDim2.fromOffset(62, 27), Text = zone.staminaReq > 0 and ("S" .. zone.staminaReq) or "OPEN", TextSize = 12, TextColor3 = colors.dim, TextXAlignment = Enum.TextXAlignment.Right })
	ladderRows[i] = { frame = row, name = name, req = req, zone = zone }
end

local function refreshLadder()
	local level = player:GetAttribute("StaminaLevel") or 0
	local here = player:GetAttribute("ZoneName") or ""
	for _, row in ipairs(ladderRows) do
		local locked = level < row.zone.staminaReq
		local current = here == row.zone.name
		row.frame.BackgroundColor3 = current and Color3.fromRGB(30, 78, 96) or colors.bg2
		row.name.TextColor3 = locked and Color3.fromRGB(120, 132, 142) or colors.text
		row.name.Text = (locked and "🔒 " or "") .. row.zone.short
		row.req.TextColor3 = current and colors.gold or colors.dim
	end
end

local crosshair = newFrame(gui, { Position = UDim2.new(0.5, -3, 0.5, -3), Size = UDim2.fromOffset(6, 6), BackgroundColor3 = Color3.new(1, 1, 1), BackgroundTransparency = 0.1, Visible = false })
local cc = Instance.new("UICorner"); cc.CornerRadius = UDim.new(1, 0); cc.Parent = crosshair

-- ===========================================================================
-- panels (shop / aquarium / codes)
-- ===========================================================================
local panels = {}
local currentPanel = nil

local function closePanels()
	for _, p in pairs(panels) do
		p.frame.Visible = false
	end
	currentPanel = nil
	GuiService:RemoveSelectionGroup("EggDive")
end

local function makePanel(title)
	local frame = newFrame(gui, {
		Position = UDim2.new(0.5, -340, 0.5, -280), Size = UDim2.fromOffset(680, 560),
		BackgroundColor3 = colors.bg, BackgroundTransparency = 0.04, Visible = false,
	})
	frame.ZIndex = 10
	newLabel(frame, { Position = UDim2.fromOffset(24, 14), Size = UDim2.fromOffset(400, 34), Text = title, TextSize = 22, Font = Enum.Font.GothamBlack, TextXAlignment = Enum.TextXAlignment.Left })
	local close = newButton(frame, { Position = UDim2.new(1, -58, 0, 14), Size = UDim2.fromOffset(38, 34), Text = "✕", BackgroundColor3 = colors.bg2, TextColor3 = colors.text })
	close.MouseButton1Click:Connect(closePanels)
	local body = Instance.new("ScrollingFrame")
	body.Position = UDim2.fromOffset(20, 60)
	body.Size = UDim2.fromOffset(640, 480)
	body.BackgroundTransparency = 1
	body.BorderSizePixel = 0
	body.ScrollBarThickness = 6
	body.CanvasSize = UDim2.new()
	body.AutomaticCanvasSize = Enum.AutomaticSize.Y
	body.Parent = frame
	local list = Instance.new("UIListLayout")
	list.Padding = UDim.new(0, 8)
	list.Parent = body
	panels[title] = { frame = frame, body = body }
	return frame, body
end

local function openPanel(title)
	closePanels()
	local p = panels[title]
	if p then
		p.frame.Visible = true
		currentPanel = title
	end
end

-- ---------------------------------------------------------------- shop panel
local shopFrame, shopBody = makePanel("DIVE SHOP")
local shopRows = {}
local function refreshShop(snap)
	local info = {}
	if snap then
		info = snap
	else
		local ok, result = pcall(function() return SnapshotFn:InvokeServer() end)
		info = ok and result or {}
	end
	local coins = info.coins or 0
	for key, def in pairs(Config.Upgrades) do
		local row = shopRows[key]
		if not row then
			row = newFrame(shopBody, { Size = UDim2.fromOffset(628, 74), BackgroundColor3 = colors.bg2, BackgroundTransparency = 0.25 })
			row.name = newLabel(row, { Position = UDim2.fromOffset(16, 8), Size = UDim2.fromOffset(300, 22), TextSize = 17, TextXAlignment = Enum.TextXAlignment.Left, Text = "" })
			row.desc = newLabel(row, { Position = UDim2.fromOffset(16, 32), Size = UDim2.fromOffset(380, 20), TextSize = 13, TextColor3 = colors.dim, TextXAlignment = Enum.TextXAlignment.Left, Text = "" })
			row.buy = newButton(row, { Position = UDim2.new(1, -140, 0, 16), Size = UDim2.fromOffset(124, 42), Text = "Buy" })
			shopRows[key] = row
			row.buy.MouseButton1Click:Connect(function()
				local ok, msg = BuyUpgradeFn:InvokeServer(key)
				if not ok and msg then
					toast(msg, "warn")
				end
				refreshShop()
			end)
		end
		local lvl = (info.upgrades and info.upgrades[key]) or 0
		local maxed = lvl >= def.max
		local cost = Config.UpgradeCost(key, lvl)
		row.name.Text = string.format("%s  Lv %d/%d", def.name, lvl, def.max)
		row.desc.Text = maxed and "Fully upgraded" or def.desc(lvl + 1)
		if maxed then
			row.buy.Text = "MAX"
			row.buy.BackgroundColor3 = Color3.fromRGB(60, 80, 90)
		else
			row.buy.Text = "● " .. fmt(cost)
			row.buy.BackgroundColor3 = coins >= cost and colors.gold or Color3.fromRGB(90, 80, 50)
		end
	end
end

-- rebirth row inside shop
local rebirthRow = newFrame(shopBody, { Size = UDim2.fromOffset(628, 96), BackgroundColor3 = Color3.fromRGB(42, 20, 64), BackgroundTransparency = 0.2 })
local rebirthLabel = newLabel(rebirthRow, { Position = UDim2.fromOffset(16, 10), Size = UDim2.fromOffset(400, 44), TextSize = 14, TextColor3 = colors.purple, TextWrapped = true, TextXAlignment = Enum.TextXAlignment.Left, Text = "" })
local rebirthBtn = newButton(rebirthRow, { Position = UDim2.new(1, -150, 0, 26), Size = UDim2.fromOffset(134, 44), Text = "Rebirth", BackgroundColor3 = colors.purple, TextColor3 = Color3.new(1, 1, 1) })
rebirthBtn.MouseButton1Click:Connect(function()
	local ok, msg = RebirthFn:InvokeServer()
	if not ok and msg then
		toast(msg, "warn")
	end
	refreshShop()
end)

-- ---------------------------------------------------------------- aquarium panel
local tankFrame, tankBody = makePanel("AQUARIUM")
tankFrame.Size = UDim2.fromOffset(680, 560)
local function refreshTank()
	local ok, snap = pcall(function() return SnapshotFn:InvokeServer() end)
	if not ok or not snap then
		return
	end
	for _, c in ipairs(tankBody:GetChildren()) do
		if c:IsA("Frame") then
			c:Destroy()
		end
	end
	newLabel(tankBody, { Position = UDim2.fromOffset(0, 0), Size = UDim2.fromOffset(620, 28), TextSize = 15, TextColor3 = colors.dim, TextXAlignment = Enum.TextXAlignment.Left, Text = string.format("%d fish  ·  +%.1f coins/sec", #snap.fish, snap.income) })
	local y = 36
	for _, f in ipairs(snap.fish) do
		local rarity = Config.RarityById(f.rarity)
		local row = newFrame(tankBody, { Position = UDim2.fromOffset(0, y), Size = UDim2.fromOffset(620, 46), BackgroundColor3 = colors.bg2, BackgroundTransparency = 0.3 })
		local stripe = Instance.new("Frame")
		stripe.BackgroundColor3 = rarity.color
		stripe.BorderSizePixel = 0
		stripe.Size = UDim2.new(0, 5, 1, 0)
		stripe.Parent = row
		newLabel(row, { Position = UDim2.fromOffset(16, 0), Size = UDim2.fromOffset(320, 46), Text = f.name, TextSize = 16, TextXAlignment = Enum.TextXAlignment.Left })
		newLabel(row, { Position = UDim2.fromOffset(340, 0), Size = UDim2.fromOffset(140, 46), Text = rarity.name, TextColor3 = rarity.color, TextSize = 13 })
		newLabel(row, { Position = UDim2.new(1, -150, 0, 0), Size = UDim2.fromOffset(130, 46), Text = string.format("+%.1f/s", f.income), TextColor3 = colors.good, TextSize = 15, TextXAlignment = Enum.TextXAlignment.Right })
		y += 54
		if y > 440 then
			break
		end
	end
	if #snap.fish == 0 then
		newLabel(tankBody, { Position = UDim2.fromOffset(0, 60), Size = UDim2.fromOffset(620, 60), Text = "Your aquarium is empty.\nDive, grab glowing eggs and deliver them at the boat!", TextSize = 15, TextColor3 = colors.dim, TextWrapped = true })
	end
end

-- ---------------------------------------------------------------- codes panel
local codesFrame, codesBody = makePanel("CODES")
local codeBox = Instance.new("TextBox")
codeBox.Position = UDim2.fromOffset(0, 0)
codeBox.Size = UDim2.fromOffset(420, 46)
codeBox.BackgroundColor3 = Color3.fromRGB(2, 16, 28)
codeBox.BackgroundTransparency = 0.15
codeBox.TextColor3 = colors.text
codeBox.PlaceholderText = "TYPE CODE..."
codeBox.PlaceholderColor3 = colors.dim
codeBox.Font = Enum.Font.GothamBold
codeBox.TextSize = 17
codeBox.ClearTextOnFocus = false
codeBox.Parent = codesBody
local cbox = Instance.new("UICorner"); cbox.CornerRadius = UDim.new(0, 10); cbox.Parent = codeBox
local redeemBtn = newButton(codesBody, { Position = UDim2.fromOffset(430, 0), Size = UDim2.fromOffset(140, 46), Text = "Redeem" })
redeemBtn.MouseButton1Click:Connect(function()
	local ok, msg = RedeemCodeFn:InvokeServer(codeBox.Text)
	toast(msg or "", ok and "gold" or "warn")
	codeBox.Text = ""
end)
local codeList = newFrame(codesBody, { Position = UDim2.fromOffset(0, 60), Size = UDim2.fromOffset(578, 240), BackgroundTransparency = 1 })
local codeIndex = 0
local function addCodeRow()
	codeIndex += 1
	local code = ({ "DIVEIN", "GLOWUP", "EGGHUNT" })[codeIndex]
	if not code then
		return
	end
	local def = Config.Codes[code]
	local row = newFrame(codeList, { Position = UDim2.fromOffset(0, (codeIndex - 1) * 54), Size = UDim2.fromOffset(578, 46), BackgroundColor3 = colors.bg2, BackgroundTransparency = 0.3 })
	newLabel(row, { Position = UDim2.fromOffset(16, 0), Size = UDim2.fromOffset(160, 46), Text = code, TextColor3 = colors.stroke, TextSize = 17, TextXAlignment = Enum.TextXAlignment.Left })
	newLabel(row, { Position = UDim2.fromOffset(180, 0), Size = UDim2.fromOffset(380, 46), Text = def.coins and (def.coins .. " coins") or ("1 " .. def.egg .. " egg"), TextColor3 = colors.dim, TextSize = 14, TextXAlignment = Enum.TextXAlignment.Left })
end
for _ = 1, #Config.Codes do
	addCodeRow()
end
newLabel(codesBody, { Position = UDim2.fromOffset(0, 310), Size = UDim2.fromOffset(578, 60), Text = "Codes are case-insensitive and can be used once per save.", TextColor3 = colors.dim, TextSize = 13, TextWrapped = true, TextXAlignment = Enum.TextXAlignment.Left })

-- ---------------------------------------------------------------- stamina panel
local staminaFrame, staminaBody = makePanel("CURRENT POOL")
local staminaInfo = newLabel(staminaBody, { Position = UDim2.fromOffset(0, 0), Size = UDim2.fromOffset(620, 216), Text = "", TextSize = 15, TextWrapped = true, TextXAlignment = Enum.TextXAlignment.Left, TextYAlignment = Enum.TextYAlignment.Top })

-- pool tier upgrade row (1 -> 10)
local tierRow = newFrame(staminaBody, { Position = UDim2.fromOffset(0, 224), Size = UDim2.fromOffset(620, 84), BackgroundColor3 = colors.bg2, BackgroundTransparency = 0.2 })
local trc = Instance.new("UICorner"); trc.CornerRadius = UDim.new(0, 10); trc.Parent = tierRow
local tierLabel = newLabel(tierRow, { Position = UDim2.fromOffset(14, 8), Size = UDim2.fromOffset(420, 68), Text = "", TextSize = 14, TextWrapped = true, TextXAlignment = Enum.TextXAlignment.Left, TextColor3 = colors.text })
local tierBtn = newButton(tierRow, { Position = UDim2.fromOffset(446, 18), Size = UDim2.fromOffset(160, 48), Text = "Upgrade", BackgroundColor3 = Color3.fromRGB(120, 90, 30) })
local currentTier = 1
local function refreshTier(snap)
	local tier = snap and snap.poolTier or 1
	currentTier = tier
	local def = Config.PoolTiers[tier]
	local nextDef = Config.PoolTiers[tier + 1]
	if nextDef then
		tierLabel.Text = string.format("POOL TIER %d/%d — %s\nx%.1f stamina XP  ·  next: %s for %d coins", tier, #Config.PoolTiers, def.name, def.rate, nextDef.name, nextDef.cost)
		tierBtn.Text = "Buy Tier " .. (tier + 1)
		tierBtn.BackgroundColor3 = Color3.fromRGB(120, 90, 30)
	else
		tierLabel.Text = string.format("POOL TIER %d/%d — %s\nMAXED: x%.1f stamina XP", tier, #Config.PoolTiers, def.name, def.rate)
		tierBtn.Text = "Maxed"
		tierBtn.BackgroundColor3 = Color3.fromRGB(60, 66, 76)
	end
end
tierBtn.MouseButton1Click:Connect(function()
	local bought, msg = pcall(function() return BuyPoolTierFn:InvokeServer(currentTier + 1) end)
	toast(type(msg) == "string" and msg or "Pool purchase failed.", bought and bought ~= false and "gold" or "warn")
	refreshStamina()
end)

local function refreshStamina()
	local ok, snap = pcall(function() return SnapshotFn:InvokeServer() end)
	if not ok or not snap then
		return
	end
	local lvl = snap.staminaLevel or 0
	local maxed = lvl >= Config.Stamina.maxLevel
	staminaInfo.Text = string.format(
		"Stamina  Lv %d/%d\nXP  %s\n\nMax oxygen  +%ds\nSwim speed  +%d%%\n\nHOW TO TRAIN:\nSwim to the glowing CURRENT POOL beside the boat (right of the deck),\ndive in, face the back wall and hold W. Fighting the current fills the bar.\nEvery level gives +%ds oxygen and +%d%% swim speed.",
		lvl, Config.Stamina.maxLevel,
		maxed and "MAXED" or string.format("%d / %d", math.floor(snap.staminaXp or 0), snap.staminaNeed or 15),
		lvl * Config.Stamina.oxygenPerLevel,
		math.floor(lvl * Config.Stamina.speedPerLevel * 100),
		Config.Stamina.oxygenPerLevel,
		math.floor(Config.Stamina.speedPerLevel * 100)
	)
	refreshTier(snap)
end

local trainTag = newLabel(gui, { Position = UDim2.new(0.5, -140, 1, -190), Size = UDim2.fromOffset(280, 34), Text = "💪 TRAINING STAMINA", TextSize = 16, Font = Enum.Font.GothamBlack, BackgroundColor3 = Color3.fromRGB(255, 209, 102), TextColor3 = Color3.fromRGB(58, 36, 0), Visible = false })
local tt = Instance.new("UICorner"); tt.CornerRadius = UDim.new(1, 0); tt.Parent = trainTag

-- bramble chase warning: shown while the grove guardian is awake (server sends
-- the gap in metres through the ChaseDist attribute; -1 = all clear)
local chaseBanner = newLabel(gui, {
	Position = UDim2.new(0.5, -200, 0, 214), Size = UDim2.fromOffset(400, 42),
	Text = "BRAMBLE MOTHER — 0 m", TextSize = 18, Font = Enum.Font.GothamBlack,
	BackgroundColor3 = Color3.fromRGB(104, 22, 10), TextColor3 = Color3.fromRGB(255, 230, 212),
	Visible = false,
})
local cb = Instance.new("UICorner"); cb.CornerRadius = UDim.new(1, 0); cb.Parent = chaseBanner

poolBtn.MouseButton1Click:Connect(function()
	if currentPanel == "CURRENT POOL" then closePanels() else openPanel("CURRENT POOL"); refreshStamina() end
end)

-- panel buttons
shopBtn.MouseButton1Click:Connect(function()
	if currentPanel == "DIVE SHOP" then closePanels() else openPanel("DIVE SHOP"); refreshShop() end
end)
tankBtn.MouseButton1Click:Connect(function()
	if currentPanel == "AQUARIUM" then closePanels() else openPanel("AQUARIUM"); refreshTank() end
end)
codesBtn.MouseButton1Click:Connect(function()
	if currentPanel == "CODES" then closePanels() else openPanel("CODES") end
end)
camBtn.MouseButton1Click:Connect(function()
	toggleCamera()
end)

-- ===========================================================================
-- hatch reveal modal
-- ===========================================================================
local modal = newFrame(gui, { Position = UDim2.new(0.5, -190, 0.5, -220), Size = UDim2.fromOffset(380, 440), BackgroundColor3 = colors.bg, BackgroundTransparency = 0.02, Visible = false })
modal.ZIndex = 20
local modalTitle = newLabel(modal, { Position = UDim2.fromOffset(0, 18), Size = UDim2.fromOffset(380, 34), Text = "Egg Hatched!", TextSize = 22, Font = Enum.Font.GothamBlack })
local modalFish = newLabel(modal, { Position = UDim2.fromOffset(0, 70), Size = UDim2.fromOffset(380, 40), Text = "🐟", TextSize = 44 })
local modalName = newLabel(modal, { Position = UDim2.fromOffset(0, 120), Size = UDim2.fromOffset(380, 28), Text = "", TextSize = 19 })
local modalRarity = newLabel(modal, { Position = UDim2.fromOffset(0, 150), Size = UDim2.fromOffset(380, 22), Text = "", TextSize = 14 })
local modalIncome = newLabel(modal, { Position = UDim2.fromOffset(0, 176), Size = UDim2.fromOffset(380, 24), Text = "", TextSize = 16, TextColor3 = colors.good })
local modalCoins = newLabel(modal, { Position = UDim2.fromOffset(0, 202), Size = UDim2.fromOffset(380, 22), Text = "", TextSize = 14, TextColor3 = colors.gold })
local modalMore = newLabel(modal, { Position = UDim2.fromOffset(0, 226), Size = UDim2.fromOffset(380, 40), Text = "", TextSize = 13, TextColor3 = colors.dim, TextWrapped = true })
local modalBtn = newButton(modal, { Position = UDim2.fromOffset(40, 370), Size = UDim2.fromOffset(300, 46), Text = "NICE!" })

local modalQueue = {}
local modalBusy = false

local function showNextModal()
	if modalBusy or #modalQueue == 0 then
		modal.Visible = false
		return
	end
	modalBusy = true
	local job = table.remove(modalQueue, 1)
	local best = job.results[1]
	for _, r in ipairs(job.results) do
		if r.income > best.income then
			best = r
		end
	end
	modal.Visible = true
	modalTitle.Text = job.big and "★ BIG EGG HATCHED ★" or "Egg Hatched!"
	modalName.Text = best.name
	modalRarity.Text = string.upper(best.rarityName or best.rarity)
	modalRarity.TextColor3 = best.rarityColor or colors.text
	modalIncome.Text = string.format("+%.1f coins/sec", best.income)
	local totalCoins = 0
	for _, r in ipairs(job.results) do
		totalCoins += r.coins or 0
	end
	modalCoins.Text = "Bonus ● " .. fmt(totalCoins)
	modalMore.Text = #job.results > 1 and string.format("+ %d more fish in your aquarium", #job.results - 1) or ""
end

modalBtn.MouseButton1Click:Connect(function()
	modalBusy = false
	if #modalQueue > 0 then
		showNextModal()
	else
		modal.Visible = false
	end
end)

HatchReveal.OnClientEvent:Connect(function(payload)
	table.insert(modalQueue, payload)
	if not modalBusy then
		showNextModal()
	end
end)

ToastEvent.OnClientEvent:Connect(function(payload)
	if payload and payload.text then
		toast(payload.text, payload.kind)
	end
end)

GameEvent.OnClientEvent:Connect(function(payload)
	if payload.kind == "station" then
		local station = payload.station or ""
		toast(station:upper() .. " STATION", "gold")
		openPanel("DIVE SHOP")
		refreshShop()
		return
	end
	if payload.kind == "weather" then
		if payload.id == "golden" then
			toast("GOLDEN TIDE! Fish earn x2!", "gold")
		elseif payload.id == "storm" then
			toast("GLOW STORM! Fish earn x3!", "purple")
		end
	end
end)

-- ===========================================================================
-- swimming + camera controls
-- ===========================================================================
local camera = workspace.CurrentCamera
local thirdPerson = true
local keys = {}

local function character()
	return player.Character
end

function toggleCamera()
	thirdPerson = not thirdPerson
	local hum = character() and character():FindFirstChildOfClass("Humanoid")
	if hum then
		hum.CameraOffset = thirdPerson and Vector3.new(0, 2, 0) or Vector3.new(0, 0.2, 0)
	end
	crosshair.Visible = not thirdPerson
	camBtn.Text = thirdPerson and "Camera" or "1st Person"
end

UserInputService.InputBegan:Connect(function(input, processed)
	if input.KeyCode == Enum.KeyCode.C then
		toggleCamera()
	elseif input.KeyCode == Enum.KeyCode.B then
		if currentPanel == "DIVE SHOP" then closePanels() else openPanel("DIVE SHOP"); refreshShop() end
	elseif input.KeyCode == Enum.KeyCode.N then
		if currentPanel == "AQUARIUM" then closePanels() else openPanel("AQUARIUM"); refreshTank() end
	elseif input.KeyCode == Enum.KeyCode.P then
		if currentPanel == "CURRENT POOL" then closePanels() else openPanel("CURRENT POOL"); refreshStamina() end
	elseif input.KeyCode == Enum.KeyCode.Escape then
		closePanels()
	end
	if not processed then
		keys[input.KeyCode] = true
	end
end)
UserInputService.InputEnded:Connect(function(input)
	keys[input.KeyCode] = false
end)

local function isDown(keyCode)
	return keys[keyCode] == true
end

-- ===========================================================================
-- HUD update
-- ===========================================================================
local lastZone = nil
local zoneBannerTimer = 0

local function updateHUD(dt)
	local char = character()
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	local hrp = char and char:FindFirstChild("HumanoidRootPart")
	if not hum or not hrp then
		return
	end

	local depth = math.max(0, -hrp.Position.Y / STUD)
	local zone = Config.ZoneAtSite(hrp.Position.X / STUD, hrp.Position.Z / STUD, hrp.Position.Y / STUD)
	zoneNameLabel.Text = zone and zone.name or "Open Water"
	depthLabel.Text = string.format("%dm · %s", round(depth), zone and zone.depthLabel or "island waters")

	local o2 = player:GetAttribute("Oxygen") or 0
	local o2max = player:GetAttribute("MaxOxygen") or 45
	local hull = player:GetAttribute("Hull") or 100
	local coins = player:GetAttribute("Coins") or 0
	local income = player:GetAttribute("IncomeRate") or 0

	oxygenFill.Size = UDim2.fromScale(math.clamp(o2 / o2max, 0, 1), 1)
	oxygenFill.BackgroundColor3 = (o2 / o2max) < 0.25 and Color3.fromRGB(255, 140, 60) or Color3.fromRGB(80, 225, 255)
	oxygenNum.Text = o2 .. "s"
	hullFill.Size = UDim2.fromScale(math.clamp(hull / 100, 0, 1), 1)
	hullFill.BackgroundColor3 = hull < 35 and Color3.fromRGB(255, 106, 77) or Color3.fromRGB(120, 255, 160)
	hullNum.Text = hull .. "%"

	local staminaLevel = player:GetAttribute("StaminaLevel") or 0
	local staminaXp = player:GetAttribute("StaminaXp") or 0
	local staminaNeed = player:GetAttribute("StaminaNeed") or 15
	staminaFill.Size = UDim2.fromScale(staminaLevel >= Config.Stamina.maxLevel and 1 or math.clamp(staminaXp / staminaNeed, 0, 1), 1)
	staminaNum.Text = staminaLevel >= Config.Stamina.maxLevel and "MAX" or (math.floor(staminaXp) .. "/" .. staminaNeed)
	trainTag.Visible = player:GetAttribute("Training") == true

	local chaseDist = player:GetAttribute("ChaseDist") or -1
	if chaseDist and chaseDist >= 0 then
		chaseBanner.Visible = true
		chaseBanner.Text = string.format("BRAMBLE MOTHER — %dm", math.max(1, math.floor(chaseDist)))
		chaseBanner.BackgroundColor3 = chaseDist < 12 and Color3.fromRGB(150, 26, 10) or Color3.fromRGB(104, 22, 10)
	else
		chaseBanner.Visible = false
	end

	coinsLabel.Text = fmt(coins)
	rateLabel.Text = string.format("+%.1f/s", income)
	local weatherName = player:GetAttribute("WeatherName") or "Clear Tides"
	local weatherMul = player:GetAttribute("WeatherMul") or 1
	weatherLabel.Text = weatherMul > 1 and string.format("%s  ×%d", string.upper(weatherName), weatherMul) or weatherName
	weatherLabel.TextColor3 = weatherMul > 1 and colors.gold or colors.dim

	-- bag
	local bagSize = player:GetAttribute("BagSize") or 3
	local carried = player:GetAttribute("CarriedCount") or 0
	bagLabel.Text = string.format("EGG BAG %d/%d", carried, bagSize)
	for i, dot in ipairs(bagDots) do
		dot.Visible = i <= bagSize
		dot.BackgroundTransparency = i <= carried and 0 or 0.6
		dot.BackgroundColor3 = i <= carried and colors.gold or Color3.fromRGB(0, 10, 18)
	end

	-- zone banner + soft blue tint that deepens with depth
	local zoneId = zone and zone.id or -1
	if zoneId ~= lastZone then
		if lastZone ~= nil and lastZone ~= -1 and zone then
			toast("REEF SITE " .. (zone.id + 1) .. " — " .. zone.name, "info")
		end
		lastZone = zoneId
	end
	refreshLadder()
	local depthT = math.clamp(depth / 24, 0, 1)
	local targetFog = Color3.fromRGB(30, 120, 140):Lerp(zone and zone.color or Color3.fromRGB(30, 120, 140), depthT)
	Lighting.FogColor = Lighting.FogColor:Lerp(targetFog, math.min(1, dt * 2))
	Lighting.FogEnd = 900 - depthT * 700
	Lighting.FogStart = 120 - depthT * 90
	Lighting.Brightness = 2.2 - depthT * 1.4

	-- prompt
	local padPos = Config.Ocean.DepositPos * STUD
	local nearPad = (Vector3.new(hrp.Position.X, 0, hrp.Position.Z) - Vector3.new(padPos.X, 0, padPos.Z)).Magnitude < Config.Ocean.DepositRadius * STUD and hrp.Position.Y > -6
	if nearPad then
		promptLabel.Text = carried > 0 and string.format("Press E on the HATCH PAD to hatch %d egg(s)", carried) or "Dive for glowing eggs — deliver them back to this pad"
	elseif carried >= bagSize and hrp.Position.Y < -2 then
		promptLabel.Text = "Bag full — swim back to the island hatch pad!"
	else
		promptLabel.Text = ""
	end
	promptLabel.TextTransparency = promptLabel.Text == "" and 1 or 0
	promptLabel.BackgroundTransparency = promptLabel.Text == "" and 1 or 0.15

	-- ------------------------------------------------------------- swim physics
	-- Roblox's HumanoidStateType.Swimming gives camera-relative WASD movement;
	-- we add Space/Q vertical motion by steering the root's velocity, clamped
	-- inside the trench bounds.
	local inWater = hrp.Position.Y < -2.5
	local speed = player:GetAttribute("SwimSpeed") or 7.2
	local studSpeed = speed * STUD
	local wasSwimming = hum:GetState() == Enum.HumanoidStateType.Swimming
	if inWater then
		hum.WalkSpeed = studSpeed
		hum.JumpPower = 0
		if not wasSwimming then
			hum:ChangeState(Enum.HumanoidStateType.Swimming)
		end
		local up = isDown(Enum.KeyCode.Space)
		local down = isDown(Enum.KeyCode.Q) or isDown(Enum.KeyCode.LeftControl)
		if up or down then
			local vel = hrp.AssemblyLinearVelocity
			local vy = up and (studSpeed * 0.85) or (-studSpeed * 0.85)
			local floorY = (Config.Ocean.SeabedY + 3) * STUD
			local ceilY = -1.5
			local nextY = hrp.Position.Y + vy * dt
			if nextY < floorY then vy = 0 end
			if nextY > ceilY then vy = 0 end
			hrp.AssemblyLinearVelocity = Vector3.new(vel.X, vy, vel.Z)
		elseif isDown(Enum.KeyCode.LeftShift) then
			-- sprint: raise the walk limit while shift is held
			hum.WalkSpeed = studSpeed * 1.55
		end
	else
		if wasSwimming then
			hum:ChangeState(Enum.HumanoidStateType.GettingUp)
		end
		hum.WalkSpeed = 20
		hum.JumpPower = 50
	end
end

RunService.RenderStepped:Connect(function(dt)
	updateHUD(dt)
end)

-- ===========================================================================
-- Mobile touch controls (swim pad)
-- ===========================================================================
local touchGui = Instance.new("Frame")
touchGui.Name = "TouchControls"
touchGui.BackgroundTransparency = 1
touchGui.Size = UDim2.fromScale(1, 1)
touchGui.Visible = UserInputService.TouchEnabled
touchGui.Parent = gui

local touchHint = newLabel(touchGui, { Position = UDim2.new(0, 24, 1, -260), Size = UDim2.fromOffset(190, 22), Text = "built-in joystick = swim", TextSize = 12, TextColor3 = colors.dim, TextXAlignment = Enum.TextXAlignment.Left })

local function holdButton(text, pos, onDown, onUp)
	local btn = newButton(touchGui, { Position = pos, Size = UDim2.fromOffset(64, 64), Text = text, BackgroundColor3 = Color3.fromRGB(6, 30, 48), TextColor3 = colors.text, TextSize = 20, BackgroundTransparency = 0.15 })
	btn.InputBegan:Connect(function(input)
		if input.UserInputType == Enum.UserInputType.Touch or input.UserInputType == Enum.UserInputType.MouseButton1 then
			onDown()
		end
	end)
	btn.InputEnded:Connect(function(input)
		if input.UserInputType == Enum.UserInputType.Touch or input.UserInputType == Enum.UserInputType.MouseButton1 then
			onUp()
		end
	end)
	return btn
end

holdButton("▲", UDim2.new(1, -200, 1, -240), function() keys[Enum.KeyCode.Space] = true end, function() keys[Enum.KeyCode.Space] = false end)
holdButton("▼", UDim2.new(1, -200, 1, -150), function() keys[Enum.KeyCode.Q] = true end, function() keys[Enum.KeyCode.Q] = false end)

-- ===========================================================================
-- boot message
-- ===========================================================================
task.delay(1, function()
	toast("Steal glowing eggs from the reefs · hatch fish on the island · train stamina in the pool!", "info")
end)
