// The AdvDupe2 file that was imported last: what the user has changed since then, and how it gets back into the file.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { decodeDupe, encodeDupe, encodeDupeCode, readDupeCode } from "../../js/libs/advdupe2.js";
import { CodeFiles } from "../../js/ui/editor/files/code_files.js";
import { EditorTabs } from "../../js/ui/editor/tabs/editor_tabs.js";
import { getDupeNote, listChanges, listDupedCodes, updateDupe } from "../../js/ui/editor/files/dupe_codes.js";
import { E2_LANGUAGE } from "../../js/ui/editor/languages/e2_language.js";
import { STARFALL_LANGUAGE } from "../../js/ui/editor/languages/starfall_language.js";
import { readStarfallChip, writeStarfallChip } from "../../js/libs/starfall_dupe.js";
import { KeptDupe } from "../../js/ui/editor/files/kept_dupe.js";

const registry = createCoreRegistry(), NAME = "pc.txt";

const createChip = (code, options = {}) => ({
  Class: "gmod_wire_expression2", _name: "Old", _original: encodeDupeCode(code), _inputs: [["In"], ["NORMAL"]], _outputs: [["Out"], ["NORMAL"]],
  _vars: { Out: 5, lookup: { "[object Object]": { T: true } } }, inc_files: [], DT: { InstanceName: "Old" }, ...options
});

/** @param {Record<string, string>} codes files here @param {object[]} [tabs] opened ones */
async function createSource(codes, tabs = []) {
  const files = new CodeFiles({
    store: { getAll: async () => [], put: async () => {}, remove: async () => {}, watch() {} },
    site: { loadFile: async (path) => codes[path] ?? null, loadList: async () => Object.keys(codes).map((file) => ({ file, label: file })) }
  });
  await files.loadList();
  return { files, tabs: { list: tabs, find: (path) => tabs.find((tab) => tab.path === path) ?? null } };
}

const createKept = (options = {}) => ({ name: NAME, bytes: new Uint8Array(), chips: 1, paths: {}, known: {}, ...options });
const update = (dupe, chosen, options = {}) => updateDupe(dupe, E2_LANGUAGE, { chosen, keepVars: false, readFile: async () => null, checker: registry, ...options });

test("only what the user has changed since the import is chosen", async () => {
  const dupe = { Entities: {
    1: createChip("A = 1", { filepath: "expression2/a.txt", inc_files: { "lib/old": "O = 1", "lib/same": "S = 1", "lib/none": "N = 1" } }),
    2: createChip("B = 1", { _name: "B" }), 3: createChip("C = 1", { filepath: "expression2/c.txt" }), 4: createChip("D = 1", { _name: "My Chip" })
  } };
  const source = await createSource({ "a.txt": "A = 2", "lib/old.txt": "O = 2", "lib/same.txt": "\uFEFFS = 1", "c.txt": "C = 3", "my/d.txt": "D = 2" }, [
    { path: "", note: getDupeNote("B", NAME), code: "B = 2" }, { path: "", note: getDupeNote("c.txt", NAME), code: "C = 1" },
    { path: "", note: getDupeNote("c.txt", "other.txt"), code: "C = 9" }
  ]);
  const kept = createKept({ known: { "a.txt": "A = 1", "lib/old.txt": "O = 2" }, paths: { "My Chip": "my/d.txt" } });
  const list = await listChanges(dupe, kept, source);
  assert.deepEqual(Object.fromEntries(list.map(({ label, now, state, isChanged }) => [label, [now, state, isChanged]])), {
    "a.txt": ["A = 2", "different", true], B: ["B = 2", "different", true], "c.txt": ["C = 1", "same", false], "My Chip": ["D = 2", "different", true],
    "lib/old.txt": ["O = 2", "different", false], "lib/same.txt": ["S = 1", "same", false], "lib/none.txt": [null, "missing", false]
  });
});

test("chips without a name are found under whatever name they are saved", async () => {
  const dupe = { Entities: { 1: createChip("A = 1", { _name: "generic" }), 2: createChip("B = 1", { _name: "generic" }) } };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const { files } = await createSource({ "generic.txt": "another one" });
  const kept = new KeptDupe({ get: async () => null, put: async () => {}, remove: async () => {}, watch() {} });
  const tabs = new EditorTabs({
    files, storageKey: "tabs", onChange() {}, onSaved: (path, before) => kept.follow(path, before),
    createEditor: (tab) => ({ code: tab.code, setCode(code) { this.code = code; }, element: { remove() {} } })
  });
  await kept.keep(createKept());
  const list = async () => (await listChanges(dupe, kept.current, { files, tabs })).map(({ label, source, now, isChanged }) => [label, source, now, isChanged]);
  assert.deepEqual(await list(), [["generic", "", null, false], ["generic (2)", "", null, false]], "a file that is only called so is another one");

  const codes = listDupedCodes(dupe, E2_LANGUAGE).map(({ label, code }) => ({ title: label, note: getDupeNote(label, NAME), code, isDirty: true }));
  await tabs.openCodes(codes);
  tabs.active.editor.code = "B = 2";
  await tabs.save(tabs.active, "my/second.txt");
  assert.deepEqual(await list(), [["generic", "", "A = 1", false], ["generic (2)", "my/second.txt", "B = 2", true]]);
  tabs.active.editor.code = "B = 3";
  await tabs.save(tabs.active, "my/third.txt");
  await tabs.close([tabs.active]);
  assert.deepEqual((await list())[1], ["generic (2)", "my/third.txt", "B = 3", true], "also after another name, and without its tab");

  await tabs.activate(tabs.list.find(({ title }) => title === "generic"));
  await tabs.save(tabs.active, "my/third.txt"); // the user has replaced it
  assert.deepEqual(await list(), [["generic", "my/third.txt", "A = 1", false], ["generic (2)", "", null, false]]);
});

test("a chip gets its code, its ports and its includes, and starts again", async () => {
  const wires = { In: { Src: 2 }, Gone: { Src: 2 } };
  const dupe = { Entities: {
    1: createChip('#include "lib/a"\n#include "lib/b"', {
      filepath: "expression2/a.txt", inc_files: { "lib/a": "A = 1", "lib/b": "B = 1" }, EntityMods: { WireDupeInfo: { Wires: wires } }
    }),
    2: createChip("C = 1"), 3: { Class: "prop_physics", Model: "x.mdl" }
  } }, untouched = structuredClone(dupe.Entities);
  const code = '@name New "one"\n@inputs In V:vector\n@outputs T:table\n#include "lib/a"\n#include "lib/new"\nprint("я")';
  const chosen = listDupedCodes(dupe, E2_LANGUAGE).filter(({ path }) => path === "a.txt").map((file) => ({ ...file, now: code }));
  const result = await update(dupe, chosen, { readFile: async (path) => (path === "lib/new.txt" ? "N = 1" : null) });
  assert.deepEqual(result, { updated: 1, errors: [], lostWires: ["Gone of Old"] });
  const { Entities: { 1: chip, 2: other, 3: prop } } = decodeDupe(encodeDupe(dupe));
  assert.equal(readDupeCode(chip._original), code);
  assert.deepEqual(chip.inc_files, { "lib/a": "A = 1", "lib/new": "N = 1" });
  assert.deepEqual([chip._name, chip.DT.InstanceName, chip._vars], ['New "one"', 'New "one"', {}]);
  assert.deepEqual([chip._inputs, chip._outputs], [[["In", "V"], ["NORMAL", "VECTOR"]], [["T"], ["TABLE"]]]);
  assert.deepEqual(prop, untouched[3]);
  assert.deepEqual(other, { ...untouched[2], _vars: { Out: 5, lookup: {} } }, "it keeps its variables, but not keys that are lost");
});

test("an include is new in all chips with the same version of it, variables stay if the user wants it", async () => {
  const create = (text) => createChip('#include "lib"', { inc_files: { lib: text } });
  const dupe = { Entities: { 1: create("L = 1"), 2: create("L = 1"), 3: create("L = 0") } };
  const chosen = [{ path: "lib.txt", code: "L = 1", now: "L = 2" }];
  assert.equal((await update(dupe, chosen, { keepVars: true })).updated, 2);
  assert.deepEqual(Object.values(dupe.Entities).map((chip) => chip.inc_files.lib), ["L = 2", "L = 2", "L = 0"]);
  assert.equal(dupe.Entities[1]._vars.Out, 5);
});

test("codes with errors are said, and are in the file too", async () => {
  const dupe = { Entities: { 1: createChip("A = 1", { filepath: "a.txt" }) } };
  const { errors } = await update(dupe, [{ path: "a.txt", code: "A = 1", now: '@inputs X\nA = = 1\n#include "none"' }]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^Old: /);
  assert.deepEqual(dupe.Entities[1]._inputs, [["X"], ["NORMAL"]]);
});

test("a file of the game with one changed code is the same in everything else", async () => {
  const bytes = new Uint8Array(readFileSync(new URL("../../samples/dupes/alx_pc/flash_drive.txt", import.meta.url)));
  const dupe = decodeDupe(bytes), before = decodeDupe(bytes);
  const file = listDupedCodes(dupe, E2_LANGUAGE).find(({ path }) => path === "alx_pc/USB_Device.txt");
  const { updated, errors, lostWires } = await update(dupe, [{ ...file, now: `${file.code}\n# changed` }]);
  assert.deepEqual([updated, errors, lostWires], [1, [], []]);
  const after = decodeDupe(encodeDupe(dupe)), sort = ([names, types]) => names.map((name, i) => `${name}:${types[i]}`).sort();
  for (const [index, entity] of Object.entries(before.Entities)) {
    const now = after.Entities[index];
    if (entity.filepath?.endsWith("USB_Device.txt")) {
      assert.deepEqual([sort(now._inputs), sort(now._outputs)], [sort(entity._inputs), sort(entity._outputs)]);
      assert.deepEqual(now.inc_files, Object.fromEntries(Object.entries(entity.inc_files).map(([path, text]) => [path, text.replace(/\r\n?/g, "\n")])));
      for (const key of ["_original", "_inputs", "_outputs", "inc_files", "_vars"]) now[key] = entity[key];
    } else if (entity._vars) entity._vars.lookup = now._vars.lookup;
    assert.deepEqual(now, entity);
  }
  assert.deepEqual([after.Constraints, after.HeadEnt, after.Description], [before.Constraints, before.HeadEnt, before.Description]);
});

test("chips of Starfall get their codes in the same way", async () => {
  const files = { "my/a.txt": '--@name One\n--@include lib.txt\n--@include https://x.y/net.txt as net.txt', "my/lib.txt": "return 1", "net.txt": "return 2" };
  const createSf = (chip) => ({ Class: "starfall_processor", EntityMods: { SFDupeInfo: { Wires: {}, starfall: writeStarfallChip({ userdata: "kept", ...chip }) } } });
  const dupe = { Entities: { 1: createSf({ mainFile: "my/a.txt", files }), 2: createSf({ mainFile: "main", files: { main: "x = 1" } }), 3: createChip("A = 1") } };
  const untouched = structuredClone(dupe.Entities);
  const list = listDupedCodes(dupe, STARFALL_LANGUAGE);
  assert.deepEqual(list.map(({ path, label, isMain, chips }) => [path, label, isMain, chips]), [
    ["my/a.txt", "my/a.txt", true, ["One"]], ["my/lib.txt", "my/lib.txt", false, ["One"]], ["net.txt", "net.txt", false, ["One"]], ["", "generic", true, ["generic"]]
  ]);
  const checked = [], checker = { check: async (codes) => void checked.push(Object.keys(codes)) ?? "" };
  const change = (label, now, options) => updateDupe(dupe, STARFALL_LANGUAGE, {
    chosen: [{ ...list.find((file) => file.label === label), now }], keepVars: false, checker, readFile: async (path) => ({ "new.txt": "return 3" })[path] ?? null, ...options
  });
  assert.deepEqual(await change("my/lib.txt", "--@include new.txt\nreturn 9"), { updated: 1, errors: [], lostWires: [] });
  const { files: now, userdata } = readStarfallChip(dupe.Entities[1]);
  assert.deepEqual([now, userdata], [{ ...files, "my/lib.txt": "--@include new.txt\nreturn 9", "new.txt": "return 3" }, "kept"]);
  assert.equal(checked[0].length, 4);
  const { errors } = await change("generic", "--@include none.txt");
  assert.match(errors[0], /^generic: Bad include/);
  assert.equal(readStarfallChip(dupe.Entities[2]).files.main, "--@include none.txt");
  assert.deepEqual(dupe.Entities[3], untouched[3]);
});

test("the file stays until the user puts it away, also if the browser keeps nothing", async () => {
  let stored = createKept(), heard = 0, tell = null;
  const kept = new KeptDupe({ get: async () => stored, put: async (dupe) => { stored = dupe; }, remove: async () => { stored = null; }, watch: (listener) => { tell = listener; } });
  kept.subscribe(() => { heard++; });
  await kept.ready;
  assert.deepEqual([kept.current?.name, heard], [NAME, 1]);
  await kept.clear();
  assert.deepEqual([kept.current, stored], [null, null]);
  stored = createKept({ name: "other.txt" }); // by another page
  await tell();
  assert.equal(kept.current.name, "other.txt");

  const fail = async () => { throw new Error("no"); };
  const lost = new KeptDupe({ get: fail, put: fail, remove: fail, watch() {} });
  await lost.keep(createKept());
  await lost.ready;
  assert.equal(lost.current.name, NAME);
  await lost.clear();
  assert.equal(lost.current, null);
});
