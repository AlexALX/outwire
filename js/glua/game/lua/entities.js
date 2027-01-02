// js/glua/game/lua/entities.js
// Lua for entities, physics objects and players, and for the entities whose code is Lua (scripted ones).
//
// An entity is one and the same table as long as it exists, which only has a metatable: its number and its fields (Entity:GetTable()) are kept beside
// it, so that no script finds them. What it has and does is in js/world/, entity_api.js gives it to Lua by its number.
// Methods for what our world does not have tell it: there are values that fit (no bones), or nothing happens if it would only be seen, or an error.

export const ENTITIES = String.raw`
local host = ...
local DISSOLVE_TIME = 2 -- seconds
local pairs, ipairs, setmetatable, tostring = pairs, ipairs, setmetatable, tostring
local Vector, Angle = Vector, Angle

local index_of = setmetatable({}, { __mode = "k" }) -- entity -> its number, only as long as it exists
local fields_of = setmetatable({}, { __mode = "k" }) -- entity -> its own table
local by_index = {} -- number -> entity

-- Fields that are read from the world, as the ports of wire.js: name -> function that gets the number of the entity
host.live_fields = {}
host.fixed_fields = {} -- of those the ones that no script can replace for an entity, a set of names
local index_by_fields = setmetatable({}, { __mode = "k" })
local FIELDS = {
	__index = function(fields, key)
		local read = host.live_fields[key]
		if read then return read(index_by_fields[fields]) end
	end
}
function host.get_fields(ent) return fields_of[ent] end

local function id(ent, level)
	local index = index_of[ent]
	if index == nil then error("Tried to use a NULL entity!", (level or 2) + 1) end
	return index
end

host.id = id

--- The classes. Entity has the methods, the others have more of them

local E = host.new_kind("Entity", TYPE_ENTITY)
local function is_same_null(a, b) return index_of[a] == nil and index_of[b] == nil end
local function entity_kind(name)
	local meta = name == "Entity" and E or host.new_kind(name, TYPE_ENTITY)
	meta.__eq = is_same_null
	function meta:__tostring()
		local index = index_of[self]
		return index and host.entity_name(index) or "[NULL Entity]"
	end
	function meta:__index(key)
		local value = meta[key]
		if value == nil then value = E[key] end
		if value ~= nil then return value end
		local fields = fields_of[self]
		if fields then return fields[key] end
	end
	function meta:__newindex(key, value)
		local fields = fields_of[self]
		if not fields then error("Tried to use a NULL entity!", 2) end
		if host.fixed_fields[key] then return end
		fields[key] = value
	end
	return meta
end
entity_kind("Entity")
local P, W, VH = entity_kind("Player"), entity_kind("Weapon"), entity_kind("Vehicle")
entity_kind("NPC")
entity_kind("NextBot")

NULL = setmetatable({}, E)

local function get_entity(index)
	local ent = by_index[index]
	if ent then return ent end
	local kind = host.entity_kind(index)
	if not kind then return NULL end
	ent = setmetatable({}, FindMetaTable(kind))
	local fields = setmetatable({}, FIELDS)
	index_by_fields[fields] = index
	index_of[ent], fields_of[ent], by_index[index] = index, fields, ent
	return ent
end
--- Entities that only a client knows have negative numbers, which scripts never see
function Entity(index) return isnumber(index) and index < 0 and NULL or get_entity(index) end
local Entity = get_entity

local function to_list(indices)
	local list = {}
	for i, index in ipairs(indices) do list[i] = Entity(index) end
	return list
end
local function to_entity(index) return index and Entity(index) or NULL end
host.to_entity = to_entity

--- Gives a class functions that always return the same
local function constants(meta, values)
	for name, value in pairs(values) do meta[name] = function() return value end end
end
--- ... functions that do nothing, because nobody would see it
local function silent(meta, names)
	for name in names:gmatch("%S+") do meta[name] = function() end end
end
--- ... functions that cannot work
local function unsupported(meta, class, names)
	for name in names:gmatch("%S+") do
		meta[name] = function() error(class .. ":" .. name .. "() is not supported here", 2) end
	end
end

--- Entity: what it is

local constraint_ids = setmetatable({}, { __mode = "k" }) -- see below, scripts take this function for them too
function E:IsValid()
	local index = index_of[self]
	if index then return index ~= 0 end
	return constraint_ids[self] ~= nil and host.has_constraint(constraint_ids[self])
end
function E:IsWorld() return index_of[self] == 0 end
function E:EntIndex() return math.max(index_of[self] or 0, -1) end
function E:GetTable() return fields_of[self] end
function E:IsPlayer() return debug.getmetatable(self) == P end
function E:IsWeapon() return debug.getmetatable(self) == W end
function E:IsVehicle() return debug.getmetatable(self) == VH end
function E:IsNPC() return debug.getmetatable(self) == FindMetaTable("NPC") end
function E:IsNextBot() return debug.getmetatable(self) == FindMetaTable("NextBot") end

local function getter(field, default)
	return function(self)
		local value = host.get_field(id(self), field)
		if value == nil then return default end
		return value
	end
end
local function setter(field) return function(self, value) host.set_field(id(self), field, value) end end
E.GetClass, E.GetModel = getter("className"), getter("model", "")
E.GetCreationID, E.GetCreationTime = getter("creationId"), getter("createdAt")
E.Health, E.SetHealth, E.GetMaxHealth, E.SetMaxHealth = getter("health"), setter("health"), getter("maxHealth"), setter("maxHealth")
E.GetMaterial, E.SetMaterial = getter("material"), function(self, material) host.set_field(id(self), "material", material or "") end
E.GetSkin, E.SetSkin, E.SkinCount = getter("skin"), setter("skin"), getter("skinCount")
E.GetNoDraw, E.SetNoDraw = getter("noDraw"), setter("noDraw")
E.GetCollisionGroup, E.SetCollisionGroup = getter("collisionGroup"), setter("collisionGroup")
E.GetSolid, E.SetSolid = getter("solid"), setter("solid")
E.IsOnFire = getter("onFire")
function E:SetModel(model) host.set_model(id(self), model) end
function E:GetName() return host.get_field(id(self), "name") end
function E:SetNotSolid(is_not_solid) self:SetSolid(is_not_solid and SOLID_NONE or SOLID_VPHYSICS) end
function E:IsSolid() return self:GetSolid() ~= SOLID_NONE end
function E:GetSolidFlags() return self:IsSolid() and 0 or FSOLID_NOT_SOLID end
function E:Ignite(seconds)
	local index = id(self)
	host.set_field(index, "onFire", true)
	timer.Create("extinguish " .. index, seconds or 5, 1, function() if self:IsValid() then self:Extinguish() end end)
end
function E:Extinguish()
	local index = id(self)
	host.set_field(index, "onFire", false)
	timer.Remove("extinguish " .. index)
end
function E:GetMoveType() return host.move_type(id(self)) end
E.SetMoveType = setter("moveType") -- only of what has no physics
function E:SetKeyValue(key, value) host.set_slot(id(self), "keyValues", tostring(key), tostring(value)) end
function E:IsOnGround() return host.is_on_ground(id(self)) end
E.OnGround = E.IsOnGround
function E:IsScripted() return self.ENT ~= nil end
function E:IsEffectActive(effect) return bit.band(host.get_field(id(self), "effects"), effect) ~= 0 end
function E:IsConstraint() return false end
function E:SetCreator(ply) host.set_owner(id(self), index_of[ply]) end
function E:GetCreator() return to_entity(host.get_owner(id(self))) end
function E:GetOwner() id(self) return NULL end
function E:SetOwner() id(self) end
function E:Alive() return host.is_alive(id(self)) end
function E:Remove() host.remove_entity(id(self)) end
function E:Use(activator, caller, use_type, value)
	local index, use = id(self), fields_of[self].Use
	if isentity(activator) and activator:IsPlayer() then host.use_entity(index, index_of[activator]) -- it comes back as entity_used()
	elseif use then use(self, activator, caller or activator, use_type or USE_ON, value or 0) end
end
function host.entity_used(ply_index, index)
	local ply, ent = Entity(ply_index), Entity(index)
	if hook.Run("PlayerUse", ply, ent) == false then return end
	local use = fields_of[ent] and fields_of[ent].Use
	if use then use(ent, ply, ply, USE_ON, 1) end
end
function E:GetColor4Part() return host.get_color(id(self)) end
function E:GetColor() return Color(host.get_color(id(self))) end
function E:SetColor4Part(r, g, b, a) host.set_color(id(self), r, g, b, a) end
function E:SetColor(color) host.set_color(id(self), color.r, color.g, color.b, color.a) end
function E:GetSubMaterial(index) return host.get_slot(id(self), "subMaterials", index or 0) or "" end
function E:SetSubMaterial(index, material)
	if index == nil then host.clear_slots(id(self), "subMaterials") else host.set_slot(id(self), "subMaterials", index, material) end
end
function E:GetBodygroup(index) return host.get_slot(id(self), "bodygroups", index) or 0 end
function E:SetBodygroup(index, value) host.set_slot(id(self), "bodygroups", index, value) end

--- Entity: where it is

local function get_vector(field) return function(self) return Vector(host.get_triple(id(self), field)) end end
local function get_angle(field) return function(self) return Angle(host.get_triple(id(self), field)) end end
local function set_triple(field) return function(self, value) host.set_triple(id(self), field, value[1], value[2], value[3]) end end
E.GetPos, E.SetPos, E.GetAngles, E.SetAngles = get_vector("pos"), set_triple("pos"), get_angle("angles"), set_triple("angles")
E.GetVelocity, E.SetLocalVelocity, E.GetAbsVelocity = get_vector("vel"), set_triple("vel"), get_vector("vel")
function E:SetVelocity(velocity)
	-- The engine adds it for players
	self:SetLocalVelocity(self:IsPlayer() and self:GetVelocity() + velocity or velocity)
end
function E:SetLocalAngularVelocity(velocity) host.set_triple(id(self), "angVel", velocity[1], velocity[2], velocity[3]) end
E.OBBMins, E.OBBMaxs = get_vector("boundsMin"), get_vector("boundsMax")
function E:OBBCenter() return (self:OBBMins() + self:OBBMaxs()) / 2 end
function E:GetCollisionBounds() return self:OBBMins(), self:OBBMaxs() end
E.GetModelBounds, E.GetModelRenderBounds, E.GetRenderBounds = E.GetCollisionBounds, E.GetCollisionBounds, E.GetCollisionBounds
function E:SetCollisionBounds(low, high)
	host.set_triple(id(self), "boundsMin", low[1], low[2], low[3])
	host.set_triple(id(self), "boundsMax", high[1], high[2], high[3])
end
function E:BoundingRadius() return (self:OBBMaxs() - self:OBBMins()):Length() / 2 end
E.GetModelRadius = E.BoundingRadius
function E:WorldSpaceCenter() return self:LocalToWorld(self:OBBCenter()) end
function E:GetForward() return self:GetAngles():Forward() end
function E:GetRight() return self:GetAngles():Right() end
function E:GetUp() return self:GetAngles():Up() end
function E:LocalToWorld(pos) return (LocalToWorld(pos, angle_zero, self:GetPos(), self:GetAngles())) end
function E:WorldToLocal(pos) return (WorldToLocal(pos, angle_zero, self:GetPos(), self:GetAngles())) end
function E:LocalToWorldAngles(angles) return (select(2, LocalToWorld(vector_origin, angles, self:GetPos(), self:GetAngles()))) end
function E:WorldToLocalAngles(angles) return (select(2, WorldToLocal(vector_origin, angles, self:GetPos(), self:GetAngles()))) end
function E:GetWorldTransformMatrix()
	local matrix = Matrix()
	matrix:SetAngles(self:GetAngles())
	matrix:SetTranslation(self:GetPos())
	return matrix
end
function E:NearestPoint(pos)
	local point, low, high = self:WorldToLocal(pos), self:OBBMins(), self:OBBMaxs()
	for i = 1, 3 do point[i] = math.Clamp(point[i], low[i], high[i]) end
	return self:LocalToWorld(point)
end
function E:EyePos() return self:IsPlayer() and Vector(host.get_triple(id(self), "eyePos")) or self:GetPos() end
function E:EyeAngles() return self:IsPlayer() and Angle(host.get_triple(id(self), "eyeAngles")) or self:GetAngles() end

vector_origin, vector_up, angle_zero = Vector(), Vector(0, 0, 1), Angle()
color_white, color_black, color_transparent = Color(255, 255, 255), Color(0, 0, 0), Color(255, 255, 255, 0)

--- The box around a box that is turned as the entity
local function world_box(self, low, high, origin)
	local angles, mins, maxs = self:GetAngles(), nil, nil
	for corner = 0, 7 do
		local pos = Vector(corner % 2 == 0 and low[1] or high[1], corner % 4 < 2 and low[2] or high[2], corner < 4 and low[3] or high[3])
		pos:Rotate(angles)
		pos:Add(origin)
		mins, maxs = mins or Vector(pos), maxs or Vector(pos)
		for i = 1, 3 do mins[i], maxs[i] = math.min(mins[i], pos[i]), math.max(maxs[i], pos[i]) end
	end
	return mins, maxs
end
function E:GetRotatedAABB(low, high) return world_box(self, low, high, vector_origin) end
function E:WorldSpaceAABB() return world_box(self, self:OBBMins(), self:OBBMaxs(), self:GetPos()) end

function E:GetParent() return to_entity(host.get_parent(id(self))) end
E.GetMoveParent = E.GetParent
function E:SetParent(parent) host.set_parent(id(self), index_of[parent]) end
function E:GetChildren()
	local children = {}
	for _, child in ipairs(to_list(host.get_children(id(self)))) do children[index_of[child]] = child end
	return children
end
function E:GetLocalPos()
	local parent = self:GetParent()
	return parent:IsValid() and parent:WorldToLocal(self:GetPos()) or self:GetPos()
end
function E:GetLocalAngles()
	local parent = self:GetParent()
	return parent:IsValid() and parent:WorldToLocalAngles(self:GetAngles()) or self:GetAngles()
end
function E:SetLocalPos(pos)
	local parent = self:GetParent()
	self:SetPos(parent:IsValid() and parent:LocalToWorld(pos) or pos)
end
function E:SetLocalAngles(angles)
	local parent = self:GetParent()
	self:SetAngles(parent:IsValid() and parent:LocalToWorldAngles(angles) or angles)
end

--- Entity: sounds, and callbacks that nothing calls yet

function E:EmitSound(path, level, pitch, volume) host.emit_sound(id(self), path, level or 75, pitch or 100, volume or 1) end
function E:StopSound(path) host.stop_emitted(id(self), path) end
function E:AddCallback() id(self) return 1 end

--- Entity: values that both sides know: the server tells the client every change

local shared_of = setmetatable({}, { __mode = "k" }) -- entity -> key -> value
local function shared(ent)
	id(ent, 3)
	shared_of[ent] = shared_of[ent] or {}
	return shared_of[ent]
end
local SHARE = "outwire_shared"
local function is_same(a, b) return a == b and TypeID(a) == TypeID(b) end
--- An index of -1 is the game itself
local function share(index, key, value)
	if not SERVER or not net.WriteVars[TypeID(value)] then return end
	host.send_apart(function()
		net.Start(SHARE)
		net.WriteInt(index, 16)
		net.WriteString(key)
		net.WriteType(value)
		net.Broadcast()
	end)
end
local globals = {}
util.AddNetworkString(SHARE)
local notified = setmetatable({}, { __mode = "k" }) -- entity -> name of a NetworkVar() -> functions that hear of its changes
local function notify(ent, name, old, value)
	for _, fn in ipairs(notified[ent] and notified[ent][name] or {}) do ProtectedCall(fn, ent, name, old, value) end
end
if CLIENT then
	net.Receive(SHARE, function()
		local index, key, value = net.ReadInt(16), net.ReadString(), net.ReadType()
		if index < 0 then globals[key] = value return end
		local ent = Entity(index)
		if not index_of[ent] then return end
		local name = key:match("^DT%a+:(.*)$")
		if name and notified[ent] then notify(ent, name, ent["Get" .. name](ent), value) end
		shared(ent)[key] = value
	end)
end
local SHARED_TYPES = {
	Int = 0, Float = 0, Bool = false, String = "", Entity = function() return NULL end, Vector = function() return Vector() end,
	Angle = function() return Angle() end
}
for name, default in pairs(SHARED_TYPES) do
	local function read(prefix)
		return function(self, key, other)
			local value = shared(self)[prefix .. name .. ":" .. key]
			if value ~= nil then return value end
			if other ~= nil then return other end
			return isfunction(default) and default() or default
		end
	end
	local function write(prefix)
		return function(self, key, value)
			local values = shared(self)
			key = prefix .. name .. ":" .. key
			if is_same(values[key], value) then return end
			-- Vectors and angles can be changed by who has given them
			values[key] = isvector(value) and Vector(value) or isangle(value) and Angle(value) or value
			share(index_of[self], key, value)
		end
	end
	E["GetDT" .. name], E["SetDT" .. name] = read("DT"), write("DT")
	E["GetNW" .. name], E["SetNW" .. name] = read("NW"), write("NW")
	E["GetNW2" .. name], E["SetNW2" .. name] = read("NW2"), write("NW2")
	-- Those of the game itself
	local function read_global(key, other)
		key = name .. ":" .. key
		if globals[key] ~= nil then return globals[key] end
		if other ~= nil then return other end
		return isfunction(default) and default() or default
	end
	local function write_global(key, value)
		key = name .. ":" .. key
		if is_same(globals[key], value) then return end
		globals[key] = value
		share(-1, key, value)
	end
	_G["GetGlobal" .. name], _G["SetGlobal" .. name] = read_global, write_global
	_G["GetGlobal2" .. name], _G["SetGlobal2" .. name] = read_global, write_global
end
function E:GetNWVarTable()
	local values = {}
	for key, value in pairs(shared(self)) do
		local name = key:match("^NW%u%l+:(.*)$")
		if name then values[name] = value end
	end
	return values
end
--- self:NetworkVar("Int", 0, "Name"), the number can be left out
function E:NetworkVar(kind, slot, name)
	if isstring(slot) then name = slot end
	self["Get" .. name] = function(ent) return E["GetDT" .. kind](ent, name) end
	self["Set" .. name] = function(ent, value) E["SetDT" .. kind](ent, name, value) end
end
--- Calls fn(entity, name, old value, new value) before a value is set
function E:NetworkVarNotify(name, fn)
	notified[self] = notified[self] or {}
	local functions = notified[self][name]
	if functions then functions[#functions + 1] = fn return end
	notified[self][name] = { fn }
	local get, set = self["Get" .. name], self["Set" .. name]
	self["Set" .. name] = function(ent, value)
		notify(ent, name, get(ent), value)
		return set(ent, value)
	end
end
function E:GetVar(key, default)
	local value = fields_of[self] and fields_of[self][key]
	if value == nil then return default end
	return value
end

--- Entity: what is only remembered, because nothing falls or is drawn here

local function remembered(name, default)
	local key = "outwire_" .. name
	E["Get" .. name] = function(self)
		local value = shared(self)[key]
		if value == nil then return default end
		return value
	end
	E["Set" .. name] = function(self, value) shared(self)[key] = value end
end
remembered("Friction", 1)
remembered("Elasticity", 1)
remembered("Cycle", 0)
remembered("RenderFX", 0)
remembered("RenderMode", RENDERMODE_NORMAL)
remembered("UnFreezable", false)
remembered("Persistent", false)
function E:GetEffects() return host.get_field(id(self), "effects") end
function E:AddEffects(flags) host.set_field(id(self), "effects", bit.bor(self:GetEffects(), flags)) end
function E:RemoveEffects(flags) host.set_field(id(self), "effects", bit.band(self:GetEffects(), bit.bnot(flags))) end

--- Entity: what our world does not have

constants(E, {
	GetBoneCount = 0, GetFlexNum = 0, GetFlexScale = 1, GetFlexWeight = 0, HasFlexManipulatior = false, HasFlexManipulator = false, IsRagdoll = false, GetBodygroupCount = 1, GetBodygroupName = "",
	FindBodygroupByName = -1, GetNumPoseParameters = 0, GetPoseParameter = 0, GetPoseParameterName = "", LookupPoseParameter = -1, GetSequence = 0,
	GetSequenceCount = 0, GetSequenceName = "Unknown", GetSequenceActivity = -1, LookupSequence = -1, SequenceDuration = 0, IsSequenceFinished = true,
	GetBoneName = "__INVALIDBONE__", GetBoneParent = -1, GetManipulateBoneJiggle = 0, TranslateBoneToPhysBone = -1, TranslatePhysBoneToBone = -1,
	GetHitBoxCount = 0, GetHitboxSetCount = 0, GetHitBoxHitGroup = 0, GetHitboxSet = 0, GetBrushPlaneCount = 0, LookupAttachment = 0,
	GetParentAttachment = 0, GetGravity = 1, GetModelContents = CONTENTS_SOLID, GetModelScale = 1,
	GetRenderGroup = RENDERGROUP_OPAQUE, IsDormant = false,
	IsPlayerHolding = false, MapCreationID = -1, TestPVS = true, WaterLevel = 0
})
for name in ("GetAttachments GetBodyGroups GetMaterials GetSaveTable GetSequenceList"):gmatch("%S+") do E[name] = function() return {} end end
function E:GetGroundEntity() return self:IsOnGround() and Entity(0) or NULL end
function E:GetManipulateBoneAngles() return Angle() end
function E:GetManipulateBonePosition() return Vector() end
function E:GetManipulateBoneScale() return Vector(1, 1, 1) end
function E:GetPoseParameterRange() return 0, 0 end
function E:GetFlexBounds() return 0, 0 end
function E:GetBonePosition() return self:GetPos(), self:GetAngles() end
-- These give nil or nothing
silent(E, "GetAttachment GetBoneMatrix GetBrushPlane GetBrushSurfaces GetFlexIDByName GetFlexName GetHitBoxBone GetHitBoxBounds GetInternalVariable "
	.. "GetSequenceInfo LookupBone AddEFlags RemoveCallback SetUseType PhysicsInit PhysicsInitSphere PhysicsDestroy "
	.. "DrawModel DrawShadow SetupBones SetRenderBounds SetIK SetLOD SetLightingOriginEntity SetPreventTransmit "
	.. "EnableMatrix DisableMatrix PhysWake ResetSequence SetPlaybackRate ClearPoseParameters Activate "
	.. "SetEyeTarget SetFlexScale SetFlexWeight SetPoseParameter SetGravity "
	.. "ManipulateBoneAngles ManipulateBoneJiggle ManipulateBonePosition ManipulateBoneScale SetBoneMatrix RemoveInternalConstraint SetNetworkOrigin")
unsupported(E, "Entity", "SetModelScale")
function E:GetSequenceGroundSpeed() return 0 end
function E:GetParentPhysNum() return -1 end
--- There is only the entity itself to follow
function E:FollowBone(parent) self:SetParent(parent) end
--- Inputs of entities, as maps use them
function E:Fire(name)
	name = name:lower()
	if name == "break" or name == "kill" then self:Remove()
	elseif name == "lock" or name == "unlock" then host.set_field(id(self), "isLocked", name == "lock") end
end
function E:Dissolve()
	id(self)
	timer.Simple(DISSOLVE_TIME, function() if self:IsValid() then self:Remove() end end)
end

--- Functions of scripts for the time when an entity is removed: name -> { function, arguments }
local removal_calls = setmetatable({}, { __mode = "k" })
function E:CallOnRemove(name, fn, ...)
	id(self)
	removal_calls[self] = removal_calls[self] or {}
	removal_calls[self][name] = { fn, { n = select("#", ...), ... } }
end
function E:RemoveCallOnRemove(name)
	if removal_calls[self] then removal_calls[self][name] = nil end
end
--- Entities and constraints that go together with this one
local gone_with = setmetatable({}, { __mode = "k" })
function E:DeleteOnRemove(other)
	id(self)
	gone_with[self] = gone_with[self] or {}
	gone_with[self][other] = true
end
--- Runs all of it, for an entity or a constraint
local function finish_removal(gone)
	local calls, others = removal_calls[gone] or {}, gone_with[gone] or {}
	removal_calls[gone], gone_with[gone] = nil, nil
	for _, call in pairs(calls) do ProtectedCall(call[1], gone, unpack(call[2], 1, call[2].n)) end
	for other in pairs(others) do if other:IsValid() then other:Remove() end end
end

--- PhysObj: its entity moves without an engine, so a force changes its speed at once

local Ph = host.new_kind("PhysObj", TYPE_PHYSOBJ)
local physics, entity_of = setmetatable({}, { __mode = "k" }), setmetatable({}, { __mode = "k" })
local NO_PHYSICS = setmetatable({}, Ph)

function E:GetPhysicsObject()
	if not host.has_physics(id(self)) then return NO_PHYSICS end
	local phys = physics[self]
	if not phys then
		phys = setmetatable({}, Ph)
		physics[self], entity_of[phys] = phys, self
	end
	return phys
end
function E:GetPhysicsObjectNum(number) return number == 0 and self:GetPhysicsObject() or NO_PHYSICS end
function E:GetPhysicsObjectCount() return host.has_physics(id(self)) and 1 or 0 end

local function pid(phys)
	local ent = entity_of[phys]
	if not (ent and index_of[ent]) then error("Tried to use a NULL physics object!", 3) end
	return index_of[ent]
end
function Ph:IsValid() local ent = entity_of[self] return ent ~= nil and index_of[ent] ~= nil end
function Ph:GetIndex() pid(self) return 0 end
function Ph:GetEntity() return entity_of[self] or NULL end
function Ph:__tostring() return self:IsValid() and "PhysObj [" .. tostring(entity_of[self]) .. "]" or "[NULL PhysObj]" end
for _, name in ipairs { "GetPos", "SetPos", "GetAngles", "SetAngles", "LocalToWorld", "WorldToLocal", "GetVelocity" } do
	Ph[name] = function(self, ...) pid(self) return E[name](entity_of[self], ...) end
end
function Ph:GetPositionMatrix() pid(self) return entity_of[self]:GetWorldTransformMatrix() end
function Ph:LocalToWorldVector(axis) local v = Vector(axis) v:Rotate(self:GetAngles()) return v end
function Ph:WorldToLocalVector(axis) pid(self) return (WorldToLocal(axis, angle_zero, vector_origin, self:GetAngles())) end
function Ph:GetMass() return host.get_field(pid(self), "mass") end
function Ph:SetMass(mass) host.set_mass(pid(self), mass) end
function Ph:GetMassCenter() pid(self) return entity_of[self]:OBBCenter() end
function Ph:GetAABB() pid(self) return entity_of[self]:GetCollisionBounds() end
function Ph:GetInertia() return Vector(host.get_inertia(pid(self))) end
function Ph:SetInertia(inertia) host.set_inertia(pid(self), inertia[1], inertia[2], inertia[3]) end
function Ph:GetInvInertia()
	local inertia = self:GetInertia()
	return Vector(1 / inertia[1], 1 / inertia[2], 1 / inertia[3])
end
function Ph:GetVolume()
	local size = entity_of[self]:OBBMaxs() - entity_of[self]:OBBMins()
	return size[1] * size[2] * size[3]
end
function Ph:GetSurfaceArea()
	local size = entity_of[self]:OBBMaxs() - entity_of[self]:OBBMins()
	return 2 * (size[1] * size[2] + size[1] * size[3] + size[2] * size[3])
end
function Ph:IsMoveable() return not host.get_field(pid(self), "frozen") end
Ph.IsMotionEnabled = Ph.IsMoveable
function Ph:EnableMotion(enabled) host.set_frozen(pid(self), not enabled) end
function Ph:IsGravityEnabled() return host.get_field(pid(self), "gravity") end
function Ph:EnableGravity(enabled) host.set_field(pid(self), "gravity", enabled) end
function Ph:SetVelocity(velocity)
	if self:IsMoveable() then host.set_triple(pid(self), "vel", velocity[1], velocity[2], velocity[3]) end
end
Ph.SetVelocityInstantaneous = Ph.SetVelocity
function Ph:AddVelocity(velocity) self:SetVelocity(self:GetVelocity() + velocity) end
function Ph:GetAngleVelocity() return Vector(host.get_angle_velocity(pid(self))) end
function Ph:SetAngleVelocity(velocity) host.set_angle_velocity(pid(self), velocity[1], velocity[2], velocity[3]) end
Ph.SetAngleVelocityInstantaneous = Ph.SetAngleVelocity
function Ph:AddAngleVelocity(velocity) self:SetAngleVelocity(self:GetAngleVelocity() + velocity) end
function Ph:GetVelocityAtPoint(pos)
	local spin = self:LocalToWorldVector(self:GetAngleVelocity()) * (math.pi / 180)
	return self:GetVelocity() + spin:Cross(pos - self:LocalToWorld(self:GetMassCenter()))
end
function Ph:ApplyForceCenter(force) self:AddVelocity(force / self:GetMass()) end
--- What a push at a place does to the speed, and to the turning in degrees per second around the axes of the entity
function Ph:CalculateVelocityOffset(impulse, pos)
	local torque = self:WorldToLocalVector((pos - self:LocalToWorld(self:GetMassCenter())):Cross(impulse))
	return impulse / self:GetMass(), torque * 0.0254 ^ 2 / self:GetInertia() * (180 / math.pi)
end
function Ph:CalculateForceOffset(impulse, pos)
	return Vector(impulse), (pos - self:LocalToWorld(self:GetMassCenter())):Cross(impulse)
end
function Ph:ApplyForceOffset(force, pos)
	local velocity, turning = self:CalculateVelocityOffset(force, pos)
	self:AddVelocity(velocity)
	self:AddAngleVelocity(turning)
end
function Ph:ApplyTorqueCenter(torque) self:AddAngleVelocity(self:WorldToLocalVector(torque) / self:GetInertia()) end
constants(Ph, { IsAsleep = false, IsPenetrating = false, IsDragEnabled = false, HasGameFlag = false })
function Ph:GetDamping() return 0, 0 end
function Ph:GetStress() return 0, 0 end
for name in ("GetFrictionSnapshot GetMesh GetMeshConvexes"):gmatch("%S+") do Ph[name] = function() return {} end end
silent(Ph, "EnableCollisions AddGameFlag ClearGameFlag EnableDrag SetAngleDragCoefficient SetBuoyancyRatio SetContents SetDamping SetDragCoefficient Sleep Wake")
function Ph:GetMaterial() pid(self) return shared(entity_of[self]).physical_material or "default" end
function Ph:SetMaterial(material) pid(self) shared(entity_of[self]).physical_material = material end
unsupported(Ph, "PhysObj", "AlignAngles")
host.new_kind("SurfaceInfo", TYPE_SURFACEINFO)

--- Player

P.Nick, P.Name, P.GetName = getter("name"), getter("name"), getter("name")
P.SteamID, P.SteamID64, P.OwnerSteamID64 = getter("steamId"), getter("steamId64"), getter("steamId64")
P.AccountID, P.UserID, P.Team, P.SetTeam = getter("accountId"), getter("userId"), getter("team"), function(self, team) host.set_team(id(self), team) end
P.GetUserGroup, P.IsSuperAdmin, P.IsBot = getter("userGroup"), getter("superAdmin"), getter("bot")
function P:UniqueID() return util.CRC("gm_" .. self:SteamID() .. "_gm") end
function P:IsAdmin() return host.get_field(id(self), "admin") or self:IsSuperAdmin() end
function P:IsUserGroup(group) return self:GetUserGroup() == group end
P.Armor, P.SetArmor, P.Frags, P.Deaths, P.Ping = getter("armor"), setter("armor"), getter("frags"), getter("deaths"), getter("ping")
P.HasGodMode, P.Crouching, P.FlashlightIsOn = getter("godMode"), getter("crouching"), getter("flashlight")
P.IsSpeaking, P.IsTyping, P.InVehicle = getter("speaking"), getter("typing"), getter("inVehicle")
function P:TimeConnected() return host.time_connected(id(self)) end
function P:GetVehicle() return to_entity(host.get_vehicle(id(self))) end
function P:GetShootPos() return self:EyePos() end
function P:GetAimVector() return self:EyeAngles():Forward() end
function P:SetEyeAngles(angles) host.set_triple(id(self), "eyeAngles", angles[1], angles[2], angles[3]) end
function P:GetEyeTrace()
	local start = self:EyePos()
	return util.TraceLine { start = start, endpos = start + self:GetAimVector() * 32768, filter = self }
end
P.GetEyeTraceNoCursor = P.GetEyeTrace
function P:KeyDown(key) return bit.band(host.held_keys(id(self)), key) ~= 0 end
function P:IsSprinting() return self:KeyDown(IN_SPEED) end
function P:IsWalking() return self:KeyDown(IN_WALK) end
function P:Kill() host.kill_player(id(self)) end
function P:Say(text, is_team) host.say(id(self), text, is_team) end
function P:PrintMessage(kind, text)
	if kind == HUD_PRINTCONSOLE or kind == HUD_PRINTNOTIFY then host.write(text:sub(-1) == "\n" and text or text .. "\n")
	else host.show_text(id(self), kind == HUD_PRINTCENTER and "center" or "chat", text) end
end
function P:ChatPrint(text) self:PrintMessage(HUD_PRINTTALK, text) end
function P:ConCommand(command) host.console_line(command) end
function P:GetInfo(name) return GetConVarString(name) end
function P:GetInfoNum(name, default)
	return cvars.Number(name, default)
end
-- There are no limits but those of the addons, and nobody cleans up
function P:CheckLimit() return true end
function P:AddCount() end
function P:AddCleanup() end
constants(P, {
	GetFOV = 90, GetSuitPower = 100, GetMaxArmor = 100, IsSuitEquipped = true, IsConnected = true, IsTimingOut = false, GetTimeoutSeconds = 0,
	PacketLoss = 0, IsFrozen = false, IsMuted = false, IsPlayingTaunt = false, LastHitGroup = 0, VoiceVolume = 0, GetFriendStatus = "none",
	KeyDownLast = false, KeyPressed = false, KeyReleased = false, GetAmmoCount = 0, ShouldDrawLocalPlayer = false,
	GetWalkSpeed = 200, GetRunSpeed = 400, GetMaxSpeed = 400, GetSlowWalkSpeed = 100, GetCrouchedWalkSpeed = 0.3, GetLadderClimbSpeed = 200,
	GetJumpPower = 200, GetStepSize = 18, GetDuckSpeed = 0.1, GetUnDuckSpeed = 0.1
})
for name in ("GetActiveWeapon GetWeapon GetEntityInUse GetRagdollEntity GetViewModel"):gmatch("%S+") do P[name] = function() return NULL end end
function P:GetViewEntity() return self end
function P:GetWeapons() return {} end
function P:GetViewPunchAngles() return Angle() end
function P:GetPlayerColor() return Vector(0.24, 0.34, 0.41) end
function P:GetWeaponColor() return Vector(0.3, 1.8, 2.1) end
function P:GetHull() return Vector(-16, -16, 0), Vector(16, 16, 72) end
function P:GetHullDuck() return Vector(-16, -16, 0), Vector(16, 16, 36) end
silent(P, "AnimResetGestureSlot AnimRestartGesture AnimSetGestureWeight SetViewEntity SetWeaponColor StripAmmo StripWeapon StripWeapons")
unsupported(P, "Player", "DropNamedWeapon DropWeapon EquipSuit RemoveSuit Give SetAmmo SetMaxArmor SetSuitPower SetWalkSpeed "
	.. "SetRunSpeed SetMaxSpeed SetSlowWalkSpeed SetCrouchedWalkSpeed SetLadderClimbSpeed SetJumpPower SetStepSize SetDuckSpeed SetUnDuckSpeed")

function P:EnterVehicle(seat) host.enter_vehicle(id(self), id(seat)) end
function P:ExitVehicle() host.leave_vehicle(id(self)) end

-- There are no weapons. Vehicles are seats, and the place of a player does not change in them
constants(W, {
	Clip1 = -1, Clip2 = -1, GetMaxClip1 = -1, GetMaxClip2 = -1, GetActivity = 0, GetHoldType = "normal", GetNextPrimaryFire = 0, GetNextSecondaryFire = 0,
	GetPrimaryAmmoType = -1, GetSecondaryAmmoType = -1, GetPrintName = "", GetWeaponViewModel = "", GetWeaponWorldModel = "", LastShootTime = 0,
	IsCarriedByLocalPlayer = false, IsWeaponVisible = false
})
constants(VH, { GetCameraDistance = 0, GetHLSpeed = 0, GetSpeed = 0, GetThirdPersonMode = false })
function VH:GetDriver() return to_entity(host.get_driver(id(self))) end
function VH:GetPassenger(seat) return seat == 0 and self:GetDriver() or NULL end
function VH:GetVehicleViewPosition() return self:GetPos(), self:GetAngles(), 90 end
function VH:SetVehicleClass(name) shared(self).vehicle_class = name end
function VH:GetVehicleClass() return shared(self).vehicle_class or "" end
silent(VH, "CheckExitPoint SetCameraDistance SetThirdPersonMode SetVehicleEntryAnim")

--- Lists of them

player = {}
function player.GetAll() return to_list(host.list_players(false)) end
function player.GetHumans() return to_list(host.list_players(true)) end
function player.GetBots()
	local bots = player.GetAll()
	for i = #bots, 1, -1 do if not bots[i]:IsBot() then table.remove(bots, i) end end
	return bots
end
function player.GetCount() return #host.list_players(false) end
function player.Iterator() return ipairs(player.GetAll()) end
local function find_player(method)
	return function(value)
		for _, ply in ipairs(player.GetAll()) do if ply[method](ply) == value then return ply end end
		return false
	end
end
player.GetBySteamID, player.GetBySteamID64, player.GetByUniqueID = find_player("SteamID"), find_player("SteamID64"), find_player("UniqueID")
function player.GetByID(index)
	local ply = Entity(index)
	return ply:IsPlayer() and ply or NULL
end
function Player(user_id)
	for _, ply in ipairs(player.GetAll()) do if ply:UserID() == user_id then return ply end end
	return NULL
end
if CLIENT then function LocalPlayer() return to_entity(host.local_player_index()) end end
function host.local_player() return to_entity(host.local_player_index()) end

ents = {}
function ents.GetAll() return to_list(host.list_entities()) end
function ents.Iterator() return ipairs(ents.GetAll()) end
function ents.GetCount() return #host.list_entities() end
function ents.GetByIndex(index) return Entity(index) end
function ents.GetMapCreatedEntity() return NULL end
local function find(matches)
	local found = {}
	for _, ent in ipairs(ents.GetAll()) do if ent:IsValid() and matches(ent) then found[#found + 1] = ent end end
	return found
end
function ents.FindByClass(class) return to_list(host.find_by_class(class)) end
function ents.FindByModel(model) return to_list(host.find_by_model(model)) end
function ents.FindByName(name) return to_list(host.find_by_name(name)) end
function ents.FindInSphere(center, radius) return to_list(host.find_in_sphere(center.x, center.y, center.z, radius)) end
function ents.FindInBox(a, b) return to_list(host.find_in_box(a.x, a.y, a.z, b.x, b.y, b.z)) end
function ents.FindInCone(origin, normal, range, cosine)
	return find(function(ent)
		local way = ent:WorldSpaceCenter() - origin
		return way:LengthSqr() <= range * range and way:GetNormalized():Dot(normal) >= cosine
	end)
end
function ents.FindAlongRay(from, to, mins, maxs)
	local hit = {}
	for _, index in ipairs(host.entities_on_line(from, to, mins or vector_origin, maxs or vector_origin)) do hit[index] = true end
	return find(function(ent) return hit[ent:EntIndex()] end)
end
function ents.FindInPVS() return find(function() return true end) end

team = {}
function team.GetAllTeams()
	local teams = {}
	for _, item in ipairs(host.list_teams()) do teams[item[1]] = { Name = item[2], Color = Color(255, 255, 100), Score = 0, Joinable = false } end
	return teams
end
function team.Valid(index) return team.GetAllTeams()[index] ~= nil end
function team.GetName(index) local item = team.GetAllTeams()[index] return item and item.Name or "" end
function team.GetColor(index) local item = team.GetAllTeams()[index] return item and item.Color or Color(255, 255, 100) end
function team.GetScore() return 0 end
function team.Joinable() return false end
function team.BestAutoJoinTeam() return TEAM_UNASSIGNED end
function team.GetPlayers(index)
	local players = {}
	for _, ply in ipairs(player.GetAll()) do if ply:Team() == index then players[#players + 1] = ply end end
	return players
end
function team.NumPlayers(index) return #team.GetPlayers(index) end
local function total(method)
	return function(index)
		local sum = 0
		for _, ply in ipairs(team.GetPlayers(index)) do sum = sum + ply[method](ply) end
		return sum
	end
end
team.TotalDeaths, team.TotalFrags = total("Deaths"), total("Frags")
TEAM_CONNECTING, TEAM_UNASSIGNED, TEAM_SPECTATOR = 0, 1001, 1002

--- Traces

local TRACE_VECTORS = { "StartPos", "RealStartPos", "HitPos", "Normal", "HitNormal" }
local function make_trace(data, mins, maxs)
	local filter, hit_when = data.filter, nil
	local filtered = {}
	if isfunction(filter) then hit_when = function(index) return filter(Entity(index)) == true end
	elseif isentity(filter) then filtered[1] = filter:EntIndex()
	elseif istable(filter) then
		for _, item in ipairs(filter) do
			if isentity(item) then filtered[#filtered + 1] = item:EntIndex() end
			if isstring(item) then for _, ent in ipairs(ents.FindByClass(item)) do filtered[#filtered + 1] = ent:EntIndex() end end
		end
	end
	local result = host.trace(data.start, data.endpos, filtered, data.whitelist or false, hit_when, mins, maxs)
	if not result then error("A trace needs places made of numbers", 3) end
	for _, name in ipairs(TRACE_VECTORS) do result[name] = Vector(result[name][1], result[name][2], result[name][3]) end
	result.Entity = result.Hit and Entity(result.Entity) or NULL
	if data.output then
		for key, value in pairs(result) do data.output[key] = value end
		return data.output
	end
	return result
end
function util.TraceLine(data) return make_trace(data) end
function util.TraceHull(data) return make_trace(data, data.mins, data.maxs) end
function util.TraceEntity(data, ent) return make_trace(data, ent:OBBMins(), ent:OBBMaxs()) end

--- constraint

constraint = {}
function constraint.GetTable(ent)
	local list = {}
	for i, item in ipairs(host.list_constraints(id(ent))) do
		local con, held = host.to_constraint(item), {}
		for _, held_ent in ipairs { con.Ent1, con.Ent2 } do held[#held + 1] = { Index = held_ent:EntIndex(), Entity = held_ent } end
		list[i] = { Type = con.Type, Ent1 = con.Ent1, Ent2 = con.Ent2, Constraint = con, Entity = held }
	end
	return list
end
function constraint.HasConstraints(ent) return #host.list_constraints(id(ent)) > 0 end
function constraint.FindConstraints(ent, kind)
	local found = {}
	for _, item in ipairs(constraint.GetTable(ent)) do if item.Type == kind then found[#found + 1] = item end end
	return found
end
function constraint.FindConstraint(ent, kind) return constraint.FindConstraints(ent, kind)[1] end
function constraint.RemoveAll(ent) return host.remove_constraints(id(ent)) end
function constraint.RemoveConstraints(ent, kind)
	local found = constraint.FindConstraints(ent, kind)
	for _, item in ipairs(found) do item.Constraint:Remove() end
	return #found > 0, #found
end

-- In the game it is an entity of its own, here it only has what scripts ask it for
local CLASSES = { NoCollide = "logic_collision_pair", Rope = "phys_lengthconstraint", Elastic = "phys_spring", Axis = "phys_hinge", Slider = "phys_slideconstraint",
	Keepupright = "phys_keepupright" }
local Constraint, known_constraints = {}, setmetatable({}, { __mode = "v" })
local watched, removed_by_script = {}, {} -- number -> a constraint whose end somebody waits for, and whether a script removes it just now
Constraint.__index = Constraint
function Constraint:IsValid() return host.has_constraint(constraint_ids[self]) end
function Constraint:Remove()
	local number = constraint_ids[self]
	removed_by_script[number] = true
	host.remove_constraint(number)
	removed_by_script[number] = nil
end
function Constraint:CallOnRemove(name, fn, ...)
	removal_calls[self] = removal_calls[self] or {}
	removal_calls[self][name] = { fn, { n = select("#", ...), ... } }
	watched[constraint_ids[self]] = self
end
Constraint.RemoveCallOnRemove = E.RemoveCallOnRemove
function Constraint:DeleteOnRemove(other)
	gone_with[self] = gone_with[self] or {}
	gone_with[self][other] = true
	watched[constraint_ids[self]] = self
end
function host.constraint_removed(number)
	local con = watched[number]
	if not con then return end
	watched[number] = nil
	-- In the game it goes at the end of the tick, and the script that removes it is not ready for the calls before
	if removed_by_script[number] then timer.Simple(0, function() finish_removal(con) end) else finish_removal(con) end
end
function Constraint:GetClass() return CLASSES[self.Type] or "phys_constraint" end
function Constraint:IsConstraint() return true end
function Constraint:__tostring() return self:IsValid() and "Entity [" .. self:GetClass() .. "]" or "[NULL Entity]" end
function Constraint:SetKeyValue() end -- nothing pulls at it
Constraint.Fire = Constraint.SetKeyValue
function host.to_constraint(item)
	local number = item[4]
	local con = known_constraints[number]
	if not con then
		con = setmetatable({ Type = item[1], Ent1 = to_entity(item[2]), Ent2 = item[3] and to_entity(item[3]) or nil }, Constraint)
		known_constraints[number], constraint_ids[con] = con, number
	end
	return con
end
function host.live_fields.Constraints(index)
	local list = {}
	for i, item in ipairs(host.list_constraints(index)) do list[i] = host.to_constraint(item) end
	return list[1] and list or nil
end
local function constrain(kind, first, second, length)
	local number = host.add_constraint(kind, id(first, 3), id(second, 3), length)
	return number ~= nil and host.to_constraint({ kind, id(first), id(second), number })
end
for name in ("Weld Axis Ballsocket AdvBallsocket NoCollide Elastic Slider"):gmatch("%S+") do
	constraint[name] = function(first, second) return constrain(name, first, second) end
end
function constraint.Rope(first, second, _, _, _, _, length, added) return constrain("Rope", first, second, length + (added or 0)) end
function constraint.Keepupright(ent)
	local number = host.add_constraint("Keepupright", id(ent))
	return number ~= nil and host.to_constraint({ "Keepupright", id(ent), false, number })
end
construct = { SetPhysProp = function(_, ent, _, phys, data)
	phys = phys or ent:GetPhysicsObject()
	if not phys:IsValid() then return end
	if data.Material then phys:SetMaterial(data.Material) end
	if data.GravityToggle ~= nil then phys:EnableGravity(data.GravityToggle) end
end }

--- Entities with code in Lua: the class is a table, each entity gets what is in it

scripted_ents = {}
local classes = {}
local scripted = {} -- entity -> when it thinks again
function scripted_ents.Register(class, name) classes[name] = class end
function scripted_ents.GetStored(name) return classes[name] and { t = classes[name], type = "anim", Base = classes[name].Base } end
function scripted_ents.GetMember(name, key)
	local class = scripted_ents.Get(name)
	return class and class[key]
end
function scripted_ents.GetList() return classes end

--- A class with all that it has from the class that it is based on, which is its field BaseClass
local function inherit(class, base)
	for key, value in pairs(base) do
		if class[key] == nil then class[key] = value
		elseif key ~= "BaseClass" and istable(class[key]) and istable(value) then inherit(class[key], value) end
	end
	class.BaseClass = base
	return class
end
function scripted_ents.Get(name)
	if not classes[name] then return nil end
	local class = table.Copy(classes[name])
	local base = class.Base ~= name and scripted_ents.Get(class.Base)
	return base and inherit(class, base) or class
end
baseclass = { Get = function(name) return scripted_ents.Get(name) or {} end, Set = function() end }

-- The classes of the game that all others are based on
local base_entity = { Type = "anim" }
for name in ("Initialize KeyValue OnRestore OnRemove StartTouch EndTouch Touch Use SetupDataTables"):gmatch("%S+") do base_entity[name] = function() end end
scripted_ents.Register(base_entity, "base_entity")
scripted_ents.Register({ Type = "anim", Base = "base_entity" }, "base_anim")
local gmodentity = { Type = "anim", Base = "base_anim", Spawnable = false }
function gmodentity:SetOverlayText(text) self:SetNWString("GModOverlayText", text) end
function gmodentity:GetOverlayText() return self:GetNWString("GModOverlayText", "") end
function gmodentity:SetPlayer(ply) self.Founder = ply end
function gmodentity:GetPlayer() return self.Founder or self:CPPIGetOwner() or NULL end
function gmodentity:GetPlayerName()
	local ply = self:GetPlayer()
	return ply:IsValid() and ply:Nick() or ""
end
-- The view of the player has no hints, cards have theirs
function gmodentity:BeingLookedAtByLocalPlayer() return false end
scripted_ents.Register(gmodentity, "base_gmodentity")

--- Runs the files of a class, as the game does when it starts
function host.load_class(name)
	local old = ENT
	ENT = { ClassName = name, Folder = "entities/" .. name }
	include("entities/" .. name .. "/" .. (SERVER and "init" or "cl_init") .. ".lua")
	scripted_ents.Register(ENT, name)
	ENT = old
end

--- An entity of the world gets the code of its class. One side may have none for it
local function give_class(ent, name)
	local fields, class = fields_of[ent], scripted_ents.Get(name)
	if not class then return false end
	for key, value in pairs(class) do fields[key] = value end
	fields.ENT, fields.Entity = classes[name], ent
	if fields.SetupDataTables then ent:SetupDataTables() end
	return true
end
local function initialize(ent)
	scripted[ent] = 0
	if fields_of[ent].Initialize then ent:Initialize() end
end
function host.start_entity(index, name)
	local ent = Entity(index)
	if give_class(ent, name) then initialize(ent) end
	return ent
end

--- Entities that scripts make: props, seats, and those with code in Lua that are no components of the circuit. The client hears of those with code,
--- and runs its own part of it if it has one
local SPAWN = "outwire_spawned"
util.AddNetworkString(SPAWN)
if CLIENT then
	net.Receive(SPAWN, function()
		local index, name = net.ReadUInt(16), net.ReadString()
		if classes[name] and index_of[Entity(index)] then host.start_entity(index, name) end
	end)
end
local ENGINE_CLASSES = { prop_physics = true, prop_vehicle_prisoner_pod = true }
local unspawned = setmetatable({}, { __mode = "k" })
function ents.Create(name)
	local index = (classes[name] or ENGINE_CLASSES[name]) and host.create_entity(name)
	if not index then error("Entities of the class '" .. tostring(name) .. "' cannot be made here", 2) end
	local ent = Entity(index)
	if give_class(ent, name) then unspawned[ent] = true end
	return ent
end
function E:Spawn()
	id(self)
	if not unspawned[self] then return end
	unspawned[self] = nil
	if SERVER then
		host.send_apart(function()
			net.Start(SPAWN)
			net.WriteUInt(id(self), 16)
			net.WriteString(self:GetClass())
			net.Broadcast()
		end)
	end
	initialize(self)
end
if CLIENT then
	--- An entity that only this side knows
	function ents.CreateClientside(name)
		if not classes[name] then return NULL end
		local ent = Entity(host.create_local(name))
		give_class(ent, name)
		unspawned[ent] = true
		return ent
	end
end
function DoPropSpawnedEffect() end
function FixInvalidPhysicsObject() end
function MakeProp(ply, pos, angles, model)
	local prop = ents.Create("prop_physics")
	prop:SetModel(model)
	prop:SetPos(pos)
	prop:SetAngles(angles)
	prop:SetCreator(ply)
	prop:Spawn()
	return prop
end
function host.think()
	local now, due = CurTime(), {}
	for ent, next_think in pairs(scripted) do
		if now >= next_think and fields_of[ent] and fields_of[ent].Think then due[#due + 1] = ent end
	end
	for _, ent in ipairs(due) do
		if scripted[ent] then -- an earlier one could remove it
			scripted[ent] = SERVER and now + 0.2 or 0 -- a client does it in every frame
			ProtectedCall(fields_of[ent].Think, ent)
		end
	end
end
function E:NextThink(time)
	id(self)
	if SERVER and scripted[self] then scripted[self] = time end
end
function host.next_think(ent) return scripted[ent] end
function E:SetNextClientThink(time)
	id(self)
	if CLIENT and scripted[self] then scripted[self] = time end
end

--- duplicator: an entity out of a dupe gets in its field EntityMods what it has written there with StoreEntityModifier(), and then does its own part of
--- the paste. What the circuit knows by itself (place, ports, wires) is not in there

duplicator = { EntityModifiers = { trail = function() end } }
function duplicator.RegisterEntityModifier(name, apply) duplicator.EntityModifiers[name] = apply end
function duplicator.StoreEntityModifier(ent, name, data)
	local fields = fields_of[ent]
	if not fields then return end
	fields.EntityMods = fields.EntityMods or {}
	fields.EntityMods[name] = data
end
function duplicator.ClearEntityModifier(ent, name)
	local fields = fields_of[ent]
	if fields and fields.EntityMods then fields.EntityMods[name] = nil end
end
function duplicator.SetLocalPos() end
function duplicator.SetLocalAng() end
function duplicator.Paste() return {}, {} end
function duplicator.IsAllowed() return true end
function duplicator.CreateConstraintFromTable() end

--- ENT:PostEntityPaste() with the data of a dupe, in which numbers of entities are those that they have now
function host.paste_entity(index, mods, others)
	local ent, created = Entity(index), {}
	for _, other in ipairs(others) do created[other] = Entity(other) end
	local fields = fields_of[ent]
	fields.EntityMods = mods
	if fields.PostEntityPaste then ent:PostEntityPaste(ent:CPPIGetOwner(), ent, created) end
end
--- All entities of a dupe are there, Advanced Duplicator 2 tells it to everybody
function host.finish_paste(indices)
	local created = {}
	for _, index in ipairs(indices) do created[index] = Entity(index) end
	hook.Run("AdvDupe_FinishPasting", { { CreatedEntities = created } }, 1)
end

--- Entities that come and go

function host.entity_created(index) hook.Run("OnEntityCreated", Entity(index)) end
function host.entity_removed(index)
	local ent = Entity(index)
	local on_remove = scripted[ent] and fields_of[ent].OnRemove
	scripted[ent] = nil
	if on_remove then ProtectedCall(on_remove, ent, false) end
	finish_removal(ent)
	ProtectedCall(hook.Run, "EntityRemoved", ent, false)
	index_of[ent], fields_of[ent], by_index[index], shared_of[ent], physics[ent] = nil, nil, nil, nil, nil
end

-- Who may change what: the same rule as for chips of E2. Scripts ask for it as for any prop protection (CPPI)
CPPI = {}
function E:CPPIGetOwner() return to_entity(host.get_owner(id(self))) end
E.CPPISetOwner = E.SetCreator
function E:CPPICanTool(ply) return host.can_change(id(ply), id(self)) end
E.CPPICanPhysgun, E.CPPICanPickup = E.CPPICanTool, E.CPPICanTool
-- The keypad of the game keeps the keys that a player holds, after all hooks have heard of them
if SERVER then
	local function set_key(ply, key, is_down)
		ply.keystate = ply.keystate or {}
		ply.keystate[key] = is_down
	end
	function GAMEMODE:PlayerButtonDown(ply, key) set_key(ply, key, true) end
	function GAMEMODE:PlayerButtonUp(ply, key) set_key(ply, key, nil) end
end
--- Prop protections take these to know whose it is
function GAMEMODE:PlayerSpawnedProp(ply, _, ent) ent:CPPISetOwner(ply) end
GAMEMODE.PlayerSpawnedRagdoll = GAMEMODE.PlayerSpawnedProp
function GAMEMODE:PlayerSpawnedVehicle(ply, ent) ent:CPPISetOwner(ply) end
GAMEMODE.PlayerSpawnedSENT = GAMEMODE.PlayerSpawnedVehicle
function GAMEMODE:CanTool(ply, trace) return host.can_change(id(ply), index_of[trace.Entity] or -1) end
function GAMEMODE:PhysgunPickup(ply, ent) return host.can_change(id(ply), index_of[ent] or -1) end
`;
