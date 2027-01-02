const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./data_files-BmGH_ZvV.js","./data_files-BBX4jKLG.js","./rolldown-runtime-Bl3UH0_7.js","./byte_text-y9CXVzI7.js","./classPrivateFieldGet2-BvKIeEfJ.js","./byte_text-DrDzsW_X.js"])))=>i.map(i=>d[i]);
import{t as e}from"./rolldown-runtime-Bl3UH0_7.js";import{n as t,o as n,r}from"./wire_api-CdkdFWkF.js";import{t as i}from"./lua_addon-zWbTURXk.js";import{s as a}from"./files-B1Qg9aZZ.js";import{n as o,t as s}from"./classPrivateMethodInitSpec-DKN3QWW-.js";import{i as c,n as l,r as u,t as d}from"./classPrivateFieldGet2-BvKIeEfJ.js";import{t as f}from"./preload-helper-TW6YrxW9.js";var p=`gmod_wire_expression2`,m=new Set([`gmod_wire_cd_disk`,`gmod_wire_cd_lock`,`gmod_wire_cd_ray`,`gmod_wire_indicator`,`gmod_wire_value`,`gmod_wire_button`,`gmod_wire_twoway_radio`,`gmod_wire_dhdd`,`gmod_wire_plug`,`gmod_wire_socket`,`gmod_wire_keyboard`,`gmod_wire_data_transferer`,`gmod_wire_data_satellitedish`]),findClass=({scripts:e},t)=>[`${t}.lua`,`${t}/init.lua`].find(t=>e.has(`entities/${t}`)),hasClass=(e,t)=>findClass(e,t)!==void 0,h=String.raw`
-- Types that only the game has get a number of their own, so that tables can have them as keys
local unknown_type = 5000
setmetatable(_G, { __index = function(_, key)
	if not isstring(key) or not key:find("^TYPE_") then return end
	unknown_type = unknown_type + 1
	rawset(_G, key, unknown_type)
	return unknown_type
end })

-- All extensions are on, as in the E2 of this project. The game keeps in this table which ones the admin wants
local EXTENSIONS = { "constraintcore", "effects", "gtable", "http", "propcore", "remoteupload", "wiring" }
sql = { SQLStr = function(text) return "'" .. tostring(text) .. "'" end }
function sql.Query(query)
	if not query:find("^SELECT %* FROM wire_expression2_extensions") then return end
	local rows = {}
	for i, name in ipairs(EXTENSIONS) do rows[i] = { name = name, enabled = "1" } end
	return rows
end
cookie = { GetString = function() end, Set = function() end }
gmod = { GetGamemode = function() return { Name = "Sandbox" } end }
for i, name in ipairs({ "RED", "YELLOW", "GREEN", "MECH", "ANTLION", "ZOMBIE", "ANTLION_WORKER" }) do _G["BLOOD_COLOR_" .. name] = i - 1 end
DONT_BLEED, FCVAR_NOTIFY, EF_NOFLASHLIGHT = -1, 256, 8192
duplicator.RegisterEntityClass = duplicator.RegisterEntityClass or function() end
scripted_ents.GetStored("base_gmodentity").t.Think = function() end

for name, default in pairs({ sv_lan = 1 }) do if not GetConVar(name) then CreateConVar(name, default) end end

-- What this world does not have. A chip that needs it stops with an error that says so
local function unsupported(class, names)
	local meta = FindMetaTable(class)
	for name in names:gmatch("%S+") do
		if meta[name] == nil then meta[name] = function() error(class .. ":" .. name .. "() is not supported here", 2) end end
	end
end
unsupported("Entity", "GetBloodColor SetBloodColor GetEditingData GetKeyValues GetMaterialType GetNetworkKeyValue SetNetworkKeyValue "
	.. "GetGroundSpeedVelocity TakeDamage")
unsupported("Player", "GiveAmmo HasWeapon RemoveAllAmmo RemoveAmmo SelectWeapon SetPlayerColor")
function GAMEMODE:PlayerSpawnObject() return true end

-- What files leave for the first tick is done before any chip runs, see startWiremod()
local simple_timer, first_tick = timer.Simple, {}
function timer.Simple(delay, fn)
	if delay == 0 then first_tick[#first_tick + 1] = fn else simple_timer(delay, fn) end
end
function wire_finish_start()
	wire_finish_start, timer.Simple = nil, simple_timer
	for _, fn in ipairs(first_tick) do ProtectedCall(fn) end
	if SERVER then
		for _, ply in ipairs(player.GetAll()) do hook.Run("PlayerInitialSpawn", ply, false) end
	end
end

-- Messages to the client as of old. JavaScript can take one: it gets the name and a list of values. All others go to the other side with those of net
local take_message = ...
local OLD_MESSAGE = "UserMessage"
util.AddNetworkString(OLD_MESSAGE)
local old_kinds = { Char = { "Int", 8 }, Short = { "Int", 16 }, Long = { "Int", 32 }, VectorNormal = { "Normal" } }
for name in ("Angle Bool Entity Float String Vector"):gmatch("%S+") do old_kinds[name] = { name } end
local message
umsg = { PoolString = function() end }
function umsg.Start(name, players) message = { name = name, players = players, values = {} } end
function umsg.End()
	local name, players, values = message.name, message.players, {}
	local written = message.values
	message = nil
	for i, item in ipairs(written) do values[i] = isentity(item.value) and item.value:EntIndex() or item.value end
	if take_message and take_message(name, values) then return end
	net.Start(OLD_MESSAGE)
	net.WriteString(name)
	for _, item in ipairs(written) do net["Write" .. item.kind[1]](item.value, item.kind[2]) end
	if players == nil then net.Broadcast() else net.Send(players) end
end
local reader, old_hooks = {}, {}
for name, kind in pairs(old_kinds) do
	umsg[name] = function(value) message.values[#message.values + 1] = { kind = kind, value = value } end
	local read = net["Read" .. kind[1]]
	reader["Read" .. name] = function() return read(kind[2]) end
end
usermessage = {}
function usermessage.Hook(name, fn, ...) old_hooks[name] = { fn, ... } end
if CLIENT then
	net.Receive(OLD_MESSAGE, function()
		local hooked = old_hooks[net.ReadString()]
		if hooked then hooked[1](reader, unpack(hooked, 2)) end
	end)
end
`,g=String.raw`
if not wire_load_class then
	function wire_load_class(name, base, path)
		ENT = { ClassName = name, Base = base, Folder = "entities/" .. name }
		include("entities/" .. path)
		scripted_ents.Register(ENT, name)
		ENT = nil
	end
end
include("autorun/netstream.lua")
for _, name in ipairs({ "wireshared", "wirenet", "timedpairs", "von", "wiremonitors", "gpulib" }) do include("wire/" .. name .. ".lua") end
if SERVER then
	include("wire/server/wirelib.lua")
	include("wire/server/debuggerlib.lua")
end
`,_=e(e=>`
setmetatable(WireGPU_Monitors, { __index = function(monitors) return rawget(monitors, "models/hunter/plates/plate1x1.mdl") end })
-- No model has buttons of its own, see gmod_wire_interactiveprop.lua
function WireLib.IsValidInteractiveModel() return false end
function WireLib.GetInteractiveModel() end
-- Lines from an entity to those that are linked with it, for the tools of the game
function WireLib.SendMarks() end
for _, name in ipairs({ "gmod_wire_egp", "gmod_wire_egp_hud", "gmod_wire_digitalscreen", "gmod_wire_consolescreen" }) do wire_load_class(name, "base_wire_entity", name .. "/${e}") end
for _, name in ipairs({ "gmod_wire_screen", "gmod_wire_textscreen" }) do wire_load_class(name, "base_wire_entity", name .. ".lua") end`,`SCREENS`),v=String.raw`
local find_kept, keep = ...
local include_file = include
function include(path)
	local result = include_file(path)
	if path == "extpp.lua" then
		include = include_file
		local preprocess = E2Lib.ExtPP.Pass2
		function E2Lib.ExtPP.Pass2(contents, name)
			local kept = find_kept(name)
			if kept ~= nil then return kept end
			kept = preprocess(contents, name)
			keep(name, kept)
			return kept
		end
	end
	return result
end
`,y=String.raw`
wire_load_class("base_wire_entity", "base_gmodentity", "base_wire_entity.lua")
${_(`init.lua`)}
wire_load_class("gmod_wire_hologram", "base_anim", "gmod_wire_hologram.lua")
-- Screens are empty at the start, so the player who is there does not have to get what is on them
hook.Remove("PlayerInitialSpawn", "EGP_SpawnFunc")
for _, item in ipairs(...) do wire_load_class(item[1], "base_wire_entity", item[2]) end
wire_load_class("${p}", "base_wire_entity", "${p}/init.lua")
wire_load_class = nil
`,b=String.raw`
registerCallback = function() end -- of the editor
WireLib.AddNotify = function() end -- an error is on the card of the chip, and in the console
-- Instead of wire/client/cl_wirelib.lua, which also draws wires and menus
WireLib.Net.Trivial.Receive("notify", function()
	net.ReadUInt(4)
	local color = net.ReadBool() and net.ReadColor(false) or Color(255, 255, 255)
	local text = util.Decompress(net.ReadData(net.ReadUInt(11)))
	if net.ReadBool() then chat.AddText(color, text) else MsgC(color, text, "\n") end
end)
E2Lib = E2Lib or {}
include("entities/${p}/core/e2lib.lua")
include("entities/${p}/core/cl_debug.lua")
include("entities/${p}/core/cl_files.lua")
wire_load_class("base_wire_entity", "base_gmodentity", "base_wire_entity.lua")
${_(`cl_init.lua`)}
wire_load_class = nil
`;function startWiremod(e,{isServer:t=!0,usesPorts:n=!0,onMessage:r,preprocessed:i=new Map}={}){if(!e.scripts.has(`entities/${p}/init.lua`))throw Error(`The files of Wiremod are missing`);if(e.run(h,`=boot`,r),e.run(g,`=wiremod`),t){n&&e.usePorts();let getCode=t=>e.scripts.get(t);e.run(v,`=wiremod`,e=>{let t=i.get(e);return t&&t.code===getCode(e)?t.result:void 0},(e,t)=>void i.set(e,{code:getCode(e),result:t})),e.run(y,`=wiremod`,[...m].filter(t=>hasClass(e,t)).map(t=>[t,findClass(e,t)]))}else e.run(b,`=wiremod`);e.runHook(`Initialize`),e.runHook(`InitPostEntity`),e.run(`wire_finish_start()`,`=wiremod`)}var prepareScript=e=>e.replace(/\bDEFINE_BASECLASS\s*\(([^)]*)\)/g,`local BaseClass = baseclass.Get($1)`),x={Preprocessor:`Preprocessor Error`,Tokenizer:`Tokenizer Error`,Parser:`Parser Error`,Compiler:`Compiler Error`},S=/^Expression 2 \(.*?\): (?:(?:Runtime|Internal) error '(.*)' at line (-?\d+), char (-?\d+)|(.*) \(at line (\d+), char (\d+)\))$/s;function formatCheckError({stage:e,message:t,line:n,column:r,file:i}){let a=n===null?``:`Line ${n}, Col ${r}: `;return`${i?`(${i}) `:``}[${x[e]??`Compiler Error`}] ${a}${t}`}function formatRunError(e){let[,t,n,r,i,a,o]=S.exec(e)??[];return n&&Number(n)<1?`[E2 Error] ${t}`:n?`[E2 Error] (${n}:${r}) ${t}`:a?`[E2 Error] (${a}:${o}) ${i}`:e.replace(/^Expression 2 \(.*?\): /s,``)}var C=new WeakMap,w=new WeakMap,T=new WeakMap,E=new WeakMap,D=new WeakMap,O=new WeakMap,k=new WeakMap,A=new WeakSet,LuaChip=class{constructor(e,t,n){s(this,A),o(this,`isLua`,!0),o(this,`isStarting`,!1),o(this,`lastError`,null),c(this,C,void 0),c(this,w,void 0),c(this,T,void 0),c(this,E,!1),c(this,D,``),c(this,O,!1),c(this,k,!1),l(C,this,e),l(w,this,t),l(T,this,n),t.onInputChange=n=>{d(k,this)&&e.triggerInput(t,n)},t.readCell=n=>d(k,this)?e.readCell(t,n):null,t.writeCell=(n,r)=>d(k,this)&&e.writeCell(t,n,r)}get load(){return d(k,this)?d(C,this).describe(d(w,this)):null}get isRunning(){return this.load?.isRunning??!1}async upload(e,t,{path:n=``,variables:r=null}={}){if(await u(A,this,_add).call(this),d(O,this)||!d(w,this).valid)return;this.lastError=null,l(D,this,``),l(E,this,!0);try{r?d(C,this).paste(d(w,this),e,t,n,r):d(C,this).upload(d(w,this),e,t,n)}finally{l(E,this,!1)}if(!d(D,this))return;let{error:i}=d(D,this).startsWith(`Expression 2 (`)?{}:d(C,this).check(e,t);throw this.lastError=Error(i?formatCheckError(i):formatRunError(d(D,this))),this.lastError}readCode(){return d(C,this).readCode(d(w,this))}readWarnings(){let{code:e,files:t}=this.readCode();return d(C,this).check(e,t).warnings}readVariables(){return d(k,this)?d(C,this).readVariables(d(w,this)):{}}finishDupe(){d(C,this).finishPaste([d(w,this)])}think(){d(k,this)&&d(C,this).think(d(w,this))}fail(){}stop(){d(O,this)||(l(O,this,!0),d(k,this)&&d(C,this).stop(d(w,this)),l(k,this,!1))}};async function _add(){if(!d(k,this)&&(await d(C,this).start(),!d(O,this)&&d(w,this).valid)){this.isStarting=!0;try{d(C,this).addEntity(d(w,this),{onError:({message:e})=>{d(E,this)?d(D,this)||l(D,this,e):d(O,this)||(this.lastError=Error(formatRunError(e)),d(T,this).onError(this.lastError))},onSetup:()=>{!d(E,this)&&!d(O,this)&&d(T,this).onNewCode()}}),l(k,this,!0)}finally{this.isStarting=!1}}}var j=String.raw`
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
`,M=e(e=>e.entries().sort(([e],[t])=>e-t).map(([,e])=>e),`toList`);function startParts(e){let{entities:t}=e.world,findPlace=(e,n,r,i)=>{let a=t.getById(e),o=n.split(`.`).map(Number),[s,c,l]=o;return r!==void 0&&t.getById(r).logJob({write:i,sector:s,track:c,stack:l,disk:a}),{disk:a,place:o}},readSector=(e,t,r,i)=>{let{disk:a,place:o}=findPlace(e,t,r,!1),s=a.readSector(...o),{memoryRevision:c}=a;if(s)return c===i?c:new n(c,s)},writeSector=(e,t,n,r)=>{let{disk:i,place:a}=findPlace(e,t,n,!0);i.writeSector(...a,M(r))},isHeld=e=>t.getById(e).isHeld,onSwitched=(e,n)=>t.getById(e).onSwitched(n),onLinked=(e,n,r)=>t.getById(e).onLinked(n===void 0?null:t.getById(n),r??null),[r]=e.run(j,`=parts`,readSector,writeSector,e.hostFunction(`next_think`),isHeld,onSwitched,onLinked,{read:(e,n)=>t.getById(e).readMemory(n),write:(e,n,r)=>t.getById(e).storeCell(n,r),replaced:(e,n,r)=>t.getById(e).onMemoryReplaced(n,r)},{broken:e=>t.getById(e)?.onWeldBroken(),far_socket:e=>t.getById(e)?.getFarSocket()?.entIndex,cord_plug:e=>t.getById(e)?.getCordPlug()?.entIndex},{on_user:(e,n,r)=>t.getById(e)?.onUser(n===void 0?null:t.getById(n),r),get_held:e=>t.getById(e).getHeldValues()},{find:e=>{let{target:r}=t.getById(e).getBeam()??{};return r?new n(r.entIndex,r.transmitter?.entIndex):void 0},on_active:(e,n)=>t.getById(e)?.onActive(n)});return Object.fromEntries(r.entries())}var N=new WeakMap,P=new WeakMap,F=new WeakMap,LuaPart=class{constructor(e,t,n){c(this,N,void 0),c(this,P,void 0),c(this,F,void 0),l(N,this,e),l(P,this,t),l(F,this,n),this.call(`set_owner`)}get entity(){return d(P,this)}getRealm(e){return d(F,this)[e].realm}callSide(e,t,...n){let{realm:r,functions:i}=d(F,this)[e];return r.protect(()=>i[t].call(r.getEntity(d(P,this)),...n))??[]}call(e,...t){return this.callSide(0,e,...t)[0]}setUp(...e){this.call(`set_up`,...e)}triggerInput(e){d(N,this).triggerInput(d(P,this),e)}readCell(e){return d(N,this).readCell(d(P,this),e)}writeCell(e,t){return d(N,this).writeCell(d(P,this),e,t)}},I=512,L=String.raw`
local get_cursor = ...

-- The view of the player is not there, but the pointer of the page is. So the original code gets somebody who looks at this place from right in front of it
local cursor = EGP.EGPCursor
function EGP:EGPCursor(screen, ply)
	if not self:ValidEGP(screen) or not IsValid(ply) or not ply:IsPlayer() then return cursor(self, screen, ply) end
	local monitor = WireGPU_Monitors[screen:GetModel()]
	local pos, angles = screen:LocalToWorld(monitor.offset), screen:LocalToWorldAngles(monitor.rot)
	local eyes, direction = pos, angles:Up()
	local x, y = get_cursor(screen:EntIndex())
	if x then
		local height = monitor.RS * 1024
		eyes = LocalToWorld(Vector((x / 512 - 0.5) * height / monitor.RatioX, (0.5 - y / 512) * height, 50), angle_zero, pos, angles)
		direction = -direction
	end
	local function yes() return true end
	return cursor(self, screen, {
		IsValid = yes, IsPlayer = yes, GetShootPos = function() return eyes end, GetAimVector = function() return direction end
	})
end

local screens = {}
function screens.set_translucent(screen, is_translucent)
	screen:SetTranslucent(is_translucent)
	if screen.GPU then screen.GPU.translucent = is_translucent end
end
if SERVER then
	function screens.get_size(screen) return screen.ScreenWidth, screen.ScreenHeight end
	function screens.is_on_hud(screen, ply) return screen.Users ~= nil and screen.Users[ply] == true end
	return screens
end

local hud_revision, hud_screens = 0, setmetatable({}, { __mode = "k" })
local function change_hud() hud_revision = hud_revision + 1 end
local connect = net.Receivers["egp_hud_use"]
net.Receive("EGP_HUD_Use", function(...)
	change_hud()
	connect(...)
end)
-- Changes when the HUD of the player has to be drawn again
function screens.get_hud_revision()
	for screen in pairs(hud_screens) do
		for _, object in ipairs(screen:IsValid() and screen.RenderTable or {}) do
			if object.NeedsConstantUpdate then change_hud() return hud_revision end
		end
	end
	return hud_revision
end

-- Some work has a limit of time for each frame, as a part of what the frame takes. The Lua of the game does several times as much in it: with less a queue of pixels
-- never gets empty, which does not happen in the game
local SLOWNESS = 6
local function with_time_for_slow_lua(fn)
	return function(...)
		local real = RealFrameTime
		RealFrameTime = function() return real() * SLOWNESS end
		ProtectedCall(fn, ...)
		RealFrameTime = real
	end
end
-- class -> what its picture needs: get_size(screen) gives the width and the height of what it draws, and pixels for each unit
local KINDS = {
	gmod_wire_egp = { get_size = function() return 512, 512, 1 end, is_changed = function(screen) return screen.NeedsUpdate == true end },
	gmod_wire_textscreen = { get_size = function() return 1024, 1024, 1 end },
	gmod_wire_consolescreen = {
		get_size = function() return 1024, 1024, 1 end,
		is_changed = function(screen) return screen.NeedRefresh or screen.FrameNeedsFlash end -- what blinks counts the time while it is drawn
	},
	gmod_wire_digitalscreen = {
		get_size = function(screen) return math.Clamp(screen.ScreenWidth, 1, 512), math.Clamp(screen.ScreenHeight, 1, 512), 1 end,
		start = function(screen) screen.Think, screen.Draw = with_time_for_slow_lua(screen.Think), with_time_for_slow_lua(screen.Draw) end
	},
	-- This one draws itself in every frame
	gmod_wire_screen = {
		get_size = function() return 188, 188, 5 end,
		start = function(screen)
			local draw = screen.Draw
			function screen:Draw(...)
				self.drawn_values = self:describe_values()
				if self:GetDisplayA() ~= "" then draw(self, ...) end -- or the server has not told it yet
			end
			function screen:describe_values()
				local values = {}
				for i, name in ipairs({ "SingleValue", "SingleBigFont", "LeftAlign", "Floor", "FormatNumber", "FormatTime", "TextA", "TextB", "DisplayA", "DisplayB" }) do
					values[i] = tostring(self["Get" .. name](self))
				end
				return table.concat(values, "\0")
			end
		end,
		is_changed = function(screen) return screen.drawn_values ~= screen:describe_values() end
	}
}

-- It is drawn on a plane at the middle of the world, see host.draw_plane()
function screens.lay_down(screen)
	local kind = KINDS[screen:GetClass()]
	if kind and kind.start then kind.start(screen) end
	if screen.IsEGP then
		hud_screens[screen] = true
		local update = screen.EGP_Update
		function screen:EGP_Update(...)
			change_hud()
			return update(self, ...)
		end
	end
	if not screen.GPU then return end
	function screen.GPU:GetInfo() return { RS = 0.5, RatioX = 1 }, Vector(), Angle() end
	-- The colors of the render target are already as strong as their opacity says
	local draw = screen.GPU.Render
	function screen.GPU:Render(...)
		render.OverrideBlend(true, BLEND_ONE, BLEND_ONE_MINUS_SRC_ALPHA, BLENDFUNC_ADD)
		draw(self, ...)
		render.OverrideBlend(false)
	end
end
function screens.is_changed(screen)
	local is_changed = KINDS[screen:GetClass()].is_changed
	if is_changed then return is_changed(screen) end
	return screen.NeedRefresh == true
end
function screens.get_picture_size(screen) return KINDS[screen:GetClass()].get_size(screen) end

-- A screen that nobody sees is not drawn, but others can have it as their material
local set_material, updated = EGP.SetMaterial, {}
function EGP:SetMaterial(material, ...)
	if isentity(material) and material:IsValid() and material.GPU and material.NeedsUpdate and not updated[material] then
		updated[material] = true
		ProtectedCall(material._EGP_Update, material)
		updated[material] = nil
	end
	return set_material(self, material, ...)
end
return screens
`;function startScreens(e,t){let[r]=e.run(L,`=screens`,e=>new n(...t(e)??[]));return Object.fromEntries(r.entries())}var R=new WeakSet,LuaScreen=class extends LuaPart{constructor(...e){super(...e),s(this,R),this.callSide(1,`lay_down`)}get size(){return this.callSide(0,`get_size`)}setTranslucent(e){for(let t of[0,1])this.callSide(t,`set_translucent`,e)}get isChanged(){return this.callSide(1,`is_changed`)[0]??!1}draw(e){u(R,this,_draw).call(this,e,`draw_plane`,this.entity.entIndex,I,...this.callSide(1,`get_picture_size`))}get isOnHud(){let e=this.getRealm(0);return this.call(`is_on_hud`,e.getEntity(e.world.localPlayer))??!1}get hudRevision(){return this.callSide(1,`get_hud_revision`)[0]}drawHud(e){u(R,this,_draw).call(this,e,`draw_hud`)}};function _draw(e,t,...n){let r=this.getRealm(1);r.canvas=e,r.callHost(t,...n),r.canvas=null}var z,B=0x40000000,V=new Set([`gmod_wire_egp`,`gmod_wire_egp_hud`,`gmod_wire_screen`,`gmod_wire_textscreen`,`gmod_wire_digitalscreen`,`gmod_wire_consolescreen`]),H=`e2files/`,U=String.raw`
local report, pack_value, unpack_value, to_entity = ...

-- What JavaScript wants to know of a chip goes around the functions of its class, so this works for all chips
local class = scripted_ents.GetStored("gmod_wire_expression2").t
local initialize, show_error, setup = class.Initialize, class.Error, class.Setup
function class:Initialize()
	self.player = self:CPPIGetOwner()
	self:SetPlayer(self.player)
	return initialize(self)
end
function class:Error(message, overlay, ...)
	local is_first = not self.error
	local result = show_error(self, message, overlay, ...)
	if is_first or self.is_compiling then report("error", self:EntIndex(), tostring(message)) end
	return result
end
function class:Setup(code, files, ...)
	self.is_compiling = true
	local result = setup(self, code, files, ...)
	self.is_compiling = nil
	report("setup", self:EntIndex())
	return result
end

-- Props stay when a chip gets another code. In the game the player can undo them then, here they go with the chip
local destruct, on_remove = class.Destruct, class.OnRemove
local props_of = setmetatable({}, { __mode = "k" })
function class:Destruct()
	local data = self.context and self.context.data
	destruct(self)
	props_of[self] = props_of[self] or {}
	for prop in pairs(data and data.spawnedProps or {}) do props_of[self][prop] = true end
end
function class:OnRemove(...)
	on_remove(self, ...)
	for prop in pairs(props_of[self] or {}) do if prop:IsValid() then prop:Remove() end end
end

-- Values of variables: { name, type, value } for each
local function pack_all(chip)
	local kinds, list = {}, {}
	for name, var in pairs(chip.globvars or {}) do kinds[name] = var.type end
	for _, ports in ipairs({ chip.persists, chip.inports, chip.outports }) do
		for name, kind in pairs(ports[3]) do kinds[name] = kind end
	end
	for name, kind in pairs(kinds) do
		local value = chip.GlobalScope[name]
		if value ~= nil then list[#list + 1] = { name, kind, (pack_value(kind, value)) } end
	end
	return list
end
local function pack_variables(chip)
	local list = {}
	for _, ports in ipairs({ chip.outports, chip.persists }) do
		for name, kind in pairs(ports[3]) do
			for _, key in ipairs({ name, "$" .. name }) do
				local value = chip.GlobalScope[key]
				if value ~= nil then list[#list + 1] = { key, kind, (pack_value(kind, value)) } end
			end
		end
	end
	return list
end

local chips = {}
local function copy(files)
	local list = {}
	for path, code in pairs(files) do list[path] = code end
	return list
end
function chips.upload(chip, code, files, path) chip:Setup(code, copy(files), nil, true, path) end
-- As MakeWireExpression2() and ENT:ApplyDupeInfo() do it with a chip out of a dupe
function chips.paste(chip, code, files, path, variables)
	chip.duped, chip.buffer, chip.original, chip.inc_files, chip.filepath = true, code, code, copy(files), path
	chip.dupevars = {}
	for _, item in ipairs(variables) do chip.dupevars[item[1]] = unpack_value(item[2]) end
	chip.script = nil
	chip:ApplyDupeInfo(chip.player, chip, {}, to_entity, to_entity)
end
function chips.stop(chip)
	chip.removing = true
	chip:Destruct()
	chip.error = true -- nothing executes it any more
end
function chips.think(chip) if not chip.error then chip:Think() end end
function chips.describe(chip)
	local context = chip.context
	return chip.name, not chip.error and context ~= nil, context and context.prfbench or 0, context and context.prfcount or 0, context and context.timebench or 0
end
function chips.read_code(chip) return chip.original or "", copy(chip.inc_files or {}), chip.filepath end
function chips.read_all(chip) return chip.context and chip.outports and pack_all(chip) or {} end
function chips.read_variables(chip) return chip.context and chip.outports and pack_variables(chip) or {} end

-- Compiles a code without a chip. Returns nil, or what is wrong: { stage, message, line, column, file }, and the warnings: { message, line, column }
local function to_place(stage, err, path)
	local trace = err.trace
	return { stage, tostring(err.message), trace and trace.start_line or false, trace and trace.start_col or false, path or false }
end
local function add_warnings(list, warnings)
	for _, warning in ipairs(warnings or {}) do
		local trace = warning.trace
		list[#list + 1] = { tostring(warning.message), trace and trace.start_line or false, trace and trace.start_col or false }
	end
end
local function parse(code, directives, path)
	local is_fine, found, text, preprocessor = E2Lib.PreProcessor.Execute(code, directives)
	if not is_fine then return to_place("Preprocessor", found[1], path) end
	local has_tokens, tokens, tokenizer = E2Lib.Tokenizer.Execute(text)
	if not has_tokens then return to_place("Tokenizer", tokens[1], path) end
	local has_tree, tree, variables, _, parser = E2Lib.Parser.Execute(tokens)
	if not has_tree then return to_place("Parser", tree, path) end
	return nil, tree, variables, found, { preprocessor, tokenizer, parser }
end
function chips.check(code, files)
	local warnings, scripts = {}, {}
	local err, tree, variables, directives, stages = parse(code)
	if err then return err, warnings end
	for _, stage in ipairs(stages) do add_warnings(warnings, stage.warnings) end
	for path, text in pairs(files) do
		local include_error, include_tree, include_variables = parse(text, directives, path)
		if include_error then return include_error, warnings end
		scripts[path] = { include_tree, nil, include_variables }
	end
	local is_fine, script, compiler = E2Lib.Compiler.Execute(tree, directives, variables, scripts)
	if not is_fine then return to_place("Compiler", script), warnings end
	add_warnings(warnings, compiler.warnings)
	return nil, warnings
end
return chips
`,toList=e=>e.entries().sort(([e],[t])=>e-t).map(([,e])=>e),W=new WeakMap,G=new WeakMap,K=new WeakMap,q=new WeakMap,J=new WeakMap,Y=new WeakMap,X=new WeakMap,Z=new WeakMap,Q=new WeakSet,Wiremod=class extends i{constructor({e2Files:e=null,onFileWritten=()=>{},onPrint:t=console.log,onError=()=>{},loadScripts:n,preprocessed:r=new Map,...i}){super({memoryLimit:B,onError,...i,onPrint:e=>{this.isStarted&&t(e)},loadScripts:async()=>new Map([...await n()].map(([e,t])=>[e,prepareScript(t)])),loadFiles:async()=>{let{DataFiles:t}=await f(async()=>{let{DataFiles:e}=await import(`./data_files-BmGH_ZvV.js`);return{DataFiles:e}},__vite__mapDeps([0,1,2,3,4]),import.meta.url),{encodeByteText:n,toLetters:r}=await f(async()=>{let{encodeByteText:e,toLetters:t}=await import(`./byte_text-DrDzsW_X.js`);return{encodeByteText:e,toLetters:t}},__vite__mapDeps([5,3,2]),import.meta.url);return l(K,this,new t([],(t,i,a)=>{if(i===null||!t.startsWith(H))return;let o=t.slice(8);e?.write(o,r(n(i)),a),onFileWritten(o)})),d(K,this)}}),s(this,Q),c(this,W,void 0),c(this,G,void 0),c(this,K,null),c(this,q,new Set),c(this,J,e=>u(Q,this,_startParts).call(this,[e])),c(this,Y,[]),c(this,X,void 0),c(this,Z,0),l(W,this,e),l(G,this,r),l(X,this,onError)}async startFor(e){if(this.isStarted||!e.some(({className:e})=>V.has(e)||m.has(e)))return;let t=d(Z,this);try{await this.start()}catch(e){t===d(Z,this)&&d(X,this).call(this,e.message)}}boot(e,t){startWiremod(e,{isServer:t,preprocessed:d(G,this),onMessage:(e,t)=>u(Q,this,_onOldMessage).call(this,e,toList(t))})}getFunctions(e){let[t]=e.run(U,`=chips`,(e,t,n)=>{let r=this.getEvents(t);e===`error`?r?.onError?.({message:n,traceback:``}):r?.onSetup?.()},...e.valueFunctions);return Object.fromEntries(t.entries())}onStart(){let{world:e}=this,{entities:t}=e,getCursor=n=>t.getById(n)?.getCursor?.(e.localPlayer),getShownCursor=e=>t.getById(e)?.cursor;l(Y,this,[[this.realm,getCursor],[this.client,getShownCursor]].map(([e,t])=>({realm:e,functions:startScreens(e,t)}))),Object.assign(d(Y,this)[0].functions,startParts(this.realm)),u(Q,this,_startParts).call(this,t.getAll()),t.onCreate.add(d(J,this))}close(){l(Z,this,d(Z,this)+1),this.world.entities.onCreate.delete(d(J,this));for(let e of d(q,this))e.original=null;d(q,this).clear(),super.close()}onServerMessage({name:e,bytes:t,bits:n}){if(e===`wire_expression2_request_file`)return u(Q,this,_loadFile).call(this,u(Q,this,_readText).call(this,{bytes:t,bits:n}));if(e===`wire_expression2_request_list`)return u(Q,this,_loadList).call(this,u(Q,this,_readText).call(this,{bytes:t,bits:n}))}createChip(e,t){return new LuaChip(this,e,t)}upload(e,t,n,r){this.call(`upload`,e,t,n,r)}paste(e,n,r,i,a){let o=a.map(({name:e,type:n,value:r})=>[e,t(n,r)]).filter(([,e])=>e!==void 0);this.call(`paste`,e,n,r,i,o)}stop(e){this.realm&&this.call(`stop`,e)}think(e){this.call(`think`,e)}describe(e){let[t=``,n=!1,r=0,i=0,a=0]=this.call(`describe`,e);return{name:t,isRunning:n,prfbench:r,prfcount:i,timebench:a}}readCode(e){let[t,n,r=``]=this.call(`read_code`,e);return{code:t,files:Object.fromEntries(n.entries()),path:r}}readVariables(e){return u(Q,this,_unpackVariables).call(this,this.call(`read_variables`,e)[0])}readAllVariables(e){return Object.fromEntries(Object.entries(u(Q,this,_unpackVariables).call(this,this.call(`read_all`,e)[0])).sort(([e],[t])=>e<t?-1:1))}check(e,t){let[n,r]=this.callUnsafe(`check`,e,t),toWarning=e=>({message:e.get(1),trace:e.get(2)?{startLine:e.get(2),startCol:e.get(3)}:null}),[i,a,o,s,c]=n?[1,2,3,4,5].map(e=>n.get(e)):[];return{error:n?{stage:i,message:a,line:o||null,column:s||null,file:c||``}:null,warnings:toList(r).map(toWarning)}}};z=Wiremod;function _startParts(e){let t=e.filter(({className:e})=>V.has(e)||m.has(e)&&hasClass(this.realm,e));for(let e of t)this.realm.protect(()=>this.addEntity(e,{}));for(let e of t)d(q,this).add(e),e.onRemove.add(()=>d(q,this).delete(e)),e.original=new(V.has(e.className)?LuaScreen:LuaPart)(this,e,d(Y,this))}function _readText(e){return this.realm.read(e,this.realm.readString)[0]??``}async function _loadFile(e){if(!d(W,this)||e.startsWith(`>`)||e.includes(`..`))return;let t=$._.call(z,e),n=await d(W,this).read(t);d(K,this).load(H+t,n==null?null:{data:typeof n==`string`?a(n):n,time:1})}async function _loadList(e){if(!d(W,this)||e.startsWith(`>`)||e.includes(`..`))return;let t=$._.call(z,e).replace(/[^/]*$/,``),n=new Set((await d(W,this).list(t)).map(e=>(H+e).toLowerCase()));for(let e of d(K,this).listAll())e.startsWith((H+t).toLowerCase())&&!e.endsWith(`/`)&&!n.has(e)&&d(K,this).load(e,null);for(let e of n)d(K,this).get(e)||d(K,this).load(e,{data:``,time:1})}function _onOldMessage(e,[t,n]){if(e!==`e2_remoteupload_request`)return!1;let{clock:r,entities:i}=this.world;return r.createTimer(0,()=>{let e=i.getById(t);e&&i.circuit?.uploadFile(e,n)}),!0}function _unpackVariables(e){let{entities:t}=this.world;return Object.fromEntries(toList(e).map(e=>{let[n,i,a]=[1,2,3].map(t=>e.get(t));return[n,r(i,a,e=>t.getById(e)??null)]}).filter(([,e])=>e!==null))}o(Wiremod,`noWebAssembly`,`The original E2 cannot run in this browser: it has no support of WebAssembly with exceptions`);var $={_:e=>e.replace(/\/+/g,`/`).replace(/^\//,``)};export{formatCheckError as n,Wiremod as t};