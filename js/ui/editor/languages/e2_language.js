// js/ui/editor/languages/e2_language.js
// What the lists of files, the tabs and the windows around a code have to know of E2. starfall_language.js is the same for Starfall.

import { normalizeIncludeKey } from "../../../expression2/base/preprocessor.js";
import { getIncludes, readIncludeFiles } from "../expression2/include_files.js";
import { E2_FIELD } from "../expression2/e2_field.js";
import { E2_DUPES } from "./e2_dupes.js";

const NAME = /^[ \t]*@name[ \t]+(.+?)[ \t]*$/m; // as in scripts/manifests.mjs

/**
 * It has all of FieldLanguage (../field/code_layer.js) too: what only the text field needs.
 * @typedef {import("../field/code_layer.js").FieldLanguage & LanguageFiles} CodeLanguage
 */
/**
 * @typedef {object} LanguageFiles
 * @property {string} folder where the game has its files, in data/
 * @property {string} newCode what a new file begins with
 * @property {string} includeHint what the path of a file is for, with an example
 * @property {string} exportName how exported files begin
 * @property {(path: string) => string} normalizePath a path from a code or from a chip as the files have it
 * @property {(path: string) => string} completePath the same for one that the user has typed: it gets a type
 * @property {(code: string) => string} getName what the code is called, "": it does not say it
 * @property {(path: string, from?: string) => string[]} getCandidates the files that an include in the file `from` can mean, the first one that is there counts
 * @property {(code: string, path?: string) => string[]} getIncludes paths that the code can mean
 * @property {(code: string, path: string, load: (path: string) => Promise<string|null>|string, onMissing?: (path: string) => void,
 *   list?: () => string[]) => Promise<Map<string, string>>} readIncludes all that it includes, onMissing: load() has not found this one, list: paths of all files
 * @property {import("./e2_dupes.js").DupeCodes} dupes its chips in AdvDupe2 files
 */

/** @type {CodeLanguage} */
export const E2_LANGUAGE = Object.freeze({
  ...E2_FIELD,
  folder: "expression2",
  newCode: "@name \n@inputs \n@outputs \n@persist \n@trigger none \n@strict\n\n", // as in the editor of the game
  includeHint: "Path for #include, such as my/library",
  exportName: "e2",
  normalizePath: normalizeIncludeKey,
  completePath: normalizeIncludeKey,
  getName: (code) => code.match(NAME)?.[1] ?? "",
  getCandidates: (path) => [normalizeIncludeKey(path)],
  getIncludes,
  readIncludes: (code, _path, load, onMissing = () => {}) => readIncludeFiles(code, async (path) => {
    const text = await load(path);
    if (text === null) onMissing(normalizeIncludeKey(path));
    return text;
  }),
  dupes: E2_DUPES
});
