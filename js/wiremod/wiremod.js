// js/wiremod/wiremod.js
// Runs E2 chips with the original code of Wiremod instead of js/expression2/: see external/wiremod/ and WIREMOD_FILES in scripts/fetch_sources.mjs.
// It is much slower, but it does what the game does, also with versions of Wiremod that are newer than the E2 of this project.
// The files stay as they are, all that they need of the game is in ../glua/.

import { packValue, unpackValue } from "../glua/game/wire_api.js";
import { LuaAddon } from "../glua/lua_addon.js";
import { toFileBytes } from "../libs/files.js";
import { hasClass, PART_CLASSES, prepareScript, startWiremod } from "./boot.js";
import { LuaChip } from "./lua_chip.js";
import { LuaPart, startParts } from "./lua_part.js";
import { LuaScreen, startScreens } from "./lua_screen.js";

// A computer out of many big chips needs about 100 MB, and twice as much until its garbage is collected
const MEMORY_LIMIT = 1024 * 1024 * 1024;
const SCREEN_CLASSES = new Set([
  "gmod_wire_egp", "gmod_wire_egp_hud", "gmod_wire_screen", "gmod_wire_textscreen", "gmod_wire_digitalscreen", "gmod_wire_consolescreen"
]);
const E2_FILES = "e2files/"; // in the folder data/ of the game

const CHIPS = String.raw`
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
`;

const toList = (ref) => ref.entries().sort(([a], [b]) => a - b).map(([, value]) => value);

/** All E2 chips, screens and other parts of a world while it runs the original code, see LuaAddon for its options. */
export class Wiremod extends LuaAddon {
  static noWebAssembly = "The original E2 cannot run in this browser: it has no support of WebAssembly with exceptions";

  #e2Files;
  #preprocessed;
  #dataFiles = null;
  #parts = new Set(); // entities with a LuaPart
  #addPart = (ent) => this.#startParts([ent]);
  #sides = []; // see LuaPart
  #onError;
  #closes = 0;

  /**
   * @param {object} options those of LuaAddon, without loadFiles
   * @param {object} [options.e2Files] files of chips, as the option "files" of createCoreRegistry(). Without it there are none
   * @param {(path: string) => void} [options.onFileWritten]
   * @param {Map<string, object>} [options.preprocessed] see startWiremod(), makes later starts faster. Several can share it
   */
  constructor({ e2Files = null, onFileWritten = () => {}, onPrint = console.log, onError = () => {}, loadScripts, preprocessed = new Map(), ...options }) {
    super({
      memoryLimit: MEMORY_LIMIT,
      onError,
      ...options,
      onPrint: (line) => { if (this.isStarted) onPrint(line); }, // Wiremod begins with a big table of its extensions
      loadScripts: async () => new Map([...await loadScripts()].map(([path, code]) => [path, prepareScript(code)])),
      loadFiles: async () => {
        const { DataFiles } = await import("../glua/game/data_files.js");
        const { encodeByteText, toLetters } = await import("../libs/lua/byte_text.js");
        this.#dataFiles = new DataFiles([], (path, data, isPart) => {
          if (data === null || !path.startsWith(E2_FILES)) return;
          const name = path.slice(E2_FILES.length);
          e2Files?.write(name, toLetters(encodeByteText(data)), isPart);
          onFileWritten(name);
        });
        return this.#dataFiles;
      }
    });
    this.#e2Files = e2Files;
    this.#preprocessed = preprocessed;
    this.#onError = onError;
  }

  /** Starts Lua if one of these entities has a class there. Chips do it by themselves and tell about errors, without them it is onError(). */
  async startFor(entities) {
    if (this.isStarted || !entities.some(({ className }) => SCREEN_CLASSES.has(className) || PART_CLASSES.has(className))) return;
    const closes = this.#closes;
    try {
      await this.start();
    } catch (err) {
      if (closes === this.#closes) this.#onError(err.message);
    }
  }

  boot(realm, isServer) {
    startWiremod(realm, { isServer, preprocessed: this.#preprocessed, onMessage: (name, values) => this.#onOldMessage(name, toList(values)) });
  }

  getFunctions(realm) {
    const [functions] = realm.run(CHIPS, "=chips", (kind, index, text) => {
      const events = this.getEvents(index);
      if (kind === "error") events?.onError?.({ message: text, traceback: "" });
      else events?.onSetup?.();
    }, ...realm.valueFunctions);
    return Object.fromEntries(functions.entries());
  }

  /** Screens and other parts that are there get the original code. Until then screens only have the picture of a new one. */
  onStart() {
    const { world } = this, { entities } = world;
    const getCursor = (index) => entities.getById(index)?.getCursor?.(world.localPlayer), getShownCursor = (index) => entities.getById(index)?.cursor;
    this.#sides = [[this.realm, getCursor], [this.client, getShownCursor]].map(([realm, get]) => ({ realm, functions: startScreens(realm, get) }));
    Object.assign(this.#sides[0].functions, startParts(this.realm));
    this.#startParts(entities.getAll());
    entities.onCreate.add(this.#addPart);
  }

  /** All of them are in Lua before one of them gets its settings: a CD Lock has a disk to hold. */
  #startParts(entities) {
    const parts = entities.filter(({ className }) => SCREEN_CLASSES.has(className) || (PART_CLASSES.has(className) && hasClass(this.realm, className)));
    for (const ent of parts) this.realm.protect(() => this.addEntity(ent, {}));
    for (const ent of parts) {
      this.#parts.add(ent);
      ent.onRemove.add(() => this.#parts.delete(ent));
      ent.original = new (SCREEN_CLASSES.has(ent.className) ? LuaScreen : LuaPart)(this, ent, this.#sides);
    }
  }

  close() {
    this.#closes += 1;
    this.world.entities.onCreate.delete(this.#addPart);
    for (const ent of this.#parts) ent.original = null;
    this.#parts.clear();
    super.close();
  }

  /** The client only, so that it answers as in the game: a file has to be in memory before Lua is asked for it, which does not wait. */
  onServerMessage({ name, bytes, bits }) {
    if (name === "wire_expression2_request_file") return this.#loadFile(this.#readText({ bytes, bits }));
    if (name === "wire_expression2_request_list") return this.#loadList(this.#readText({ bytes, bits }));
    return undefined;
  }

  #readText(message) {
    return this.realm.read(message, this.realm.readString)[0] ?? "";
  }

  /** The file of a chip, as "e2files/" in the game: see process_filepath() of cl_files.lua. */
  static #getPath = (name) => name.replace(/\/+/g, "/").replace(/^\//, "");

  async #loadFile(name) {
    if (!this.#e2Files || name.startsWith(">") || name.includes("..")) return;
    const path = Wiremod.#getPath(name), data = await this.#e2Files.read(path);
    this.#dataFiles.load(E2_FILES + path, data === null || data === undefined ? null : { data: typeof data === "string" ? toFileBytes(data) : data, time: 1 });
  }

  async #loadList(name) {
    if (!this.#e2Files || name.startsWith(">") || name.includes("..")) return;
    const folder = Wiremod.#getPath(name).replace(/[^/]*$/, ""), there = new Set((await this.#e2Files.list(folder)).map((path) => (E2_FILES + path).toLowerCase()));
    for (const path of this.#dataFiles.listAll()) {
      if (path.startsWith((E2_FILES + folder).toLowerCase()) && !path.endsWith("/") && !there.has(path)) this.#dataFiles.load(path, null);
    }
    // Only their names count here, what is in them comes when a chip asks for it
    for (const path of there) if (!this.#dataFiles.get(path)) this.#dataFiles.load(path, { data: "", time: 1 });
  }

  #onOldMessage(name, [index, path]) {
    if (name !== "e2_remoteupload_request") return false;
    const { clock, entities } = this.world;
    clock.createTimer(0, () => {
      const ent = entities.getById(index);
      if (ent) entities.circuit?.uploadFile(ent, path);
    });
    return true;
  }

  /** What runs the code of an entity of the class gmod_wire_expression2. @param {object} events see LuaChip */
  createChip(ent, events) {
    return new LuaChip(this, ent, events);
  }

  /** Runs a code in a chip. Errors go to its onError(). @param {Record<string, string>} files see collectIncludes() */
  upload(ent, code, files, path) {
    this.call("upload", ent, code, files, path);
  }

  /** The same for one out of a dupe. @param {{ name: string, type: string, value: any }[]} variables */
  paste(ent, code, files, path, variables) {
    const list = variables.map(({ name, type, value }) => [name, packValue(type, value)]).filter(([, value]) => value !== undefined);
    this.call("paste", ent, code, files, path, list);
  }

  stop(ent) {
    if (this.realm) this.call("stop", ent);
  }

  think(ent) {
    this.call("think", ent);
  }

  /** @returns {{ name: string, isRunning: boolean, prfbench: number, prfcount: number, timebench: number }} */
  describe(ent) {
    const [name = "", isRunning = false, prfbench = 0, prfcount = 0, timebench = 0] = this.call("describe", ent);
    return { name, isRunning, prfbench, prfcount, timebench };
  }

  /** @returns {{ code: string, files: Record<string, string>, path: string }} what the chip runs, maybe from another chip */
  readCode(ent) {
    const [code, files, path = ""] = this.call("read_code", ent);
    return { code, files: Object.fromEntries(files.entries()), path };
  }

  /** Outputs and persist variables with their delta values, as E2 has them here. @returns {Record<string, any>} */
  readVariables(ent) {
    return this.#unpackVariables(this.call("read_variables", ent)[0]);
  }

  /** All variables, sorted by their names, to look at them. @returns {Record<string, any>} */
  readAllVariables(ent) {
    return Object.fromEntries(Object.entries(this.#unpackVariables(this.call("read_all", ent)[0])).sort(([a], [b]) => (a < b ? -1 : 1)));
  }

  #unpackVariables(list) {
    const { entities } = this.world;
    return Object.fromEntries(toList(list).map((item) => {
      const [name, type, value] = [1, 2, 3].map((i) => item.get(i));
      return [name, unpackValue(type, value, (index) => entities.getById(index) ?? null)];
    }).filter(([, value]) => value !== null));
  }

  /**
   * Compiles a code without running it.
   * @returns {{ error: { stage: string, message: string, line: number|null, column: number|null, file: string }|null,
   *   warnings: { message: string, trace: { startLine: number, startCol: number }|null }[] }}
   */
  check(code, files) {
    const [error, warnings] = this.callUnsafe("check", code, files);
    const toWarning = (item) => ({ message: item.get(1), trace: item.get(2) ? { startLine: item.get(2), startCol: item.get(3) } : null });
    const [stage, message, line, column, file] = error ? [1, 2, 3, 4, 5].map((i) => error.get(i)) : [];
    return { error: error ? { stage, message, line: line || null, column: column || null, file: file || "" } : null, warnings: toList(warnings).map(toWarning) };
  }
}
