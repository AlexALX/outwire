// The rules for imports between the folders of js/, see "Target Architecture" in AGENTS.md.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";

const JS = new URL("../../js/", import.meta.url);

// A file imports from its own layer and from those before it
const LAYERS = ["libs", "world", "wire", "glua", "expression2", "starfallex", "wiremod", "entities", "contraptions", "circuit", "ui"];
// What is beside the layers -> who may import it
const BESIDE = {
  "platform": (file) => isPage(file) || file.startsWith("platform/"),
  "vendor": (file) => file.startsWith("ui/"),
  "index.js": () => false, // it is for other projects, as the next ones
  "editor.js": () => false,
  "editor_completion.js": () => false,
  "editor_helper.js": () => false,
  "starfall_editor.js": () => false,
  "starfall_editor_completion.js": () => false,
  "starfall_editor_helper.js": () => false
};
// What they may import themselves, as if they were in this layer
const BESIDE_LAYERS = {
  "platform": "world", "index.js": "expression2", "editor.js": "ui", "editor_completion.js": "ui", "editor_helper.js": "ui",
  "starfall_editor.js": "ui", "starfall_editor_completion.js": "ui", "starfall_editor_helper.js": "ui"
};

// Parts of expression2/ -> the other parts that they may import
const E2_PARTS = {
  "base": [],
  "core": [],
  "chip": ["base", "core"],
  "e2tests.js": ["base", "core", "chip"]
};

// Parts of ui/editor/ that other projects use -> the other parts that they may import, and what of ui/common/. The rest may import all of them
const EDITOR_PARTS = {
  "expression2": { parts: [], common: ["escape_html.js", "rate_names.js"] },
  "starfall": { parts: [], common: ["escape_html.js", "rate_names.js"] },
  "field": { parts: [], common: ["keyboard_shortcuts.js"] },
  "assist": { parts: ["expression2", "starfall", "field"] }
};

// An addition to Wiremod that nothing needs: only pages, windows and the places that put it in may know it
const ALX_PC = "libs/alx_pc/";
const KNOW_ALX_PC = ["entities/index.js", "circuit/circuit_world.js", "circuit/disc_files.js", "circuit/dhdd_files.js", "circuit/dupe/dupe_models.js", "circuit/dupe/dupe_cables.js"];
const mayKnowAlxPc = (file) => file.startsWith(ALX_PC) || file.startsWith("ui/") || KNOW_ALX_PC.includes(file);

const isPage = (file) => /^ui\/\w+_page\.js$/.test(file);

const files = readdirSync(JS, { recursive: true })
  .map((name) => name.replaceAll("\\", "/"))
  .filter((name) => name.endsWith(".js") && !name.startsWith("vendor/"));

/** What a file imports, also types in its comments and scripts of workers. */
function getImports(file, text = readFileSync(new URL(file, JS), "utf8")) {
  const found = text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\bnew URL\(\s*)["'](\.{1,2}\/[^"']+)["']/g);
  return Array.from(found, ([, path]) => posix.join(posix.dirname(file), path));
}

/** Why a file may not import another one, null if it may. */
function findProblem(file, target) {
  const [from, part] = file.split("/");
  const [to, targetPart] = target.split("/");
  if (BESIDE[to]) return BESIDE[to](file) ? null : `${to}/ is not for this file`;
  if (LAYERS.indexOf(to) > LAYERS.indexOf(BESIDE_LAYERS[from] ?? from)) {
    return `${to}/ is above ${from}/`;
  }
  if (from === "expression2" && to === "glua") return "E2 works without Lua";
  if (["starfallex", "wiremod"].includes(from) && ["expression2", "starfallex"].includes(to) && from !== to) return `${from}/ does not know ${to}/`;
  if (target.startsWith(ALX_PC) && !mayKnowAlxPc(file)) return "ALX PC is not a part of Wiremod";
  if (from === "expression2" && to === from && part !== targetPart && !E2_PARTS[part].includes(targetPart)) {
    return `expression2/${part} may not use expression2/${targetPart}`;
  }
  const rule = file.startsWith("ui/editor/") && EDITOR_PARTS[file.split("/")[2]];
  if (rule) {
    const [layer, folder, name] = target.split("/"), own = file.split("/")[2];
    const isKnown = layer === "ui" && (folder === "editor" ? name === own || rule.parts.includes(name) : rule.common?.includes(name) ?? true);
    if (!isKnown) return `editor/${own} may not use ${target}`;
  }
  return null;
}

test("every file is in a folder of the architecture", () => {
  const places = [...LAYERS, ...Object.keys(BESIDE)];
  assert.deepEqual(files.filter((file) => !places.includes(file.split("/")[0])), []);
  const parts = files.filter((file) => file.startsWith("expression2/")).map((file) => file.split("/")[1]);
  assert.deepEqual([...new Set(parts)].sort(), Object.keys(E2_PARTS).sort());
});

test("files import only what their layer may know", () => {
  const problems = [];
  for (const file of files) {
    for (const target of getImports(file)) {
      const problem = findProblem(file, target);
      if (problem) problems.push(`${file} -> ${target}: ${problem}`);
    }
  }
  assert.deepEqual(problems, []);
});

/** All files that come with one, without types and examples in comments. */
function getLoaded(entry) {
  const loaded = new Set([entry]);
  for (const file of loaded) {
    const code = readFileSync(new URL(file, JS), "utf8").replace(/\/\*\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    for (const target of getImports(file, code)) loaded.add(target);
  }
  return [...loaded];
}

test("the editor for other projects comes without E2 itself", () => {
  for (const entry of ["editor.js", "editor_completion.js", "editor_helper.js"]) {
    assert.deepEqual(getLoaded(entry).filter((file) => !file.startsWith("ui/")), [entry]);
  }
  assert.ok(getLoaded("editor.js").includes("ui/editor/expression2/syntax_e2.js"));
});

test("the options of the editor are only loaded by those who want them", () => {
  const editor = getLoaded("editor.js"), completion = getLoaded("editor_completion.js"), helper = getLoaded("editor_helper.js");
  const isOption = (file) => /\/assist\/|e2_docs|e2_reference|code_context|completion|dialog|icons/.test(file);
  assert.deepEqual(editor.filter(isOption), []);
  assert.ok(completion.includes("ui/editor/expression2/e2_docs.js"));
  assert.ok(helper.includes("ui/editor/expression2/e2_docs.js"));
  for (const files of [completion, helper]) { // nor do they bring the editor along
    assert.deepEqual(files.filter((file) => /code_editor|code_layer|syntax_e2|e2_names/.test(file)), []);
  }
  assert.deepEqual(completion.filter((file) => /dialog|icons|e2_helper/.test(file)), []);
  assert.deepEqual(helper.filter((file) => /completion_list|argument_hint|auto_completion/.test(file)), []);
});

test("the editor of each language comes without the other one", () => {
  const editor = getLoaded("starfall_editor.js"), completion = getLoaded("starfall_editor_completion.js"), helper = getLoaded("starfall_editor_helper.js");
  for (const loaded of [editor, completion, helper]) {
    assert.deepEqual(loaded.filter((file) => file !== loaded[0] && !file.startsWith("ui/")), []);
    assert.deepEqual(loaded.filter((file) => file.includes("/expression2/") || /e2_helper/.test(file)), []);
  }
  for (const entry of ["editor.js", "editor_completion.js", "editor_helper.js"]) assert.deepEqual(getLoaded(entry).filter((file) => file.includes("starfall")), []);
  assert.ok(editor.includes("ui/editor/starfall/syntax_starfall.js"));
  assert.deepEqual(editor.filter((file) => /\/assist\/|_docs|_reference|completion|dialog|icons/.test(file)), []);
  for (const loaded of [completion, helper]) {
    assert.ok(loaded.includes("ui/editor/starfall/starfall_docs.js"));
    assert.deepEqual(loaded.filter((file) => /code_editor|code_layer|syntax_starfall/.test(file)), []);
  }
});

test("what the editor knows of E2 and Starfall needs no page", () => {
  const known = files.filter((file) => /^ui\/editor\/(?:expression2|starfall)\//.test(file) && !file.endsWith("_docs.js"));
  assert.ok(known.length > 12);
  const usesPage = (file) => /\b(?:document|window|localStorage)\s*[.[]/.test(readFileSync(new URL(file, JS), "utf8"));
  assert.deepEqual(known.filter(usesPage), []);
});

test("the rules find wrong imports", () => {
  assert.ok(findProblem("world/entities.js", "wire/wirelib.js"));
  assert.ok(findProblem("entities/index.js", "ui/common/dialog.js"));
  assert.ok(findProblem("expression2/core/sound.js", "platform/sound.js"));
  assert.ok(findProblem("platform/sound.js", "expression2/core/sound.js"));
  assert.ok(findProblem("expression2/base/parser.js", "expression2/core/e2lib.js"));
  assert.ok(findProblem("expression2/core/init.js", "expression2/base/compiler.js"));
  assert.ok(findProblem("glua/lua_state.js", "expression2/core/init.js"));
  assert.ok(findProblem("expression2/chip/chip.js", "glua/lua_state.js"));
  assert.ok(findProblem("starfallex/starfall.js", "expression2/core/init.js"));
  assert.ok(findProblem("wiremod/wiremod.js", "expression2/core/init.js"));
  assert.ok(findProblem("wiremod/wiremod.js", "starfallex/starfall.js"));
  assert.ok(findProblem("ui/nodes/memory/dhdd_modal.js", "platform/files.js"));
  assert.ok(findProblem("index.js", "entities/index.js"));
  assert.ok(findProblem("ui/editor_page.js", "index.js"));
  assert.ok(findProblem("ui/editor_page.js", "editor.js"));
  assert.ok(findProblem("entities/gmod_wire_plug.js", "libs/alx_pc/connectors.js"));
  assert.ok(findProblem("libs/cd/disc.js", "libs/alx_pc/disc.js"));
  assert.ok(findProblem("libs/alx_pc/cables.js", "wire/types.js"));
  assert.ok(findProblem("ui/editor/expression2/completion.js", "ui/editor/field/text_range.js"));
  assert.ok(findProblem("ui/editor/expression2/include_files.js", "libs/zip.js"));
  assert.ok(findProblem("ui/editor/field/code_editor.js", "ui/editor/assist/completion_list.js"));
  assert.ok(findProblem("ui/editor/field/code_editor.js", "ui/editor/expression2/syntax_e2.js"));
  assert.ok(findProblem("ui/editor/field/code_editor.js", "ui/common/dialog.js"));
  assert.ok(findProblem("ui/editor/assist/e2_helper.js", "ui/editor/files/code_files.js"));
  assert.equal(findProblem("ui/editor/assist/e2_helper.js", "ui/common/dialog.js"), null);
  assert.equal(findProblem("ui/editor/tabs/tab_view.js", "ui/editor/assist/auto_completion.js"), null);
  assert.equal(findProblem("ui/nodes_page.js", "platform/files.js"), null);
  assert.equal(findProblem("expression2/chip/chip.js", "expression2/core/e2lib.js"), null);
  assert.ok(files.length > 100);
  assert.ok(getImports("ui/nodes_page.js").includes("platform/files.js"));
  assert.ok(getImports("ui/nodes/device_tasks.js").includes("ui/nodes/device_worker.js"));
});
