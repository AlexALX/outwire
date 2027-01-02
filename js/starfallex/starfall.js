// js/starfallex/starfall.js
// Runs the original code of StarfallEx: see external/starfallex/ and STARFALL_FILES in scripts/fetch_sources.mjs. It stays as it is, all that it
// needs of the game is in ../glua/. What is here belongs to our world: what chips, screens and HUDs of Starfall need beside that.

import { LuaAddon } from "../glua/lua_addon.js";

const VERSION = "StarfallEx";

/** Its entities, see js/entities/lua_entity.js. Holograms have no card. */
const CLASSES = ["starfall_processor", "starfall_screen", "starfall_hud", "starfall_hologram"];

// As the game does it with the addon
const BOOT = String.raw`
include("autorun/netstream.lua")
SF = {}
SF.Version = ...
if SERVER then SetGlobal2String("SF.Version", SF.Version) end
include("starfall/sflib.lua")
if SERVER then
	-- Its entity "starfall_prop" is made of meshes, which this world does not have
	function SF.createCustomProp() error("custom props are not supported here", 0) end
	-- Constraints are no entities here, so the hook "EntityRemoved" does not hear of them. They tell it themselves
	local call_on_remove, remove_call = SF.CallOnRemove, SF.RemoveCallOnRemove
	function SF.CallOnRemove(ent, key, fn, ...)
		if isentity(ent) then return call_on_remove(ent, key, fn, ...) end
		ent:CallOnRemove(key, fn)
	end
	function SF.RemoveCallOnRemove(ent, key)
		if isentity(ent) then return remove_call(ent, key) end
		ent:RemoveCallOnRemove(key)
	end
end
`;

/**
 * @param {import("../glua/game/realm.js").Realm} realm its option "scripts" has the files of StarfallEx
 * @param {string} [version] what version() gives to scripts
 */
export function startStarfall(realm, version = VERSION) {
  if (!realm.scripts.has("starfall/sflib.lua")) throw new Error("The files of StarfallEx are missing");
  realm.run(BOOT, "=starfall", version);
  realm.runHook("Initialize");
  realm.runHook("InitPostEntity");
  // Files that came from an older list of "npm run fetch-sf" do not have all of them
  for (const name of CLASSES) if (realm.scripts.has(`entities/${name}/shared.lua`)) realm.loadClass(name);
}

// Code of a chip, its error, and the message that says what is linked to it
const CHIPS = String.raw`
local report = ...
hook.Add("StarfallError", "outwire", function(chip, _, _, _, message, traceback) report(chip:EntIndex(), message, traceback or "") end)
local function compile(chip, owner, files, mainfile)
	local copy = {}
	for path, code in pairs(files) do copy[path] = code end
	chip:Compile({ owner = owner, files = copy, mainfile = mainfile })
	return chip.instance ~= nil, chip.name, chip.author
end
-- What is wrong with the directives or the syntax of codes, nil: nothing
local function check(files, data)
	local copy = {}
	for path, code in pairs(files) do copy[path] = code end
	local is_fine, err = pcall(SF.Preprocessor, copy)
	if not is_fine then return (string.gsub(tostring(err), "^.-:%d+: ", "")) end
	for path, code in pairs(copy) do
		local result = not data[path] and SF.CompileString(code, "SF:" .. path, false)
		if isstring(result) then return result end
	end
end
-- A chip out of a dupe, as its ENT:PostEntityPaste() leaves it: the codes are not packed here. They run when the dupe is complete
local function load(chip, owner, files, mainfile, userdata)
	local copy = {}
	for path, code in pairs(files) do copy[path] = code end
	chip.sfdata = { owner = owner, files = copy, mainfile = mainfile, proc = chip }
	chip.starfalluserdata = userdata
end
local function describe(chip) return chip.instance ~= nil, chip.name, chip.author end
local function get_userdata(chip) return chip.starfalluserdata end
-- As the tool of the game does it
local function link(component, chip)
	SF.LinkEnt(component, chip)
	if not chip and component.LinkVehicle then component:LinkVehicle(nil) end
end
local function read_link()
	local component = Entity(net.ReadUInt(16))
	return component:EntIndex(), IsValid(component.link) and component.link:EntIndex() or nil
end
return { compile = compile, check = check, load = load, describe = describe, get_userdata = get_userdata, link = link, read_link = read_link }
`;

// What ENT:GetOverlayText() of a chip says of one side: microseconds, percent of its limit, and whether it has stopped with an error
const READ_CPU = String.raw`
return function(chip)
	if chip.instance then
		local us, percent = chip.instance.perf:getCpuReadableMetrics()
		return us, percent, false
	end
	if chip.error then return chip.clErrorCPUus or 0, chip.clErrorCPUpercent or 0, true end
end
`;

/** All Starfall chips of a world share one of these, see LuaAddon for its options. It starts with the first chip. */
export class Starfall extends LuaAddon {
  static noWebAssembly = "The Starfall compiler cannot run in this browser: it has no support of WebAssembly with exceptions. " +
    "The code can be edited, but chips do not run";

  #cpuReaders = null; // one for each side

  boot(realm) {
    startStarfall(realm);
  }

  onStart() {
    this.#cpuReaders = [this.realm, this.client].map((realm) => {
      const [read] = realm.run(READ_CPU, "=cpu");
      return (ent) => realm.protect(() => read.call(realm.getEntity(ent))) ?? [];
    });
  }

  getFunctions(realm) {
    const [functions] = realm.run(CHIPS, "=chips", (index, message, traceback) => this.getEvents(index)?.onError?.({ message, traceback }));
    return Object.fromEntries(functions.entries());
  }

  /** Tells a screen or a HUD its chip, whoever has linked them: events.onLink(chip), null for none. */
  onServerMessage(message) {
    if (message.name !== "starfall_processor_link") return;
    const [index, chip] = this.realm.read(message, () => this.call("read_link"));
    this.getEvents(index)?.onLink?.(this.world.entities.getById(chip) ?? null);
  }

  /**
   * Runs a code in a chip instead of its old one. An error goes to onError() of the chip.
   * @param {Record<string, string>} files codes by their paths
   * @returns {{ isRunning: boolean, name?: string, author?: string }} what its first lines say
   */
  compile(ent, owner, files, mainFile) {
    const [isRunning = false, name, author] = this.call("compile", ent, owner, files, mainFile);
    return { isRunning, name, author };
  }

  /** The codes of a chip out of a dupe, they run with finishPaste(). @param {string} [userdata] see getUserdata() */
  load(ent, owner, files, mainFile, userdata) {
    this.call("load", ent, owner, files, mainFile, userdata);
  }

  /** Runs PostEntityPaste() of an entity. @param {object} mods its EntityMods @param {object[]} others entities whose numbers are in there */
  pasteEntity(ent, mods, others) {
    this.realm.callHost("paste_entity", ent.entIndex, mods, others.map(({ entIndex }) => entIndex));
  }

  /** The same as compile() returns. */
  describe(ent) {
    const [isRunning = false, name, author] = this.call("describe", ent);
    return { isRunning, name, author };
  }

  /** What the chip has saved for its dupes with setUserdata(), undefined: nothing. */
  getUserdata(ent) {
    return this.call("get_userdata", ent)[0] ?? undefined;
  }

  /**
   * The average time that a chip needs in a tick, as Starfall measures it for its limit.
   * @returns {({ us: number, percent: number, isErrored: boolean }|null)[]} server and client, null: nothing of it runs there
   */
  getCpu(ent) {
    return this.#cpuReaders.map((read) => {
      const [us, percent, isErrored] = read(ent);
      return us === undefined || us === null ? null : { us, percent, isErrored };
    });
  }

  /** Links a screen or a HUD to a chip, null: to none. */
  link(component, chip) {
    this.call("link", component, chip);
  }

  /**
   * Looks for mistakes in codes without running them.
   * @param {Record<string, string>} files by their paths @param {Iterable<string>} [data] paths of those that are no code
   * @returns {string} "": there are none
   */
  check(files, data = []) {
    return this.callUnsafe("check", files, Object.fromEntries([...data].map((path) => [path, true])))[0] ?? "";
  }

  // What the player sees

  /** A frame of the page begins: chips draw on their render targets. @param {number} seconds since the last one */
  startFrame(seconds) {
    this.client.callHost("start_frame", seconds);
    this.client.renderer.flush();
  }

  /** Draws what the chip of a screen shows on it. */
  drawScreen(ent, canvas) {
    this.#draw(canvas, "draw_screen", ent.entIndex);
  }

  /** Whether the player has the HUD of a chip. */
  hasHud(chip) {
    return this.client.callHost("has_hud", chip.entIndex)[0] ?? false;
  }

  /** The canvas gets the size of the screen of the game. */
  drawHud(canvas) {
    this.#draw(canvas, "draw_hud");
  }

  #draw(canvas, name, ...args) {
    this.client.canvas = canvas;
    this.client.callHost(name, ...args);
    this.client.canvas = null;
  }

  /** The player looks at a place of a screen, which is 512 units high. null: at no screen. */
  pointAt(ent, x, y) {
    this.client?.callHost("point_at", ent?.entIndex, x, y);
  }
}
