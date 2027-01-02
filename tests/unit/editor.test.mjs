// js/editor.js: E2 code with colors for other projects, without a registry of E2.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { E2_NAMES, E2JS_NAMES, highlightE2 } from "../../js/editor.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { makeHelperStyles } from "../../scripts/helper_styles.mjs";

// Words of the code with their colors, without operators
const getColors = (...args) => [...highlightE2(...args).matchAll(/<span class="tok-(\w+)">([^<]*)<\/span>/g)]
  .filter(([, color]) => color !== "operator")
  .map(([, color, text]) => `${text}:${color}`);

const registry = createCoreRegistry();

test("the names of this project are those of its registry", () => {
  const functions = Object.keys(registry.functions).filter((key) => !key.startsWith("op:"))
    .map((key) => key.split("(")[0].split(":").pop());
  const types = ["number", "void", ...registry.__e2.getTypes().map(({ name }) => name)];
  const sort = (names) => [...new Set(names)].sort();
  const hint = "run node scripts/build_e2_names.mjs, or change HERE in js/ui/editor/expression2/e2_names.js";
  assert.deepEqual(sort(E2JS_NAMES.functions), sort(functions), hint);
  assert.deepEqual(sort(E2JS_NAMES.constants), sort(Object.keys(registry.constants)), hint);
  assert.deepEqual(sort(E2JS_NAMES.types), sort(types), hint);
  for (const kind of ["types", "functions", "constants"]) {
    assert.deepEqual([...E2JS_NAMES[kind]].filter((name) => !E2_NAMES[kind].has(name)), []);
  }
});

test("code looks the same with them as with the registry", () => {
  const folder = new URL("../expression2/", import.meta.url);
  const files = readdirSync(folder, { recursive: true }).filter((name) => name.endsWith(".txt"));
  assert.ok(files.length > 20);
  for (const file of files) {
    const code = readFileSync(new URL(file.replaceAll("\\", "/"), folder), "utf8");
    assert.equal(highlightE2(code, E2JS_NAMES), highlightE2(code, registry), file);
  }
});

test("by default it also knows what only the game has", () => {
  assert.deepEqual(getColors("holoCreate(1) E:propFreeze(1) _DMG_BURN nothing()"), [
    "holoCreate:function", "1:number", "E:variable", "propFreeze:function", "1:number", "_DMG_BURN:constant",
    "nothing:notfound"
  ]);
  assert.deepEqual(getColors("function effect:own(D:damage) {}"), [
    "function:keyword", "effect:typename", "own:userfunction", "D:variable", "damage:typename"
  ]);
});

test("what is not connected is red, as functions of disabled extensions in the game", () => {
  for (const names of [registry, E2JS_NAMES]) {
    assert.deepEqual(getColors("npcStop() print() _DMG_BURN _PI X[1, effect]", names), [
      "npcStop:notfound", "print:function", "_DMG_BURN:notfound", "_PI:constant", "X:variable", "1:number",
      "effect:typename"
    ]);
  }
});

test("names can be lists, for example from a server", () => {
  const names = JSON.parse(`{ "types": ["mytype"], "functions": ["my"], "constants": ["_MINE"] }`);
  assert.deepEqual(getColors("my(_MINE) print(_PI) X[1, mytype]", names), [
    "my:function", "_MINE:constant", "print:notfound", "_PI:notfound", "X:variable", "1:number", "mytype:typename"
  ]);
});

test("names of another server and of included files", () => {
  const names = { ...E2_NAMES, functions: [...E2_NAMES.functions, "myFunction"] };
  assert.deepEqual(getColors("myFunction() print() own()", names, { lib: "function own() {}" }), [
    "myFunction:function", "print:function", "own:userfunction"
  ]);
});

test("the styles have a color for every kind of a word", () => {
  const css = readFileSync(new URL("../../css/expression2/e2_editor.css", import.meta.url), "utf8");
  const code = readFileSync(new URL("../../js/ui/editor/expression2/syntax_e2.js", import.meta.url), "utf8");
  const kinds = new Set(Array.from(code.matchAll(/span\("(\w+)"/g), ([, kind]) => kind));
  assert.ok(kinds.size > 10);
  assert.deepEqual([...kinds].filter((kind) => !css.includes(`.tok-${kind} { color: var(--e2-${kind}); }`)), []);
});

test("the styles for other projects need no other ones", () => {
  const read = (name) => readFileSync(new URL(`../../css/expression2/${name}`, import.meta.url), "utf8");
  const editor = read("e2_editor.css"), starfall = editor + read("../starfall/starfall_editor.css"), helper = makeHelperStyles(fileURLToPath(new URL("../..", import.meta.url)));
  for (const css of [editor, editor + read("e2_editor_completion.css"), editor + helper, starfall, starfall + helper]) {
    const used = Array.from(css.matchAll(/var\((--[\w-]+)/g), ([, name]) => name);
    assert.ok(used.length > 10);
    assert.deepEqual(used.filter((name) => !css.includes(`  ${name}: `)), []);
  }
  // The window itself is ":scope" there: a class only finds what is inside of it, and variables of ":root" would be those of the page
  assert.doesNotMatch(helper, /:root|\.window\b(?!-)|\.helper-modal\b(?!\) \{\n)/);
  assert.match(helper, /\n:scope\[open\] \{/);
});
