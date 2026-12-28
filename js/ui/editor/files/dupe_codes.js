// js/ui/editor/files/dupe_codes.js
// The codes of the chips in an AdvDupe2 file: which ones there are, which of them the user has changed since the import, and how they get
// back into it. This file knows nothing of the page.

import { normalizeIncludeKey } from "../../../expression2/base/preprocessor.js";
import { createProgram, readHeader } from "../../../expression2/base/program.js";
import { dropLostKeys, listWiredInputs, readChip, listChips, updateChip } from "../../../libs/e2_dupe.js";
import { normalizeText } from "../../../libs/text_hash.js";
import { toGameType } from "../../../wire/types.js";
import { readIncludeFiles } from "../expression2/include_files.js";

/** Files can be in the folder of the game, or in others above it: their paths start after "expression2/". "": there is none. */
export const getForeignPath = (path) => normalizeIncludeKey(path.replace(/^(?:.*?\/)??expression2\//i, "").replace(/[*?<>|":]/g, ""));

/** The same code under the same path is one file, also for chips that call it in another way. */
const getKey = (path, code) => `${path.toLowerCase()}\n${normalizeText(code)}`;

/**
 * @typedef {object} DupedCode
 * @property {string} path "": the chip is from no file
 * @property {string} code
 * @property {boolean} isMain a chip runs it, the others are only included
 * @property {string[]} chips names of those that have it
 * @property {string} label its path or the name of its chip, no other code of this dupe has the same one
 */

/**
 * The codes of all chips in a dupe and what they include. Chips can have been uploaded on different days, so a path can be there with several
 * codes: first the one that most chips have.
 * @param {object} dupe see decodeDupe()
 * @returns {DupedCode[]}
 */
export function listDupedCodes(dupe) {
  const found = new Map();
  const add = (path, text, chip, isMain) => {
    const key = getKey(path, text), file = found.get(key) ?? { path, code: normalizeText(text), isMain: false, chips: [], label: "" };
    file.isMain ||= isMain;
    if (!file.chips.includes(chip)) file.chips.push(chip);
    found.set(key, file);
  };
  for (const { name, path, code, includes } of listChips(dupe).map(readChip)) {
    add(getForeignPath(path), code, name, true);
    for (const [include, text] of includes) add(getForeignPath(include), text, name, false);
  }
  const list = [...found.values()].sort((a, b) => b.chips.length - a.chips.length), labels = new Set();
  for (const file of list) {
    const isAlone = !file.path || list.every((other) => other === file || other.path.toLowerCase() !== file.path.toLowerCase());
    const label = isAlone ? file.path || file.chips[0] : `${file.path} of ${file.chips.join(", ")}`;
    file.label = label;
    for (let n = 2; labels.has(file.label.toLowerCase()); n++) file.label = `${label} (${n})`;
    labels.add(file.label.toLowerCase());
  }
  return list;
}

/** What a tab with a code of an AdvDupe2 file says about it, listChanges() finds the tab by it. */
export const getDupeNote = (label, fileName) => `${label} from ${fileName}`;

/** The other way round, "": the tab is not from this file. */
export function getNotedLabel(note, fileName) {
  const end = getDupeNote("", fileName);
  return note.endsWith(end) ? note.slice(0, -end.length) : "";
}

/**
 * @typedef {DupedCode & { source: string, now: string|null, state: "same"|"different"|"missing"|"unknown", isChanged: boolean }} ChangedCode source: the
 *   file that the code comes from, "": from a tab without one. now: the code here, null: there is none. isChanged: the user has changed it since the import, it was not only another one from the start
 */

/** The code of a file as it is in the editor, saved or not. null: there is none. It fails if it cannot be read. */
export async function readCurrent(path, { files, tabs }) {
  const code = tabs.find(path)?.code ?? await files.read(path);
  return code === null ? null : normalizeText(code);
}

/**
 * Compares an imported AdvDupe2 file with what is here now. What was opened from it in a tab counts first, then the file that this
 * tab was saved as, then the file with this path. Names of chips say nothing: many of them are called "generic".
 * @param {object} dupe see decodeDupe()
 * @param {import("./kept_dupe.js").ImportedDupe} kept
 * @param {{ files: import("./code_files.js").CodeFiles, tabs: import("../tabs/editor_tabs.js").EditorTabs }} source
 * @returns {Promise<ChangedCode[]>} the chips first
 */
export async function listChanges(dupe, kept, { files, tabs }) {
  const list = await Promise.all(listDupedCodes(dupe).map(async (file) => {
    const note = getDupeNote(file.label, kept.name), tab = tabs.list.findLast((one) => !one.path && one.note === note && one.code !== null);
    const linked = kept.paths[file.label] ?? "", source = tab ? "" : linked || file.path;
    let now = null;
    try {
      if (tab) now = normalizeText(tab.code);
      else if (source) now = await readCurrent(source, { files, tabs });
    } catch {
      return { ...file, source, now, state: "unknown", isChanged: false };
    }
    const state = now === null ? "missing" : now === file.code ? "same" : "different";
    return { ...file, source, now, state, isChanged: state === "different" && (Boolean(tab || linked) || now !== kept.known[source.toLowerCase()]) };
  }));
  return list.sort((a, b) => b.isMain - a.isMain || a.label.localeCompare(b.label));
}

const describePorts = (ports) => ports.map(({ name, type }) => ({ name, type: toGameType(type) }));

/**
 * Puts codes into the chips of a dupe, for all that have them. Everything else stays as it is, chips without a new code too.
 * @param {object} dupe see decodeDupe(), it is changed
 * @param {object} options
 * @param {ChangedCode[]} options.chosen codes that get the ones from here
 * @param {boolean} options.keepVars chips with new codes keep the values of their variables
 * @param {(path: string) => Promise<string|null>} options.readFile files that a new code includes and that the chip did not have
 * @param {object} options.registry the functions of E2
 * @returns {Promise<{ updated: number, errors: string[], lostWires: string[] }>} updated: chips with new codes, errors: codes that do not
 *   compile, they are in the dupe too. lostWires: inputs that had a wire and are not there any more
 */
export async function updateDupe(dupe, { chosen, keepVars, readFile, registry }) {
  const replaced = new Map(chosen.map(({ path, code, now }) => [getKey(path, code), now]));
  const result = { updated: 0, errors: [], lostWires: [] };
  dropLostKeys(dupe);
  for (const entity of listChips(dupe)) {
    const chip = readChip(entity), path = getForeignPath(chip.path);
    const getNew = (filePath, text) => replaced.get(getKey(filePath, text));
    const old = new Map([...chip.includes].map(([include, text]) => [getForeignPath(include).toLowerCase(), text]));
    const isTouched = getNew(path, chip.code) !== undefined || [...old].some(([include, text]) => getNew(include, text) !== undefined);
    if (!isTouched) continue;

    const code = getNew(path, chip.code) ?? chip.code;
    const includes = await readIncludeFiles(code, async (include) => {
      const key = getForeignPath(include), known = old.get(key.toLowerCase());
      return known === undefined ? readFile(normalizeIncludeKey(include)) : getNew(key, known) ?? known;
    });
    const texts = new Map([...includes].map(([include, text]) => [normalizeIncludeKey(include).toLowerCase(), text]));
    const loadInclude = (key) => {
      const text = texts.get(normalizeIncludeKey(key).toLowerCase());
      if (text === undefined) throw new Error(`Could not find include '${key}'`);
      return text;
    };
    let program;
    try {
      program = await createProgram(code, registry, { entryFile: path || chip.name, loadInclude });
    } catch (err) {
      result.errors.push(`${chip.name}: ${err?.message || err}`);
      program = readHeaderOf(code);
    }
    updateChip(entity, {
      code, includes, keepVars,
      name: program ? program.name || "generic" : chip.name,
      ...(program ? { inputs: describePorts(program.inputs), outputs: describePorts(program.outputs) } : {})
    });
    if (program) {
      const names = new Set(program.inputs.map(({ name }) => name));
      result.lostWires.push(...listWiredInputs(entity).filter((name) => !names.has(name)).map((name) => `${name} of ${chip.name}`));
    }
    result.updated++;
  }
  return result;
}

/** null: not even its first lines can be read. */
function readHeaderOf(code) {
  try {
    return readHeader(code);
  } catch {
    return null;
  }
}
