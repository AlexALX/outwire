// js/wiremod/lua_part.js
// Entities of the circuit whose class in Lua does the work while the original code of Wiremod runs. Their cards, their settings and what windows show of
// them stay in js/entities/, see original_class.js there.

import { LuaResults } from "../glua/lua_state.js";

const PARTS = String.raw`
local read_sector, write_sector, next_think, is_held, on_switched, on_linked, cells, ropes, keyboards, beams = ...
local parts = {}

-- As the tool of the game does it
function parts.set_owner(ent)
	ent:SetPlayer(ent:CPPIGetOwner())
	if ent.SetEGPOwner then ent:SetEGPOwner(ent:CPPIGetOwner()) end
end
-- Colors come as lists
function parts.set_up(ent, ...)
	local values = { ... }
	for i, value in pairs(values) do if istable(value) and isnumber(value[1]) then values[i] = Color(value[1], value[2], value[3]) end end
	ent:Setup(unpack(values, 1, select("#", ...)))
end

--- CD Disk: windows show and change its data, so JavaScript keeps it. A list begins with the cell 0

local ray = scripted_ents.GetStored("gmod_wire_cd_ray")
local current_ray -- the one that reads or writes now
if ray and ray.t.DoJob then
	local do_job = ray.t.DoJob
	function ray.t:DoJob(...)
		local before = current_ray
		current_ray = self
		do_job(self, ...)
		current_ray = before
	end
end
local function ray_index() if current_ray and current_ray:IsValid() then return current_ray:EntIndex() end end
function parts.share_memory(disk)
	local index, known = disk:EntIndex(), {} -- sector -> { revision, cells }, a ray can read the same one in every tick
	disk.DiskMemory = setmetatable({}, {
		__index = function(_, sector)
			local old = known[sector]
			local revision, list = read_sector(index, sector, ray_index(), old and old.revision)
			if not revision then known[sector] = nil return nil end
			if list then
				local cells = {}
				for i, value in ipairs(list) do if value ~= 0 then cells[i - 1] = value end end
				old = { revision = revision, cells = cells }
				known[sector] = old
			end
			return old.cells
		end,
		__newindex = function(_, sector, cells)
			local last = -1
			for address in pairs(cells) do last = math.max(last, address) end
			local list = {}
			for address = 0, last do list[address + 1] = tonumber(cells[address]) or 0 end
			write_sector(index, sector, ray_index(), list)
		end
	})
end

--- CD Ray

-- What was in the registers and in the buffer before Lua has come, without doing anything
function parts.set_registers(ent, command, buffer, range)
	for address, value in ipairs(command) do if value ~= 0 then ent.Command[address - 1] = value end end
	for address, value in ipairs(buffer) do if value ~= 0 then ent.WriteBuffer[address - 1] = value end end
	ent:SetBeamLength(range)
end

--- CD Lock

function parts.attach(lock, disk) if not lock.Disk then lock:AttachDisk(disk) end end
-- As if a hand has pulled the disk out of it: the weld breaks
function parts.get_weld(lock) return lock.Const and lock.Const:IsValid() and lock.Const or nil end
-- Seconds until it looks for a disk again
function parts.get_wait(lock) return math.max(lock.DoNextThink or 0, next_think(lock) or 0) - CurTime() end

--- Button: the player holds it with the mouse of the page, not with a key

local button = scripted_ents.GetStored("gmod_wire_button")
if button then
	local switch, think = button.t.Switch, button.t.Think
	function button.t:Switch(is_on, ...)
		local result = switch(self, is_on, ...)
		on_switched(self:EntIndex(), self:GetOn())
		return result
	end
	function button.t:Think()
		if not (self:GetOn() and self.PrevUser and is_held(self:EntIndex())) then return think(self) end
		self:NextThink(CurTime() + 0.05)
		return true
	end
end
function parts.set_on(ent, is_on) ent:SetOn(is_on) end

--- Two-way Radio

local radio = scripted_ents.GetStored("gmod_wire_twoway_radio")
local highest_id = 0 -- of the pairs that were there before Lua
if radio then
	local link, get_id = radio.t.RadioLink, radio.t.GetTwoWayID
	function radio.t:GetTwoWayID()
		local id
		repeat id = get_id(self) until id > highest_id
		return id
	end
	function radio.t:RadioLink(other, pair_id)
		link(self, other, pair_id)
		on_linked(self:EntIndex(), IsValid(other) and other:EntIndex() or nil, pair_id)
	end
end
function parts.radio_link(ent, other, pair_id)
	highest_id = math.max(highest_id, pair_id)
	ent:RadioLink(other, pair_id)
end
function parts.link_radio(ent, other) return ent:LinkEnt(other) end
function parts.unlink_radio(ent) ent:UnlinkEnt() end

--- DHDD: windows show and change its cells, so JavaScript keeps them. ENT.Memory is an empty table that asks for each of them

local dhdd = scripted_ents.GetStored("gmod_wire_dhdd")
local shared_cells = setmetatable({}, { __mode = "k" })
if dhdd then
	local trigger, trigger_output = dhdd.t.TriggerInput, WireLib.TriggerOutput
	function dhdd.t:TriggerInput(name, ...)
		trigger(self, name, ...)
		if self.Memory == shared_cells[self] then return end
		cells.replaced(self:EntIndex(), name, self.Size)
		self.Memory = shared_cells[self]
	end
	-- JavaScript knows what comes out of the output Memory, and only if it is wired: these can be 262144 numbers
	function WireLib.TriggerOutput(ent, name, value, ...)
		if value ~= nil and value == shared_cells[ent] then value = {} end
		return trigger_output(ent, name, value, ...)
	end
end
function parts.share_cells(ent)
	local index = ent:EntIndex()
	ent.Memory = setmetatable({}, {
		__index = function(_, address) return cells.read(index, address) end,
		__newindex = function(_, address, value) cells.write(index, address, value or 0) end
	})
	shared_cells[ent] = ent.Memory
end
function parts.update_cells(ent, size, allows_write, is_rom) ent.Size, ent.AllowWrite, ent.ROM, ent.WantsUpdate = size, allows_write, is_rom, true end

--- Plug and socket: the page says which of them belong together, and ropes can connect them too

local plug, socket = scripted_ents.GetStored("gmod_wire_plug"), scripted_ents.GetStored("gmod_wire_socket")
local wanted = {} -- a plug and a socket that come together now, each by the other one
if plug and socket then
	function socket.t:GetClosestPlug() return wanted[self] end
	function plug.t:GetClosestSocket() return wanted[self] end
	function socket.t:CanLink(target) return wanted[self] == target end
	-- Their place in the world is that of their cards, whatever is plugged in
	function socket.t:GetLinkPos()
		local ent = wanted[self] or self
		return ent:GetPos(), ent:GetAngles()
	end
	local attach = socket.t.AttachWeld
	function socket.t:AttachWeld(weld)
		attach(self, weld)
		local index = self:EntIndex()
		weld:CallOnRemove("outwire_socket", function() ropes.broken(index) end)
	end
	local write_plug, write_socket, reset_plug = plug.t.WriteCell, socket.t.WriteCell, plug.t.ResetValues
	local function far_socket(ent)
		local index = ropes.far_socket(ent:EntIndex())
		return index and Entity(index)
	end
	function plug.t:WriteCell(address, value, is_for_me)
		local result = write_plug(self, address, value, is_for_me)
		local far = is_for_me and far_socket(self)
		if far then far.Memory[math.floor(address)] = value or 0 end
		return result
	end
	function plug.t:ResetValues()
		reset_plug(self)
		local far = far_socket(self)
		if far then far.Memory = {} end
	end
	function socket.t:WriteCell(address, value, is_for_me)
		local cord = not is_for_me and ropes.cord_plug(self:EntIndex())
		if cord then return Entity(cord):WriteCell(address, value) end
		return write_socket(self, address, value, is_for_me)
	end
end
function parts.plug_in(ent, other)
	wanted[ent], wanted[other] = other, ent
	ent.DoNextThink = nil
	ent:Think()
	wanted[ent], wanted[other] = nil, nil
end
function parts.let_go(ent)
	local weld = ent.Weld
	if not weld or not weld:IsValid() then return end
	weld:RemoveCallOnRemove("wire_socket_remove_on_weld")
	weld:RemoveCallOnRemove("outwire_socket")
	weld:Remove()
end
function parts.reset_values(ent) ent:ResetValues() end

--- Keyboard: its own code looks in each tick which keys the player holds

local keyboard = scripted_ents.GetStored("gmod_wire_keyboard")
local key_settings = setmetatable({}, { __mode = "k" }) -- keyboard -> layout and leave key, which are settings of the player in the game
if keyboard then
	local Player = FindMetaTable("Player")
	local get_info, get_number = Player.GetInfo, Player.GetInfoNum
	local function get_setting(ply, name)
		local settings = IsValid(ply.WireKeyboard) and key_settings[ply.WireKeyboard]
		return settings and settings[name]
	end
	function Player:GetInfo(name, ...) return get_setting(self, name) or get_info(self, name, ...) end
	function Player:GetInfoNum(name, ...) return get_setting(self, name) or get_number(self, name, ...) end

	local think, attach, detach = keyboard.t.Think, keyboard.t.PlayerAttach, keyboard.t.PlayerDetach
	local function tell_user(ent)
		keyboards.on_user(ent:EntIndex(), IsValid(ent.ply) and ent.ply:EntIndex() or nil, ent.Locked == true)
	end
	function keyboard.t:PlayerAttach(ply)
		attach(self, ply)
		tell_user(self)
	end
	function keyboard.t:PlayerDetach()
		detach(self)
		tell_user(self)
	end
	-- Keys have the numbers of the American layout here, wherever they are. In the game a Y is a Y also if the key is at another place, as on a German keyboard
	local keys_of = {} -- layout -> what a key types -> its number
	local function find_key(layout, value)
		if not keys_of[layout] then
			keys_of[layout] = {}
			for key, typed in pairs(Wire_Keyboard_Remap[layout] and Wire_Keyboard_Remap[layout].normal or {}) do keys_of[layout][typed] = key end
		end
		return keys_of[layout][value]
	end
	function keyboard.t:Think()
		local ply = self.ply
		if not IsValid(ply) then return think(self) end
		ply.keystate = ply.keystate or {}
		local values = keyboards.get_held(self:EntIndex())
		if not values then return think(self) end
		local held, layout = {}, ply:GetInfo("wire_keyboard_layout", "American")
		for _, value in ipairs(values) do
			local key = find_key(layout, value)
			if key then held[key] = true end
		end
		local keystate = ply.keystate
		ply.keystate = held
		local result = think(self)
		ply.keystate = keystate
		return result
	end
end
function parts.set_keyboard(ent, layout, leave_key)
	key_settings[ent] = { wire_keyboard_layout = layout, wire_keyboard_leavekey = leave_key and _G["KEY_" .. leave_key:upper()] or -1 }
end
function parts.restore_keyboard(ent, text, is_locked, ply)
	ent.OutputString, ent.Locked = text, is_locked
	if ply then ent:PlayerAttach(ply) end
end
function parts.attach_player(ent, ply) ent:PlayerAttach(ply) end
function parts.detach_player(ent) ent:PlayerDetach() end

--- Data Transferer and Satellite Dish: the page says what the beam hits, as there is nothing solid here, and which dish belongs to whom

local function link_dish(ent, transmitter)
	if ent.Transmitter == transmitter and (transmitter == nil or IsValid(transmitter)) then return end
	if transmitter then ent:LinkEnt(transmitter) else ent:UnlinkEnt() end
end
parts.link_dish = link_dish

local laser = scripted_ents.GetStored("gmod_wire_data_transferer")
if laser then
	local sender -- the one that looks for what it hits now
	local trace_line = util.TraceLine
	function util.TraceLine(data, ...)
		if not sender then return trace_line(data, ...) end
		local target, transmitter = beams.find(sender:EntIndex())
		sender = nil
		local ent = target and Entity(target) or NULL
		if target and ent.LinkEnt then link_dish(ent, transmitter and Entity(transmitter) or nil) end
		return { Entity = ent, Hit = target ~= nil }
	end
	local was_active = setmetatable({}, { __mode = "k" })
	local function tell_active(ent)
		if was_active[ent] == ent.Activated then return end
		was_active[ent] = ent.Activated
		beams.on_active(ent:EntIndex(), ent.Activated)
	end
	local think, receive = laser.t.Think, laser.t.ReceiveValue
	function laser.t:Think()
		sender = self
		local result = think(self)
		sender = nil
		tell_active(self)
		return result
	end
	function laser.t:ReceiveValue(...)
		receive(self, ...)
		tell_active(self)
	end
end
function parts.get_beam_length(ent) return ent:GetBeamLength() end
function parts.set_beam_length(ent, length) ent:SetBeamLength(length) end
return parts
`;

const toList = (ref) => ref.entries().sort(([a], [b]) => a - b).map(([, value]) => value);

/**
 * Prepares the server for parts.
 * @param {import("../glua/game/realm.js").Realm} realm after startWiremod()
 * @returns {Record<string, import("../glua/lua_state.js").LuaRef>} functions for LuaPart
 */
export function startParts(realm) {
  const { entities } = realm.world;
  const findPlace = (index, text, rayIndex, write) => {
    const disk = entities.getById(index), place = text.split(".").map(Number), [sector, track, stack] = place;
    if (rayIndex !== undefined) entities.getById(rayIndex).logJob({ write, sector, track, stack, disk });
    return { disk, place };
  };
  const readSector = (index, text, rayIndex, knownRevision) => {
    const { disk, place } = findPlace(index, text, rayIndex, false), block = disk.readSector(...place), { memoryRevision } = disk;
    if (!block) return undefined;
    return memoryRevision === knownRevision ? memoryRevision : new LuaResults(memoryRevision, block);
  };
  const writeSector = (index, text, rayIndex, cells) => {
    const { disk, place } = findPlace(index, text, rayIndex, true);
    disk.writeSector(...place, toList(cells));
  };
  const isHeld = (index) => entities.getById(index).isHeld;
  const onSwitched = (index, isOn) => entities.getById(index).onSwitched(isOn);
  const onLinked = (index, otherIndex, pairId) => entities.getById(index).onLinked(otherIndex === undefined ? null : entities.getById(otherIndex), pairId ?? null);
  const cells = {
    read: (index, address) => entities.getById(index).readMemory(address),
    write: (index, address, value) => entities.getById(index).storeCell(address, value),
    replaced: (index, input, size) => entities.getById(index).onMemoryReplaced(input, size)
  };
  const ropes = {
    broken: (index) => entities.getById(index)?.onWeldBroken(),
    far_socket: (index) => entities.getById(index)?.getFarSocket()?.entIndex,
    cord_plug: (index) => entities.getById(index)?.getCordPlug()?.entIndex
  };
  const keyboards = {
    on_user: (index, ply, isLocked) => entities.getById(index)?.onUser(ply === undefined ? null : entities.getById(ply), isLocked),
    get_held: (index) => entities.getById(index).getHeldValues()
  };
  const beams = {
    find: (index) => {
      const { target } = entities.getById(index).getBeam() ?? {};
      return target ? new LuaResults(target.entIndex, target.transmitter?.entIndex) : undefined;
    },
    on_active: (index, isActive) => entities.getById(index)?.onActive(isActive)
  };
  const [functions] = realm.run(PARTS, "=parts", readSector, writeSector, realm.hostFunction("next_think"), isHeld, onSwitched, onLinked, cells, ropes, keyboards,
    beams);
  return Object.fromEntries(functions.entries());
}

export class LuaPart {
  #addon;
  #entity;
  #sides; // { realm, functions } of the server and of the client

  /**
   * @param {import("../glua/lua_addon.js").LuaAddon} addon
   * @param {object} entity whose class runs in both sides
   * @param {{ realm: import("../glua/game/realm.js").Realm, functions: object }[]} sides the server and the client, functions: from startParts() and
   *   startScreens()
   */
  constructor(addon, entity, sides) {
    this.#addon = addon;
    this.#entity = entity;
    this.#sides = sides;
    this.call("set_owner");
  }

  get entity() {
    return this.#entity;
  }

  /** The realm of a side. */
  getRealm(side) {
    return this.#sides[side].realm;
  }

  /** Calls a function of a side with the entity. Entities of the world have to go through getRealm().getEntity(). @returns {Array} its results */
  callSide(side, name, ...args) {
    const { realm, functions } = this.#sides[side];
    return realm.protect(() => functions[name].call(realm.getEntity(this.#entity), ...args)) ?? [];
  }

  /** The same for the server. @returns {any} the first result */
  call(name, ...args) {
    return this.callSide(0, name, ...args)[0];
  }

  /** ENT:Setup(), colors are lists. */
  setUp(...args) {
    this.call("set_up", ...args);
  }

  /** An input of the entity has got a value. */
  triggerInput(name) {
    this.#addon.triggerInput(this.#entity, name);
  }

  readCell(address) {
    return this.#addon.readCell(this.#entity, address);
  }

  writeCell(address, value) {
    return this.#addon.writeCell(this.#entity, address, value);
  }
}
