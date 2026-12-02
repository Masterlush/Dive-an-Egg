--!nocheck
-- ===========================================================================
-- Minimal Roblox API mock, used ONLY to execute the Egg Dive server/client
-- world-building code in an offline Lua runtime (see smoke_test.py).
-- It is not a physics engine: parts are plain tables and events are no-ops.
-- ===========================================================================

local M = {}

-- ---------------------------------------------------------------- math types
local Vector3 = {}
Vector3.__index = Vector3
function Vector3.new(x, y, z)
	x = x or 0; y = y or 0; z = z or 0
	assert(type(x) == "number", "Vector3.new x must be a number, got " .. type(x))
	assert(type(y) == "number", "Vector3.new y must be a number, got " .. type(y))
	assert(type(z) == "number", "Vector3.new z must be a number, got " .. type(z))
	return setmetatable({ X = x, Y = y, Z = z }, Vector3)
end
Vector3.__add = function(a, b) return Vector3.new(a.X + b.X, a.Y + b.Y, a.Z + b.Z) end
Vector3.__sub = function(a, b) return Vector3.new(a.X - b.X, a.Y - b.Y, a.Z - b.Z) end
Vector3.__mul = function(a, b)
	if type(a) == "number" then return Vector3.new(a * b.X, a * b.Y, a * b.Z) end
	if type(b) == "number" then return Vector3.new(a.X * b, a.Y * b, a.Z * b) end
	return Vector3.new(a.X * b.X, a.Y * b.Y, a.Z * b.Z)
end
Vector3.__div = function(a, b) return Vector3.new(a.X / b, a.Y / b, a.Z / b) end
Vector3.__unm = function(a) return Vector3.new(-a.X, -a.Y, -a.Z) end
Vector3.__tostring = function(v) return string.format("(%0.1f, %0.1f, %0.1f)", v.X, v.Y, v.Z) end
Vector3.__eq = function(a, b) return a.X == b.X and a.Y == b.Y and a.Z == b.Z end
Vector3.__index = function(v, k)
	if k == "Magnitude" then return math.sqrt(v.X * v.X + v.Y * v.Y + v.Z * v.Z) end
	if k == "Unit" then
		local m = math.sqrt(v.X * v.X + v.Y * v.Y + v.Z * v.Z)
		if m == 0 then return Vector3.new(0, 0, 0) end
		return Vector3.new(v.X / m, v.Y / m, v.Z / m)
	end
	if k == "Zero" then return Vector3.new(0, 0, 0) end
	return Vector3[k] or setmetatable({}, { __index = function() return 0 end, __call = function() return 0 end })
end

local CFrame = {}
CFrame.__index = CFrame
function CFrame.new(x, y, z)
	if type(x) == "table" and x.X then return setmetatable({ Position = x }, CFrame) end
	return setmetatable({ Position = Vector3.new(x or 0, y or 0, z or 0) }, CFrame)
end
CFrame.__mul = function(a, b)
	if b and b.Position then return CFrame.new(b.Position + a.Position) end
	return a
end
function CFrame.Angles() return CFrame.new(0, 0, 0) end
function CFrame.fromEulerAnglesXYZ() return CFrame.new(0, 0, 0) end
function CFrame.lookAt() return CFrame.new(0, 0, 0) end
CFrame.__index = function(c, k)
	if k == "Position" then return rawget(c, "Position") end
	if k == "p" then return rawget(c, "Position") end
	return CFrame[k] or function() return CFrame.new(0, 0, 0) end
end

local Color3 = {}
Color3.__index = Color3
local function newColor(r, g, b)
	assert(type(r) == "number", "Color3 r must be number")
	return setmetatable({ R = r, G = g, B = b }, Color3)
end
Color3.new = function(r, g, b) return newColor(r or 0, g or 0, b or 0) end
function Color3.fromRGB(r, g, b)
	assert(type(r) == "number" and type(g) == "number" and type(b) == "number", "Color3.fromRGB needs 3 numbers")
	return newColor(r / 255, g / 255, b / 255)
end
function Color3.fromHSV(h, s, v)
	assert(type(h) == "number" and type(s) == "number" and type(v) == "number", "Color3.fromHSV needs 3 numbers")
	return newColor(h, s, v)
end
Color3.__index = function(c, k)
	if k == "R" or k == "G" or k == "B" then return rawget(c, k) end
	if k == "Lerp" then
		return function(self, other, t)
			assert(type(t) == "number", "Color3:Lerp t must be a number")
			return newColor(self.R + (other.R - self.R) * t, self.G + (other.G - self.G) * t, self.B + (other.B - self.B) * t)
		end
	end
	if k == "Color" then return c end
	return Color3[k] or function() return c end
end

local UDim2 = {}
function UDim2.new(xs, xo, ys, yo) return setmetatable({ X = { Scale = xs, Offset = xo }, Y = { Scale = ys, Offset = yo } }, {}) end
function UDim2.fromScale(x, y) return UDim2.new(x, 0, y, 0) end
function UDim2.fromOffset(x, y) return UDim2.new(0, x, 0, y) end

local UDim = {}
function UDim.new(s, o) return { Scale = s, Offset = o } end

local Vector2 = {}
function Vector2.new(x, y) return { X = x, Y = y } end

local Enum = setmetatable({}, {
	__index = function(t, enumName)
		local e = setmetatable({}, { __index = function(_, item) return { Name = item, Value = 0, EnumType = enumName } end })
		rawset(t, enumName, e)
		return e
	end,
})

-- ---------------------------------------------------------------- instances
local instanceCount = 0
local allInstances = {}

local function signal()
	local s = {}
	rawset(s, "_fns", {})
	rawset(s, "Connect", function(self, fn)
		table.insert(rawget(self, "_fns"), fn)
		return { Disconnect = function() end }
	end)
	rawset(s, "Wait", function() end)
	rawset(s, "Fire", function(self, ...)
		for _, fn in ipairs(rawget(self, "_fns")) do fn(...) end
	end)
	rawset(s, "FireClient", function() end)
	rawset(s, "FireAllClients", function() end)
	rawset(s, "InvokeServer", function() return true, "ok" end)
	setmetatable(s, { __call = function() return signal() end })
	return s
end

local Inst = {}
Inst.__index = function(inst, key)
	local raw = rawget(inst, key)
	if raw ~= nil then return raw end
	local mt = rawget(inst, "_meta")
	if mt and mt[key] ~= nil then return mt[key] end
	-- property defaults
	if key == "Position" or key == "Size" or key == "Velocity" then return Vector3.new(0, 0, 0) end
	if key == "CFrame" then return CFrame.new(0, 0, 0) end
	if key == "Color" then return Color3.fromRGB(255, 255, 255) end
	if key == "AssemblyLinearVelocity" then return Vector3.new(0, 0, 0) end
	if key == "Parent" then return rawget(inst, "_parent") end
	-- genuinely optional properties read as nil (a real Roblox instance has them
	-- unset until the engine fills them in)
	local NIL_PROPS = { Character = true, PrimaryPart = true, HumanoidRootPart = true, Head = true, Torso = true }
	if NIL_PROPS[key] then return nil end
	-- children can be reached by name (script.Parent.Config and friends)
	for _, c in ipairs(rawget(inst, "_children") or {}) do
		if c.Name == key then return c end
	end
	-- everything else: an auto-created child signal/instance-ish stub
	local v = signal()
	rawset(inst, key, v)
	return v
end
Inst.__newindex = function(inst, key, value)
	-- keep CFrame and Position in sync, the way the engine does
	if key == "CFrame" then
		rawset(inst, "CFrame", value)
		if value and value.Position then rawset(inst, "Position", value.Position) end
		return
	end
	if key == "Position" then
		rawset(inst, "Position", value)
		rawset(inst, "CFrame", CFrame.new(value))
		return
	end
	if key == "Parent" then
		rawset(inst, "_parent", value)
		if value then
			local kids = rawget(value, "_children")
			if kids then
				local found = false
				for _, c in ipairs(kids) do
					if c == inst then found = true break end
				end
				if not found then table.insert(kids, inst) end
			end
		end
		return
	end
	rawset(inst, key, value)
end

local Instance = {}
function Instance.new(class, parent)
	instanceCount = instanceCount + 1
	local inst = setmetatable({
		ClassName = class,
		Name = class,
		_children = {},
		_attributes = {},
		_props = {},
	}, { __index = function(t, k) return Inst.__index(t, k) end, __newindex = Inst.__newindex })
	inst.Changed = signal()
	inst.ChildAdded = signal()

	-- methods
	rawset(inst, "FindFirstChild", function(self, name) for _, c in ipairs(rawget(self, "_children") or {}) do if c.Name == name then return c end end return nil end)
	rawset(inst, "WaitForChild", function(self, name) return rawget(self, "FindFirstChild")(self, name) end)
	rawset(inst, "FindFirstChildOfClass", function(self, class) for _, c in ipairs(rawget(self, "_children") or {}) do if c.ClassName == class then return c end end return nil end)
	rawset(inst, "GetChildren", function(self) return rawget(self, "_children") end)
	rawset(inst, "GetDescendants", function(self) return rawget(self, "_children") end)
	rawset(inst, "IsA", function(self, class) return self.ClassName == class end)
	rawset(inst, "Destroy", function(self) end)
	rawset(inst, "SetAttribute", function(self, k, v) rawget(self, "_attributes")[k] = v end)
	rawset(inst, "GetAttribute", function(self, k) return rawget(self, "_attributes")[k] end)
	rawset(inst, "PivotTo", function(self, cf) rawset(self, "_pivot", cf) end)
	rawset(inst, "GetPivot", function(self) return CFrame.new(0, 0, 0) end)
	rawset(inst, "ChangeState", function() end)
	rawset(inst, "GetState", function() return Enum.HumanoidStateType.Running end)
	rawset(inst, "Clone", function(self) return self end)

	if parent then
		rawset(inst, "_parent", parent)
		table.insert(rawget(parent, "_children") or {}, inst)
	end
	table.insert(allInstances, inst)
	return inst
end

-- ---------------------------------------------------------------- services
local services = {}
local function service(name, extra)
	local s = Instance.new(name)
	s.Name = name
	for k, v in pairs(extra or {}) do s[k] = v end
	services[name] = s
	return s
end

local Players = service("Players")
Players.GetPlayers = function() return rawget(Players, "_players") or {} end
Players._players = {}

local RunService = service("RunService")
RunService.Heartbeat = signal()
RunService.RenderStepped = signal()
RunService.Stepped = signal()

local ReplicatedStorage = service("ReplicatedStorage")
local ServerScriptService = service("ServerScriptService")
local ProximityPromptService = service("ProximityPromptService")
ProximityPromptService.PromptTriggered = signal()
local Lighting = service("Lighting")
local TweenService = service("TweenService")
TweenService.Create = function() return { Completed = signal(), Play = function() end } end
local UserInputService = service("UserInputService")
UserInputService.TouchEnabled = false
UserInputService.InputBegan = signal()
UserInputService.InputEnded = signal()
local GuiService = service("GuiService")
local DataStoreService = service("DataStoreService")
DataStoreService.GetDataStore = function()
	return {
		GetAsync = function() return nil end,
		SetAsync = function() return true end,
	}
end
local StarterGui = service("StarterGui")

local workspace = Instance.new("Workspace")
workspace.Name = "Workspace"
workspace.CurrentCamera = Instance.new("Camera")

local gameObj = Instance.new("DataModel")
gameObj.Name = "Game"
rawset(gameObj, "GetService", function(self, name)
	return services[name] or service(name)
end)
rawset(gameObj, "FindService", function(self, name) return services[name] end)
gameObj.Workspace = workspace
gameObj.Players = Players
gameObj.Lighting = Lighting
gameObj.ReplicatedStorage = ReplicatedStorage

for name, s in pairs({ Players = Players, Lighting = Lighting, ReplicatedStorage = ReplicatedStorage }) do
	rawset(gameObj, name, s)
end

-- ---------------------------------------------------------------- globals
M.setup = function(env)
	local taskLib = {
		spawn = function(fn, ...) local ok, err = pcall(fn, ...); if not ok then error(err, 0) end return {} end,
		delay = function(_, fn) return {} end,
		wait = function() if coroutine.isyieldable() then coroutine.yield(0) end return 0 end,
		defer = function(fn) return {} end,
		cancel = function() end,
	}
	taskLib.spawn = function(fn, ...)
		-- run once, immediately, like a coroutine that finishes at its first yield
		local co = coroutine.create(fn)
		local ok, err = coroutine.resume(co, ...)
		if not ok then error(err, 0) end
		return co
	end

	env.game = gameObj
	env.workspace = workspace
	env.Workspace = workspace
	env.Instance = Instance
	env.Vector3 = Vector3
	env.Vector2 = Vector2
	env.CFrame = CFrame
	env.Color3 = Color3
	env.UDim2 = UDim2
	env.UDim = UDim
	env.Enum = Enum
	env.task = taskLib
	env.wait = function() end
	env.spawn = function(fn) taskLib.spawn(fn) end
	env.tick = function() return os.clock() end
	env.time = function() return os.clock() end
	env.warn = function(...) print("WARN:", ...) end
	env.TweenService = TweenService
	env.RunService = RunService
	env.Players = Players
	env.Lighting = Lighting
	env.ReplicatedStorage = ReplicatedStorage
	env.ProximityPromptService = ProximityPromptService
	env.StarterGui = StarterGui
	env.DataStoreService = DataStoreService
	env.GuiService = GuiService
	env.UserInputService = UserInputService
	env.__mock = M
	return env
end

M.makeCFrame = function(x, y, z) return CFrame.new(x, y, z) end
M.signal = signal
M.Instance = Instance
M.services = services
M.gameObj = gameObj
M.workspace = workspace
M.stats = function() return instanceCount end

return M
