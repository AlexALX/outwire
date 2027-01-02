// Writes js/ui/editor/expression2/e2_names.js: the names that the highlighter knows without E2 itself.
// Usage: node scripts/build_e2_names.mjs, after a new version of Wiremod in original_sources/ or new functions here.
//
// They are in two parts, what this project has and what only the game has, as holograms and finds. Lua makes some
// of its functions in loops, those are only found in the registry.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createCoreRegistry } from "../js/expression2/core/init.js";

const CORE = new URL("../original_sources/wire/lua/entities/gmod_wire_expression2/core/", import.meta.url);
const TARGET = new URL("../js/ui/editor/expression2/e2_names.js", import.meta.url);
const LINE_LENGTH = 110;

const FUNCTION = /^\s*(?:\[[^\]]*\]\s*)?e2function\s+(?:\w+\s+)?(?:\w+\s*:\s*)?([a-z]\w*)\s*\(/gm;
const REGISTERED_FUNCTION = /\bregisterFunction\(\s*"(\w+)"\s*,/g;
const TYPE = /\bregisterType\(\s*"(\w+)"\s*,/g;
const CONSTANT = /\bregisterConstant\(\s*"(\w+)"\s*,/g;

const registry = createCoreRegistry();
const here = {
  types: new Set(["number", "void", ...registry.__e2.getTypes().map(({ name }) => name)]),
  // "op:mul(nn)" is an operator, "entity:pos()" and "print(s)" are functions
  functions: new Set(Object.keys(registry.functions).filter((key) => !key.startsWith("op:"))
    .map((key) => key.split("(")[0].split(":").pop())),
  constants: new Set(Object.keys(registry.constants))
};

const onlyInGame = { types: new Set(), functions: new Set(), constants: new Set() };
for (const file of readdirSync(CORE, { recursive: true }).filter((name) => name.endsWith(".lua"))) {
  const lua = readFileSync(new URL(file.replaceAll("\\", "/"), CORE), "utf8")
    .replace(/--\[\[.*?\]\]|\/\*.*?\*\//gs, "");
  const collect = (kind, pattern, prefix = "") => {
    for (const [, found] of lua.matchAll(pattern)) {
      const name = prefix + found;
      if (!name.startsWith("operator_") && !here[kind].has(name)) onlyInGame[kind].add(name);
    }
  };
  collect("functions", FUNCTION);
  collect("functions", REGISTERED_FUNCTION);
  collect("types", TYPE);
  collect("constants", CONSTANT, "_");
}

/** Sorted names in lines that are not too long. */
function formatNames(names) {
  const lines = [""];
  for (const name of [...names].sort()) {
    if (lines.at(-1).length + name.length >= LINE_LENGTH) lines.push("");
    lines[lines.length - 1] += `${lines.at(-1) && " "}${name}`;
  }
  return lines.map((line) => `    ${line}\n`).join("");
}

const formatPart = (part) => `{
${Object.entries(part).map(([kind, names]) => `  ${kind}: \`\n${formatNames(names)}  \``).join(",\n")}
}`;

writeFileSync(TARGET, `// js/ui/editor/expression2/e2_names.js
// The types, functions and constants of E2, for the highlighter where there is no registry of E2.
// Made by scripts/build_e2_names.mjs.

const HERE = ${formatPart(here)};

const ONLY_IN_GAME = ${formatPart(onlyInGame)};

function getNames(...parts) {
  const join = (kind) => new Set(parts.flatMap((part) => part[kind].trim().split(/\\s+/)));
  return { types: join("types"), functions: join("functions"), constants: join("constants") };
}

/** All of Wiremod, with every extension. */
export const E2_NAMES = getNames(HERE, ONLY_IN_GAME);

/** Only what this project has: code without red names can run here. */
export const E2JS_NAMES = getNames(HERE);
`);
for (const [title, part] of Object.entries({ here, onlyInGame })) {
  console.log(`${title}: ${Object.entries(part).map(([kind, names]) => `${names.size} ${kind}`).join(", ")}`);
}
