// js/ui/nodes/windows/e2_chips.js
// What the window with codes (code_modal.js) has to know of E2 chips.

import { normalizeIncludeKey } from "../../../expression2/base/preprocessor.js";
import { compileProgram, readProgram } from "../../../expression2/base/program.js";
import { collectIncludes } from "../../../wiremod/includes.js";
import { formatCheckError } from "../../../wiremod/lua_chip.js";
import { createE2Helper } from "../../editor/assist/e2_helper.js";
import { findErrorPlace, formatMappedError, listWarnings, shortenError } from "../../editor/expression2/compiler_messages.js";

/** The same as check() below, with the compiler of Wiremod. */
async function checkInLua(wiremod, code, readEdited, isOld) {
  const includes = await collectIncludes(code, (name) => readEdited(normalizeIncludeKey(name) || name));
  await wiremod.start();
  if (isOld()) return null;
  const { error, warnings } = wiremod.check(code, includes);
  if (error) throw new Error(formatCheckError(error));
  return listWarnings(warnings);
}

/**
 * @param {object} options
 * @param {object} options.registry the functions of E2
 * @param {import("../../editor/files/code_files.js").CodeFiles} options.files
 * @param {() => import("../../../wiremod/wiremod.js").Wiremod|null} options.getWiremod what runs the chips now, null: the E2 of this project
 * @param {import("../../editor/files/kept_dupe.js").KeptDupe} options.keptDupe
 * @param {(entity: object, code: string, main: import("./chip_target.js").CodeFile|null) => Promise<string>} options.upload see ChipKind
 * @returns {import("./code_modal.js").ChipKind}
 */
export const createE2Chips = ({ registry, files, getWiremod, keptDupe, upload }) => ({
  id: "e2Modal",
  title: "Expression 2",
  tone: "e2",
  tabsKey: "e2nodes.codeTabs",
  viewKey: "e2nodes.codeWindow",
  files,
  names: registry,
  helper: createE2Helper(),
  keptDupe,
  dupeChecker: registry,
  readsSavedFiles: true,

  getCode: ({ code, config }) => code ?? config?.code,
  getSources({ includeSources }) {
    return includeSources instanceof Map ? Object.fromEntries(includeSources) : includeSources ?? {};
  },
  getFiles: ({ includeFiles }) => includeFiles ?? new Map(),
  getWebNames: () => [], // E2 only includes files
  getWarnings: ({ chip }) => listWarnings(chip.isLua ? chip.readWarnings() : chip.program.warnings),
  warnsAtOnce: false, // mostly names that nobody uses
  getUnnamedPath: ({ id }) => `${id}.txt`,

  async check(code, entryFile, readEdited, isOld) {
    const wiremod = getWiremod();
    if (wiremod) return checkInLua(wiremod, code, readEdited, isOld);
    let lineMap = [];
    try {
      const program = await readProgram(code, registry, {
        entryFile,
        loadInclude: async (key) => {
          const text = await readEdited(key);
          if (text === null) throw new Error(`Could not find include '${key}'`);
          return text;
        }
      });
      if (isOld()) return null;
      ({ lineMap } = program);
      compileProgram(program, registry);
      return listWarnings(program.warnings);
    } catch (err) {
      throw new Error(formatMappedError(err, lineMap), { cause: err });
    }
  },

  findErrorPlace,
  shortenError,
  upload
});
