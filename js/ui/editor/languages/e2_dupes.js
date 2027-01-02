// js/ui/editor/languages/e2_dupes.js
// E2 chips in AdvDupe2 files for dupe_codes.js: their codes, and how other ones get into them. starfall_dupes.js is the same for Starfall.

import { normalizeIncludeKey } from "../../../expression2/base/preprocessor.js";
import { createProgram, readHeader } from "../../../expression2/base/program.js";
import { dropLostKeys, listChips, listWiredInputs, readChip, updateChip } from "../../../libs/e2_dupe.js";
import { toGameType } from "../../../wire/types.js";
import { readIncludeFiles } from "../expression2/include_files.js";

/**
 * @typedef {object} DupedChip
 * @property {string} name
 * @property {string} path of its main file, "": it was not saved
 * @property {string} code
 * @property {Map<string, string>} includes its other files by their paths
 */
/**
 * @typedef {object} ChangedChip what one gets
 * @property {DupedChip} chip as it was
 * @property {string} path of its main file here
 * @property {string} code maybe a new one
 * @property {(path: string) => string|undefined} getOld another file that it had, or the new code of it
 * @property {(path: string) => Promise<string|null>} readFile a file that it did not have
 * @property {() => string[]} listFiles paths of all files here
 * @property {boolean} keepVars
 * @property {any} checker finds mistakes: for E2 the functions of it, for Starfall { check(files, data) }
 */
/**
 * @typedef {object} DupeCodes
 * @property {(dupe: object) => object[]} listChips entities with a code
 * @property {(entity: object) => DupedChip} readChip
 * @property {boolean} hasVars can a chip keep its variables with another code?
 * @property {(dupe: object) => void} [prepare] before any of its chips gets another code
 * @property {(entity: object, changed: ChangedChip) => Promise<{ error: string, lostWires: string[] }>} updateChip error: it is in the dupe too
 */

const describePorts = (ports) => ports.map(({ name, type }) => ({ name, type: toGameType(type) }));

/** null: not even its first lines can be read. */
function readHeaderOf(code) {
  try {
    return readHeader(code);
  } catch {
    return null;
  }
}

/** @type {DupeCodes} */
export const E2_DUPES = Object.freeze({
  listChips,
  readChip,
  hasVars: true,
  prepare: dropLostKeys,

  async updateChip(entity, { chip, path, code, getOld, readFile, keepVars, checker: registry }) {
    const includes = await readIncludeFiles(code, async (include) => getOld(include) ?? readFile(normalizeIncludeKey(include)));
    const texts = new Map([...includes].map(([include, text]) => [normalizeIncludeKey(include).toLowerCase(), text]));
    const loadInclude = (key) => {
      const text = texts.get(normalizeIncludeKey(key).toLowerCase());
      if (text === undefined) throw new Error(`Could not find include '${key}'`);
      return text;
    };
    let program, error = "";
    try {
      program = await createProgram(code, registry, { entryFile: path || chip.name, loadInclude });
    } catch (err) {
      error = String(err?.message || err);
      program = readHeaderOf(code);
    }
    updateChip(entity, {
      code, includes, keepVars,
      name: program ? program.name || "generic" : chip.name,
      ...(program ? { inputs: describePorts(program.inputs), outputs: describePorts(program.outputs) } : {})
    });
    const names = program && new Set(program.inputs.map(({ name }) => name));
    return { error, lostWires: names ? listWiredInputs(entity).filter((name) => !names.has(name)) : [] };
  }
});
