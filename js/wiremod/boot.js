// js/wiremod/boot.js
// Starts the original files of Wiremod in one side of the game, as its autorun/wire_load.lua does it, but only those that Expression 2 needs.
// What they want of the game beside what Starfall needs too comes first.

const CLASS = "gmod_wire_expression2";
/** Components whose original class runs on the server beside screens and chips, nothing of them is drawn. */
export const PART_CLASSES = new Set([
  "gmod_wire_cd_disk", "gmod_wire_cd_lock", "gmod_wire_cd_ray", "gmod_wire_indicator", "gmod_wire_value", "gmod_wire_button", "gmod_wire_twoway_radio",
  "gmod_wire_dhdd", "gmod_wire_plug", "gmod_wire_socket", "gmod_wire_keyboard", "gmod_wire_data_transferer",
  "gmod_wire_data_satellitedish"
]);

/** The file with a class for the server, undefined: it is not there. */
const findClass = ({ scripts }, name) => [`${name}.lua`, `${name}/init.lua`].find((path) => scripts.has(`entities/${path}`));

/** Files that came from an older list of "npm run fetch-wire" do not have all of them: what is missing stays as it is. */
export const hasClass = (realm, name) => findClass(realm, name) !== undefined;

const GAME = String.raw`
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
`;

const ADDON = String.raw`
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
`;

// A screen without a model that Wiremod knows is a plate of one square meter, as in dupes that are made here
const SCREENS = (file) => `
setmetatable(WireGPU_Monitors, { __index = function(monitors) return rawget(monitors, "models/hunter/plates/plate1x1.mdl") end })
-- No model has buttons of its own, see gmod_wire_interactiveprop.lua
function WireLib.IsValidInteractiveModel() return false end
function WireLib.GetInteractiveModel() end
-- Lines from an entity to those that are linked with it, for the tools of the game
function WireLib.SendMarks() end
for _, name in ipairs({ "gmod_wire_egp", "gmod_wire_egp_hud", "gmod_wire_digitalscreen", "gmod_wire_consolescreen" }) do wire_load_class(name, "base_wire_entity", name .. "/${file}") end
for _, name in ipairs({ "gmod_wire_screen", "gmod_wire_textscreen" }) do wire_load_class(name, "base_wire_entity", name .. ".lua") end`;

/** Three quarters of a start are the preprocessor of Wiremod, which makes Lua out of its "e2function" lines. What it gives for a file is kept. */
const KEEP_PREPROCESSED = String.raw`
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
`;

const CLASSES = String.raw`
wire_load_class("base_wire_entity", "base_gmodentity", "base_wire_entity.lua")
${SCREENS("init.lua")}
wire_load_class("gmod_wire_hologram", "base_anim", "gmod_wire_hologram.lua")
-- Screens are empty at the start, so the player who is there does not have to get what is on them
hook.Remove("PlayerInitialSpawn", "EGP_SpawnFunc")
for _, item in ipairs(...) do wire_load_class(item[1], "base_wire_entity", item[2]) end
wire_load_class("${CLASS}", "base_wire_entity", "${CLASS}/init.lua")
wire_load_class = nil
`;

// The player needs the answers of E2 to messages: what it prints, and files, and the screens. Its editor and the tip with the load are not here
const CLIENT = String.raw`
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
include("entities/${CLASS}/core/e2lib.lua")
include("entities/${CLASS}/core/cl_debug.lua")
include("entities/${CLASS}/core/cl_files.lua")
wire_load_class("base_wire_entity", "base_gmodentity", "base_wire_entity.lua")
${SCREENS("cl_init.lua")}
wire_load_class = nil
`;

/**
 * @param {import("../glua/game/realm.js").Realm} realm its option "scripts" has the files of Wiremod
 * @param {object} [options]
 * @param {boolean} [options.isServer]
 * @param {boolean} [options.usesPorts] ports and wires are those of the world, false: those that Wiremod makes itself in Lua
 * @param {(name: string, values: import("../glua/lua_state.js").LuaRef) => boolean} [options.onMessage] gets old messages to the client (umsg), true: nobody else needs it
 * @param {Map<string, { code: string, result: string|false }>} [options.preprocessed] what the preprocessor has made of files, by their paths: a start with it is four times faster
 */
export function startWiremod(realm, { isServer = true, usesPorts = true, onMessage, preprocessed = new Map() } = {}) {
  if (!realm.scripts.has(`entities/${CLASS}/init.lua`)) throw new Error("The files of Wiremod are missing");
  realm.run(GAME, "=boot", onMessage);
  realm.run(ADDON, "=wiremod");
  if (isServer) {
    // Before the class, which keeps some of the functions for itself
    if (usesPorts) realm.usePorts();
    const getCode = (path) => realm.scripts.get(path);
    realm.run(KEEP_PREPROCESSED, "=wiremod", (path) => {
      const kept = preprocessed.get(path);
      return kept && kept.code === getCode(path) ? kept.result : undefined;
    }, (path, result) => void preprocessed.set(path, { code: getCode(path), result }));
    realm.run(CLASSES, "=wiremod", [...PART_CLASSES].filter((name) => hasClass(realm, name)).map((name) => [name, findClass(realm, name)]));
  } else {
    realm.run(CLIENT, "=wiremod");
  }
  realm.runHook("Initialize");
  realm.runHook("InitPostEntity");
  realm.run("wire_finish_start()", "=wiremod");
}

/** The game does this before it compiles a file. @param {string} code @returns {string} */
export const prepareScript = (code) => code.replace(/\bDEFINE_BASECLASS\s*\(([^)]*)\)/g, "local BaseClass = baseclass.Get($1)");
