// js/ui/editor/assist/e2_helper.js
// The E2 Helper, as in the game: a window with all functions, events and constants of E2, see code_helper.js.

import { getInsertion } from "../expression2/completion.js";
import { e2Assist } from "../expression2/e2_assist.js";
import { formatEntry, loadE2Reference } from "../expression2/e2_reference.js";
import { GROUP_NAMES, searchReference } from "../expression2/helper_search.js";
import { createCodeHelper } from "./code_helper.js";

/** @type {import("./code_helper.js").HelperLanguage} */
const E2 = {
  title: "E2 Helper",
  note: "Functions, events and constants of Expression 2, with descriptions from Wiremod",
  gameHint: "Red names in the editor: they need the game",
  storageKey: "e2editor.helper",
  load: loadE2Reference,
  search: searchReference,
  getGroups: () => GROUP_NAMES,
  formatEntry,
  formatOwner: ({ self }) => self && `${self}:`,
  getNotes: ({ kind, cost, value, isHere }) => [
    kind === "function" && `Cost ${cost}`, kind === "constant" && value && `Is ${value}`, !isHere && "Only in the game"
  ].filter(Boolean),

  /** Writes what was found into the code, instead of the beginning of its name. */
  insert(editor, { name, kind, entries }) {
    const params = kind === "event" ? formatEntry(entries[0]).slice(name.length) : "";
    editor.insertName(name, (rest) => getInsertion({ kind, name, entries, params }, rest));
  },
  completion: { assist: e2Assist }
};

/** @param {{ isForGame?: boolean, hasCompletion?: boolean }} [options] see createCodeHelper() */
export const createE2Helper = (options) => createCodeHelper(E2, options);
