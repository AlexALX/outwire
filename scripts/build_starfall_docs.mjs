// Writes js/ui/editor/starfall/starfall_docs.js: what every function, method, hook, constant and directive of Starfall is for, for the suggestions and the
// Starfall Helper of the editor.
// Usage: node scripts/build_starfall_docs.mjs <folder with a copy of StarfallEx>, after a new version of it, after another file of it was added to
// STARFALL_FILES, or after a change in starfall_limits.mjs. See starfall_docs.mjs.
import { existsSync, writeFileSync } from "node:fs";
import { openStarfallDocs } from "./starfall_docs.mjs";
import { STARFALL_HOOK_LIMITS, STARFALL_LIMITS, STARFALL_MISSING, STARFALL_REALMS } from "./starfall_limits.mjs";

const TARGET = new URL("../js/ui/editor/starfall/starfall_docs.js", import.meta.url);
const HERE = new URL("../external/starfallex/starfall/", import.meta.url);

const { lua, sources } = await openStarfallDocs(process.argv[2]);
const [docs] = lua.run("return SF.Docs", "=docs");

const has = (ref) => typeof ref?.entries === "function";
const byName = ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0);
/** [name, docs] in a table of docs */
const listNames = (ref) => (has(ref) ? ref.entries().sort(byName) : []);
const listItems = (ref) => (has(ref) ? ref.entries().sort(([a], [b]) => a - b).map(([, item]) => item) : []);
const clean = (text) => String(text ?? "").replace(/[ \t]+/g, " ").replace(/ ?\r?\n ?/g, "\n").trim();

const limits = [...STARFALL_LIMITS, ...STARFALL_HOOK_LIMITS.map(([text, names]) => [text, names.replace(/\w+/g, "hook:$&")])];
const limitTexts = [...new Set(limits.map(([text]) => text))], limitOf = new Map();
for (const [text, names] of limits) {
  for (const name of names.split(" ")) {
    if (limitOf.has(name)) throw new Error(`${name} has two limits`);
    limitOf.set(name, limitTexts.indexOf(text));
  }
}
const realmOf = new Map(Object.entries(STARFALL_REALMS).flatMap(([realm, names]) => names.split(" ").map((name) => [name, realm])));
const missing = new Set(STARFALL_MISSING.split(" "));
const unused = new Set([...limitOf.keys(), ...realmOf.keys(), ...missing]);

/** [name, text, realm, arguments, returned values, "game" or the number of a limit], without what is empty at the end. See starfall_reference.js */
function toLine(data, fullName) {
  const isHere = existsSync(new URL(data.get("path").replace(/#.*/, ""), HERE)) && !missing.has(fullName), limit = limitOf.get(fullName);
  unused.delete(fullName);
  if (limit !== undefined && !isHere) throw new Error(`${fullName} is not here, so it needs no limit`);
  const toValue = (names) => (value) => names.map((name) => clean(value.get(name))).filter((text, i, list) => text || list.slice(i).some(Boolean));
  const line = [
    data.get("name"), clean(data.get("description")), { server: 1, client: 2 }[realmOf.get(fullName) ?? data.get("realm")] ?? 0,
    listItems(data.get("params")).map(toValue(["name", "type", "description"])), listItems(data.get("returns")).map(toValue(["type", "description"])),
    isHere ? limit ?? "" : "game"
  ];
  while (line.length > 2 && (line.at(-1) === "" || line.at(-1) === 0 || line.at(-1).length === 0)) line.pop();
  return line;
}

const functions = {}, constants = {}, methods = {}, libraries = {}, types = {};
// Constants of a table are lines too, but all that is known of them is that of the table
const addTable = (owner, data) => {
  // KEY["0"] is KEY.KEY0 too
  const fields = listItems(data.get("fields")).filter((field) => /^[A-Za-z_]\w*$/.test(field.get("name"))).map((field) => [field.get("name"), clean(field.get("description"))].filter((text, i) => text || !i));
  if (fields.length) constants[owner] = [toLine(data, owner), fields];
};
for (const [name, library] of listNames(docs.get("Libraries"))) {
  const isBuiltin = name === "builtins", owner = isBuiltin ? "" : name, prefix = isBuiltin ? "" : `${name}.`;
  if (!isBuiltin) libraries[name] = toLine(library, name);
  functions[owner] = listNames(library.get("methods")).map(([member, data]) => toLine(data, prefix + member));
  for (const [member, table] of listNames(library.get("tables"))) addTable(prefix + member, table);
  const fields = listNames(library.get("fields")).map(([, data]) => data);
  if (fields.length) constants[owner] = [[owner, ""], fields.map((data) => [data.get("name"), clean(data.get("description"))])];
}
const parents = new Map(Object.values(sources).flatMap((code) => (
  [...code.matchAll(/SF\.RegisterType\("(\w+)"[^\n]*?, "(\w+)"(?:\)|, function)/g)].map(([, name, parent]) => [name, parent])
)));
for (const [name, type] of listNames(docs.get("Types"))) {
  const parent = parents.get(name), isKnown = parent && has(docs.get("Types").get(parent)); // the locked ones have no docs of their own
  types[name] = isKnown ? parent : "";
  // Nobody calls a metamethod by its name
  methods[name] = listNames(type.get("methods")).filter(([member]) => !member.startsWith("__")).map(([member, data]) => toLine(data, `${name}:${member}`));
}
const hooks = listNames(docs.get("Hooks")).map(([, data]) => toLine(data, `hook:${data.get("name")}`));
const directives = listNames(docs.get("Directives")).map(([, data]) => toLine(data, `@${data.get("name")}`));
if (unused.size) throw new Error(`starfall_limits.mjs has names that StarfallEx does not have: ${[...unused].join(", ")}`);

const write = (groups) => `{\n${Object.entries(groups).map(([name, lines]) => `  ${JSON.stringify(name)}: [\n${writeLines(lines, "    ")}\n  ]`).join(",\n")}\n}`;
const writeLines = (lines, indent) => lines.map((line) => indent + JSON.stringify(line)).join(",\n");

writeFileSync(TARGET, `// js/ui/editor/starfall/starfall_docs.js
// What the functions, methods, hooks, constants and directives of Starfall are for. Made by scripts/build_starfall_docs.mjs from StarfallEx, whose
// descriptions these are. It is big, so only starfall_reference.js loads it, which also knows what the fields are.

/** Types and those that they have all methods of. */
export const TYPES = ${JSON.stringify(types)};

/** What functions cannot do in this project, see scripts/starfall_limits.mjs. */
export const LIMITS = [
${writeLines(limitTexts, "  ")}
];

export const DIRECTIVES = [
${writeLines(directives, "  ")}
];

export const HOOKS = [
${writeLines(hooks, "  ")}
];

export const LIBRARIES = {
${Object.entries(libraries).map(([name, line]) => `  ${JSON.stringify(name)}: ${JSON.stringify(line)}`).join(",\n")}
};

/** By their library, "": they need none. */
export const FUNCTIONS = ${write(functions)};

/** By their type. */
export const METHODS = ${write(methods)};

/** By the table that they are in: [what is known of it, names with descriptions]. */
export const CONSTANTS = ${write(constants)};
`);
const count = (groups) => Object.values(groups).flat().length;
console.log(`${count(functions)} functions, ${count(methods)} methods, ${hooks.length} hooks, ${Object.keys(constants).length} tables with constants`);
lua.close();
