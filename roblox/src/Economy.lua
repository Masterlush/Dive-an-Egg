--!nocheck
-- ===========================================================================
-- Economy — server-side coin math, hatching, upgrades, codes, rebirth
-- ===========================================================================
local Config = require(script.Parent.Config)
local SharedUtil = require(script.Parent.SharedUtil)

local Economy = {}

function Economy.NewData()
	return {
		coins = 0,
		totalCoins = 0,
		fish = {},          -- { sid, name, rarity, income }
		pendingEggs = {},   -- { rarity, zone }
		upgrades = { tank = 0, fins = 0, glow = 0, bag = 0, suit = 0 },
		bigEggs = {},
		codesUsed = {},
		rebirths = 0,
		staminaLevel = 0,
		staminaXp = 0,
		poolTier = 1,       -- Current Pool upgrade tier (1..10)
		carried = {},       -- eggs currently carried by the diver
		oxygen = 45,
		hull = 100,
	}
end

function Economy.Stats(data)
	local u = data.upgrades
	local stamina = data.staminaLevel or 0
	return {
		oxygenMax = Config.Upgrades.tank.value(u.tank) + stamina * Config.Stamina.oxygenPerLevel,
		speed = Config.Upgrades.fins.value(u.fins) * (1 + stamina * Config.Stamina.speedPerLevel),
		lightRadius = Config.Upgrades.glow.value(u.glow),
		bagSize = Config.Upgrades.bag.value(u.bag),
		suit = Config.Upgrades.suit.value(u.suit),
		stamina = stamina,
	}
end

-- returns levelUps
function Economy.GrantStaminaXp(data, amount)
	local levelUps = 0
	if (data.staminaLevel or 0) >= Config.Stamina.maxLevel then
		return 0
	end
	data.staminaXp = (data.staminaXp or 0) + amount
	while (data.staminaLevel or 0) < Config.Stamina.maxLevel and data.staminaXp >= Config.StaminaCost(data.staminaLevel or 0) do
		data.staminaXp -= Config.StaminaCost(data.staminaLevel or 0)
		data.staminaLevel = (data.staminaLevel or 0) + 1
		levelUps += 1
	end
	return levelUps
end

-- Current Pool tiers: each purchase raises the stamina XP rate of the pool.
-- returns ok, message
function Economy.BuyPoolTier(data, index)
	local current = data.poolTier or 1
	local tier = Config.PoolTiers[index]
	if not tier then
		return false, "Unknown pool tier."
	end
	if index ~= current + 1 then
		if index <= current then
			return false, "You already own that pool."
		end
		return false, "Buy the pools in order."
	end
	if data.coins < tier.cost then
		return false, string.format("Need %d more coins for the %s.", math.ceil(tier.cost - data.coins), tier.name)
	end
	data.coins -= tier.cost
	data.poolTier = index
	return true, string.format("%s unlocked! Pool training is now %.1fx.", tier.name, tier.rate)
end

function Economy.PoolRate(data)
	return Config.PoolTier(data.poolTier or 1).rate
end

function Economy.IncomePerSec(data, weatherMul)
	local base = 0
	for _, f in ipairs(data.fish) do
		base += f.income or 0
	end
	return base * (1 + data.rebirths * Config.RebirthBonus) * (weatherMul or 1)
end

-- hatch one egg spec -> fish result (does NOT mutate data.fish; caller adds)
function Economy.RollHatch(spec, weather)
	local zoneId = spec.zone or 0
	local fishDef = SharedUtil.FishForZone(zoneId)
	local rarity = Config.RarityById(spec.rarity)
	if spec.big and rarity.id ~= "legendary" then
		rarity = Config.RarityById("epic")
	end

	local mutation, mul = nil, 1
	if weather and weather.id == "golden" then
		mutation, mul = "Golden", 1.6
	elseif weather and weather.id == "storm" then
		mutation, mul = "Storm", 2.2
	elseif math.random() < 0.06 then
		mutation, mul = "Glowing", 1.35
	end

	local zoneMul = 1 + zoneId * 0.32
	local income = math.floor(rarity.income * zoneMul * mul * 10 + 0.5) / 10
	local name = (mutation and (mutation .. " ") or "") .. fishDef.name

	return {
		sid = fishDef.id,
		name = name,
		rarity = rarity.id,
		rarityName = rarity.name,
		rarityColor = rarity.color,
		income = income,
		coins = rarity.hatchCoins,
		mutation = mutation,
		fish = fishDef,
	}
end

function Economy.AddFish(data, result)
	table.insert(data.fish, {
		sid = result.sid,
		name = result.name,
		rarity = result.rarity,
		income = result.income,
	})
	data.coins += result.coins
	data.totalCoins += result.coins
end

-- returns ok, message
function Economy.BuyUpgrade(data, key)
	local def = Config.Upgrades[key]
	if not def then
		return false, "Unknown upgrade."
	end
	local lvl = data.upgrades[key] or 0
	if lvl >= def.max then
		return false, def.name .. " is already maxed."
	end
	local cost = Config.UpgradeCost(key, lvl)
	if data.coins < cost then
		return false, "Not enough coins."
	end
	data.coins -= cost
	data.upgrades[key] = lvl + 1
	return true, string.format("%s upgraded to Lv %d!", def.name, lvl + 1)
end

function Economy.RedeemCode(data, rawCode)
	local code = string.upper((rawCode or ""):gsub("%s", ""))
	if code == "" then
		return false, "Enter a code first."
	end
	local def = Config.Codes[code]
	if not def then
		return false, string.format("'%s' isn't a valid code.", code)
	end
	for _, used in ipairs(data.codesUsed) do
		if used == code then
			return false, "You already used that code."
		end
	end
	table.insert(data.codesUsed, code)
	if def.coins then
		data.coins += def.coins
		data.totalCoins += def.coins
		return true, string.format("Code redeemed: +%d coins!", def.coins)
	end
	if def.egg then
		table.insert(data.pendingEggs, { rarity = def.egg, zone = 1 })
		return true, "Code redeemed: free " .. def.egg .. " egg!"
	end
	return true, "Code redeemed!"
end

function Economy.CanRebirth(data)
	return data.totalCoins >= Config.RebirthReq(data.rebirths)
end

function Economy.DoRebirth(data)
	if not Economy.CanRebirth(data) then
		return false
	end
	local nextRebirth = data.rebirths + 1
	local codesUsed = data.codesUsed
	data.coins = 0
	data.totalCoins = 0
	data.fish = {}
	data.pendingEggs = {}
	data.upgrades = { tank = 0, fins = 0, glow = 0, bag = 0, suit = 0 }
	data.poolTier = 1
	data.bigEggs = {}
	data.carried = {}
	data.hull = 100
	data.oxygen = 45
	data.rebirths = nextRebirth
	data.codesUsed = codesUsed
	-- stamina is trained, not bought: it survives rebirth
	return true
end

return Economy
