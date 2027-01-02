// js/ui/lua/starfall_scripts.js
// The original files of StarfallEx on the page. They are only there after "npm run fetch-sf", and only loaded for the first chip.

import { createPackedFiles } from "../common/packed_files.js";
import { LuaFiles, needFile } from "./lua_files.js";

const EXAMPLES = "starfall/examples/";

export class StarfallScripts {
  #files = new LuaFiles("external/starfallex/", "Starfall");
  #codeFiles = createPackedFiles("samples/starfall/"); // chips of ALX PC
  #codes = null;

  /** Codes that are not from StarfallEx. There are only the examples without their list. @returns {Promise<object[]>} see CodeFiles */
  #loadCodes() {
    return (this.#codes ??= needFile(this.#codeFiles.loadList(), "manifest.json", "Starfall").catch((err) => {
      console.warn("There are only the examples of StarfallEx:", err);
      return [];
    }));
  }

  /** Can this site run Starfall chips? */
  isThere() {
    return this.#files.isThere();
  }

  /** For the option "loadScripts" of Starfall. @returns {Promise<Map<string, string>>} */
  loadScripts() {
    return this.#files.loadScripts((path) => !path.startsWith(EXAMPLES));
  }

  /** Examples of StarfallEx and codes of ALX PC, as files of the site for CodeFiles. */
  get site() {
    return {
      loadList: async () => {
        const [paths, codes] = await Promise.all([this.#files.loadList(), this.#loadCodes()]);
        return [...codes, ...paths.filter((path) => path.startsWith(EXAMPLES)).map((path) => ({ file: path.slice("starfall/".length), label: "" }))];
      },
      loadFile: async (path) => {
        const isIt = (file) => file.toLowerCase() === path.toLowerCase();
        const code = (await this.#loadCodes()).find(({ file }) => isIt(file));
        if (code) return needFile(this.#codeFiles.loadFile(code.file), code.file, "Starfall");
        const file = (await this.#files.loadList()).find((one) => one.startsWith(EXAMPLES) && isIt(one.slice("starfall/".length)));
        return file ? this.#files.loadFile(file) : null;
      }
    };
  }
}
