// The original E2 of Wiremod for compare_e2.mjs: js/wiremod/ starts it as for the circuits of the pages, but with the ports of Wiremod itself.
// It needs what "npm run fetch-wire" brings.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createCoreRegistry } from "../js/expression2/core/init.js";
import { getQuotas } from "../js/expression2/chip/quotas.js";
import { createRealm } from "../js/glua/game/realm.js";
import { LuaError } from "../js/glua/lua_state.js";
import { prepareScript, startWiremod } from "../js/wiremod/boot.js";

const ROOT = new URL("../", import.meta.url);
const LUA = new URL("external/lua51/lua51.mjs", ROOT);
const WIREMOD = new URL("external/wiremod/", ROOT);
const MEMORY_LIMIT = 1024 * 1024 * 1024; // big codes need a lot of it while they are compiled
const CLASS = "gmod_wire_expression2";

// The same random numbers as JavaScript gets
const RANDOM = String.raw`
local get_random = ...
function math.random(low, high)
	local value = get_random()
	if not low then return value end
	if not high then low, high = 1, low end
	return math.floor(low + value * (high - low + 1))
end
`;

// Values become texts, the same ones that describeValue() of compare_e2.mjs makes
const CHIPS = String.raw`
local errors = {}
function WireLib.ClientError(message) errors[#errors + 1] = message end

-- What the chat shows. The game limits how many texts a player gets in a second, a page does not
local printed = {}
local Player = FindMetaTable("Player")
local get_info = Player.GetInfoNum
function Player:GetInfoNum(name, default)
	if name == "wire_expression2_print_max" then return 1e9 end
	return get_info(self, name, default)
end
function Player:ChatPrint(text) printed[#printed + 1] = text end
function Player:PrintMessage(place, text) if place == HUD_PRINTTALK then printed[#printed + 1] = text end end
local function read_print() printed[#printed + 1] = net.ReadString() end
local function read_colored_print()
	net.ReadPlayer()
	if net.ReadBool() then return end -- for the console
	local text = ""
	while true do
		local kind = net.ReadUInt(4)
		if kind == 1 then text = text .. tostring(net.ReadDouble()) elseif kind == 2 then text = text .. net.ReadString()
		elseif kind == 3 then net.ReadColor(false)
		elseif kind == 4 then
			local ent = net.ReadEntity()
			text = text .. (ent:IsValid() and (ent:IsPlayer() and ent:GetName() or ent:GetClass()) or "NULL")
		else break end
	end
	printed[#printed + 1] = text
end

local function number(value) return value ~= value and "nan" or value == math.huge and "inf" or value == -math.huge and "-inf" or value == 0 and "0" or ("%.9g"):format(value) end
local describe
local function list(values, kind)
	local parts = {}
	for i, value in ipairs(values) do parts[i] = number(value) end
	return kind .. "(" .. table.concat(parts, ",") .. ")"
end
local function guess_kind(value)
	return isnumber(value) and "n" or isstring(value) and "s" or isvector(value) and "v" or isangle(value) and "a" or isentity(value) and "e"
		or istable(value) and value.stypes and "t" or "?"
end
-- kinds: of a table, which also knows those of its empty values
local function fields(values, kinds, parents)
	local parts = {}
	for key, kind in pairs(kinds or values) do
		local value = values[key]
		parts[#parts + 1] = (isnumber(key) and number(key) or '"' .. tostring(key) .. '"') .. "=" .. describe(value, kinds and kind or guess_kind(value), parents)
	end
	table.sort(parts)
	return table.concat(parts, ",")
end
local LISTS = { xv2 = 2, xv4 = 4, c = 2, q = 4, m = 9, xm2 = 4, xm4 = 16 }
function describe(value, kind, parents)
	if value == nil then return (kind == "e" or kind == "xwl") and "e(none)" or "nil" end
	if kind == "n" and isnumber(value) then return number(value) end
	if kind == "s" and isstring(value) then return '"' .. value .. '"' end
	if kind == "v" and isvector(value) then return list({ value.x, value.y, value.z }, "v") end
	if kind == "a" and isangle(value) then return list({ value.p, value.y, value.r }, "a") end
	if (kind == "e" or kind == "xwl") and isentity(value) then return value:IsValid() and "e(" .. value:EntIndex() .. ")" or "e(none)" end
	if kind ~= "r" and kind ~= "t" and not LISTS[kind] or not istable(value) then return kind end
	if LISTS[kind] then
		return list(value, kind)
	end
	parents = parents or {}
	if parents[value] then return "..." end
	parents[value] = true
	local text
	if kind == "r" then text = "r(" .. fields(value, nil, parents) .. ")"
	else
		text = "t(" .. fields(value.n, value.ntypes, parents) .. ";" .. fields(value.s, value.stypes, parents) .. ")"
	end
	parents[value] = nil
	return text
end

-- The cost of all ticks together: the chip itself forgets it when a tick is over
local function count_cost(chip, costs)
	local update = chip.UpdatePerf
	chip.UpdatePerf = function(self, ...)
		if self.context and not self.error then
			costs.first = costs.first or self.context.prf
			costs.total = costs.total + self.context.prf
		end
		return update(self, ...)
	end
end
local costs_of = setmetatable({}, { __mode = "k" })
local function upload(chip, owner, code, includes)
	errors, printed = {}, {}
	local files = {}
	for path, text in pairs(includes) do files[path] = text end
	costs_of[chip] = { total = 0 }
	count_cost(chip, costs_of[chip])
	chip.player = owner
	chip:Setup(code, files, nil, true, "main.txt")
end
local function read(chip)
	local variables, costs = {}, costs_of[chip]
	if chip.context and not chip.error then
		for _, ports in ipairs({ chip.outports, chip.persists }) do
			for name, kind in pairs(ports[3]) do variables[name] = describe(chip.GlobalScope[name], kind) end
		end
	end
	local rest = chip.context and not chip.error and chip.context.prf or 0
	return errors[1] or chip.error and "unknown error" or nil, printed, variables, costs.first, costs.total + rest
end
local function list_functions()
	local functions = {}
	for signature, entry in pairs(wire_expression2_funcs) do
		-- The compiler adds one to an operator that is made with registerOperator(), see CompileContext:GetOperator()
		local is_operator = signature:sub(1, 3) == "op:"
		local cost = is_operator and (entry[4] or 2) + (entry.attributes.legacy and 1 or 0) or entry[4] or 0
		functions[#functions + 1] = { signature, entry[2] or "", cost, entry.extension or "" }
	end
	return functions
end
return { upload = upload, read = read, list_functions = list_functions, wire_expression2_print = read_print, wire_expression2_printColor = read_colored_print }
`;

const toArray = (ref) => ref.entries().sort(([a], [b]) => a - b).map(([, value]) => value);

/** What is missing for the original, "": nothing. */
export function getMissingFiles() {
  if (!existsSync(WIREMOD)) return "There is no Wiremod in external/wiremod/, npm run fetch-wire brings it";
  return existsSync(LUA) ? "" : "There is no Lua in external/lua51/, npm run fetch-wire brings it";
}

function readScripts() {
  const names = readdirSync(WIREMOD, { recursive: true }).map((name) => name.replaceAll("\\", "/")).filter((name) => name.endsWith(".lua"));
  return new Map(names.map((name) => [name, prepareScript(readFileSync(new URL(name, WIREMOD), "utf8"))]));
}

/** E2 as it is in the game, with a world of its own. */
export class OriginalE2 {
  #realm;
  #functions;

  /** @returns {Promise<OriginalE2>} about one second later */
  static async start() {
    const original = new OriginalE2();
    await original.#start();
    return original;
  }

  async #start() {
    const registry = createCoreRegistry(), { world } = registry; // the same world as for the E2 of this project, with the same player
    getQuotas(registry); // and with the same quotas
    this.world = world;
    /** Errors that belong to no chip: something of the game is missing. @type {string[]} */
    this.problems = [];
    this.#realm = await createRealm({
      world,
      memoryLimit: MEMORY_LIMIT,
      loadLua: async () => (await import(LUA)).default,
      scripts: readScripts(),
      onPrint: () => {},
      onError: (text) => this.problems.push(text),
      onMessage: (message) => {
        const read = this.#functions?.[message.name]; // texts of print() and printColor() go to the client
        if (read) this.#realm.read(message, read);
      }
    });
    this.#realm.run(RANDOM, "=random", () => Math.random());
    startWiremod(this.#realm, { usesPorts: false });
    const [functions] = this.#realm.run(CHIPS, "=chips");
    this.#functions = Object.fromEntries(functions.entries());
  }

  /** @returns {{ signature: string, ret: string, cost: number, extension: string }[]} functions and operators */
  listFunctions() {
    return toArray(this.#functions.list_functions.call()[0]).map((ref) => {
      const [signature, ret, cost, extension] = toArray(ref);
      return { signature, ret, cost, extension };
    });
  }

  /**
   * Runs a code in a new chip, which is removed after that.
   * @param {string} code
   * @param {Record<string, string>} includes its include files by their paths
   * @param {(world: import("../js/world/world.js").World) => void} wait lets time pass
   * @returns {Promise<{ error: string, printed: string[], variables: Record<string, string>, firstCost: number, totalCost: number }>}
   */
  async run(code, includes, wait) {
    const { world } = this;
    const ent = world.entities.createEntity({ className: CLASS, ownerId: world.localPlayer.steamId });
    try {
      const chip = this.#realm.startEntity(ent, CLASS);
      this.#functions.upload.call(chip, this.#realm.getEntity(world.localPlayer), code, includes);
      wait(world);
      const [error, printed, variables, firstCost = 0, totalCost = 0] = this.#functions.read.call(chip);
      return { error: error ?? "", printed: toArray(printed), variables: Object.fromEntries(variables.entries()), firstCost, totalCost };
    } catch (err) {
      if (!(err instanceof LuaError)) throw err;
      return { error: `Wiremod itself has failed: ${err.message}`, printed: [], variables: {}, firstCost: 0, totalCost: 0 };
    } finally {
      world.entities.remove(ent);
      // JavaScript only lets go of values of Lua when it has nothing to do, and Lua does not free them by itself in time
      await new Promise((resolve) => setImmediate(resolve));
      this.#realm.lua.collectGarbage();
    }
  }

  close() {
    this.#realm.close();
  }
}
