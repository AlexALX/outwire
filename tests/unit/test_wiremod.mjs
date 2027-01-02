// What the tests of the original E2 need: the files of Wiremod and the interpreter, which are only there after "npm run fetch-wire".
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { Wiremod } from "../../js/wiremod/wiremod.js";
import { loadLua, NO_LUA } from "./test_starfall.mjs";

const SCRIPTS = new URL("../../external/wiremod/", import.meta.url);

/** The option "skip" of tests. */
export const NO_WIREMOD = NO_LUA || (!existsSync(new URL("entities/gmod_wire_expression2/init.lua", SCRIPTS)) && "external/wiremod/ is missing, see npm run fetch-wire");

/** The option "preprocessed" of Wiremod: only its first start in a file with tests takes more than a second. */
export const PREPROCESSED = new Map();

export const loadWiremod = async () => new Map(readdirSync(SCRIPTS, { recursive: true }).filter((name) => name.endsWith(".lua"))
  .map((name) => name.replaceAll("\\", "/")).map((name) => [name, readFileSync(new URL(name, SCRIPTS), "utf8")]));

/**
 * A circuit whose chips run the original code. problems: errors that belong to no chip, chat: what the player reads
 * includes: codes by their paths, or a function that loads one. classes: of entities
 * changeScripts: gets the files of Wiremod by their paths and can change them, as a newer version of it would be
 */
export function createLuaCircuit(t, { includes = {}, files, http, createRenderer, isLua = true, changeScripts = () => {}, classes = new Map(ENTITY_CLASSES) } = {}) {
  const registry = createCoreRegistry({ files }), problems = [], chat = [];
  registry.world.chat.subscribeOutput(({ text }) => chat.push(text));
  const loadScripts = async () => {
    const scripts = await loadWiremod();
    changeScripts(scripts);
    return scripts;
  };
  const wiremod = new Wiremod({
    world: registry.world, loadLua, loadScripts, e2Files: files, http, createRenderer, preprocessed: PREPROCESSED,
    onPrint: () => {}, onError: (text) => problems.push(text)
  });
  const loadInclude = (key, _entryFile, path) => {
    if (typeof includes === "function") return includes(path || key);
    if (!(key in includes)) throw new Error(`There is no ${key}`);
    return includes[key];
  };
  const world = new CircuitWorld(classes, { e2: { registry, loadInclude }, wiremod: isLua ? wiremod : null });
  t.after(() => wiremod.close());
  return {
    world, wiremod, registry, problems, chat,
    chip: (code) => world.spawnEntity("gmod_wire_expression2", { config: { code } }),
    step: (ticks = 1) => { for (let i = 0; i < ticks; i += 1) registry.world.clock.step(15); }
  };
}
