// Writes js/ui/editor/expression2/e2_docs.js: what every function, event and constant of E2 is for, for the suggestions and the E2 Helper of the editor.
// Usage: node scripts/build_e2_docs.mjs, after a new version of Wiremod in original_sources/ or new functions here.
//
// Names of arguments and descriptions are those of Wiremod, what works here and its cost come from the registry. Lua makes some of
// its functions in loops, for each type: those are only found in the registry and have no names of arguments. What a function cannot do here
// is in e2_limits.mjs.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createCoreRegistry } from "../js/expression2/core/init.js";
import { EVENT_LIMITS, FUNCTION_LIMITS } from "./e2_limits.mjs";

const LUA = new URL("../original_sources/wire/lua/", import.meta.url);
const CORE = new URL("entities/gmod_wire_expression2/core/", LUA);
const TARGET = new URL("../js/ui/editor/expression2/e2_docs.js", import.meta.url);
const DEFAULT_COST = 15;

/** Where the functions are that Lua makes in loops: [pattern of "name(self:args)", extension] */
const LOOPS = [
  [/^ease/, "easings"], [/^egp/, "egpobjects"], [/^ds/, "datasignal"], [/^g(Set|Get|Delete|RemoveAll)|\(xgt:/, "globalvars"],
  [/^(io|changed)/, "selfaware"], [/\(r:/, "array"], [/\(t:/, "table"], [/^swapRows/, "matrix"], [/^select/, "core"]
];

const read = (url) => readFileSync(url, "utf8").replace(/\r\n?/g, "\n");
const files = readdirSync(CORE, { recursive: true }).filter((name) => name.endsWith(".lua"))
  .map((name) => name.replaceAll("\\", "/")).filter((name) => !/(^|\/)(cl_\w+|e2doc|e2tests|e2lib|extpp|extloader|init|custom)\.lua$/.test(name))
  .map((name) => ({ extension: name.replace(/^.*\/|\.lua$/g, ""), lua: read(new URL(name, CORE)).replace(/--\[\[.*?\]\]|\/\*.*?\*\//gs, "").replace(/^\s*--.*$/gm, "") }));

const registry = createCoreRegistry();
const ids = new Map([["number", "n"], ["normal", "n"], ["void", ""], ...registry.__e2.getTypes().map(({ name, id }) => [name, id])]);
for (const { lua } of files) {
  for (const [, name, id] of lua.matchAll(/\bregisterType\(\s*"(\w+)"\s*,\s*"(\w+)"/g)) if (!ids.has(name)) ids.set(name, id);
}
const getId = (type) => ids.get(type.toLowerCase()) ?? type;

/** "nxv2..." -> ["n", "xv2", "..."] */
const splitIds = (text) => text.match(/\.\.\.|x\w\w|\w/g) ?? [];
const splitTypes = (text) => text.split(",").map((part) => part.trim()).filter(Boolean)
  .flatMap((part) => (ids.has(part) ? [getId(part)] : splitIds(part)));
const getKey = (name, self, args) => `${name}(${self ? `${self}:` : ""}${args.join("")})`;

/** The strings of Lua, also joined ones. Null: it is something else */
function readString(text) {
  const parts = text.trim().match(/^(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')$/s);
  return parts ? (parts[1] ?? parts[2]).replace(/\\(.)/gs, (_, letter) => ({ n: "\n", t: " " })[letter] ?? letter) : null;
}

// What the code of Lua says
const functions = new Map(); // key -> { name, self, args, names, ret, cost, extension, attributes }
const events = new Map();
const constants = new Map();
const DECLARATION = /\b__e2setcost\(\s*([\w.]*)\s*\)|((?:^|\n)[ \t]*\[[^\]\n]*\]\s*)?\be2function\s+(?:(\w+)\s+)?(?:(\w+)\s*:\s*)?([a-z]\w*)\s*\(([^)]*)\)|\bregisterFunction\(\s*"(\w+)"\s*,\s*"([\w.:]*)"\s*,\s*"(\w*)"/g;
for (const { extension, lua } of files) {
  let cost = DEFAULT_COST;
  for (const [, newCost, attributes = "", ret = "", self = "", name, params, luaName, pars, rets] of lua.matchAll(DECLARATION)) {
    if (newCost !== undefined) cost = Number(newCost) || DEFAULT_COST;
    else if (luaName) {
      const [own, rest] = pars.includes(":") ? pars.split(":") : ["", pars], args = splitIds(rest);
      functions.set(getKey(luaName, own, args), { name: luaName, self: own, args, names: [], ret: rets, cost: cost + 10, extension, attributes });
    } else if (!name.startsWith("operator")) {
      const list = params.split(",").map((param) => param.trim()).filter(Boolean).map((param) => {
        if (param.startsWith("...")) return ["...", param.slice(3)];
        const [type, arg] = param.split(/\s+/);
        return arg ? [getId(type), arg] : ["n", type];
      });
      const own = self && getId(self), args = list.map(([id]) => id);
      functions.set(getKey(name, own, args), { name, self: own, args, names: list.map(([, arg]) => arg), ret: getId(ret), cost, extension, attributes });
    }
  }
  for (const [, name, args] of lua.matchAll(/\bregisterEvent\(\s*"(\w+)"\s*(?:,\s*\{((?:[^{}]|\{[^{}]*\})*)\})?/g)) {
    events.set(name, { args: [...(args ?? "").matchAll(/\{\s*"(\w+)"\s*,\s*"(\w+)"/g)].map(([, arg, id]) => [arg, id]), extension });
  }
  for (const [, name] of lua.matchAll(/\bregisterConstant\(\s*"(\w+)"\s*,/g)) constants.set(`_${name}`, { extension });
}

// Descriptions, some of them are made for each type
const descriptions = new Map();
const TYPE_NAMES = [...ids].filter(([name, id]) => id && name !== "normal").map(([name, id]) => ({ name: name[0].toUpperCase() + name.slice(1), type: name, typeid: id, short: (name[0].toUpperCase() + name.slice(1)).slice(0, 3) }));
/** "Text " .. name .. " more" with what the variables are, null: something is not known */
function join(text, variables) {
  const parts = text.match(/"(?:[^"\\]|\\.)*"|[^".\s][^".]*/g) ?? [];
  const values = parts.map((part) => readString(part) ?? variables[part.trim()] ?? null);
  return values.includes(null) ? null : values.join("");
}
for (const name of ["wire/client/e2descriptions.lua", ...readdirSync(new URL("custom/", CORE)).filter((file) => file.startsWith("cl_")).map((file) => `entities/gmod_wire_expression2/core/custom/${file}`)]) {
  for (const [, key, value] of read(new URL(name, LUA)).matchAll(/^\s*(?:E2Helper\.Descriptions|E2Desc|desc)\[(.*?)\]\s*=\s*(".*")\s*;?\s*(?:--.*)?$/gm)) {
    for (const type of readString(key) === null ? TYPE_NAMES : [{}]) {
      const signature = join(key, type), text = join(value, type);
      if (signature && text) descriptions.set(signature.replace(/\s/g, ""), text);
    }
  }
}

// What works here
const here = new Set();
for (const [key, entry] of Object.entries(registry.functions)) {
  if (key.startsWith("op:") || !key.includes("(") || here.has(entry)) continue;
  here.add(entry);
  // "entity:pos()" or "pos(e:)"
  const [, before = "", name, inside = "", params] = key.match(/^(?:(\w+):)?(\w+)\((?:(\w+):)?(.*)\)$/);
  const self = getId(before || inside), args = splitTypes(params);
  const signature = getKey(name, self, args), known = functions.get(signature);
  functions.set(signature, { name, self, args, names: [], attributes: "", extension: "", ...known, ret: entry.ret || "", cost: entry.cost, isHere: true });
}
for (const [name, { args }] of Object.entries(registry.events)) {
  events.set(name, { extension: "", ...events.get(name), args: args.map((arg) => (Array.isArray(arg) ? arg : [arg.name, arg.type])), isHere: true });
}
for (const [name, { type, value, description }] of Object.entries(registry.constants)) {
  constants.set(name, { extension: "", ...constants.get(name), type, value, description, isHere: true });
}

// What it cannot do here: each entry gets the number of its text. Whoever has one of its own keeps it.
const limits = [];
/** @param {[string, string][]} groups see e2_limits.mjs @param {Map<string, object>} entries */
function setLimits(groups, entries) {
  const isType = (wanted) => wanted.startsWith("("), isOne = (wanted) => !isType(wanted) && wanted.includes("(");
  const places = [ // what is said of one function goes before what is said of a name, and that before a type
    [isOne, (key) => key],
    [(wanted) => !wanted.includes("("), (_, { name }) => name],
    [isType, (_, { self }) => `(${self}:)`]
  ];
  for (const [isKind, getName] of places) {
    for (const [text, names] of groups) {
      if (!limits.includes(text)) limits.push(text);
      for (const wanted of names.split(" ").filter(isKind)) {
        const found = [...entries].filter(([key, entry]) => entry.isHere && getName(key, { name: key, ...entry }) === wanted);
        if (!found.length) throw new Error(`e2_limits.mjs: there is no ${wanted} here`);
        for (const [, entry] of found) entry.limit ??= limits.indexOf(text);
      }
    }
  }
}
setLimits(FUNCTION_LIMITS, functions);
setLimits(EVENT_LIMITS, events);

/** Lists of lines for each extension. A line has its fields between "|", the text is the last one and can have some too. */
function formatGroups(entries, toLine) {
  const groups = Object.groupBy(entries, ([, { extension }]) => extension || "core");
  return Object.keys(groups).sort().map((extension) => {
    const lines = groups[extension].map(([key, entry]) => `    ${JSON.stringify(toLine(key, entry))}`).sort();
    return `  ${extension}: [\n${lines.join(",\n")}\n  ]`;
  }).join(",\n");
}
const getFlag = ({ isHere, limit = "" }) => (isHere ? limit : "game");
const clean = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

for (const [key, entry] of functions) entry.extension ||= LOOPS.find(([pattern]) => pattern.test(key))?.[1] ?? "";
const functionText = formatGroups([...functions], (key, entry) => {
  const { attributes, name, names, ret, cost } = entry, deprecated = attributes.match(/\bdeprecated(?:\s*=\s*"([^"]*)")?/);
  const text = descriptions.get(key) ?? descriptions.get(name);
  return [key, names.join(","), ret, cost, getFlag(entry), deprecated ? clean(deprecated[1]) || "Deprecated" : "", clean(text)].join("|");
});
const eventText = formatGroups([...events], (name, entry) => [name, entry.args.map(([arg, id]) => `${arg}:${id}`).join(","), getFlag(entry)].join("|"));
const constantText = formatGroups([...constants], (name, entry) => {
  const { type = "", value } = entry, isSimple = typeof value === "number" || typeof value === "string";
  return [name, type, isSimple ? clean(value).replaceAll("|", "") : "", getFlag(entry), clean(entry.description)].join("|");
});

writeFileSync(TARGET, `// js/ui/editor/expression2/e2_docs.js
// What the functions, events and constants of E2 are for. Made by scripts/build_e2_docs.mjs from Wiremod, whose descriptions these are,
// and from the functions of this project. It is big, so only e2_reference.js loads it, which also knows what the fields are.

/** Names of types and their short ones. */
export const TYPES = ${JSON.stringify(Object.fromEntries(ids))};

/** What functions and events cannot do in this project, see scripts/e2_limits.mjs. */
export const LIMITS = [
${limits.map((text) => `  ${JSON.stringify(text)}`).join(",\n")}
];

/** "name(self:arguments)|names of the arguments|what it returns|cost|game: not in this project, or a number in LIMITS|why it is old|text" */
export const FUNCTIONS = {
${functionText}
};

/** "name|arguments|game or a number in LIMITS" */
export const EVENTS = {
${eventText}
};

/** "name|type|value|game|text" */
export const CONSTANTS = {
${constantText}
};
`);
const count = (map) => `${map.size} (${[...map.values()].filter(({ isHere }) => isHere).length} here)`;
console.log(`functions: ${count(functions)}, events: ${count(events)}, constants: ${count(constants)}`);
