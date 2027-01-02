// js/glua/game/lua/wire.js
// Lua for Wiremod on the server: ENT.Inputs, ENT.Outputs and cells of all entities, and what scripts need of WireLib. Ports and wires are those of
// the world, wire_api.js gives them to Lua: nothing has to be told when one of them changes.

export const WIRE = String.raw`
local host = ...
if not SERVER then return end
local ipairs, pairs, rawget, setmetatable = ipairs, pairs, rawget, setmetatable
local id, to_entity, get_fields = host.id, host.to_entity, host.get_fields
local Vector, Angle = Vector, Angle

--- Values

local unpack_value
local UNPACK = {
	v = function(value) return Vector(value[2], value[3], value[4]) end,
	a = function(value) return Angle(value[2], value[3], value[4]) end,
	xv2 = function(value) return { value[2], value[3] } end,
	xv4 = function(value) return { value[2], value[3], value[4], value[5] } end,
	e = function(value) return to_entity(value[2]) end,
	r = function(value)
		local list = {}
		for _, item in ipairs(value[2]) do list[item[1]] = unpack_value(item[2]) end
		return list
	end,
	t = function(value)
		local result = { istable = true, size = 0, n = {}, ntypes = {}, s = {}, stypes = {} }
		for part, name in ipairs({ "n", "s" }) do
			for _, item in ipairs(value[part + 1]) do
				result[name][item[1]], result[name .. "types"][item[1]] = unpack_value(item[3]), item[2]
				result.size = result.size + 1
			end
		end
		-- Newer versions of Wiremod have a class for tables of E2
		return WireLib.E2Table and setmetatable(result, WireLib.E2Table) or result
	end
}
local function unpack_numbers(value) return { select(2, unpack(value)) } end
for _, kind in ipairs({ "c", "q", "m", "xm2", "xm4" }) do UNPACK[kind] = unpack_numbers end
function unpack_value(value)
	if not istable(value) then return value end
	return UNPACK[value[1]](value)
end
local EMPTY = {
	NORMAL = function() return 0 end, STRING = function() return "" end, VECTOR = function() return Vector() end, VECTOR2 = function() return { 0, 0 } end,
	ANGLE = function() return Angle() end, ENTITY = function() return NULL end, WIRELINK = function() return NULL end, ARRAY = function() return {} end,
	TABLE = function() return UNPACK.t({ "t", {}, {} }) end
}

local pack_value
local function guess_type(value)
	if isnumber(value) then return "n" elseif isstring(value) then return "s" elseif isvector(value) then return "v" elseif isangle(value) then return "a"
	elseif isentity(value) then return "e" elseif istable(value) then return #value == 2 and isnumber(value[1]) and "xv2" or value.stypes and "t" or "r" end
end
local function pack_entity(ent) return isentity(ent) and ent:IsValid() and ent:EntIndex() or nil end
local PACK = {
	e = pack_entity, xwl = pack_entity,
	r = function(list, parents)
		local items = {}
		for i, item in pairs(list) do
			if isnumber(i) and i >= 0 and i % 1 == 0 then
				local kind = guess_type(item)
				items[i] = { kind or "n", pack_value(kind or "n", item, parents) }
			end
		end
		return items
	end,
	t = function(value, parents)
		local items = {}
		for _, name in ipairs({ "n", "s" }) do
			for key, kind in pairs(value[name .. "types"]) do items[#items + 1] = { key, kind, (pack_value(kind, value[name][key], parents)) } end
		end
		return items
	end
}
-- One that is inside of itself is empty there
function pack_value(kind, value, parents)
	local pack = PACK[kind]
	if not pack or not istable(value) or kind == "e" or kind == "xwl" then
		if pack then return pack(value) end
		return value
	end
	parents = parents or {}
	if parents[value] then return {} end
	parents[value] = true
	local packed = pack(value, parents)
	parents[value] = nil
	return packed
end
local KINDS = { ENTITY = "e", WIRELINK = "xwl", ARRAY = "r", TABLE = "t" }

--- Ports: a list stays the same table as long as the entity has these ports, their values and wires are always read anew

-- With the ports of Wiremod itself (use_ports() below) an array or a table on a wire is the same one for all chips, as in the game, and not a copy for each
local lists_by_stamp -- number in JavaScript -> list
local function read_list(port, kind)
	local index = id(port.Entity)
	local stamp = host.port_stamp(index, kind, port.Name)
	if not stamp then return nil end
	local list = lists_by_stamp[stamp]
	if not list then
		list = unpack_value(host.read_port(index, kind, port.Name))
		lists_by_stamp[stamp] = list
	end
	return list
end
local function read_port(port, kind)
	local value
	if lists_by_stamp and (port.Type == "ARRAY" or port.Type == "TABLE") then value = read_list(port, kind) end
	if value == nil then value = unpack_value(host.read_port(id(port.Entity), kind, port.Name)) end
	if value ~= nil then return value end
	if EMPTY[port.Type] then return EMPTY[port.Type]() end
	local data_type = WireLib.DT and WireLib.DT[port.Type]
	return data_type and data_type.Zero() or nil
end
local INPUT, OUTPUT = {}, {}
function INPUT:__index(key)
	if key == "Value" then return read_port(self, "inputs") end
	if key == "Src" then return to_entity((host.port_source(id(rawget(self, "Entity")), rawget(self, "Name")))) end
	if key == "SrcId" then return (select(2, host.port_source(id(rawget(self, "Entity")), rawget(self, "Name")))) end
end
function OUTPUT:__index(key)
	if key == "Value" then return read_port(self, "outputs") end
	if key ~= "Connected" then return nil end
	local connected = {}
	for i, target in ipairs(host.port_targets(id(rawget(self, "Entity")), rawget(self, "Name"))) do
		connected[i] = { Entity = to_entity(target[1]), Name = target[2] }
	end
	return connected
end

local lists = { inputs = {}, outputs = {} } -- number of an entity -> name -> port
local function get_ports(index, kind, meta)
	local list = host.list_ports(index, kind)
	if not list then return nil end
	if list ~= true then
		local ports, ent = {}, to_entity(index)
		for i, item in ipairs(list) do ports[item[1]] = setmetatable({ Entity = ent, Name = item[1], Type = item[2], Num = i }, meta) end
		lists[kind][index] = ports
	end
	return lists[kind][index]
end
hook.Add("EntityRemoved", "WireLib.Ports", function(ent)
	local index = ent:EntIndex()
	lists.inputs[index], lists.outputs[index] = nil, nil
end)

--- Fields that an entity has without a code of its own for them

local function read_cell(ent, address) return host.read_cell(id(ent), address) end
local function write_cell(ent, address, value) return host.write_cell(id(ent), address, value) end
host.live_fields.Inputs = function(index) return get_ports(index, "inputs", INPUT) end
host.live_fields.Outputs = function(index) return get_ports(index, "outputs", OUTPUT) end
host.live_fields.ReadCell = function(index) return host.has_cells(index, "readCell") and read_cell or nil end
host.live_fields.WriteCell = function(index) return host.has_cells(index, "writeCell") and write_cell or nil end
host.live_fields.IsWire = function(index) return host.is_wired_entity(index) or nil end
host.live_fields.extended = function(index) return host.has_wirelink(index) or nil end

-- The name of a component is the one that the whole world knows
local E = FindMetaTable("Entity")
local get_text, set_text = E.GetNW2String, E.SetNW2String
function E:GetNW2String(key, default)
	if key ~= "WireName" then return get_text(self, key, default) end
	local name = host.get_field(id(self), "wireName")
	if name ~= nil then return name end
	return default
end
function E:SetNW2String(key, value)
	if key ~= "WireName" then return set_text(self, key, value) end
	host.set_field(id(self), "wireName", value)
end

--- What the world wants of entities with code in Lua

function host.trigger_input(index, name)
	local ent = to_entity(index)
	local fields = get_fields(ent)
	local trigger = fields and rawget(fields, "TriggerInput")
	if trigger and fields.Inputs[name] then trigger(ent, name, fields.Inputs[name].Value) end
end
local function call_cell(index, method, ...)
	local ent = to_entity(index)
	local fields = get_fields(ent)
	local fn = fields and rawget(fields, method)
	if fn then return fn(ent, ...) end
end
function host.call_read_cell(index, address) return call_cell(index, "ReadCell", address) end
function host.call_write_cell(index, address, value) return call_cell(index, "WriteCell", address, value) end

--- WireLib

WireLib = {}
-- Names can have a hint and a type: "User (Who uses it) [ENTITY]"
local function adjust(ent, kind, names, types)
	local plain, kinds = {}, {}
	for i, text in ipairs(names) do
		local rest, name_type = text:match("^(.+) %[(.+)%]$")
		rest = rest or text
		plain[i], kinds[i] = rest:match("^(.+) %(.*%)$") or rest, name_type or types and types[i] or "NORMAL"
	end
	host.adjust_ports(id(ent), kind, plain, kinds)
end
function WireLib.AdjustSpecialInputs(ent, names, types)
	adjust(ent, "inputs", names, types)
	return get_ports(id(ent), "inputs", INPUT)
end
function WireLib.AdjustSpecialOutputs(ent, names, types)
	adjust(ent, "outputs", names, types)
	return get_ports(id(ent), "outputs", OUTPUT)
end
WireLib.CreateSpecialInputs, WireLib.CreateSpecialOutputs = WireLib.AdjustSpecialInputs, WireLib.AdjustSpecialOutputs
function WireLib.AdjustInputs(ent, names) return WireLib.AdjustSpecialInputs(ent, names) end
function WireLib.AdjustOutputs(ent, names) return WireLib.AdjustSpecialOutputs(ent, names) end
WireLib.CreateInputs, WireLib.CreateOutputs = WireLib.AdjustInputs, WireLib.AdjustOutputs

function WireLib.TriggerInput(ent, name, value)
	local port = ent.Inputs and ent.Inputs[name]
	if port then host.trigger_input_of(id(ent), name, pack_value(KINDS[port.Type], value)) end
end
function WireLib.TriggerOutput(ent, name, value)
	local port = ent.Outputs and ent.Outputs[name]
	if port then host.trigger_output(id(ent), name, pack_value(KINDS[port.Type], value)) end
end
Wire_TriggerOutput = WireLib.TriggerOutput

local links = {} -- of a player: the input that the next output is for
function WireLib.Link_Start(key, ent, _, name) links[key] = { ent, name } end
function WireLib.Link_End(key, ent, _, name)
	local link = links[key]
	links[key] = nil
	if link and link[1]:IsValid() then host.create_wire(id(link[1]), link[2], id(ent), name) end
end
function WireLib.Link_Clear(ent, name) host.delete_wire(id(ent), name) end
function WireLib.CreateWirelinkOutput(_, ent) host.create_special_output(id(ent), "wirelink") end
function WireLib.CreateEntityOutput(_, ent) host.create_special_output(id(ent), "entity") end

local uuid = ("xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx"):gsub("x", function() return ("%x"):format(math.random(0, 15)) end)
function WireLib.GetServerUUID() return uuid end
function WireLib.BuildDupeInfo() return {} end -- blueprints have the wires
function WireLib.ApplyDupeInfo() end

--- Wiremod itself has more of WireLib than what is above, but its ports and wires would be others than those of the world. So its files are loaded first,
--- and then this puts the functions from above into it again. What the world does by itself does nothing

local own = {}
for name, fn in pairs(WireLib) do own[name] = fn end
own.GetServerUUID = nil
for name in ("Remove Restored RetypeInputs RetypeOutputs DisconnectOutput RefreshSpecialOutputs Link_Node Link_Cancel _SetInputs _SetOutputs _SetLink"):gmatch("%S+") do
	own[name] = function() end
end
-- A value of another type becomes an empty one
local function validate(port, value)
	local data_type = WireLib.DT[port.Type]
	if data_type and not data_type.Validator(value) then return data_type.Zero() end
	return value
end
function own.TriggerInput(ent, name, value)
	local port = IsValid(ent) and ent.Inputs and ent.Inputs[name]
	if port then host.trigger_input_of(id(ent), name, pack_value(KINDS[port.Type], validate(port, value))) end
end
function own.TriggerOutput(ent, name, value)
	local port = IsValid(ent) and ent.Outputs and ent.Outputs[name]
	if not port then return end
	value = validate(port, value)
	local is_list = port.Type == "ARRAY" or port.Type == "TABLE"
	host.trigger_output(id(ent), name, pack_value(KINDS[port.Type], value), is_list and host.keep_list(value) or nil)
end
function host.use_ports()
	lists_by_stamp = setmetatable({}, { __mode = "v" })
	for name, fn in pairs(own) do
		WireLib[name] = fn
		-- Older classes call them by these names
		if _G["Wire_" .. name] then _G["Wire_" .. name] = fn end
	end
	host.fixed_fields.Inputs, host.fixed_fields.Outputs = true, true
end
-- A function that JavaScript gets is never forgotten, so there is only one
local kept
local function keep(stamp) lists_by_stamp[stamp] = kept end
function host.keep_list(value)
	kept = value
	return keep
end
host.pack_value, host.unpack_value = pack_value, unpack_value
`;
