// js/ui/lua/page_starfall.js
// Starfall with what a page gives it. Nothing of it is loaded before the first chip.

import { Starfall } from "../../starfallex/starfall.js";
import { loadLua } from "./lua_files.js";
import { createRenderer, readPicture } from "./lua_renderer.js";
import { loadStarfallFiles } from "./starfall_files.js";

/**
 * @param {object} options
 * @param {import("./starfall_scripts.js").StarfallScripts} options.scripts
 * @param {object} options.userFiles UserFiles of js/platform/user_files.js
 * Others are those of LuaAddon: world, sound, http, onPrint, onError
 */
export const createPageStarfall = ({ scripts, userFiles, ...options }) => new Starfall({
  loadLua,
  loadScripts: () => scripts.loadScripts(),
  loadFiles: () => loadStarfallFiles(userFiles),
  createRenderer: () => createRenderer(),
  readPicture,
  ...options
});
