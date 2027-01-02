// js/ui/editor/expression2/e2_assist.js
// What the suggestions and the hints of the editor (js/ui/editor/assist/) ask E2. Starfall has the same in ../starfall/starfall_assist.js.

import { findTextAtEnd, hideTexts } from "./code_context.js";
import { findSuggestions, getInsertion } from "./completion.js";
import { formatArg, formatEntry, loadE2Reference } from "./e2_reference.js";
import { findSignatures } from "./signatures.js";

/**
 * @typedef {object} CodeAssist a language, entries and suggestions are its own
 * @property {() => Promise<object>} load what its functions are for, the others get it as "reference"
 * @property {(options: object) => { start: number, end: number, word: string, items: object[] }|null} findSuggestions see completion.js
 * @property {(item: object, rest: string) => { text: string, cursor: number }} getInsertion
 * @property {(options: object) => { start: number, nameStart: number, items: { entry: object, active: number }[] }|null} findSignatures see signatures.js
 * @property {(entry: object) => string} formatEntry
 * @property {(arg: object) => string} formatArg
 * @property {(entry: object) => string} getNote a few words below the description, "": none
 * @property {(code: string) => string} hideTexts the code without what is in strings and comments
 * @property {(code: string) => string} findTextAtEnd is the end of it in a string or in a comment? "": no
 */

const getNote = ({ kind, cost, isHere }) => (kind === "function" ? `Cost ${cost}${isHere ? "" : ", only in the game"}` : "");

/** @type {CodeAssist} */
export const e2Assist = { load: loadE2Reference, findSuggestions, getInsertion, findSignatures, formatEntry, formatArg, getNote, hideTexts, findTextAtEnd };
