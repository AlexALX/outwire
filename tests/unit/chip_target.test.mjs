// Which file a chip gets from the window with its code, while the editor there has one that others include.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createProgram } from "../../js/expression2/base/program.js";
import { CodeFiles, getShortName } from "../../js/ui/editor/files/code_files.js";
import { isOther } from "../../js/ui/editor/files/foreign_files.js";
import { formatMappedError } from "../../js/ui/editor/expression2/compiler_messages.js";
import { listChipFiles } from "../../js/ui/nodes/windows/chip_files.js";
import { ChipTarget } from "../../js/ui/nodes/windows/chip_target.js";

const SITE = {
  "pc/jpg.txt": ["pc/jpg/init"],
  "pc/jpg/alxos.txt": ["PC/jpg/init.txt"],
  "pc/jpg/init.txt": ["pc/jpg/decoder"],
  "pc/jpg/decoder.txt": ["pc/jpg/bits"],
  "pc/jpg/bits.txt": [],
  "pc/jpg/tests/bits.txt": ["pc/jpg/bits"],
  "pc/gif/alxos.txt": []
};
const DECODER = "pc/jpg/decoder.txt", ALXOS = "pc/jpg/alxos.txt";

async function openFiles() {
  const store = { getAll: async () => [], put: async () => {}, remove: async () => {}, watch() {} };
  const loadList = async () => Object.entries(SITE).map(([file, includes]) => ({ file, label: file, hash: file, ...(includes.length && { includes }) }));
  const files = new CodeFiles({ store, site: { loadList, loadFile: async () => "" } });
  await files.loadList();
  return files;
}

test("files know which ones run them, also through others and as the user has changed them", async () => {
  const files = await openFiles();
  assert.deepEqual(files.findMains("pc/jpg/bits.txt"), ["pc/jpg.txt", ALXOS, "pc/jpg/tests/bits.txt"]);
  assert.deepEqual(files.findMains(ALXOS), []);
  assert.ok(files.isIncluded("pc/jpg/bits.txt", ALXOS) && !files.isIncluded(ALXOS, "pc/jpg/bits.txt") && !files.isIncluded(ALXOS, ALXOS));

  await files.save("my/chip.txt", '#include "pc/jpg/decoder"');
  assert.deepEqual(["#include \"pc/jpg/decoder\"\r", "X"].map((code) => files.hasCode("my/CHIP", code.trim())), [true, false]);
  assert.deepEqual([files.hasCode(ALXOS, "X"), files.hasCode("none.txt", "X")], [false, null]);
  await files.save(ALXOS, "X = 1");
  assert.deepEqual(files.findMains(DECODER), ["my/chip.txt", "pc/jpg.txt"]);
  await files.save("my/a.txt", '#include "my/b"');
  await files.save("my/b.txt", '#include "my/a"'); // the compiler says what is wrong with them
  assert.deepEqual(files.findMains("my/a.txt"), []);
});

test("the chip keeps its file while the user opens a part of it, and gets any other one that they open", async () => {
  const target = new ChipTarget(await openFiles());
  assert.equal(target.get(DECODER), DECODER); // a new chip
  target.reset({ path: ALXOS, isEdited: false });
  assert.equal(target.get(ALXOS), ALXOS);
  assert.equal(target.get(DECODER), ALXOS);
  assert.equal(target.get("pc/jpg.txt"), "pc/jpg.txt");
  assert.equal(target.get(""), ""); // an imported code
  assert.deepEqual(target.getChoices(DECODER), [ALXOS, "pc/jpg.txt", DECODER]);
  assert.deepEqual(target.getChoices(ALXOS), [ALXOS]);
  assert.deepEqual(target.getChoices(""), []);
});

test("the chip knows by itself what it has included, whatever the list of the files says", async () => {
  const target = new ChipTarget(await openFiles());
  target.reset({ path: "pc/gif/alxos.txt", isEdited: false }, ["pc/JPG/decoder.txt"]);
  assert.equal(target.get(DECODER), "pc/gif/alxos.txt");
  assert.equal(target.get("pc/jpg/bits.txt"), "pc/jpg/bits.txt");
  target.choose(ALXOS); // only its own files count for another one
  assert.equal(target.get(DECODER), ALXOS);
  assert.ok(!target.isUsedBy(ALXOS, "pc/gif/alxos.txt") && !target.isUsedBy(undefined, DECODER));
});

test("what the user chooses counts for the files that belong to it", async () => {
  const target = new ChipTarget(await openFiles());
  target.reset({ path: ALXOS, isEdited: false });
  target.choose("pc/jpg.txt");
  assert.equal(target.get(DECODER), "pc/jpg.txt");
  assert.equal(target.get("pc/gif/alxos.txt"), "pc/gif/alxos.txt");
  target.choose(DECODER);
  assert.equal(target.get(DECODER), DECODER);
  target.reset({ path: DECODER, isEdited: false }); // it was uploaded
  assert.equal(target.get(DECODER), DECODER);
  assert.deepEqual(target.getChoices(DECODER), ["pc/jpg.txt", ALXOS, DECODER]);
});

test("the files of a chip against those that are here: what is not the same comes first", async () => {
  const codes = { "pc/a.txt": "A = 1", "pc/b.txt": "B = 1\r\n", "pc/c.txt": "C = 1" };
  const files = {
    hasCode: (path, code) => (path === "pc/a.txt" ? code === "A = 1" : null),
    find: (path) => (path.toLowerCase() in codes ? { path: path.toLowerCase() } : null),
    read: async (path) => {
      if (path === "pc/down.txt") throw new Error("offline");
      return codes[path.toLowerCase()] ?? null;
    }
  };
  const includes = new Map([["PC/B.txt", "B = 1\n"], ["pc/c.txt", "C = 2"], ["pc/down.txt", ""], ["pc/other.txt", "O = 1"]]);
  const show = (list) => list.map(({ path, state, isMain }) => `${path} ${state}${isMain ? " main" : ""}`);
  const list = await listChipFiles({ code: "A = 1", main: "pc/a.txt", includes }, files);
  assert.deepEqual(show(list), ["pc/a.txt same main", "pc/c.txt different", "pc/down.txt unknown", "pc/other.txt missing", "pc/b.txt same"]);
  assert.deepEqual([list[1].code, list[1].local, list[3].local], ["C = 2", "C = 1", null]);
  assert.deepEqual(show(await listChipFiles({ code: "", main: "", includes: new Map() }, files)), [" missing main"]);
  const web = await listChipFiles({ code: "A = 1", main: "pc/a.txt", includes, webNames: ["pc/other.txt", "pc/c.txt"] }, files);
  assert.deepEqual(show(web.filter(isOther)), ["pc/c.txt different", "pc/down.txt unknown"], "one from the Internet needs no file here");
  assert.equal(web.find(({ path }) => path === "pc/other.txt").state, "web");
});

test("a name is as short as it can be", () => {
  const paths = Object.keys(SITE);
  assert.equal(getShortName(ALXOS, paths), "jpg/alxos.txt");
  assert.equal(getShortName(DECODER, paths), "decoder.txt");
  assert.equal(getShortName("pc/jpg.txt", paths), "jpg.txt");
});

test("an error in an include file names this file, as in the game", async () => {
  const compile = (include) => createProgram('#include "my/lib"\nX = 1', createCoreRegistry(), { loadInclude: () => include });
  await assert.rejects(compile("A = 1\nX = = 1"), (err) => {
    assert.match(err.message, /^\(my\/lib\.txt\) \[Parser Error\] Line 2/);
    assert.equal(formatMappedError(err, [{ file: "main.txt", line: 1 }, { file: "main.txt", line: 2 }]), err.message);
    return true;
  });
});
