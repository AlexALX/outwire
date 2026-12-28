// What the window "Export" puts into a file: which codes, and under which paths.
import test from "node:test";
import assert from "node:assert/strict";
import { readZip } from "../../js/libs/zip.js";
import { CodeFiles } from "../../js/ui/editor/files/code_files.js";
import { EditorTabs } from "../../js/ui/editor/tabs/editor_tabs.js";
import { collectFiles, getExtension, listFilledTabs, makeExport, suggestExportName } from "../../js/ui/editor/files/export_files.js";

const MAIN = "pc/main.txt", SITE = {
  [MAIN]: '@name Main\n#include "pc/lib/a"\n#include "PC/lib/b"',
  "pc/lib/a.txt": '#include "pc/lib/b"\nA = 1',
  "pc/lib/b.txt": '#include "pc/main"\nB = 1',
  "alone.txt": '#include "pc/none"\nC = 1'
};

async function createPage({ saved = [] } = {}) {
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const page = { isDown: false };
  const site = {
    loadFile: async (path) => {
      if (page.isDown) throw new Error("offline");
      return SITE[path] ?? null;
    },
    loadList: async () => Object.entries(SITE).map(([file, code]) => ({ file, label: file, size: code.length }))
  };
  const store = { getAll: async () => saved.map((file) => ({ original: null, updatedAt: 0, ...file })), put: async () => {}, remove: async () => {}, watch() {} };
  const files = new CodeFiles({ store, site });
  await files.loadList();
  const createEditor = (tab) => ({ code: tab.code, setCode(code) { this.code = code; }, setIncludes() {}, element: { remove() {} } });
  const tabs = new EditorTabs({ files, storageKey: "tabs", createEditor, onChange() {} });
  const collect = async (kind) => {
    const { list, missing } = await collectFiles(kind, { files, tabs });
    return { codes: Object.fromEntries(list.map(({ path, code }) => [path, code])), missing, list };
  };
  return Object.assign(page, { files, tabs, collect, type: (code) => { tabs.active.editor.code = code; } });
}

test("only the shown file, as it is in the editor", async () => {
  const { tabs, collect, type } = await createPage();
  await tabs.openFile(MAIN);
  type("changed");
  assert.deepEqual((await collect("file")).codes, { [MAIN]: "changed" });
  assert.equal(suggestExportName("file", tabs.active) + getExtension("file"), "main.txt");
  assert.equal(await (await makeExport("file", (await collect("file")).list)).text(), "changed");
});

test("a file with its includes: each one once, with changes that are not saved in their tabs", async () => {
  const { tabs, collect, type } = await createPage();
  await tabs.openFile("pc/lib/b.txt");
  type("B = 2");
  await tabs.openFile(MAIN);
  const { codes, missing } = await collect("includes");
  assert.deepEqual(codes, { [MAIN]: SITE[MAIN], "pc/lib/a.txt": SITE["pc/lib/a.txt"], "pc/lib/b.txt": "B = 2" });
  assert.deepEqual(missing, []);
  assert.equal(suggestExportName("includes", tabs.active) + getExtension("includes"), "main.zip");
});

test("an include that is not there is said, one that cannot be read fails", async () => {
  const page = await createPage();
  await page.tabs.openFile("alone.txt");
  const { codes, missing } = await page.collect("includes");
  assert.deepEqual([Object.keys(codes), missing], [["alone.txt"], ["pc/none.txt"]]);
  page.isDown = true;
  await assert.rejects(page.collect("includes"), /offline/);
});

test("opened tabs: those without a file are called as their tabs, and no two the same", async () => {
  const { tabs, collect } = await createPage();
  await tabs.openNew();
  assert.equal(listFilledTabs(tabs).length, 0, "a new code that nobody has touched is nothing");
  await tabs.openCode({ title: "alone.txt", code: "1", isDirty: true });
  await tabs.openCode({ title: "my chip/2", code: "2", isDirty: true });
  await tabs.openCode({ title: "alone.txt", code: "3", isDirty: true });
  await tabs.addNew();
  tabs.active.editor.code = "@name Radio\nprint(1)";
  await tabs.openFile("alone.txt");
  const { codes } = await collect("tabs");
  assert.deepEqual(codes, {
    "alone_2.txt": "1", "my_chip_2.txt": "2", "alone_3.txt": "3", "Radio.txt": "@name Radio\nprint(1)", "alone.txt": SITE["alone.txt"]
  });
});

test("saved files and all files: the one of the user instead of the original, without what is not saved", async () => {
  const saved = [{ path: MAIN, code: "mine", updatedAt: Date.UTC(2026, 11, 27) }, { path: "own.txt", code: "own" }];
  const { files, tabs, collect, type } = await createPage({ saved });
  await tabs.openFile(MAIN);
  type("not saved");
  assert.deepEqual((await collect("saved")).codes, { [MAIN]: "mine", "own.txt": "own" });
  const { codes, list } = await collect("all");
  assert.deepEqual(codes, { ...SITE, [MAIN]: "mine", "own.txt": "own" });
  assert.equal(list.find(({ path }) => path === MAIN).date.getTime(), Date.UTC(2026, 11, 27));
  assert.equal(files.find(MAIN).size, 4);
  assert.equal(files.find("alone.txt").size, SITE["alone.txt"].length);
  const zip = new Uint8Array(await (await makeExport("all", list)).arrayBuffer());
  assert.deepEqual(readZip(zip).map(({ path }) => path).sort(), Object.keys(codes).sort());
});
