// js/ui/editor/expression2/completion.js
// What the editor suggests while the user types: names of functions, variables, constants, events, types and keywords, as the auto
// completion of the game. Methods of the type that is before the ":" come first, which the game does not do.

import {
  createReturnTypes, findContext, findIncludedFunctions, findUserFunctions, findValueType, findVariables, hideTexts, returnsValue
} from "./code_context.js";
import { formatEntry } from "./e2_reference.js";
import { getIncludes } from "./include_files.js";
import { DIRECTIVES, KEYWORDS, PP_COMMANDS } from "./keywords.js";

const MAX_ITEMS = 200;
const MAX_FILES = 500;
const MIN_LETTERS_INSIDE = 3; // so many are needed to find names that only have them somewhere inside
const INDENT = "    ";
// What goes behind a keyword or a directive, if there is always something. The cursor goes into brackets and quotes
const ENDS = {
  function: " ", event: " ", local: " ", let: " ", const: " ", case: " ", default: ",", else: " ", do: " ", try: " ",
  if: " ()", elseif: " ()", while: " ()", switch: " ()", for: "()", foreach: "()", catch: "()",
  "@strict": "", "@autoupdate": "", "#include": ' ""', "#else": "", "#endif": ""
};
// The same behind a type: "function number", "function entity:", "@inputs E:entity", "foreach(K, V:entity"
const TYPE_ENDS = { function: " ", owner: ":", header: " ", loop: " " };
const OPENS_AT_ONCE = ["method", "event", "file"]; // without a word

/** @param {string} name of a keyword @param {string} before the code before it, without comments */
function getKeywordEnd(name, before) {
  if (name === "return") return returnsValue(before) ? " " : "";
  if (name === "function" && !/(?:^|\n)[ \t]*$/.test(before)) return "()"; // it is a value
  return ENDS[name] ?? "";
}

/**
 * @typedef {object} Suggestion
 * @property {"function"|"userfunction"|"variable"|"constant"|"event"|"type"|"keyword"|"directive"|"file"} kind
 * @property {string} name what is matched and shown
 * @property {string} [params] beside the name
 * @property {string} [ret] at the end of the line, a type
 * @property {import("./e2_reference.js").E2Entry[]} [entries] all functions with this name, those that fit first
 * @property {string} [text]
 * @property {string} [end] what is written behind the name
 */

/** How good a name goes with what is typed, less is better, -1: not at all. */
export function rateName(name, word) {
  if (name.startsWith(word)) return 0;
  const lower = name.toLowerCase(), typed = word.toLowerCase();
  if (lower.startsWith(typed)) return 1;
  if (word.length < MIN_LETTERS_INSIDE) return -1;
  const at = lower.indexOf(typed);
  if (at < 0) return -1;
  return /[A-Z0-9_]/.test(name[at]) || name[at - 1] === "_" ? 2 : 3; // a word inside of the name begins here
}

/** @param {{ name: string, isLate?: boolean }[]} items isLate: after all others, but not if it is typed already */
function sortItems(items, word) {
  return items.map((item) => ({ item, rate: rateName(item.name, word) }))
    .filter(({ rate }) => rate >= 0)
    .map(({ item, rate }) => ({ item, rate: item.name === word ? -1 : rate + (item.isLate ? 10 : 0) }))
    .sort((a, b) => a.rate - b.rate || (word ? a.item.name.length - b.item.name.length : 0) || a.item.name.localeCompare(b.item.name))
    .map(({ item }) => item);
}

/** The same for a path, where every part of it is found. "alx_pc/BIOS": 0: the path begins so, 1: its file, 2: a folder or a word in it, 3: inside */
export function ratePath(path, word) {
  const lower = path.toLowerCase(), typed = word.toLowerCase(), at = lower.indexOf(typed);
  if (at <= 0) return at;
  if (lower.startsWith(typed, lower.lastIndexOf("/") + 1)) return 1;
  return /[/_ -]/.test(lower[at - 1]) || lower.includes(`/${typed}`) ? 2 : 3;
}

const getFolder = (path) => path.slice(0, path.lastIndexOf("/") + 1);
const cutExtension = (path) => path.replace(/\.txt$/i, "");

/** The files for an #include: those beside the opened one come first, those that are included already last. */
function findFiles({ list, path: opened }, typed, code) {
  const word = cutExtension(typed), folder = getFolder(opened).toLowerCase(), getKey = (path) => cutExtension(path).toLowerCase();
  const included = new Set(getIncludes(code).map(getKey));
  const rate = (path) => ratePath(path, word) + (word && getKey(path) === word.toLowerCase() ? -1 : included.has(getKey(path)) ? 10 : 0);
  return list.filter(({ path }) => getKey(path) !== getKey(opened) && ratePath(cutExtension(path), word) >= 0)
    .map(({ path, name }) => ({ name: cutExtension(path), label: name, rate: rate(cutExtension(path)), isNear: getFolder(path).toLowerCase() === folder }))
    .sort((a, b) => a.rate - b.rate || b.isNear - a.isNear || a.name.localeCompare(b.name))
    .slice(0, MAX_FILES)
    .map(({ name, label, rate: rated }) => ({ kind: "file", name, text: [label, rated >= 10 && "Already included in this code"].filter(Boolean).join(". ") }));
}

const describeParams = (entry) => formatEntry(entry).replace(/^[^(]*/, "");

/** Functions with the same name are one suggestion. @param {(entry: object) => boolean} fits these come first and are shown */
function groupFunctions(entries, fits) {
  const groups = new Map();
  for (const entry of entries) {
    if (groups.has(entry.name)) groups.get(entry.name).push(entry);
    else groups.set(entry.name, [entry]);
  }
  return Array.from(groups, ([name, list]) => {
    const fitting = list.filter(fits), sorted = [...fitting, ...list.filter((entry) => !fits(entry))];
    return {
      kind: "function", name, entries: sorted, params: describeParams(sorted[0]), ret: sorted[0].ret,
      isLate: !fitting.length || fitting.every(({ deprecated }) => deprecated)
    };
  });
}

const toUserItem = (text) => ({ name, self, ret, params }) => ({ kind: "userfunction", name, self, ret, params: `(${params})`, text });

/**
 * What can be written at the cursor.
 * @param {object} options
 * @param {string} options.code
 * @param {number} options.position of the cursor
 * @param {import("./e2_reference.js").E2Reference} options.reference
 * @param {Map|object|string[]|null} [options.includes] codes of the files from #include
 * @param {{ list: { path: string, name?: string }[], path: string }|null} [options.files] those that an #include can have, path: of this code, "": it has none
 * @param {boolean} [options.isForGame] also what this project does not have
 * @param {boolean} [options.isAsked] the user wants to see everything, not only what goes with a word
 * @returns {{ start: number, end: number, word: string, items: Suggestion[] }|null} start, end: of the word, null: there is nothing to suggest
 */
export function findSuggestions({ code, position, reference, includes = null, files = null, isForGame = false, isAsked = false }) {
  const context = findContext(code, position);
  if (!context) return null;
  const { kind, word, start, owner, place } = context, isThere = (entry) => isForGame || entry.isHere;
  const isTypeOpen = kind === "type" && code[start - 1] === ":";
  if (!word && !isAsked && !isTypeOpen && !OPENS_AT_ONCE.includes(kind)) return null;
  if (kind === "file") {
    const items = files ? findFiles(files, word, `${code.slice(0, start)}\n${code.slice(position)}`) : [];
    return items.length ? { start, end: position + /^(?:[^"\n]*(?=")|\S*)/.exec(code.slice(position))[0].length, word, items } : null;
  }
  const end = position + /^\w*/.exec(code.slice(position))[0].length;

  const listItems = () => {
    if (kind === "directive") return Object.keys(DIRECTIVES).map((name) => ({ kind: "directive", name, end: ENDS[name] ?? " " }));
    if (kind === "command") return ["include", ...PP_COMMANDS].map((name) => ({ kind: "directive", name: `#${name}`, end: ENDS[`#${name}`] ?? " " }));
    if (kind === "type") {
      const names = place === "function" ? ["void", ...reference.types] : reference.types;
      return names.map((name) => ({ kind: "type", name, end: name === "void" ? " " : TYPE_ENDS[place] ?? "" }));
    }
    if (kind === "event") {
      return reference.events.filter(isThere).map((entry) => ({ kind: "event", name: entry.name, params: describeParams(entry), entries: [entry] }));
    }
    const isVariable = /^[A-Z]/.test(word), isConstant = word.startsWith("_");
    if (kind === "name" && isConstant) {
      return reference.constants.filter(isThere).map((entry) => (
        { kind: "constant", name: entry.name, ret: entry.ret, params: entry.value && ` = ${entry.value}`, text: entry.text }
      ));
    }

    const before = hideTexts(code.slice(0, start)), visible = `${before} ${hideTexts(code.slice(end))}`; // without the word: it may be no variable yet
    const own = findUserFunctions(code), included = findIncludedFunctions(includes);
    const getReturnType = createReturnTypes(reference, [...own, ...included]);
    const getVariables = () => findVariables(visible, getReturnType);
    const userItems = [...own.map(toUserItem("A function of this code")), ...included.map(toUserItem("A function of an included file"))]
      .filter(({ name }) => name !== word || isAsked);
    if (kind === "method") {
      if (isVariable) return [];
      const { type } = findLastValue(owner, getReturnType, getVariables);
      if (!word && !isAsked && (!type || /\?/.test(owner.slice(owner.lastIndexOf("\n") + 1)))) return [];
      const fits = ({ self }) => !type || self === type;
      const methods = reference.functions.filter((entry) => entry.self && isThere(entry) && (word || fits(entry)));
      return [...userItems.filter(({ self }) => self && (!type || self === type)), ...groupFunctions(methods, fits)];
    }
    const variables = () => Array.from(getVariables(), ([name, type]) => ({ kind: "variable", name, ret: type }));
    if (isVariable) return variables();
    const functions = groupFunctions(reference.functions.filter((entry) => !entry.self && isThere(entry)), () => true);
    return [
      ...(word ? [] : variables()), ...Array.from(KEYWORDS, (name) => ({ kind: "keyword", name, end: getKeywordEnd(name, before) })),
      ...(/\breturn[ \t]+$/.test(before) ? [{ kind: "type", name: "void" }] : []),
      ...userItems.filter(({ self }) => !self), ...functions
    ];
  };

  const unique = new Map();
  for (const item of listItems()) if (!unique.has(item.name)) unique.set(item.name, item); // functions of the user hide others
  const items = sortItems([...unique.values()], word).slice(0, MAX_ITEMS);
  const isReady = items.length === 1 && items[0].name === word && !["function", "event"].includes(items[0].kind); // it is there already
  if (!items.length || (isReady && !isAsked)) return null;
  return { start, end, word, items };
}

/** The value before the ":" of a method. The variables are only looked for if they are needed. */
function findLastValue(owner, getReturnType, getVariables) {
  let variables = null;
  return findValueType(owner, getReturnType, { get: (name) => (variables ??= getVariables()).get(name) });
}

/**
 * What a suggestion writes instead of the word, and where the cursor is after it.
 * @param {Suggestion} item
 * @param {string} rest the code after the word
 * @returns {{ text: string, cursor: number }} cursor: from the start of the text
 */
export function getInsertion({ kind, name, params, entries, end = "" }, rest) {
  if (kind === "function" || kind === "userfunction") {
    if (rest.startsWith("(")) return { text: name, cursor: name.length + 1 };
    const hasParams = entries ? entries.some(({ args }) => args.length > 0) : params !== "()";
    return { text: `${name}()`, cursor: name.length + (hasParams ? 1 : 2) };
  }
  if (kind === "event" && /^[ \t]*(?:\n|$)/.test(rest)) {
    const head = `${name}${params} {\n${INDENT}`;
    return { text: `${head}\n}`, cursor: head.length };
  }
  if (kind === "file") return { text: rest.startsWith('"') ? name : `${name}"`, cursor: name.length + 1 };
  // If it is there already, the cursor goes behind it
  const sign = end.trim()[0], known = end && (sign ? new RegExp(`^[ \\t]*[${sign}]`) : /^[ \t]/).exec(rest)?.[0];
  if (known) return { text: name, cursor: name.length + known.length };
  const isPair = /[)"]$/.test(end), text = name + end;
  return { text, cursor: text.length - (isPair ? 1 : 0) };
}
