// js/ui/editor/files/foreign_files.js
// Codes that come from somewhere else, with the paths that they have there: from a chip, a zip file or an AdvDupe2 file. They can be others than
// the files of the user with the same paths.

import { normalizeText } from "../../../libs/text_hash.js";

/**
 * Files can be in the folder of the game, or in others above it: their paths start after "expression2/" or "starfall/".
 * @param {import("../languages/e2_language.js").CodeLanguage} language @returns {string} "": there is none
 */
export function cleanForeignPath(path, { folder, normalizePath }) {
  const parts = path.split("/"), start = parts.findIndex((part, i) => i < parts.length - 1 && part.toLowerCase() === folder);
  return normalizePath(parts.slice(start + 1).join("/").replace(/[*?<>|":]/g, ""));
}

/**
 * @typedef {object} ForeignFile
 * @property {string} path "": the code is from no file
 * @property {string} code
 * @property {boolean} [isMain] a chip runs it, the others are only included
 * @property {string[]} [chips] names of the chips in an AdvDupe2 file that have it
 * @property {string} [label] see DupedCode in dupe_codes.js
 * @property {string|null} local the file of the user or of the site with this path, null: there is none
 * @property {"same"|"different"|"missing"|"unknown"|"web"} state against that file. "unknown": it cannot be read now,
 *   "web": there is none, and there does not have to be one, as the chip gets it from the Internet
 */

/** Is it news for the user that the code is not here? @param {ForeignFile} file */
export const isOther = ({ state }) => state !== "same" && state !== "web";

/**
 * @param {{ path: string, code: string, isMain?: boolean, chips?: string[], label?: string }[]} list
 * @param {import("./code_files.js").CodeFiles} files
 * @returns {Promise<ForeignFile[]>} the main one first, then those that are not the same
 */
export async function compareWithFiles(list, files) {
  const compared = await Promise.all(list.map(async ({ path, code: text, isMain = false, ...rest }) => {
    const code = normalizeText(text), file = { ...rest, path: files.find(path)?.path ?? path, code, isMain, local: null, state: "missing" };
    if (!path) return file;
    if (files.hasCode(path, code)) return { ...file, local: code, state: "same" };
    try {
      const local = await files.read(path);
      if (local === null) return file;
      file.local = normalizeText(local);
      file.state = file.local === code ? "same" : "different";
    } catch {
      file.state = "unknown";
    }
    return file;
  }));
  const getOrder = ({ isMain, state }) => (isMain ? 0 : state === "same" ? 2 : 1);
  return compared.sort((a, b) => getOrder(a) - getOrder(b) || a.path.localeCompare(b.path));
}
