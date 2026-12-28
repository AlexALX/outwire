// js/ui/editor/expression2/code_context.js
// What is at a place of an E2 code that is not ready yet, so that the compiler cannot say it: which types variables have, and what
// can be written there.

const TYPE = "[a-z][a-z0-9]*", NAME = "[A-Z]\\w*", WORD = "[a-z]\\w*";
// Texts of the header, comments and strings, all of them also without their end. "$" would be the end of a line
const HIDDEN = /^@(?:name|model)[^\n]*|#\[[\s\S]*?(?:\]#|(?![\s\S]))|#(?!include\b|ifn?def\b|else\b|endif\b|error\b|warning\b)[^\n]*|"(?:\\[\s\S]|[^"\\])*(?:"|(?![\s\S]))/gm;

const FUNCTION = new RegExp(`^[ \\t]*function\\s+(?:(${TYPE})\\s+)?(?:(${TYPE})\\s*:\\s*)?(${WORD})\\s*\\(([^)]*)\\)`, "gm");
const HEADER_LINE = /^@(?:inputs|outputs|persist)\b(.*)$/gm;
const HEADER_VARIABLE = new RegExp(`\\[([^\\]]*)\\](?:\\s*:\\s*(${TYPE}))?|(${NAME})(?:\\s*:\\s*(${TYPE}))?`, "g");
const DECLARED = new RegExp(`(?:\\[([\\w\\s,]*)\\]|\\b(${NAME}))\\s*:\\s*(${TYPE})\\b(?!\\s*\\()`, "g");
const ASSIGNED = new RegExp(`^[ \\t]*(?:(?:local|let|const)\\s+)?(${NAME})\\s*=(?!=)[ \\t]*(.+?)[ \\t;,]*$`, "gm");
const VARIABLE = new RegExp(`\\b${NAME}`, "g");

/** The code with spaces instead of texts and comments, every other letter stays at its place. */
export const maskTexts = (code) => code.replace(HIDDEN, (text) => (
  text.startsWith('"') && text.length > 1 ? `"${" ".repeat(text.length - 2)}"` : " ".repeat(text.length)
));

/** The code with empty strings and without comments. */
export const hideTexts = (code) => code.replace(HIDDEN, (text) => (text.startsWith('"') ? '""' : ""));

/** In what the end of this text is: `"`: a string, "#": a comment, "@": a text of the header, "": none of them. */
export function findTextAtEnd(before) {
  let last = null;
  for (const match of before.matchAll(HIDDEN)) last = match;
  if (!last || last.index + last[0].length !== before.length) return "";
  const [text] = last, isClosed = text.startsWith("#[") ? text.length > 3 && text.endsWith("]#") : /^"(?:\\[\s\S]|[^"\\])*"$/.test(text);
  return isClosed ? "" : text[0];
}

/** @typedef {{ name: string, self: string, ret: string, params: string }} UserFunction params: as they are written */

/** The functions that a code has. @returns {UserFunction[]} */
export const findUserFunctions = (code) => Array.from(hideTexts(code).matchAll(FUNCTION), ([, ret = "", self = "", name, params]) => (
  { name, self, ret: ret === "void" ? "" : ret, params: params.trim().replace(/\s+/g, " ") }
));

const textCache = new Map(); // code of an included file -> its functions

/** The functions of all included files. @param {Map|object|string[]|null} includes their codes @returns {UserFunction[]} */
export function findIncludedFunctions(includes) {
  const codes = includes instanceof Map ? [...includes.values()] : Object.values(includes ?? {});
  return codes.filter((code) => typeof code === "string").flatMap((code) => {
    if (!textCache.has(code)) {
      if (textCache.size > 200) textCache.clear();
      textCache.set(code, findUserFunctions(code));
    }
    return textCache.get(code);
  });
}

/**
 * Return types of all functions that are there, for findValueType().
 * @param {import("./e2_reference.js").E2Reference} reference @param {UserFunction[]} userFunctions
 */
export function createReturnTypes(reference, userFunctions) {
  const known = new Map();
  return (name, self) => {
    const key = `${self}:${name}`;
    if (!known.has(key)) {
      const list = [...userFunctions, ...reference.byName.get(name) ?? []].filter((entry) => entry.self === self);
      known.set(key, new Set(list.map(({ ret }) => ret)).size === 1 ? list[0].ret : "");
    }
    return known.get(key);
  };
}

const FUNCTION_START = new RegExp(`\\bfunction\\b\\s*(?:(${TYPE})\\s+)?(?:${TYPE}\\s*:\\s*)?(?:${WORD}\\s*)?\\([^()]*\\)\\s*$`);
const MAX_HEAD = 500; // letters before a "{" that are looked at

/** Does the function around the end of this text give a value back? @param {string} text without comments, see hideTexts() */
export function returnsValue(text) {
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    if (text[i] === "}") depth += 1;
    else if (text[i] === "{" && --depth < 0) {
      depth = 0;
      const start = FUNCTION_START.exec(text.slice(Math.max(0, i - MAX_HEAD), i));
      if (start) return /^function\s*\(/.test(start[0]) || !["", "void"].includes(start[1] ?? ""); // one without a name can return anything
    }
  }
  return false;
}

/** Where the bracket is that belongs to the one at the end, -1: there is none. */
function findOpening(text) {
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    if (text[i] === ")") depth += 1;
    else if (text[i] === "(" && --depth === 0) return i;
  }
  return -1;
}

/**
 * The value that a text ends with: a variable, a string, a call or R[1, type].
 * @param {string} text without comments, see hideTexts()
 * @param {(name: string, self: string) => string} getReturnType of a function, self: "": it is no method, "" if there are several
 * @param {Map<string, string>} variables their types
 * @returns {{ type: string, start: number }} type: "" if it is not known, start: where the value begins
 */
export function findValueType(text, getReturnType, variables) {
  const { length } = text.trimEnd(), end = text.slice(0, length);
  if (end.endsWith('"')) return { type: "string", start: length - 2 };
  const variable = /\b[A-Z]\w*$/.exec(end);
  if (variable) return { type: variables.get(variable[0]) ?? "", start: variable.index };
  const element = /\b[A-Z]\w*\s*\[[^[\]]*,\s*([a-z][a-z0-9]*)\s*\]$/.exec(end);
  if (element) return { type: element[1], start: element.index };
  if (!end.endsWith(")")) return { type: "", start: length };

  const before = end.slice(0, Math.max(findOpening(end), 0)), name = /\b[a-z]\w*\s*$/.exec(before);
  if (!name) return { type: "", start: before.length };
  const owner = before.slice(0, name.index).trimEnd();
  if (!owner.endsWith(":")) return { type: getReturnType(name[0].trim(), ""), start: name.index };
  const self = findValueType(owner.slice(0, -1), getReturnType, variables);
  return { type: self.type && getReturnType(name[0].trim(), self.type), start: self.start };
}

/**
 * The variables of a code with their types, "" if they are not known or not always the same.
 * @param {string} code without comments, see hideTexts()
 * @param {(name: string, self: string) => string} getReturnType see findValueType()
 * @returns {Map<string, string>}
 */
export function findVariables(code, getReturnType) {
  const variables = new Map(), declared = new Set();
  const add = (name, type) => variables.set(name, (variables.get(name) || type) === type ? type : "");
  for (const [, line] of code.matchAll(HEADER_LINE)) {
    for (const [, group, groupType, name, type] of line.matchAll(HEADER_VARIABLE)) {
      for (const item of group?.match(VARIABLE) ?? [name]) {
        if (!item) continue;
        variables.set(item, groupType || type || "number");
        declared.add(item);
      }
    }
  }
  for (const [, group, name, type] of code.matchAll(DECLARED)) {
    for (const item of group?.match(VARIABLE) ?? [name]) if (item && !declared.has(item)) add(item, type);
  }
  for (const [, name, value] of code.matchAll(ASSIGNED)) {
    if (declared.has(name)) continue;
    const { type, start } = /^-?\d[\w.]*$/.test(value) ? { type: "number", start: 0 } : findValueType(value, getReturnType, variables);
    if (type && start === 0) add(name, type);
  }
  for (const [name] of code.matchAll(VARIABLE)) if (!variables.has(name)) variables.set(name, "");
  return variables;
}

/**
 * What can be written at a place.
 * @param {string} code
 * @param {number} position of the cursor
 * @returns {{ kind: "directive"|"command"|"file"|"event"|"type"|"method"|"name", word: string, start: number, owner: string, place: string }|null} word:
 *   what is there already, before the cursor, start: of the word, owner: the text before the ":" of a method, place: of a type, see completion.js.
 *   null: nothing, as in a string
 */
export function findContext(code, position) {
  const before = code.slice(0, position), lineStart = before.lastIndexOf("\n") + 1, rawLine = before.slice(lineStart);
  const path = /^\s*#include\s*"([^"]*)$/.exec(rawLine);
  if (path) {
    const isHidden = findTextAtEnd(before.slice(0, lineStart)); // in a comment of several lines
    return isHidden ? null : { kind: "file", word: path[1], start: position - path[1].length, owner: "", place: "" };
  }
  const sign = /^(\s*)([@#])([a-z]*)$/.exec(rawLine);
  if (sign && (sign[2] === "#" || !sign[1])) {
    const hidden = findTextAtEnd(before.slice(0, lineStart)); // in a comment of several lines
    return hidden ? null : { kind: sign[2] === "@" ? "directive" : "command", word: sign[2] + sign[3], start: lineStart + sign[1].length, owner: "" };
  }
  if (findTextAtEnd(before)) return null;

  const [word] = /\w*$/.exec(before), start = position - word.length;
  if (/^\d/.test(word)) return null;
  const visible = hideTexts(before), head = visible.slice(0, visible.length - word.length), line = head.slice(head.lastIndexOf("\n") + 1);
  const found = (kind, { owner = "", place = "" } = {}) => ({ kind, word, start, owner, place });
  if (line.startsWith("@")) return /:\s*$/.test(line) ? found("type", { place: "header" }) : null;
  if (/^\s*#/.test(line)) return null;
  if (/^\s*event\s+$/.test(line)) return found("event");
  if (/\bfunction\s+$/.test(line)) return found("type", { place: "function" });
  if (/\bfunction\s+[a-z]\w*\s+$/.test(line)) return found("type", { place: "owner" });
  if (/\b(?:function\b[^()]*|event\s+\w+\s*)\([^)]*:\s*$/.test(line)) return found("type", { place: "argument" });
  if (/\bforeach\s*\([^)=]*:\s*$/.test(line)) return found("type", { place: "loop" });
  if (/\bcatch\s*\([^)]*:\s*$/.test(line)) return found("type", { place: "argument" });
  if (/\b[A-Z]\w*\s*\[[^[\]]*,\s*$/.test(line) && !/^[A-Z_]/.test(word)) return found("type", { place: "index" });
  if (/:\s*$/.test(line)) {
    const owner = head.replace(/\s*:\s*$/, "");
    // "A ? B : c" is no method, but nobody can know it before the end
    if (/[\w)"\]]$/.test(owner)) return found("method", { owner });
  }
  return found("name");
}
