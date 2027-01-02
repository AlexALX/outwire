// js/ui/editor/assist/starfall_helper.js
// The Starfall Helper: a window with all functions, methods, hooks and directives of StarfallEx, see code_helper.js.

import { getGroups, searchReference } from "../starfall/helper_search.js";
import { getEntryInsertion, getNote, starfallAssist } from "../starfall/starfall_assist.js";
import { formatEntry, formatOwner, loadStarfallReference } from "../starfall/starfall_reference.js";
import { createCodeHelper } from "./code_helper.js";

/** @type {import("./code_helper.js").HelperLanguage} */
const STARFALL = {
  title: "Starfall Helper",
  note: "Functions, methods, hooks and directives of Starfall, with descriptions from StarfallEx",
  gameHint: "Chips get an error for them here",
  storageKey: "e2editor.starfallHelper",
  theme: "starfall-theme",
  load: loadStarfallReference,
  search: searchReference,
  getGroups,
  formatEntry,
  formatOwner,
  getNotes: (entry) => [getNote(entry)].filter(Boolean),
  /** "hologram.cre" */
  getQuery: ({ code, textarea }) => /\b[a-zA-Z]\w*\.\w*$/.exec(code.slice(0, textarea.selectionStart))?.[0],
  insert(editor, { entries: [entry] }) {
    const { name, getText } = getEntryInsertion(entry, editor.code.slice(0, editor.textarea.selectionStart));
    editor.insertName(name, getText);
  },
  completion: { assist: starfallAssist }
};

/** @param {{ isForGame?: boolean, hasCompletion?: boolean }} [options] see createCodeHelper() */
export const createStarfallHelper = (options) => createCodeHelper(STARFALL, options);
