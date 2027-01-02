// js/ui/lua/lua_files.js
// Lua files of an addon of the game on the page, and the interpreter for them. They are only there after "npm run fetch-sf" (Starfall) or
// "npm run fetch-wire" (the original E2), and only loaded for the first chip that needs them.

import { createPackedFiles } from "../common/packed_files.js";

const LUA = "./external/lua51/lua51.mjs";
const LUA_WASM = "./external/lua51/lua51.wasm";

let interpreter = null;

async function loadInterpreter() {
  const loadWasm = async () => {
    const response = await fetch(LUA_WASM, { cache: "no-cache" });
    if (!response.ok) throw new Error(`Failed to load the interpreter of Lua (HTTP ${response.status})`);
    return WebAssembly.compile(await response.arrayBuffer()); // not compileStreaming(): a server may not know the type of .wasm
  };
  const [{ default: createModule }, wasm] = await Promise.all([import(/* @vite-ignore */ new URL(LUA, document.baseURI).href), loadWasm()]);
  return (options) => new Promise((resolve, reject) => {
    // Its loader never ends if this fails, so the error has to go around it
    const instantiateWasm = (imports, onReady) => { WebAssembly.instantiate(wasm, imports).then(onReady).catch(reject); };
    createModule({ ...options, instantiateWasm }).then(resolve, reject);
  });
}

/** For the option "loadLua" of LuaAddon. It is compiled once, each side of the game has one of its own. @returns {Promise<Function>} as lua51.mjs exports it */
export function loadLua() {
  interpreter ??= loadInterpreter().catch((err) => {
    interpreter = null; // the next time it may work
    throw err;
  });
  return interpreter;
}

/** What has to be there. @param {Promise<any>} loading of packed_files.js, null: it is missing */
export async function needFile(loading, path, addon) {
  const result = await loading;
  if (result === null) throw new Error(`"${path}" of ${addon} is missing`);
  return result;
}

export class LuaFiles {
  #files;
  #addon;
  #listing = null;

  /** @param {string} folder relative to the page @param {string} addon its name for errors */
  constructor(folder, addon) {
    this.#files = createPackedFiles(folder);
    this.#addon = addon;
  }

  /** Paths of all files, none if this site does not have the addon. @returns {Promise<string[]>} */
  loadList() {
    this.#listing ??= needFile(this.#files.loadList(), "manifest.json", this.#addon);
    this.#listing.catch(() => { this.#listing = null; }); // the next time it may work
    return this.#listing;
  }

  /** @returns {Promise<string>} */
  loadFile(path) {
    return needFile(this.#files.loadFile(path), path, this.#addon);
  }

  /** Can this site run the addon? */
  async isThere() {
    if (!(await this.loadList().catch(() => [])).length) return false;
    return (await fetch(LUA, { method: "HEAD" }).catch(() => null))?.ok ?? false;
  }

  /** For the option "loadScripts" of LuaAddon. @param {(path: string) => boolean} [isNeeded] @returns {Promise<Map<string, string>>} */
  async loadScripts(isNeeded = () => true) {
    const paths = (await this.loadList()).filter((path) => path.endsWith(".lua") && isNeeded(path));
    if (!paths.length) throw new Error(`This site has no ${this.#addon}`);
    return new Map(await Promise.all(paths.map(async (path) => [path, await this.loadFile(path)])));
  }
}
