// js/ui/editor/files/dupe_codes.js
// The codes of the chips in an AdvDupe2 file: which ones there are, which of them the user has changed since the import, and how they get
// back into it. Which chips it is about and what they have says the language of the codes. This file knows nothing of the page.

import { normalizeText } from "../../../libs/text_hash.js";
import { cleanForeignPath } from "./foreign_files.js";

/** @typedef {import("../languages/e2_language.js").CodeLanguage} CodeLanguage */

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
 * @param {CodeLanguage} language
 * @returns {DupedCode[]}
 */
export function listDupedCodes(dupe, language) {
  const found = new Map();
  const add = (path, text, chip, isMain) => {
    const key = getKey(path, text), file = found.get(key) ?? { path, code: normalizeText(text), isMain: false, chips: [], label: "" };
    file.isMain ||= isMain;
    if (!file.chips.includes(chip)) file.chips.push(chip);
    found.set(key, file);
  };
  for (const { name, path, code, includes } of language.dupes.listChips(dupe).map(language.dupes.readChip)) {
    add(cleanForeignPath(path, language), code, name, true);
    for (const [include, text] of includes) add(cleanForeignPath(include, language), text, name, false);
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
  const list = await Promise.all(listDupedCodes(dupe, files.language).map(async (file) => {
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

/**
 * Puts codes into the chips of a dupe, for all that have them. Everything else stays as it is, chips without a new code too.
 * @param {object} dupe see decodeDupe(), it is changed
 * @param {CodeLanguage} language
 * @param {object} options
 * @param {ChangedCode[]} options.chosen codes that get the ones from here
 * @param {boolean} options.keepVars chips with new codes keep the values of their variables
 * @param {(path: string) => Promise<string|null>} options.readFile files that a new code includes and that the chip did not have
 * @param {() => string[]} [options.listFiles] @param {any} options.checker see ChangedChip in e2_dupes.js
 * @returns {Promise<{ updated: number, errors: string[], lostWires: string[] }>} updated: chips with new codes, errors: codes that do not
 *   compile, they are in the dupe too. lostWires: inputs that had a wire and are not there any more
 */
export async function updateDupe(dupe, language, { chosen, listFiles = () => [], ...options }) {
  const { dupes } = language, replaced = new Map(chosen.map(({ path, code, now }) => [getKey(path, code), now]));
  const result = { updated: 0, errors: [], lostWires: [] };
  dupes.prepare?.(dupe);
  for (const entity of dupes.listChips(dupe)) {
    const chip = dupes.readChip(entity), path = cleanForeignPath(chip.path, language);
    const getNew = (filePath, text) => replaced.get(getKey(filePath, text));
    const old = new Map([...chip.includes].map(([include, text]) => [cleanForeignPath(include, language).toLowerCase(), text]));
    const isTouched = getNew(path, chip.code) !== undefined || [...old].some(([include, text]) => getNew(include, text) !== undefined);
    if (!isTouched) continue;

    const getOld = (include) => {
      const key = cleanForeignPath(include, language).toLowerCase(), known = old.get(key);
      return known === undefined ? undefined : getNew(key, known) ?? known;
    };
    const { error, lostWires } = await dupes.updateChip(entity, { ...options, chip, path, getOld, listFiles, code: getNew(path, chip.code) ?? chip.code });
    if (error) result.errors.push(`${chip.name}: ${error}`);
    result.lostWires.push(...lostWires.map((name) => `${name} of ${chip.name}`));
    result.updated++;
  }
  return result;
}
