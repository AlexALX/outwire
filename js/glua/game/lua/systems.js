// js/glua/game/lua/systems.js
// Lua for what the game does beside its world: code, hooks, console, timers, messages between both sides, and util.
// What JavaScript does for it is in system_api.js, as functions of `host`.

export const SYSTEMS = String.raw`
local host = ...
local pairs, ipairs, next, select, tostring, tonumber, unpack = pairs, ipairs, next, select, tostring, tonumber, unpack

CLIENT, SERVER = host.is_client, host.is_server
CLIENT_DLL, GAME_DLL = CLIENT, SERVER
VERSION, VERSIONSTR, BRANCH = 241029, "2024.10.29", "unknown"
-- No part of "jit" that does something: this is not LuaJIT
jit = { arch = "x86", os = "Windows", version = "LuaJIT 2.0.4", version_num = 20004 }

CurTime, RealTime, SysTime, FrameTime = host.cur_time, host.sys_time, host.sys_time, host.frame_time
UnPredictedCurTime = CurTime
function IsFirstTimePredicted() return true end
function GetHostName() return host.server_info("hostname") end
function IsMounted() return false end

--- Texts for the console

function Msg(...)
	for i = 1, select("#", ...) do host.write(tostring((select(i, ...)))) end
end
function MsgN(...) Msg(...) host.write("\n") end
function MsgC(...)
	for i = 1, select("#", ...) do
		local part = select(i, ...)
		if not IsColor(part) then host.write(tostring(part)) end
	end
end
function print(...)
	local parts = {}
	for i = 1, select("#", ...) do parts[i] = tostring((select(i, ...))) end
	host.write(table.concat(parts, "\t") .. "\n")
end
local function join(...)
	local parts = {}
	for i = 1, select("#", ...) do parts[i] = tostring((select(i, ...))) end
	return table.concat(parts)
end
function ErrorNoHalt(...) host.report(join(...)) end
function ErrorNoHaltWithStack(...) host.report(join(...) .. debug.traceback("", 2)) end
function Error(...) error(join(...), 2) end
function ProtectedCall(fn, ...)
	local results = { xpcall(fn, function(err) host.report(tostring(err) .. debug.traceback("", 2)) end, ...) }
	return unpack(results, 1, table.maxn(results))
end

--- Code

function CompileString(code, name, handle_error)
	local fn, err = loadstring(code, "@" .. name)
	if fn then return fn end
	if handle_error == false then return err end
	error(err, 0)
end
function RunString(code, name) CompileString(code, name or "RunString")() end
function CompileFile(path)
	local code = host.read_code(path)
	return code and CompileString(code, path) or nil
end

local folders = {} -- of the files that run now
function include(path)
	local folder = folders[#folders] or ""
	local stub = host.stubs[folder .. path] or host.stubs[path]
	if stub then return stub() end
	local full = host.read_code(folder .. path) and folder .. path or path
	local fn = CompileFile(full) or error("Couldn't include file '" .. path .. "' - File not found", 2)
	folders[#folders + 1] = full:GetPathFromFilename()
	local results = { xpcall(fn, function(err) return isstring(err) and err .. debug.traceback("", 2) or err end) }
	folders[#folders] = nil
	if not results[1] then error(results[2], 0) end
	return unpack(results, 2, table.maxn(results))
end
function AddCSLuaFile() end
function require(name) error("Module '" .. tostring(name) .. "' not found", 2) end

-- Both belong to the editor of the game, which is not here
host.stubs = {
	["starfall/editor/editor.lua"] = function() SF.Editor = {} end,
	["starfall/editor/docs.lua"] = function() SF.Docs = {} end
}

--- hook

hook = {}
GAMEMODE = {}
local hooks, lists = {}, {} -- event -> name -> function; event -> names in the order in which they run, made when it is needed

function hook.GetTable() return hooks end
function hook.Add(event, name, fn)
	if not isstring(event) or name == nil or not isfunction(fn) then error("hook.Add() needs an event, a name and a function", 2) end
	hooks[event] = hooks[event] or {}
	hooks[event][name] = fn
	lists[event] = nil
end
function hook.Remove(event, name)
	if not hooks[event] or name == nil then return end
	hooks[event][name] = nil
	lists[event] = nil
end
function hook.Call(event, gamemode, ...)
	local named = hooks[event]
	if named and next(named) ~= nil then
		local list = lists[event]
		if not list then
			list = table.GetKeys(named)
			lists[event] = list
		end
		for i = 1, #list do
			local name = list[i]
			local fn = named[name] -- nil if an earlier one has removed it
			local a, b, c, d, e, f
			if fn == nil then -- nothing to do
			elseif isstring(name) then a, b, c, d, e, f = fn(...)
			elseif IsValid(name) then a, b, c, d, e, f = fn(name, ...)
			else hook.Remove(event, name) end
			if a ~= nil then return a, b, c, d, e, f end
		end
	end
	local fn = gamemode and gamemode[event]
	if fn then return fn(gamemode, ...) end
end
function hook.Run(event, ...) return hook.Call(event, GAMEMODE, ...) end
host.run_hook = hook.Run

gamemode = { Call = hook.Run }
-- Events of the engine: player_say and others come as hooks when the world has them
gameevent = { Listen = function() end }

--- Console

local ConVar = host.new_kind("ConVar", TYPE_CONVAR)
local convars = {}
local function get_convar(name)
	name = name:lower()
	if not host.has_convar(name) then return nil end
	local convar = convars[name]
	if not convar then
		convar = setmetatable({ name = name }, ConVar)
		convars[name] = convar
	end
	return convar
end
function ConVar:GetName() return self.name end
function ConVar:GetString() return (host.get_convar(self.name)) end
function ConVar:GetFloat() return tonumber(self:GetString()) or 0 end
function ConVar:GetInt() return math.Truncate(self:GetFloat()) end
function ConVar:GetBool() return self:GetFloat() ~= 0 end
function ConVar:GetDefault() return (select(2, host.get_convar(self.name))) end
function ConVar:GetHelpText() return (select(3, host.get_convar(self.name))) end
function ConVar:GetMin() return (select(4, host.get_convar(self.name))) end
function ConVar:GetMax() return (select(5, host.get_convar(self.name))) end
function ConVar:GetFlags() return 0 end
function ConVar:IsFlagSet() return false end
function ConVar:SetString(value) host.set_convar(self.name, tostring(value)) end
ConVar.SetFloat, ConVar.SetInt = ConVar.SetString, ConVar.SetString
function ConVar:SetBool(value) self:SetString(value and 1 or 0) end
function ConVar:Revert() self:SetString(self:GetDefault()) end
function ConVar:__tostring() return "ConVar [" .. self.name .. "]" end

function CreateConVar(name, default, _, help, low, high)
	host.create_convar(name:lower(), tostring(default), help or "", low, high)
	return get_convar(name)
end
function CreateClientConVar(name, default, _, _, help, low, high) return CreateConVar(name, default, 0, help, low, high) end
GetConVar, GetConVar_Internal = get_convar, get_convar
function GetConVarNumber(name) local convar = get_convar(name) return convar and convar:GetFloat() or 0 end
function GetConVarString(name) local convar = get_convar(name) return convar and convar:GetString() or "" end

cvars = {}
local callbacks = {} -- name -> { { id, function } }
function cvars.String(name, default) local convar = get_convar(name) return convar and convar:GetString() or default end
function cvars.Number(name, default) local convar = get_convar(name) return convar and convar:GetFloat() or default end
function cvars.Bool(name, default)
	local convar = get_convar(name)
	if convar then return convar:GetBool() end
	return default
end
function cvars.RemoveChangeCallback(name, id)
	local list = callbacks[name:lower()] or {}
	for i = #list, 1, -1 do
		if list[i][1] == id then table.remove(list, i) end
	end
end
function cvars.AddChangeCallback(name, fn, id)
	if id ~= nil then cvars.RemoveChangeCallback(name, id) end
	name = name:lower()
	callbacks[name] = callbacks[name] or {}
	table.insert(callbacks[name], { id, fn })
end
function cvars.GetConVarCallbacks(name) return callbacks[name:lower()] end
function host.convar_changed(name, old, new)
	for _, callback in ipairs(table.Copy(callbacks[name] or {})) do callback[2](name, old, new) end
end

concommand = {}
local commands = {}
function concommand.Add(name, fn)
	commands[name:lower()] = fn
	host.add_command(name:lower())
end
function concommand.Remove(name)
	commands[name:lower()] = nil
	host.remove_command(name:lower())
end
function concommand.GetTable() return commands end
function concommand.Run(ply, name, args, text)
	local fn = commands[name:lower()]
	if fn then fn(ply, name, args, text or table.concat(args, " ")) end
	return fn ~= nil
end
function host.run_command(name, args) concommand.Run(host.local_player(), name, args) end
function RunConsoleCommand(name, ...) host.run_console(name, { ... }) end
-- What a chip may do with the console of the player is not decided yet, so nothing
function IsConCommandBlocked() return true end

--- Timers, see system_api.js

timer = {
	Create = function(name, delay, count, fn)
		if not isfunction(fn) then error("timer.Create() needs a function", 2) end
		host.create_timer(tostring(name), delay, count, fn)
	end,
	Simple = function(delay, fn)
		if not isfunction(fn) then error("timer.Simple() needs a function", 2) end
		host.create_timer(nil, delay, 1, fn)
	end,
	Exists = host.has_timer, Remove = host.remove_timer, Adjust = host.adjust_timer,
	Start = host.start_timer, Stop = host.stop_timer, Pause = host.pause_timer, UnPause = host.unpause_timer, Toggle = host.toggle_timer,
	TimeLeft = host.timer_left, RepsLeft = host.timer_reps, Check = function() end
}
timer.Destroy = timer.Remove

--- Messages between both sides. Vectors and angles keep all of their digits here, in the game they lose some

net = { Receivers = {} }
util = {}

local network_names, network_ids = {}, {}
function util.AddNetworkString(name)
	if not network_ids[name] then
		network_names[#network_names + 1] = name
		network_ids[name] = #network_names
	end
	return network_ids[name]
end
function util.NetworkStringToID(name) return network_ids[name] or 0 end
function util.NetworkIDToString(id) return network_names[id] end

function net.Receive(name, fn) net.Receivers[name:lower()] = fn end
function host.receive(name, bits, ply)
	local fn = net.Receivers[name:lower()]
	if fn then fn(bits, ply) end
	return fn ~= nil
end

--- Runs something that sends messages of its own, also while another one is being written
function host.send_apart(send)
	host.net_hold()
	ProtectedCall(send)
	host.net_release()
end
function net.Start(name) host.net_start(name) return true end
net.Abort, net.BytesWritten, net.BytesLeft = host.net_abort, host.net_written, host.net_left
local function get_indices(players)
	if not istable(players) then players = { players } end
	if getmetatable(players) == FindMetaTable("CRecipientFilter") then players = players:GetPlayers() end
	local indices = {}
	for _, ply in pairs(players) do
		if IsValid(ply) and ply:IsPlayer() then indices[#indices + 1] = ply:EntIndex() end
	end
	return indices
end
function net.Send(players) host.net_send(get_indices(players)) end
function net.Broadcast() host.net_send(get_indices(player.GetHumans())) end
function net.SendOmit(omitted)
	local is_omitted, indices = {}, {}
	for _, index in ipairs(get_indices(omitted)) do is_omitted[index] = true end
	for _, index in ipairs(get_indices(player.GetHumans())) do
		if not is_omitted[index] then indices[#indices + 1] = index end
	end
	host.net_send(indices)
end
-- Everybody sees everything in our world
net.SendPVS, net.SendPAS = net.Broadcast, net.Broadcast
function net.SendToServer() host.net_send(nil) end

net.WriteUInt, net.ReadUInt = host.write_uint, host.read_uint
net.WriteInt, net.ReadInt = host.write_int, host.read_int
net.WriteFloat, net.ReadFloat = host.write_float, host.read_float
net.WriteDouble, net.ReadDouble = host.write_double, host.read_double
net.WriteString, net.ReadString = host.write_string, host.read_string
net.WriteData, net.ReadData = host.write_data, host.read_data
function net.WriteBit(value) host.write_uint((value == true or value == 1) and 1 or 0, 1) end
function net.ReadBit() return host.read_uint(1) end
function net.WriteBool(value) host.write_uint(value and 1 or 0, 1) end
function net.ReadBool() return host.read_uint(1) == 1 end
function net.WriteUInt64(value)
	value = value:len() < 20 and value or "0"
	host.write_uint64(value)
end
net.ReadUInt64 = host.read_uint64
function net.WriteEntity(ent) host.write_uint(IsValid(ent) and ent:EntIndex() or 0, MAX_EDICT_BITS) end
function net.ReadEntity()
	local index = host.read_uint(MAX_EDICT_BITS)
	return index == 0 and NULL or Entity(index)
end
net.WritePlayer, net.ReadPlayer = net.WriteEntity, net.ReadEntity
local function write_floats(value) for i = 1, 3 do host.write_float(value[i]) end end
net.WriteVector, net.WriteAngle, net.WriteNormal = write_floats, write_floats, write_floats
function net.ReadVector() return Vector(host.read_float(), host.read_float(), host.read_float()) end
function net.ReadAngle() return Angle(host.read_float(), host.read_float(), host.read_float()) end
net.ReadNormal = net.ReadVector
function net.WriteMatrix(matrix) for i = 1, 16 do host.write_float(matrix[i]) end end
function net.ReadMatrix()
	local matrix = Matrix()
	for i = 1, 16 do matrix[i] = host.read_float() end
	return matrix
end
function net.WriteColor(color, has_alpha)
	local r, g, b, a = color:Unpack()
	net.WriteUInt(r, 8) net.WriteUInt(g, 8) net.WriteUInt(b, 8)
	if has_alpha ~= false then net.WriteUInt(a, 8) end
end
function net.ReadColor(has_alpha)
	return Color(net.ReadUInt(8), net.ReadUInt(8), net.ReadUInt(8), has_alpha ~= false and net.ReadUInt(8) or 255)
end
function net.WriteTable(t)
	for key, value in pairs(t) do
		net.WriteType(key)
		net.WriteType(value)
	end
	net.WriteType(nil)
end
function net.ReadTable()
	local t = {}
	while true do
		local key = net.ReadType()
		if key == nil then return t end
		t[key] = net.ReadType()
	end
end
net.WriteVars = {
	[TYPE_NIL] = function() end, [TYPE_STRING] = net.WriteString, [TYPE_NUMBER] = net.WriteDouble, [TYPE_TABLE] = net.WriteTable,
	[TYPE_BOOL] = net.WriteBool, [TYPE_ENTITY] = net.WriteEntity, [TYPE_VECTOR] = net.WriteVector, [TYPE_ANGLE] = net.WriteAngle,
	[TYPE_MATRIX] = net.WriteMatrix, [TYPE_COLOR] = net.WriteColor
}
net.ReadVars = {
	[TYPE_NIL] = function() end, [TYPE_STRING] = net.ReadString, [TYPE_NUMBER] = net.ReadDouble, [TYPE_TABLE] = net.ReadTable,
	[TYPE_BOOL] = net.ReadBool, [TYPE_ENTITY] = net.ReadEntity, [TYPE_VECTOR] = net.ReadVector, [TYPE_ANGLE] = net.ReadAngle,
	[TYPE_MATRIX] = net.ReadMatrix, [TYPE_COLOR] = net.ReadColor
}
function net.WriteType(value)
	local id = IsColor(value) and TYPE_COLOR or TypeID(value)
	local write = net.WriteVars[id] or error("net.WriteType: Couldn't write " .. type(value) .. " (type " .. id .. ")", 2)
	net.WriteUInt(id, 8)
	write(value)
end
function net.ReadType(id)
	id = id or net.ReadUInt(8)
	local read = net.ReadVars[id] or error("net.ReadType: Couldn't read type " .. tostring(id), 2)
	return read()
end

--- util

util.CRC, util.MD5, util.SHA1, util.SHA256 = host.crc32, host.md5, host.sha1, host.sha256
util.Compress, util.Decompress = host.compress, host.decompress
function util.Base64Encode(data, is_inline)
	local text = host.encode_base64(data)
	return is_inline and text or (text:gsub(("."):rep(76), "%0\n"))
end
util.Base64Decode = host.decode_base64
util.SteamIDFrom64, util.SteamIDTo64 = host.steam_id_from_64, host.steam_id_to_64
function util.IsBinaryModuleInstalled() return false end
util.IsValidModel = host.is_model
util.IsValidProp = util.IsValidModel
function util.IsValidRagdoll() return false end
function util.PrecacheModel() end
util.PrecacheSound = util.PrecacheModel
function util.IsInWorld(pos) return host.is_in_world(pos[1], pos[2], pos[3]) end
-- There are no decals, no effects, no water and no sun in our world
function util.Decal() end
util.Effect, util.DecalEx, util.RemoveDecalsAt, util.BlastDamage = util.Decal, util.Decal, util.Decal, util.Decal
--- What an effect gets, which nobody sees here
local Effect, effect_values = host.new_kind("CEffectData", TYPE_EFFECTDATA), setmetatable({}, { __mode = "k" })
function EffectData()
	local data = setmetatable({}, Effect)
	effect_values[data] = {}
	return data
end
local EFFECT_VALUES = {
	Angles = function() return Angle() end, Attachment = 0, Color = 0, DamageType = 0, EntIndex = 0, Entity = function() return NULL end, Flags = 0,
	HitBox = 0, Magnitude = 0, MaterialIndex = 0, Normal = function() return Vector() end, Origin = function() return Vector() end, Radius = 0,
	Scale = 1, Start = function() return Vector() end, SurfaceProp = 0
}
for name, default in pairs(EFFECT_VALUES) do
	Effect["Get" .. name] = function(self)
		local value = effect_values[self][name]
		if value == nil then return isfunction(default) and default() or default end
		return value
	end
	Effect["Set" .. name] = function(self, value) effect_values[self][name] = value end
end

if SERVER then
	--- Nothing is drawn with them on the server, scripts only ask whether they are fine
	local IMaterial = host.new_kind("IMaterial", TYPE_MATERIAL)
	local materials = {}
	function Material(path)
		local key = path:lower()
		materials[key] = materials[key] or setmetatable({ name = key }, IMaterial)
		return materials[key]
	end
	function IMaterial:GetName() return self.name end
	function IMaterial:GetShader() return "VertexLitGeneric" end
	function IMaterial:IsError() return false end
	function IMaterial:__tostring() return "Material [" .. self.name .. "]" end
end
function util.PointContents() return CONTENTS_EMPTY end
function util.IsSkyboxVisibleFromPoint() return false end
function util.DistanceToLine(from, to, point)
	local line = to - from
	local length = line:Length()
	local along = length > 0 and math.Clamp((point - from):Dot(line) / length, 0, length) or 0
	local nearest = length > 0 and from + line * (along / length) or Vector(from)
	return point:Distance(nearest), nearest, along
end
function util.IntersectRayWithPlane(start, direction, origin, normal)
	local speed = direction:Dot(normal)
	if speed == 0 then return start:IsEqualTol(origin, 0) and Vector(start) or nil end
	local along = (origin - start):Dot(normal) / speed
	if along >= 0 then return start + direction * along end
end
function util.IntersectRayWithOBB(start, delta, origin, angles, mins, maxs)
	local x, y, z, nx, ny, nz, fraction = host.ray_box(start, delta, origin, angles, mins, maxs)
	if x then return Vector(x, y, z), Vector(nx, ny, nz), fraction end
end
function util.IsBoxIntersectingSphere(mins, maxs, center, radius)
	local distance = 0
	for i = 1, 3 do distance = distance + (center[i] - math.Clamp(center[i], mins[i], maxs[i])) ^ 2 end
	return distance <= radius * radius
end
function util.AimVector(angles, fov, x, y, width, height)
	local distance = width / (2 * math.tan(math.rad(fov) / 2)) * (4 / 3) / (width / height)
	return (angles:Forward() * distance + angles:Right() * (x - width / 2) + angles:Up() * (height / 2 - y)):GetNormalized()
end
-- Not the same numbers as in the game, but always the same ones for the same name
function util.SharedRandom(name, low, high, seed)
	return low + (high - low) * (tonumber(util.CRC(name .. ":" .. (seed or 0) .. ":" .. host.tick_count())) / 2 ^ 32)
end

--- JSON. Vectors, angles and keys that are numbers are texts in it

local JSON_LETTERS = { ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t", ["\b"] = "\\b", ["\f"] = "\\f" }
local function quote(text)
	return '"' .. text:gsub('[%c"\\]', function(letter) return JSON_LETTERS[letter] or ("\\u%04x"):format(letter:byte()) end) .. '"'
end
local function to_json(value, pretty, indent)
	local id = TypeID(value)
	if id == TYPE_NUMBER then
		if value ~= value or value == math.huge or value == -math.huge then return "null" end
		return value == math.floor(value) and math.abs(value) < 1e15 and ("%d"):format(value) or ("%.14g"):format(value)
	elseif id == TYPE_BOOL then return tostring(value)
	elseif id == TYPE_STRING then return quote(value)
	elseif id == TYPE_VECTOR then return ('"[%.14g %.14g %.14g]"'):format(value:Unpack())
	elseif id == TYPE_ANGLE then return ('"{%.14g %.14g %.14g}"'):format(value:Unpack())
	elseif id ~= TYPE_TABLE then return "null" end

	local parts, is_list = {}, next(value) ~= nil and table.IsSequential(value)
	local inner = indent .. "\t"
	if is_list then
		for i, item in ipairs(value) do parts[i] = to_json(item, pretty, inner) end
	else
		for key, item in pairs(value) do
			if isstring(key) or isnumber(key) then
				if isnumber(key) then key = ("%.14g"):format(key) end
				parts[#parts + 1] = quote(key) .. (pretty and ": " or ":") .. to_json(item, pretty, inner)
			end
		end
	end
	if #parts == 0 then return "[]" end
	local open, close = is_list and "[" or "{", is_list and "]" or "}"
	if not pretty then return open .. table.concat(parts, ",") .. close end
	return open .. "\n" .. inner .. table.concat(parts, ",\n" .. inner) .. "\n" .. indent .. close
end
function util.TableToJSON(t, pretty)
	if not istable(t) then error("bad argument #1 to 'TableToJSON' (table expected, got " .. type(t) .. ")", 2) end
	return to_json(t, pretty, "")
end

local NUMBERS = "([%-%d%.e+]+) ([%-%d%.e+]+) ([%-%d%.e+]+)"
local function convert_json(value)
	if isstring(value) then
		local x, y, z = value:match("^%[" .. NUMBERS .. "%]$")
		if x then return Vector(x, y, z) end
		x, y, z = value:match("^{" .. NUMBERS .. "}$")
		return x and Angle(x, y, z) or value
	elseif not istable(value) then return value end
	local result = {}
	for key, item in pairs(value) do result[tonumber(key) or key] = convert_json(item) end
	return result
end
function util.JSONToTable(text, _, ignore_conversions)
	local value = host.parse_json(text)
	if not istable(value) then return nil end
	return ignore_conversions and value or convert_json(value)
end

--- HTTP

function HTTP(request)
	local function failed(reason) if request.failed then request.failed(reason) end end
	local function success(code, body, headers) if request.success then request.success(code, body, headers) end end
	host.http_request(request.url, (request.method or "GET"):upper(), request.headers or {}, request.parameters or {}, request.body, request.type,
		request.timeout or 60, success, failed)
	return true
end
http = {}
function http.Fetch(url, success, failed, headers)
	HTTP { url = url, headers = headers, failed = failed, success = function(code, body, answer) if success then success(body, #body, answer, code) end end }
end
function http.Post(url, parameters, success, failed, headers)
	HTTP {
		url = url, method = "POST", parameters = parameters, headers = headers, failed = failed,
		success = function(code, body, answer) if success then success(body, #body, answer, code) end end
	}
end

--- The server

game = {
	SinglePlayer = function() return host.server_info("singleplayer") == 1 end,
	IsDedicated = function() return host.server_info("dedicated") == 1 end,
	MaxPlayers = function() return host.server_info("maxPlayers") end,
	GetMap = function() return host.server_info("map") end,
	GetMapVersion = function() return 1 end,
	GetIPAddress = function() return host.server_info("hostip") end,
	GetTimeScale = function() return 1 end, GetWindSpeed = function() return Vector() end,
	GetWorld = function() return Entity(0) end,
	-- No ammunition
	GetAmmoID = function() return -1 end, GetAmmoName = function() end, GetAmmoData = function() end, GetAmmoMax = function() return 0 end
}
engine = {
	TickCount = host.tick_count, TickInterval = host.tick_interval, AbsoluteFrameTime = host.frame_time,
	ServerFrameTime = function() return host.frame_time(), 0 end,
	ActiveGamemode = function() return host.server_info("gamemode"):lower() end,
	IsRecordingDemo = function() return false end
}
physenv = {
	GetLastSimulationTime = function() return 0 end,
	GetGravity = function() return Vector(0, 0, -GetConVarNumber("sv_gravity")) end,
	GetAirDensity = function() return GetConVarNumber("sv_air_density") end,
	GetPerformanceSettings = function()
		return {
			MaxFrictionMass = GetConVarNumber("sv_max_friction_mass"), MinFrictionMass = GetConVarNumber("sv_min_friction_mass"),
			MaxVelocity = GetConVarNumber("sv_speed_limit"), MaxAngularVelocity = GetConVarNumber("sv_ang_speed_limit")
		}
	end
}
system = {
	IsWindows = function() return true end, IsLinux = function() return false end, IsOSX = function() return false end,
	HasFocus = function() return true end
}
os = { time = host.os_time, clock = host.sys_time, date = host.os_date, difftime = function(a, b) return a - b end }

list = {}
local stored = {}
function list.GetForEdit(name) stored[name] = stored[name] or {} return stored[name] end
function list.Get(name) return table.Copy(list.GetForEdit(name)) end
function list.Set(name, key, value) list.GetForEdit(name)[key] = value end
function list.HasEntry(name, key) return stored[name] ~= nil and stored[name][key] ~= nil end
function list.Add(name, value) return table.insert(list.GetForEdit(name), value) end
for _, name in ipairs(host.seat_types) do list.Set("Vehicles", name, { Name = name, Class = "prop_vehicle_prisoner_pod" }) end
language = { GetPhrase = function(text) return text end, Add = function() end }
properties = { Add = function() end }
cleanup = { Add = function() end, Register = function() end }
undo = { Create = function() end, AddEntity = function() end, SetPlayer = function() end, Finish = function() end }

--- Sounds

local Sound = host.new_kind("CSoundPatch", TYPE_SOUND)
function CreateSound(ent, path)
	return setmetatable({ id = host.create_sound(ent:EntIndex(), path) }, Sound)
end
function Sound:Play() host.play_sound(self.id, 1, 100) end
function Sound:PlayEx(volume, pitch) host.play_sound(self.id, volume, pitch) end
function Sound:Stop() host.stop_sound(self.id, 0) end
function Sound:FadeOut(seconds) host.stop_sound(self.id, seconds) end
function Sound:ChangeVolume(volume, seconds) host.set_sound(self.id, "volume", volume, seconds) end
function Sound:ChangePitch(pitch, seconds) host.set_sound(self.id, "pitch", pitch, seconds) end
function Sound:SetSoundLevel(level) host.set_sound(self.id, "level", level) end
function Sound:SetDSP(dsp) host.set_sound(self.id, "dsp", dsp) end
function Sound:GetVolume() return host.get_sound(self.id, "volume") end
function Sound:GetPitch() return host.get_sound(self.id, "pitch") end
function Sound:GetSoundLevel() return host.get_sound(self.id, "level") end
function Sound:GetDSP() return host.get_sound(self.id, "dsp") end
function Sound:IsPlaying() return host.get_sound(self.id, "playing") end
sound = { GetProperties = function() end, Add = function() end }
-- Nobody knows how long a sound is before it is loaded
function SoundDuration() return 0 end

local Filter = host.new_kind("CRecipientFilter", TYPE_RECIPIENTFILTER)
function RecipientFilter() return setmetatable({ players = {} }, Filter) end
function Filter:AddPlayer(ply) self.players[ply] = true end
function Filter:RemovePlayer(ply) self.players[ply] = nil end
function Filter:AddAllPlayers() for _, ply in ipairs(player.GetAll()) do self.players[ply] = true end end
function Filter:RemoveAllPlayers() self.players = {} end
function Filter:GetPlayers() return table.GetKeys(self.players) end
function Filter:GetCount() return table.Count(self.players) end
`;
