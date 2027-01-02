// Writes js/ui/editor/starfall/starfall_names.js: the names that the colors of Starfall code know, without Starfall itself.
// Usage: node scripts/build_starfall_names.mjs <folder with a copy of StarfallEx>, after a new version of it. See starfall_docs.mjs.
//
// They come from the docs of StarfallEx. What is made of them is the same as in
// createWireLibraryMap() of its editor.
import { writeFileSync } from "node:fs";
import { openStarfallDocs } from "./starfall_docs.mjs";

const TARGET = new URL("../js/ui/editor/starfall/starfall_names.js", import.meta.url);
const LINE_LENGTH = 110;

const { lua, read } = await openStarfallDocs(process.argv[2]);
const [names] = lua.run(String.raw`
local methods, environment, libraries = {}, {}, {}
for _, kind in pairs(SF.Docs.Types) do for name in pairs(kind.methods) do methods[name] = true end end
for name in pairs(SF.Docs.Libraries.string.methods) do methods[name] = true end
for name, library in pairs(SF.Docs.Libraries) do
	local found = name == "builtins" and environment or {}
	if name ~= "builtins" then libraries[name] = found end
	for _, list in ipairs({ library.methods, library.fields }) do for member, data in pairs(list) do found[member] = data.class end end
end
for name, data in pairs(SF.Docs.Libraries.builtins.tables) do
	libraries[name] = {}
	for _, field in pairs(data.fields or {}) do libraries[name][field.name] = "field" end
end
return { methods = methods, environment = environment, libraries = libraries }
`, "=names");

const directives = [...read("preprocessor.lua").match(/directives = \{[^]*?\n\t\}/)[0].matchAll(/^\t\t(\w+) = function/gm)].map(([, name]) => name);
const keysOf = (ref) => ref.entries().map(([key]) => key);

/** Sorted names as a text, in lines that are not too long. */
function formatNames(list, indent) {
  const lines = [""];
  for (const name of [...list].sort()) {
    if (lines.at(-1).length + name.length >= LINE_LENGTH) lines.push("");
    lines[lines.length - 1] += `${lines.at(-1) && " "}${name}`;
  }
  return lines.length === 1 ? `"${lines[0]}"` : `\`\n${lines.map((line) => `${indent}  ${line}\n`).join("")}${indent}\``;
}

function formatMembers(ref, indent) {
  const members = ref.entries(), pick = (isFunction) => members.filter(([, kind]) => (kind === "function") === isFunction).map(([name]) => name);
  return `{ functions: ${formatNames(pick(true), indent)}, constants: ${formatNames(pick(false), indent)} }`;
}

const libraries = names.get("libraries").entries().sort(([a], [b]) => (a < b ? -1 : 1));
writeFileSync(TARGET, `// js/ui/editor/starfall/starfall_names.js
// What exists in Starfall on both sides, for the colors of its code. Made by scripts/build_starfall_names.mjs out of the docs of StarfallEx.

const split = (text) => text.split(/\\s+/).filter(Boolean);

/** @param {{ functions: string, constants: string }} names @returns {Map<string, "function"|"constant">} */
const readMembers = ({ functions, constants }) => new Map([
  ...split(functions).map((name) => [name, "function"]), ...split(constants).map((name) => [name, "constant"])
]);

/** In the lines "--@...". */
export const DIRECTIVES = new Set(split(${formatNames(directives, "")}));

/** Methods of all types. */
export const METHODS = new Set(split(${formatNames(keysOf(names.get("methods")), "")}));

/** What needs no library. */
export const ENVIRONMENT = readMembers(${formatMembers(names.get("environment"), "")});

/** Libraries and tables with constants. */
export const LIBRARIES = new Map(Object.entries({
${libraries.map(([name, members]) => `  ${name}: ${formatMembers(members, "  ")}`).join(",\n")}
}).map(([name, members]) => [name, readMembers(members)]));
`);
console.log(`${libraries.length} libraries and tables, ${keysOf(names.get("methods")).length} methods`);
lua.close();
