// js/ui/editor/languages/starfall_language.js
// The same as e2_language.js for Starfall.

import { getCandidates, getIncludes, getStarfallName, normalizePath, readIncludeFiles } from "../starfall/include_files.js";
import { STARFALL_FIELD } from "../starfall/starfall_field.js";
import { STARFALL_DUPES } from "./starfall_dupes.js";

/** A file that the user saves gets a type, those of the game have one too. */
const completePath = (path) => normalizePath(path).replace(/^(?=.)(?!.*\.(?:txt|lua)$).*$/i, "$&.txt");

/** @type {import("./e2_language.js").CodeLanguage} */
export const STARFALL_LANGUAGE = Object.freeze({
  ...STARFALL_FIELD,
  folder: "starfall",
  newCode: "--@name \n--@author \n--@server\n\n",
  includeHint: "Path for --@include, such as my/library",
  exportName: "starfall",
  normalizePath,
  completePath,
  getName: getStarfallName,
  getCandidates,
  getIncludes,
  readIncludes: readIncludeFiles,
  dupes: STARFALL_DUPES
});
