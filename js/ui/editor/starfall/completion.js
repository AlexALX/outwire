// js/ui/editor/starfall/completion.js
// What the editor suggests while the user types Starfall code: libraries and their functions, methods of the type that a value probably has, hooks,
// directives, files, and the names of the code itself.

import { ratePath, sortItems } from "../../common/rate_names.js";
import { getCandidates, readDirectives } from "./include_files.js";
import { findContext, findSelf, findUserFunctions, findValueType, findVariables, maskTexts, replaceSelf } from "./lua_context.js";
import { formatEntry } from "./starfall_reference.js";

const MAX_ITEMS = 500; // players have more than 300 methods
const MAX_FILES = 500;
const MAX_INCLUDED = 500_000; // letters of an included file: a bigger one is data
const INDENT = "    ";
const KEYWORDS = (
  "and break continue do else elseif end false for function goto if in local nil not or repeat return then true until while"
).split(" ");
const WITH_SPACE = new Set(["and", "elseif", "for", "goto", "if", "in", "local", "not", "or", "return", "until", "while"]); // something always follows
const DIRECTIVES_ALONE = new Set(["client", "server", "shared", "owneronly", "superuser"]);
/** What is in values of these types, the docs do not say it. */
const FIELDS = { Vector: "xyz", Vector2: "xy", Angle: "pyr", Color: "rgba", Quaternion: "rijk" };
const OPENS_AT_ONCE = ["member", "method", "hook", "file", "directive"]; // without a word

/**
 * @typedef {object} Suggestion
 * @property {"function"|"userfunction"|"variable"|"constant"|"event"|"keyword"|"directive"|"file"|"library"} kind event: a hook
 * @property {string} name what is matched and shown
 * @property {string} [params] beside the name
 * @property {string} [ret] at the end of the line, a type
 * @property {import("./starfall_reference.js").StarfallEntry[]} [entries] several: methods of different types
 * @property {string} [text]
 * @property {string} [end] what is written behind the name
 * @property {boolean} [isLate] after all others
 * @property {boolean} [isInText] it is in quotes, where Enter never means a new line
 * @property {{ text: string, cursor: number }} [insertion] what is written, if it is more than the name
 */

const describeParams = (entry) => formatEntry(entry).replace(/^[^(]*/, "");

/** Where a file runs, "shared": on both sides. */
function findRealm(code) {
  const has = (name) => new RegExp(`^[ \\t]*--@${name}\\b`, "m").test(code), isServer = has("server"), isClient = has("client");
  return isServer === isClient || has("shared") ? "shared" : isServer ? "server" : "client";
}

/** A hook with its function. @param {import("./starfall_reference.js").StarfallEntry} entry @param {{ quote?: string, indent?: string, isInQuotes?: boolean }} options */
export function writeHook({ name, args }, { quote = '"', indent = "", isInQuotes = false }) {
  const params = args.map((arg) => (arg.type.startsWith("...") ? "..." : arg.name)).join(", ");
  const start = `${isInQuotes ? "" : `hook.add(${quote}`}${name}${quote}, ${quote}`;
  return { text: `${start}${quote}, function(${params})\n${indent}${INDENT}\n${indent}end)`, cursor: start.length };
}

/** The files for a directive, or for a function that runs them: those that are included come last for the first, and first for the others. */
function findFiles({ list, path: opened }, typed, code, place) {
  const word = typed.replace(/^\//, ""), getKey = (path) => path.toLowerCase(), folder = getKey(opened.slice(0, opened.lastIndexOf("/") + 1));
  let included = new Set();
  try {
    included = new Set(readDirectives(code).includes.flatMap((include) => getCandidates(include, opened)).map(getKey));
  } catch {
    // an address without a name, the user is still writing it
  }
  const isInclude = /^include/.test(place);
  const all = place === "includedir" || /dir$/.test(place)
    ? [...new Set(list.map(({ path }) => path.slice(0, Math.max(path.lastIndexOf("/"), 0))).filter(Boolean))].map((path) => ({ path, name: "" }))
    : list.filter(({ path }) => getKey(path) !== getKey(opened));
  return all.map(({ path, name }) => {
    const isIncluded = included.has(getKey(path)), rate = ratePath(path, word);
    return { path, name, isIncluded, isThere: rate >= 0, rate: (getKey(path) === getKey(word) ? -1 : rate) + (isIncluded === isInclude ? 10 : 0), isNear: getKey(path).startsWith(folder) };
  }).filter(({ isThere }) => isThere)
    .sort((a, b) => a.rate - b.rate || b.isNear - a.isNear || a.path.localeCompare(b.path))
    .slice(0, MAX_FILES)
    .map(({ path, name, isIncluded }) => (
      { kind: "file", name: path, text: [name !== path && name, isIncluded && "Already included in this code"].filter(Boolean).join(". ") }
    ));
}

const cache = new Map(); // code of an included file -> its functions

/** Functions that included files have for all others. */
function findIncludedFunctions(includes) {
  const codes = includes instanceof Map ? [...includes.values()] : Object.values(includes ?? {});
  return codes.filter((code) => typeof code === "string" && code.length < MAX_INCLUDED).flatMap((code) => {
    if (!cache.has(code)) {
      if (cache.size > 100) cache.clear();
      cache.set(code, findUserFunctions(maskTexts(code)).filter(({ isLocal }) => !isLocal));
    }
    return cache.get(code);
  });
}

/** Everything that is known of the names in a code. @param {number} position for which "self" is looked for */
export function readNames(code, position, reference, includes) {
  const own = findUserFunctions(maskTexts(code)), included = findIncludedFunctions(includes);
  return { own, included, self: findSelf(own, position), ...findVariables(code, reference, [...own, ...included.map((item) => ({ ...item, at: Infinity }))]) };
}

/** What can be written at the cursor, see the one of E2 for its options: expression2/completion.js. */
export function findSuggestions({ code, position, reference, includes = null, files = null, isForGame = false, isAsked = false }) {
  const context = findContext(code, position);
  if (!context) return null;
  const { kind, word, start, place } = context, rest = code.slice(position);
  if (!word && !isAsked && !OPENS_AT_ONCE.includes(kind)) return null;
  const isThere = (entry) => isForGame || entry.isHere;
  if (kind === "file") {
    const isInQuotes = !/^(?:include|clientmain)/.test(place);
    const items = files ? findFiles(files, word, code, place) : [];
    const end = position + (isInQuotes ? /^(?:[^"'\n]*(?=["'])|[^\s)]*)/ : /^[^\n]*/).exec(rest)[0].length;
    return items.length ? { start, end, word, items: items.map((item) => ({ ...item, end: isInQuotes ? code[start - 1] : "" })) } : null;
  }
  let end = position + /^\w*/.exec(rest)[0].length;
  const realm = findRealm(code), isFar = (entry) => realm !== "shared" && entry.realm !== "shared" && entry.realm !== realm;

  const toItem = (entry) => {
    const { kind: entryKind, name, ret, text, args } = entry, base = { kind: entryKind, name, entries: [entry], isLate: isFar(entry) };
    if (entryKind === "function") return { ...base, params: describeParams(entry), ret };
    if (entryKind === "event") return { ...base, params: describeParams(entry), text };
    if (entryKind === "directive") return { ...base, text, params: args.length ? ` ${args[0].name}` : "", end: DIRECTIVES_ALONE.has(name) ? "" : " " };
    return { ...base, text, end: entryKind === "library" ? "." : "" };
  };
  const toUserItem = (text) => ({ name, self, params }) => ({ kind: "userfunction", name, self, params: `(${params})`, text });

  const listItems = () => {
    if (kind === "directive") return reference.directives.filter(isThere).map(toItem);
    if (kind === "hook") {
      const quote = code[start - 1], isCall = place === "add", tail = /^\w*(?:["'][ \t]*)?\)?[ \t]*(?=\n|$)/.exec(rest);
      if (isCall && tail) end = position + tail[0].length; // all of it is written
      const indent = /^[ \t]*/.exec(code.slice(code.lastIndexOf("\n", start - 1) + 1))[0];
      return reference.hooks.filter(isThere).map((entry) => ({
        ...toItem(entry), isInText: true, end: quote, insertion: isCall && tail ? writeHook(entry, { quote, indent, isInQuotes: true }) : undefined
      }));
    }
    // Without the word: it may be no name yet
    const { own, included, self: table, variables, known } = readNames(`${code.slice(0, start)} ${code.slice(end)}`, start, reference, includes);
    const owner = replaceSelf(context.owner ?? "", table);
    const userItems = [...own.map(toUserItem("A function of this code")), ...included.map(toUserItem("A function of an included file"))];
    const getFields = (self) => Array.from(variables).filter(([path]) => path.startsWith(`${self}.`) && !path.slice(self.length + 1).includes("."))
      .map(([path, type]) => ({ kind: "variable", name: path.slice(self.length + 1), ret: type }));

    if (kind === "member") {
      const self = owner.replace(/\s+/g, "").replaceAll(":", "."), isOwn = variables.has(self);
      if (!isOwn && reference.members.has(self)) return [...userItems.filter((item) => item.self === self), ...reference.members.get(self).filter(isThere).map(toItem)];
      const fields = FIELDS[findValueType(owner, known)] ?? "";
      return [...userItems.filter((item) => item.self === self), ...getFields(self), ...[...fields].map((name) => ({ kind: "variable", name, ret: "number" }))];
    }
    if (kind === "method") {
      const type = findValueType(owner, known), self = owner.replace(/\s+/g, ""), isKnown = type && type !== "table";
      const userMethods = userItems.filter((item) => item.self && (item.self === self || (word && !isKnown)));
      if (type === "table") return userMethods;
      if (!isKnown && !word && !isAsked) return userMethods;
      const methods = isKnown ? reference.getMethods(type) : [], names = new Set(methods.map(({ name }) => name));
      // Of unknown values, and of an entity that may be a player
      const others = new Map();
      for (const entry of word || !isKnown ? reference.methods : []) {
        if (names.has(entry.name) || (isKnown && !reference.getTypes(entry.self).includes(type)) || !isThere(entry)) continue;
        others.set(entry.name, [...others.get(entry.name) ?? [], entry]);
      }
      return [
        ...userMethods, ...methods.filter(isThere).map(toItem),
        ...Array.from(others.values(), (entries) => ({ ...toItem(entries[0]), entries, isLate: isKnown || entries.every(isFar) }))
      ];
    }
    return [
      ...userItems.filter(({ self }) => !self),
      ...Array.from(variables).filter(([path]) => !path.includes(".") && path !== "_").map(([name, type]) => ({ kind: "variable", name, ret: type })),
      ...KEYWORDS.map((name) => ({ kind: "keyword", name, end: getKeywordEnd(name, code.slice(0, start)) })),
      ...reference.members.get("").filter(isThere).map(toItem),
      ...[...reference.libraries.values()].filter((entry) => isThere(entry) && reference.members.has(entry.name) && !entry.name.includes(".")).map(toItem)
    ];
  };

  const unique = new Map();
  for (const item of listItems()) if (!unique.has(item.name)) unique.set(item.name, item); // names of the user hide others
  const items = sortItems([...unique.values()], word).slice(0, MAX_ITEMS);
  const isReady = items.length === 1 && items[0].name === word && !["function", "event", "library"].includes(items[0].kind); // it is there already
  if (!items.length || (isReady && !isAsked)) return null;
  return { start, end, word, items };
}

function getKeywordEnd(name, before) {
  if (name === "function") return /(?:^|\n|\blocal)[ \t]*$/.test(before) ? " " : "()"; // or it is a value
  return WITH_SPACE.has(name) ? " " : "";
}

/** What a suggestion writes instead of the word, see the one of E2. @param {Suggestion} item @param {string} rest the code after the word */
export function getInsertion({ kind, name, params, entries, end = "", insertion }, rest) {
  if (insertion) return insertion;
  if (kind === "function" || kind === "userfunction") {
    if (rest.startsWith("(")) return { text: name, cursor: name.length + 1 };
    const hasParams = entries ? entries.some(({ args }) => args.length > 0) : params !== "()";
    return { text: `${name}()`, cursor: name.length + (hasParams ? 1 : 2) };
  }
  if (end && rest.startsWith(end)) return { text: name, cursor: name.length + end.length }; // it is there already
  const text = name + end;
  return { text, cursor: text.length - (end === "()" ? 1 : 0) };
}
