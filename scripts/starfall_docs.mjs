// Reads the docs in the comments of StarfallEx with its own reader, starfall/editor/docs.lua, for the scripts build_starfall_names.mjs and build_starfall_docs.mjs.
// Needs a folder with a copy of StarfallEx: "npm run fetch-sf" does not bring enough for it, files of the client side are missing. But it does bring Lua,
// which is needed here.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createLuaState } from "../js/glua/lua_state.js";

const LIBRARIES = ["libs_sh", "libs_sv", "libs_cl"];

/**
 * @param {string|undefined} folder of StarfallEx
 * @returns {Promise<{ lua: object, sources: Record<string, string>, read: (path: string) => string }>} lua: a state with the docs in SF.Docs, close it after
 *   that, sources: codes of all libraries by their paths, as "libs_sh/hook.lua", read: a file in starfall/
 */
export async function openStarfallDocs(folder) {
  if (!folder) {
    console.error("Which folder has StarfallEx?");
    process.exit(1);
  }
  const starfall = join(folder, "lua/starfall"), read = (path) => readFileSync(join(starfall, path), "utf8");
  const sources = Object.fromEntries(LIBRARIES.flatMap((library) => readdirSync(join(starfall, library)).filter((name) => name.endsWith(".lua"))
    .map((name) => [`${library}/${name}`, `${read(`${library}/${name}`)}\n`])));
  const lua = await createLuaState({ loadLua: async () => (await import("../external/lua51/lua51.mjs")).default });
  lua.run(String.raw`
local sources, docs = ...
SF = { Modules = { all = {} } }
ErrorNoHalt = function(text) error(text) end
for path, source in pairs(sources) do SF.Modules.all["starfall/" .. path] = { source = source } end
assert(loadstring(docs, "=docs"))()
`, "=docs", sources, read("editor/docs.lua"));
  return { lua, sources, read };
}
