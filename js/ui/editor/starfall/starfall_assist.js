// js/ui/editor/starfall/starfall_assist.js
// What the suggestions, the hints and the helper of the editor (js/ui/editor/assist/) ask Starfall, see the one of E2: ../expression2/e2_assist.js.

import { findSuggestions, getInsertion, writeHook } from "./completion.js";
import { findTextAtEnd, hideTexts } from "./lua_context.js";
import { findSignatures } from "./signatures.js";
import { formatArg, formatEntry, formatOwner, loadStarfallReference } from "./starfall_reference.js";

const REALMS = { shared: "Server and client", server: "Server only", client: "Client only" };

/** @param {import("./starfall_reference.js").StarfallEntry} entry */
export const getNote = ({ kind, realm, isHere }) => [kind !== "directive" && REALMS[realm], !isHere && "Only in the game"].filter(Boolean).join(" \u00b7 ");

export const starfallAssist = { load: loadStarfallReference, findSuggestions, getInsertion, findSignatures, formatEntry, formatArg, getNote, hideTexts, findTextAtEnd };

/**
 * What the helper writes for an entry, and the name that is compared with the word at the cursor.
 * @param {import("./starfall_reference.js").StarfallEntry} entry
 * @param {string} before the code before the cursor
 * @returns {{ name: string, getText: (rest: string, before: string) => { text: string, cursor: number } }} getText: see insertName() of CodeEditor
 */
export function getEntryInsertion(entry, before) {
  const { kind, name, isMethod } = entry, head = before.replace(/\w*$/, ""), owner = formatOwner(entry);
  const add = (prefix, { text, cursor }) => ({ text: prefix + text, cursor: prefix.length + cursor });
  if (kind === "event") {
    const isInQuotes = /\bhook\s*\.\s*\w+\s*\(\s*["']$/.test(head);
    const getHook = (rest, start) => (isInQuotes ? { text: name, cursor: name.length } : writeHook(entry, { indent: /[ \t]*$/.exec(start)[0] }));
    return { name, getText: getHook };
  }
  const write = (rest) => getInsertion({ kind, name, entries: [entry], end: kind === "directive" && entry.args.length ? " " : "" }, rest);
  if (kind === "directive") return { name, getText: (rest, start) => add(/--@$/.test(start) ? "" : "--@", write(rest)) };
  // The word may be the beginning of the library, or already that of the function
  const isAfterOwner = /[.:]\s*$/.test(head) && !/\.\.\s*$/.test(head);
  if (isMethod) return { name, getText: (rest, start) => add(/[\w)\]"']$/.test(start) ? ":" : "", write(rest)) };
  return { name: isAfterOwner ? name : owner + name, getText: (rest, start) => add(isAfterOwner && /[.:]\s*$/.test(start) ? "" : owner, write(rest)) };
}
