// js/ui/editor/languages/starfall_dupes.js
// The same as e2_dupes.js for Starfall. A chip keeps what it has saved with setUserdata(), as after an upload in the game, and its ports: nobody knows
// those of a new code before it runs.

import { listStarfallChips, readStarfallChip, STARFALL_UNNAMED, writeStarfallChip } from "../../../libs/starfall_dupe.js";
import { collectFiles, getStarfallName } from "../starfall/include_files.js";

/** @type {import("./e2_dupes.js").DupeCodes} */
export const STARFALL_DUPES = Object.freeze({
  listChips: listStarfallChips,
  hasVars: false,

  readChip(entity) {
    const { mainFile, files: { [mainFile]: code, ...others } } = readStarfallChip(entity);
    return { name: getStarfallName(code) || "generic", path: mainFile === STARFALL_UNNAMED ? "" : mainFile, code, includes: new Map(Object.entries(others)) };
  },

  async updateChip(entity, { chip, code, getOld, readFile, listFiles, checker }) {
    const { mainFile, files: oldFiles, userdata } = readStarfallChip(entity);
    const read = async (path) => getOld(path) ?? readFile(path);
    // What comes from the Internet is in the chip already, under the name that the code gives it
    const load = async (_url, name) => {
      if (oldFiles[name] === undefined) throw new Error("only an upload loads new files from the Internet");
      return getOld(name) ?? oldFiles[name];
    };
    let files, error = "";
    try {
      const found = await collectFiles(mainFile, code, { read, load, list: () => [...new Set([...chip.includes.keys(), ...listFiles()])] });
      ({ files } = found);
      error = await checker.check(files, found.data);
    } catch (err) {
      error = String(err?.message || err);
    }
    // With a mistake in its directives it keeps the files that it had
    files ??= Object.fromEntries(Object.entries(oldFiles).map(([path, text]) => [path, path === mainFile ? code : getOld(path) ?? text]));
    entity.EntityMods.SFDupeInfo.starfall = writeStarfallChip({ mainFile, files, userdata });
    return { error, lostWires: [] };
  }
});
