// Codes from a zip file or a dupe: under which paths they come, and what is saved of them.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeDupe, encodeDupeCode } from "../../js/libs/advdupe2.js";
import { createZip } from "../../js/libs/zip.js";
import { CodeFiles } from "../../js/ui/editor/files/code_files.js";
import { saveForeignFiles } from "../../js/ui/editor/files/file_questions.js";
import { compareWithFiles } from "../../js/ui/editor/files/foreign_files.js";
import { listDupedCodes } from "../../js/ui/editor/files/dupe_codes.js";
import { E2_LANGUAGE } from "../../js/ui/editor/languages/e2_language.js";
import { readZippedCodes } from "../../js/ui/editor/files/import_files.js";

const zipOf = (codes) => createZip(Object.entries(codes).map(([path, content]) => ({ path, content })));
const readPaths = async (codes) => (await readZippedCodes(await zipOf(codes))).map(({ path }) => path);

async function createFiles({ isFull = false } = {}) {
  const site = { "a.txt": "A", "b.txt": "B", "c.txt": "C" }, stored = [];
  const store = {
    getAll: async () => [],
    put: async (file) => {
      if (isFull && stored.length) throw new Error("no room");
      stored.push(file.path);
    },
    remove: async () => {}, watch() {}
  };
  const files = new CodeFiles({ store, site: {
    loadFile: async (path) => site[path] ?? null, loadList: async () => Object.keys(site).map((file) => ({ file, label: file }))
  } });
  await files.loadList();
  return { files, stored };
}

test("paths start after the folder of the game, and only codes are taken", async () => {
  assert.deepEqual(await readPaths({
    "pc/cpu.txt": "", "expression2/pc/gpu.txt": "", "garrysmod/data/Expression2/lib/x.e2": "", "gmod_expression2/y.txt": "",
    "readme.md": "", "__MACOSX/pc/._cpu.txt": "", "../../out.txt": "", ".txt": ""
  }), ["pc/cpu.txt", "pc/gpu.txt", "lib/x.e2", "gmod_expression2/y.txt", "out.txt"]);
});

test("two files that the game would take for one are one", async () => {
  const codes = await readZippedCodes(await zipOf({ "pc/a.txt": "1", "PC/A.txt": "2" }));
  assert.deepEqual(codes, [{ path: "PC/A.txt", code: "2" }]);
});

test("what is not the same as here comes first, and ends of lines do not count", async () => {
  const { files } = await createFiles();
  const codes = await readZippedCodes(await zipOf({ "a.txt": "\uFEFFA", "C.txt": "other\r\n", "new.txt": "N" }));
  const list = await compareWithFiles(codes, files);
  assert.deepEqual(list.map(({ path, state, local }) => [path, state, local]), [["c.txt", "different", "C"], ["new.txt", "missing", null], ["a.txt", "same", "A"]]);
});

test("chosen files are saved under their paths, and it is said if there is no room", async () => {
  const chosen = [{ path: "a.txt", code: "A2", state: "different" }, { path: "new.txt", code: "N", state: "missing" }];
  const { files } = await createFiles();
  assert.deepEqual(await saveForeignFiles(files, chosen), { text: "Saved 2 files in this browser", isError: false });
  assert.deepEqual([files.find("a.txt").state, files.find("new.txt").state, await files.read("a.txt")], ["changed", "own", "A2"]);
  const full = await createFiles({ isFull: true });
  assert.deepEqual(await saveForeignFiles(full.files, chosen), { text: "Saved 1 of 2 files: no room", isError: true });
});

const createChip = (code, options = {}) => ({ Class: "gmod_wire_expression2", _original: encodeDupeCode(code), inc_files: [], ...options });

test("a dupe gives the codes of its chips and what they include, the same ones once", () => {
  const code = '@name A\nprint("a")\n#include "lib/x"';
  const list = listDupedCodes({ Entities: {
    1: createChip(code, { _name: "A", filepath: "expression2/pc/a.txt", inc_files: { "lib/x": 'print("x")' } }),
    2: createChip(code, { _name: "A", filepath: "expression2/pc/a.txt", inc_files: { "lib/x": 'print("x")\r\n' } }),
    3: createChip("B = 1", { _name: "B", inc_files: { "lib/x": 'print("x")\n', "../y": 5 } }),
    4: { Class: "gmod_wire_expression2", _name: "with errors" }, 5: { Class: "prop_physics" }
  } }, E2_LANGUAGE);
  const x = list.filter(({ path }) => path === "lib/x.txt");
  assert.deepEqual(list.filter((file) => !x.includes(file)), [
    { path: "pc/a.txt", code, isMain: true, chips: ["A"], label: "pc/a.txt" }, { path: "", code: "B = 1", isMain: true, chips: ["B"], label: "B" }
  ]);
  assert.deepEqual(x.map(({ isMain }) => isMain), x.map(() => false));
  assert.deepEqual(listDupedCodes({}, E2_LANGUAGE), []);
});

test("a dupe of the game can have several versions of one file", async () => {
  const dupe = decodeDupe(new Uint8Array(readFileSync(new URL("../../samples/dupes/alx_pc/flash_drive.txt", import.meta.url))));
  const list = listDupedCodes(dupe, E2_LANGUAGE);
  assert.deepEqual(list.filter(({ isMain }) => isMain).map(({ path }) => path).sort(), ["alx_pc/HDD.txt", "alx_pc/HDD_Controller.txt", "alx_pc/USB_Device.txt"]);
  assert.match(list.find(({ path }) => path === "alx_pc/HDD.txt").code, /^@name HDD\n@inputs /);
  const versions = list.filter(({ path }) => path === "alx_pc/shared/_main_.txt");
  assert.deepEqual(versions.map(({ chips }) => chips.join()).sort(), ["HDD", "HDD Controller", "USB Device"]);
  assert.deepEqual(versions.map(({ label }) => label).sort(), ["HDD", "HDD Controller", "USB Device"].map((chip) => `alx_pc/shared/_main_.txt of ${chip}`));
  const compared = await compareWithFiles(versions, (await createFiles()).files);
  assert.deepEqual(compared.map(({ chips, state }) => [chips.length, state]), [[1, "missing"], [1, "missing"], [1, "missing"]]);
});
