// js/ui/nodes/windows/starfall_chips.js
// What the window with codes (code_modal.js) has to know of Starfall chips. A chip gets all its files with an upload and never reads one by itself.

import { STARFALL_UNNAMED } from "../../../libs/starfall_dupe.js";
import { createStarfallHelper } from "../../editor/assist/starfall_helper.js";
import { createChecker, findErrorPlace, shortenError } from "../../editor/starfall/chip_errors.js";
import { collectFiles, getWebNames } from "../../editor/starfall/include_files.js";
import { readLimitWarnings } from "../../editor/starfall/limit_warnings.js";

/**
 * @param {object} options
 * @param {import("../../../starfallex/starfall.js").Starfall} options.starfall
 * @param {import("../../editor/files/code_files.js").CodeFiles} options.files
 * @param {import("../../editor/files/kept_dupe.js").KeptDupe} options.keptDupe
 * @param {(url: string, entity: object|null) => Promise<string>} options.loadCode a code from the Internet that a file includes
 * @param {(entity: object, files: Record<string, string>, mainFile: string, main: import("./chip_target.js").CodeFile|null) => Promise<string>} options.upload see ChipKind
 * @returns {import("./code_modal.js").ChipKind}
 */
export function createStarfallChips({ starfall, files, keptDupe, loadCode, upload }) {
  const list = () => files.list().map(({ path }) => path);
  const getFiles = ({ files: codes, mainFile }) => Object.entries(codes).filter(([path]) => path !== mainFile);
  return {
    id: "starfallModal",
    title: "Starfall",
    tone: "starfall",
    tabsKey: "e2nodes.starfallTabs",
    viewKey: "e2nodes.starfallWindow",
    files,
    names: null,
    helper: createStarfallHelper(),
    keptDupe,
    dupeChecker: createChecker(starfall),
    readsSavedFiles: false,

    getCode: ({ files: codes, mainFile }) => codes[mainFile] ?? "",
    getSources: (entity) => Object.fromEntries(getFiles(entity)),
    getFiles: (entity) => new Map(getFiles(entity)),
    getWebNames: ({ files: codes }) => getWebNames(Object.values(codes)),
    getWarnings: ({ files: codes, mainFile }) => readLimitWarnings(codes, mainFile),
    warnsAtOnce: true,
    getUnnamedPath: () => STARFALL_UNNAMED,

    async check(code, path, read, isOld) {
      // What is on the Internet is not asked for after every key
      const found = await collectFiles(path, code, { read, list, load: async () => "" });
      await starfall.start();
      if (isOld()) return null;
      const error = starfall.check(found.files, found.data);
      if (error) throw new Error(error);
      const warnings = await readLimitWarnings(found.files, path);
      return isOld() ? null : warnings;
    },

    findErrorPlace,
    shortenError,

    async upload(entity, code, main, read) {
      const path = main?.path || STARFALL_UNNAMED;
      const found = await collectFiles(path, code, { read, list, load: (url) => loadCode(url, entity) });
      return upload(entity, found.files, path, main);
    }
  };
}
