// js/ui/editor/starfall/lua_context.js
// What is at a place of Starfall code that is not ready yet: which names it has, what type they probably have, and what can be written there.
// Lua has no types in its code, so this only follows what is easy to see: "local ent = chip():getParent()".

import { splitTypes } from "./starfall_reference.js";

// Comments and strings, all of them also without their end
const HIDDEN = /--\[(=*)\[[\s\S]*?(?:\]\1\]|(?![\s\S]))|--[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))|\/\/[^\n]*|\[(=*)\[[\s\S]*?(?:\]\2\]|(?![\s\S]))|"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?/g;
const NAME = "[A-Za-z_]\\w*", PATH = `${NAME}(?:\\s*[.:]\\s*${NAME})*`;

/**
 * matchAll() for patterns that depend on the letter before them: Safari has no lookbehind before 16.4, one in a module stops the whole page.
 * @param {string} text @param {RegExp} pattern with the flag "g"
 * @param {(before: string, match: RegExpExecArray, text: string) => boolean} isWanted before: "" at the start of the text
 */
export function* matchAfter(text, pattern, isWanted) {
  const reader = new RegExp(pattern);
  for (let match = reader.exec(text); match; match = reader.exec(text)) {
    if (isWanted(text[match.index - 1] ?? "", match, text)) yield match;
    else reader.lastIndex = match.index + 1;
  }
}

/** Not the rest of another name, and no field or method. */
export const isNameStart = (before) => !/[\w.:]/.test(before);

const isComment = (text) => /^(?:--|\/[/*])/.test(text);
const isLong = (text) => /^\[=*\[/.test(text);

/** The code with spaces instead of texts and comments, every other letter stays at its place. All strings have quotes, also [[these]]. */
export const maskTexts = (code) => code.replace(HIDDEN, (text) => {
  const blank = text.replace(/[^\n]/g, " ");
  if (isComment(text) || text.length < 2) return blank;
  const quote = isLong(text) ? '"' : text[0];
  return `${quote}${blank.slice(1, -1)}${quote}`;
});

/** The code with empty strings and without comments. */
export const hideTexts = (code) => code.replace(HIDDEN, (text) => (isComment(text) ? (text.includes("\n") ? "\n" : " ") : '""'));

/** In what the end of this text is: `"`, "'" or "[": a string, "-": a comment, "": none of them. */
export function findTextAtEnd(before) {
  let last = null;
  for (const match of before.matchAll(HIDDEN)) last = match;
  if (!last || last.index + last[0].length !== before.length) return "";
  const [text, commentEquals, equals] = last;
  if (isLong(text)) return text.endsWith(`]${equals}]`) && text.length >= 2 * equals.length + 4 ? "" : "[";
  if (!isComment(text)) return /^(["'])(?:\\[\s\S]|(?!\1)[^\\])*\1$/.test(text) ? "" : text[0];
  if (commentEquals !== undefined) return text.endsWith(`]${commentEquals}]`) ? "" : "-";
  return text.startsWith("/*") && text.length > 3 && text.endsWith("*/") ? "" : "-";
}

const skipSpaces = (text, end) => {
  while (end > 0 && /\s/.test(text[end - 1])) end -= 1;
  return end;
};

const OPEN = { ")": "(", "]": "[", "}": "{" };

/** Where the bracket begins that ends before this place, -1: nowhere. */
function findOpening(text, end) {
  const sign = text[end - 1], open = OPEN[sign];
  let depth = 0;
  for (let i = end - 1; i >= 0; i--) {
    if (text[i] === sign) depth += 1;
    else if (text[i] === open && --depth === 0) return i;
  }
  return -1;
}

const BLOCK_WORDS = /^(?:and|or|not|return|if|elseif|while|until|in|then|do|else|end|local|function|for|repeat)$/;

/**
 * The value at the end of a text, as "chip():getParent()" of "local a = chip():getParent()".
 * @param {string} text see maskTexts()
 * @returns {string} "": there is none
 */
export function readLastValue(text) {
  const last = skipSpaces(text, text.length);
  let end = last, start = last;
  while (end > 0) {
    const sign = text[end - 1];
    if (OPEN[sign]) {
      const open = findOpening(text, end);
      if (open < 0) break;
      start = open;
      end = skipSpaces(text, open);
      if (sign === "}" || (sign === ")" && !/[\w)\]"'}]/.test(text[end - 1] ?? ""))) break;
      continue; // what is called, or what has this index
    }
    if (sign === '"' || sign === "'") {
      const open = text.lastIndexOf(sign, end - 2);
      if (open < 0) break;
      start = open;
      break;
    }
    const word = /\w+$/.exec(text.slice(Math.max(0, end - 100), end))?.[0];
    if (!word) break;
    if (BLOCK_WORDS.test(word)) break;
    start = end - word.length;
    end = skipSpaces(text, start);
    if (!/[.:]/.test(text[end - 1] ?? "") || text[end - 2] === ".") break;
    end = skipSpaces(text, end - 1);
  }
  return text.slice(start, last).trim();
}

const OPERATORS = /^\s*(?:\.\.|[-+*/%^]|==|~=|!=|[<>]=?|&&|\|\|)/;

/** The bracket that ends the one at this place, or the end of the text. */
function findClosing(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if ("([{".includes(text[i])) depth += 1;
    else if (")]}".includes(text[i]) && --depth === 0) return i;
  }
  return text.length;
}

/** @typedef {(path: string) => string} GetType the type of a name, as "ent" or "self.owner", "": not known */
/** @typedef {(self: string, name: string, isMethod: boolean) => string} GetReturn what a function gives back */

/**
 * The type of the value at the start of a text, as far as it can be seen.
 * @param {string} text see maskTexts() @param {{ getType: GetType, getReturn: GetReturn }} known
 * @returns {string} "table": also one of the user, "": not known
 */
export function findValueType(text, { getType, getReturn }) {
  const source = text.trimStart();
  const literal = /^(?:(-?\s*(?:\d|\.\d))|(["'])|(\{)|(true|false|not)\b|(function)\b|(#))/.exec(source);
  if (literal) {
    const [, number, string, table, truth, func, length] = literal;
    if (number || length) {
      const rest = source.replace(/^-?\s*(?:0[xb][\da-f]+|[\d.]+(?:e[-+]?\d+)?|#\s*[\w.]+)/i, "");
      // A number before something else, as in "2 * vec"
      const other = /^\s*[-+*/]\s*(.+)/s.exec(rest);
      return /^\s*\.\.(?!\.)/.test(rest) ? "string" : other ? findValueType(other[1], { getType, getReturn }) : "number";
    }
    return string ? "string" : table ? "table" : truth ? "boolean" : func ? "function" : "";
  }
  let at = 0, type = "", path = "";
  if (source[0] === "(") {
    at = findClosing(source, 0);
    type = findValueType(source.slice(1, at), { getType, getReturn });
    at += 1;
  } else {
    const name = new RegExp(`^${NAME}`).exec(source)?.[0];
    if (!name || BLOCK_WORDS.test(name) || name === "nil") return "";
    path = name;
    at = name.length;
    type = getType(name);
  }
  let member = path, self = "", isMethod = false;
  for (;;) {
    const rest = source.slice(at), spaces = /^[ \t]*/.exec(rest)[0].length, next = rest[spaces];
    if (next === "(" || next === '"' || next === "'" || next === "{") {
      if (!member) return "";
      type = getReturn(self, member, isMethod);
      const end = "({".includes(next) ? findClosing(rest, spaces) : rest.indexOf(next, spaces + 1);
      at += (end < 0 ? rest.length : end) + 1;
      path = "";
      member = "";
      continue;
    }
    if (next === "[") {
      at += findClosing(rest, spaces) + 1;
      type = "";
      path = "";
      member = "";
      continue;
    }
    const access = new RegExp(`^\\s*([.:])\\s*(${NAME})`).exec(rest);
    if (!access || /^\s*\.\./.test(rest)) break;
    const [step, sign, name] = access;
    isMethod = sign === ":";
    // A library is known by its name, a value by its type
    self = isMethod ? type : path || null;
    member = name;
    path = path && `${path}.${name}`;
    type = path ? getType(path) : "";
    at += step.length;
  }
  const rest = source.slice(at);
  if (/^\s*\.\.(?!\.)/.test(rest)) return "string";
  if (/^\s*(?:==|~=|!=|[<>])/.test(rest)) return "boolean";
  const or = /^\s*(?:or|\|\|)\b\s*(.+)/s.exec(rest), and = /^\s*(?:and|&&)\b\s*(.+)/s.exec(rest);
  if (and) return findValueType(and[1], { getType, getReturn });
  if (or && !type) return findValueType(or[1], { getType, getReturn });
  // "vec * 2" is a vector, "count * vec" too
  const operator = OPERATORS.exec(rest);
  if (operator && type === "number") return findValueType(rest.slice(operator[0].length), { getType, getReturn }) || "number";
  return type;
}

const FIELD = new RegExp(`(${PATH})\\s*=\\s*$`), KEY = new RegExp(`(\\s*)${NAME}(?=\\s*=(?!=))`, "y");
const MAX_HEAD = 300; // letters before a bracket or a function that are looked at

/**
 * The names in the brackets of tables, by their places: in "local a = { b = { c = 1 } }" the one of "c" belongs to "a.b".
 * @param {string} text see maskTexts() @returns {Map<number, string|null>} null: the table has no name
 */
function findFields(text) {
  const open = [], fields = new Map();
  for (const { 0: sign, index } of text.matchAll(/[()[\]{},;]/g)) {
    if (sign === "{") {
      const table = open.at(-1), [, name] = FIELD.exec(text.slice(Math.max(0, index - MAX_HEAD), index)) ?? [];
      open.push({ sign, path: !name ? null : table?.sign !== "{" ? name.replace(/\s+/g, "") : table.path && `${table.path}.${name}` });
    } else if (sign === "(" || sign === "[") open.push({ sign });
    else if (")]}".includes(sign)) open.pop();
    if ("{,;".includes(sign) && open.at(-1)?.sign === "{") {
      KEY.lastIndex = index + 1;
      const key = KEY.exec(text);
      if (key) fields.set(index + 1 + key[1].length, open.at(-1).path);
    }
  }
  return fields;
}

/** @typedef {{ name: string, self: string, isMethod: boolean, params: string, isLocal: boolean, at: number }} UserFunction self: "lib" of "function lib.foo()" */

const FUNCTION = new RegExp(`\\bfunction\\s+(${PATH})\\s*\\(([^()]*)\\)|(${PATH})\\s*=\\s*function\\s*\\(([^()]*)\\)`, "g");

/** The functions with names that a code has. @param {string} text see maskTexts() @returns {UserFunction[]} */
export function findUserFunctions(text) {
  const fields = findFields(text);
  return Array.from(matchAfter(text, FUNCTION, (before, { 3: variable }) => !variable || isNameStart(before)), ({ 1: name, 2: params, 3: variable, 4: others, index: at }) => {
    const path = (name ?? variable).replace(/\s+/g, ""), [, self = "", sign = "", own] = /^(?:(.*)([.:]))?(\w+)$/.exec(path);
    return {
      name: own, self: fields.has(at) ? fields.get(at) : self.replaceAll(":", "."), isMethod: sign === ":", params: (params ?? others).trim().replace(/\s+/g, " "),
      isLocal: /\blocal\s+$/.test(text.slice(Math.max(0, at - 20), at)), at
    };
  }).filter(({ self }) => self !== null);
}

/** What "self" is at a place: the table of the last "function table:name()" before it, "": not known. @param {UserFunction[]} functions */
export const findSelf = (functions, at) => functions.findLast((item) => item.isMethod && item.at < at)?.self ?? "";

/** "self.owner" -> "table.owner" */
export const replaceSelf = (path, self) => (self ? path.replace(/^self\b/, self) : path);

const DECLARED = new RegExp(`\\blocal\\s+(?!function\\b)(${NAME}(?:\\s*,\\s*${NAME})*)(?:\\s*=(?!=)\\s*(?=([^\\n]*)))?`, "g");
const ASSIGNED = new RegExp(`(${NAME}(?:\\s*\\.\\s*${NAME})*)\\s*=(?!=)[ \\t]*(?=([^\\n]*))`, "g");
/** A variable that is not declared there. */
const isAssigned = (before, { index }, text) => isNameStart(before) && !(/\s/.test(before) && /\blocal\s+$/.test(text.slice(Math.max(0, index - MAX_HEAD), index)));
const LOOP = new RegExp(`\\bfor\\s+(${NAME}(?:\\s*,\\s*${NAME})*)\\s+(in\\b\\s*([^\\n]*)|=)`, "g");
const PARAMS = new RegExp(`\\bfunction\\b\\s*(?:${PATH})?\\s*\\(([^()]*)\\)`, "g");
const readNames = (text) => text.match(/[A-Za-z_]\w*/g) ?? [];

/** The values of "a, b = first(x, y), second", split at the commas between them. */
function splitValues(text) {
  const values = [""];
  let depth = 0;
  for (const sign of text) {
    if ("([{".includes(sign)) depth += 1;
    else if (")]}".includes(sign)) depth -= 1;
    if (sign === "," && depth === 0) values.push("");
    else values[values.length - 1] += sign;
  }
  return values;
}

const HOOK_HEAD = /\bhook\s*\.\s*add\s*\(\s*(["'])([ \w]*)\1\s*,[^()\n]*,\s*$/;

/** The hook that a function is for, if it is the last argument of hook.add(). @param {string} text see maskTexts() @param {number} at of "function" */
function findHook(code, text, at) {
  const from = Math.max(0, at - MAX_HEAD), head = HOOK_HEAD.exec(text.slice(from, at));
  if (!head) return "";
  const start = from + head.index + head[0].search(/["']/) + 1;
  return code.slice(start, start + head[2].length);
}

/** What a type is called that stands in the docs: only if it is one. */
export const getSingleType = (type = "") => {
  const list = splitTypes(type);
  return list.length === 1 && list[0] !== "any" ? list[0] : "";
};

/**
 * All names that a code gives values to, with their types. A name with values of several types has none.
 * @param {string} code
 * @param {import("./starfall_reference.js").StarfallReference} reference
 * @param {UserFunction[]} [userFunctions] those of this code, and then of its includes
 * @returns {{ variables: Map<string, string>, known: { getType: GetType, getReturn: GetReturn } }} variables: also fields, as "self.owner"
 */
export function findVariables(code, reference, userFunctions = []) {
  const text = maskTexts(code), fields = findFields(text), variables = new Map(), mixed = new Set();
  const isOwn = new Set(userFunctions.map(({ self, name }) => `${self}:${name}`));
  const add = (name, type) => {
    const old = variables.get(name);
    if (!old || !type || old === type) variables.set(name, mixed.has(name) ? "" : old || type);
    else if (reference.getTypes(old).includes(type)) variables.set(name, type); // it can be both, and this is what they have in common
    else if (!reference.getTypes(type).includes(old)) {
      mixed.add(name);
      variables.set(name, "");
    }
  };
  const known = {
    getType: (path) => variables.get(path) ?? "",
    getReturn(self, name, isMethod) {
      if (isOwn.has(`${self}:${name}`)) return "";
      const entry = isMethod ? self && reference.getMethods(self).find((item) => item.name === name) : reference.findMember(self, name);
      return entry ? getSingleType(entry.returns?.[0]?.type) : "";
    }
  };
  const readers = [
    [PARAMS, ({ index, 1: params }) => {
      const name = findHook(code, text, index), hook = name && reference.hooks.find((item) => item.name === name);
      readNames(params).forEach((param, i) => add(param, hook ? getSingleType(hook.args[i]?.type) : ""));
    }],
    [LOOP, ({ 1: names, 2: kind, 3: values = "" }) => {
      const [first, second] = readNames(names), [, found] = /^i?pairs\s*\(\s*find\s*\.\s*(\w+)/.exec(values) ?? [];
      add(first, kind === "=" || /^ipairs\b/.test(values) ? "number" : "");
      if (second) add(second, found === "allPlayers" ? "Player" : found ? "Entity" : "");
    }],
    [DECLARED, ({ 1: names, 2: values = "" }) => assign(readNames(names), values)],
    [ASSIGNED, ({ 1: path, 2: value, index }) => {
      const name = path.replace(/\s+/g, ""), table = fields.get(index);
      if (table === undefined && /,\s*$/.test(text.slice(Math.max(0, index - 20), index))) return; // "a, b = 1, 2"
      if (table !== null) assign([table ? `${table}.${name}` : replaceSelf(name, findSelf(userFunctions, index))], value);
    }]
  ];
  const assign = (names, values) => {
    const list = splitValues(values);
    names.forEach((name, i) => add(name, findValueType(list[i] ?? "", known)));
  };
  const found = readers.flatMap(([pattern, read]) => Array.from(pattern === ASSIGNED ? matchAfter(text, pattern, isAssigned) : text.matchAll(pattern), (match) => ({ match, read })));
  found.sort((a, b) => a.match.index - b.match.index);
  for (const { match, read } of found) read(match);
  return { variables, known };
}

/**
 * @typedef {object} LuaContext
 * @property {"directive"|"file"|"hook"|"member"|"method"|"name"} kind
 * @property {string} word what is written already
 * @property {number} start of the word
 * @property {string} [owner] the value before the "." or the ":"
 * @property {string} [place] directive or function that a file is for, or that of the library hook
 */

const FILE_DIRECTIVE = /--@(include|includedata|includedir|clientmain)[ \t]+([^\n]*)$/;

/** What can be written at a place, null: nothing that is known. @returns {LuaContext|null} */
export function findContext(code, position) {
  const before = code.slice(0, position), line = before.slice(before.lastIndexOf("\n") + 1), inside = findTextAtEnd(before);
  if (inside === "-") {
    const [directive, word] = /--@(\w*)$/.exec(line) ?? [];
    if (directive) return { kind: "directive", word, start: position - word.length };
    const [, place, path] = FILE_DIRECTIVE.exec(line) ?? [];
    return place && !/^https?:|[ \t]as[ \t]/.test(path) ? { kind: "file", word: path, start: position - path.length, place } : null;
  }
  if (inside) {
    const [, call, name, word] = /\b((?:hook\s*\.\s*(?:add|remove|run))|require|dofile|loadfile|requiredir|dodir)\s*\(?\s*(["'])([^"']*)$/.exec(line) ?? [];
    if (!call) return null;
    if (/^hook/.test(call)) return /^\w*$/.test(word) ? { kind: "hook", word, start: position - word.length, place: /\w+$/.exec(call)[0] } : null;
    return name && { kind: "file", word, start: position - word.length, place: call };
  }
  const [word] = /\w*$/.exec(before), start = position - word.length;
  if (/^\d/.test(word)) return null;
  const text = maskTexts(code.slice(0, start)), head = text.trimEnd(), sign = head.at(-1);
  if ((sign === "." && !head.endsWith("..")) || (sign === ":" && !head.endsWith("::"))) {
    if (sign === "." && /(?:^|[^\w.])\d+\.$/.test(head)) return null; // a number
    const owner = readLastValue(head.slice(0, -1));
    return owner ? { kind: sign === "." ? "member" : "method", word, start, owner } : null;
  }
  // Names that the user makes up
  const own = text.slice(text.lastIndexOf("\n") + 1);
  if (/\blocal\s+(?:\w+\s*,\s*)*$/.test(own) || /\bfor\s+(?:\w+\s*,\s*)*$/.test(own) || /\bfunction\s*[\w.:]*\s*(?:\([^()]*)?$/.test(text) || /\bgoto\s+$/.test(own)) return null;
  return { kind: "name", word, start };
}

const BLOCK = /\b(?:function|if|do|repeat|end|until)\b/g;

/**
 * The call whose brackets are around a place, not one around the function that the place is in.
 * @returns {{ name: string, sign: string, owner: string, nameStart: number, start: number, args: string[], isHook?: boolean }|null} start: of the bracket, sign: "." or
 *   ":" before the name, args: those that are written already, isHook: it is the function of a hook, what it gets and not a call
 */
export function findCall(code, position) {
  const before = code.slice(0, position), inside = findTextAtEnd(before);
  if (inside === "-") return null;
  const text = maskTexts(before);
  let depth = 0, commas = [];
  for (let i = text.length - 1; i >= 0; i--) {
    const sign = text[i];
    if (OPEN[sign]) depth += 1;
    else if (sign === "," && depth === 0) commas.unshift(i);
    else if (sign === "(" || sign === "[" || sign === "{") {
      if (depth > 0) {
        depth -= 1;
        continue;
      }
      // Is the cursor in the body of a function that is an argument? Then the call is not what the user writes
      let blocks = 0;
      for (const [word] of text.slice(i).matchAll(BLOCK)) blocks += word === "end" || word === "until" ? -1 : 1;
      if (blocks > 0) return null;
      const head = text.slice(0, i), found = sign === "(" ? new RegExp(`(${NAME})\\s*$`).exec(head.slice(-200)) : null;
      if (!found || /^(?:and|or|not|return|in|until|if|elseif|while)$/.test(found[1])) {
        commas = []; // a table, an index or a formula: they may be in a call
        continue;
      }
      const [, name] = found, nameStart = i - found[0].length, rest = head.slice(0, nameStart).trimEnd(), dot = /(?:^|[^.])([.:])$/.exec(rest)?.[1] ?? "";
      if (name === "function") {
        const hook = findHook(code, text, nameStart); // what it gets is known
        return hook ? { name: hook, sign: "", owner: "", isHook: true, nameStart, start: i, args: commas.map(() => "") } : null;
      }
      if (/\bfunction\s+[\w.:\s]*$/.test(head.slice(0, nameStart).slice(-200))) return null;
      return {
        name, sign: dot, owner: dot ? readLastValue(rest.slice(0, -1)) : "", nameStart, start: i,
        args: commas.map((comma, n) => code.slice((n ? commas[n - 1] : i) + 1, comma).trim())
      };
    }
  }
  return null;
}
