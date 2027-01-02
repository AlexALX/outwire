// The opened files of an editor: what a click opens, what stays after closing, saving and a reload.
import test from "node:test";
import assert from "node:assert/strict";
import { getEditorPage, passCode, readEditorPage, takePassedCode } from "../../js/ui/common/passed_code.js";
import { CodeFiles } from "../../js/ui/editor/files/code_files.js";
import { E2_LANGUAGE } from "../../js/ui/editor/languages/e2_language.js";
import { EditorTabs } from "../../js/ui/editor/tabs/editor_tabs.js";
import { TabStore, mergeTabSets, readTabSet } from "../../js/ui/editor/tabs/tab_store.js";

const KEY = "tabs", A = "pc/a.txt", B = "pc/b.txt";

function createPage({ stored = null, saved = [], isShownAtOnce = false } = {}) {
  const storage = new Map(stored === null ? [] : [[KEY, stored]]);
  globalThis.localStorage = { getItem: (key) => storage.get(key) ?? null, setItem: (key, text) => storage.set(key, text) };
  const site = {
    isDown: false,
    codes: { [A]: "A = 1", [B]: "B = 1", "pc/c.txt": "C = 1" },
    loadFile: async (path) => {
      if (site.isDown) throw new Error("offline");
      return site.codes[path] ?? null;
    },
    loadList: async () => Object.keys(site.codes).map((file) => ({ file, label: file, hash: "" }))
  };
  const store = { getAll: async () => saved, put: async () => {}, remove: async () => {}, watch() {} };
  const files = new CodeFiles({ store, site }), removed = [];
  const createEditor = (tab) => ({
    code: tab.code,
    setCode(code) { this.code = code; },
    setIncludes() {},
    element: { remove: () => removed.push(tab.path || tab.title) }
  });
  const errors = [], onError = (err) => errors.push(err.message);
  const tabs = new EditorTabs({ files, storageKey: KEY, locks: null, isShownAtOnce, createEditor, onChange() {}, onError });
  const show = () => tabs.list.map((tab) => `${tab === tabs.active ? ">" : ""}${tab.path || tab.title}${tab.isDirty ? "*" : ""}`).join(" ");
  const type = (code) => { tabs.active.editor.code = code; };
  return { tabs, files, site, removed, show, type, storage, errors };
}

test("a file has one tab, and a new code without changes gives its place to it", async () => {
  const { tabs, show, type } = createPage();
  await tabs.openNew();
  assert.equal(tabs.active.code, E2_LANGUAGE.newCode);
  await tabs.openFile(A);
  assert.equal(show(), `>${A}`);
  await tabs.openFile(B);
  type("B = 2");
  await tabs.openFile("PC/A.txt");
  assert.equal(show(), `>${A} ${B}*`);
  await tabs.openFile(B);
  assert.equal(tabs.active.code, "B = 2", "it is not read again");
  await assert.rejects(tabs.openFile("pc/none.txt"), /no file/);
  assert.equal(show(), `${A} >${B}*`);
});

test("the user can have as many new codes as they want, and they stay", async () => {
  const { tabs, show, storage } = createPage();
  await tabs.openNew();
  await tabs.addNew();
  await tabs.addNew();
  assert.equal(show(), "untitled untitled >untitled");
  await tabs.openFile(A);
  assert.equal(show(), `untitled untitled untitled >${A}`);
  assert.equal(readTabSet(storage.get(KEY)).tabs.length, 3, "without the first one, which nobody has asked for");
  assert.equal(tabs.isFirstTime, true);
  await tabs.close([...tabs.list]);
  const next = createPage({ stored: storage.get(KEY) });
  await next.tabs.ready;
  assert.equal(next.tabs.isFirstTime, false, "the user has closed all of them");
});

test("only the last one of several files is shown that are opened at once", async () => {
  const { tabs, show } = createPage();
  const results = await Promise.all([tabs.openFile(A), tabs.openFile(B)]);
  assert.deepEqual([...results, show()], [false, true, `>${B}`]);
});

test("the tab that was shown before comes back after closing, and one is always left", async () => {
  const { tabs, show, removed } = createPage();
  for (const path of [A, B, "pc/c.txt"]) await tabs.openFile(path);
  await tabs.openFile(A);
  await tabs.close([tabs.active]);
  assert.equal(show(), `${B} >pc/c.txt`);
  await tabs.close([tabs.find(B)]);
  assert.equal(show(), ">pc/c.txt");
  await tabs.close([...tabs.list]);
  assert.equal(show(), ">untitled");
  assert.deepEqual(removed, [A, B, "pc/c.txt"]);
});

test("several files are opened at once, and the last one is shown", async () => {
  const { tabs, show, type } = createPage();
  await tabs.openNew();
  await tabs.openFile(B);
  type("B = 2");
  await tabs.openFiles([A, "PC/B.txt", "pc/c.txt"]);
  assert.equal(show(), `${B}* ${A} >pc/c.txt`);
  await assert.rejects(tabs.openFiles(["pc/none.txt", A]), /no file "pc\/none.txt"/);
  assert.equal(show(), `${B}* ${A} >pc/c.txt`);
});

test("the code of a chip is from no file until it is saved", async () => {
  const { tabs, files, show, type } = createPage();
  const download = () => tabs.openCode({ title: "a.txt (chip)", origin: A, code: "A = 3\r\n", isDirty: true });
  await tabs.openCode({ title: "a.txt (chip)", origin: A, code: "A = 3\n" });
  assert.equal(show(), ">a.txt (chip)", "it is only shown");
  await download();
  await download();
  assert.equal(show(), ">a.txt (chip)*", "the user has asked for it");
  type("A = 4");
  await download();
  assert.equal(show(), "a.txt (chip)* >a.txt (chip)*");

  type("A = 5");
  tabs.keep(tabs.active); // a chip has got it, but it is another version of the file
  assert.equal(show(), "a.txt (chip)* >a.txt (chip)*");
  await tabs.openCode({ title: "chip", code: "B = 1" });
  type("B = 2");
  tabs.keep(tabs.active);
  assert.equal(show(), "a.txt (chip)* a.txt (chip)* >chip");
  await tabs.openFile(A);
  type("A = 6");
  const other = tabs.active, own = tabs.list[1];
  await tabs.save(own, A);
  assert.equal(await files.read(A), "A = 5");
  assert.deepEqual([own.path, own.origin, other.path, other.title, other.code, other.isDirty], [A, "", "", "a.txt", "A = 6", true]);
});

test("a file that has changed elsewhere is new in its tab, but changes in the tab stay", async () => {
  const { tabs, files, show, type } = createPage();
  await tabs.openFile(A);
  await tabs.openFile(B);
  type("B = 2");
  await files.save(A, "A = 9");
  await files.save(B, "B = 9");
  await new Promise(setImmediate);
  assert.deepEqual([tabs.find(A).code, tabs.find(B).code, show()], ["A = 9", "B = 2", `${A} >${B}*`]);
  await files.save("my.txt", "X = 1");
  await tabs.openFile("my.txt");
  await files.remove("my.txt");
  await new Promise(setImmediate);
  assert.equal(show(), `${A} ${B}* >my.txt*`);
  assert.equal(tabs.active.path, "", "only the tab has it now");
});

test("a reload brings the tabs back, also what was not saved", async () => {
  const first = createPage();
  await first.tabs.openFile(A);
  await first.tabs.openFile(B);
  first.type("B = 2");
  await first.tabs.openCode({ title: "import.txt", code: "I = 1", isDirty: true });
  await first.tabs.openCode({ title: "a.txt (chip)", origin: A, code: "A = 3\n" });
  await first.tabs.openNew();
  first.tabs.write();
  const stored = first.storage.get(KEY);
  assert.ok(!stored.includes("A = 1"), "a file without changes is only a path");

  const { tabs, show } = createPage({ stored });
  await tabs.ready;
  assert.equal(tabs.active, null);
  assert.equal(show(), `${A} ${B}* import.txt* a.txt (chip)`);
  await tabs.openFile(B);
  assert.equal(tabs.active.code, "B = 2");
  await tabs.openFile(A);
  assert.equal(show(), `>${A} ${B}* import.txt* a.txt (chip)`);
});

test("the tab that was shown the last time is there at once, and then its file is read again", async () => {
  const first = createPage({ isShownAtOnce: true });
  assert.equal(await first.tabs.activateLast(), false, "there are no tabs yet");
  await first.tabs.openFile(A);
  await first.tabs.openFile(B);
  await first.tabs.openCode({ title: "t.txt", note: "tests/t.txt", code: "T = 1" });
  await first.tabs.openFile(A);
  const stored = first.storage.get(KEY);
  assert.ok(!stored.includes("B = 1"), "the others are only paths");

  const { tabs, show, site } = createPage({ stored, isShownAtOnce: true });
  site.codes[A] = "A = 2";
  await tabs.ready;
  const showing = tabs.activateLast();
  await null;
  assert.deepEqual([show(), tabs.active.code], [`>${A} ${B} t.txt`, "A = 1"]);
  await showing;
  assert.deepEqual([show(), tabs.active.code], [`>${A} ${B} t.txt`, "A = 2"]);
  assert.equal(tabs.list[2].note, "tests/t.txt");
});

test("a file that another page has changed never takes the changes of this one", async () => {
  const { tabs, show, type } = createPage();
  await tabs.openChanged({ path: A, code: "A = 2" });
  assert.deepEqual([show(), tabs.active.code], [`>${A}*`, "A = 2"]);
  await tabs.openChanged({ path: A, code: "A = 2" });
  assert.equal(show(), `>${A}*`);
  type("A = 3");
  await tabs.openChanged({ path: A, code: "A = 2" });
  assert.deepEqual([show(), tabs.active.code, tabs.find(A).code], [`${A}* >a.txt*`, "A = 2", "A = 3"]);
});

test("the user hears it once if the browser has no room for what is not saved", async () => {
  const { tabs, type, errors } = createPage();
  globalThis.localStorage.setItem = () => { throw new Error("quota"); };
  await tabs.openFile(A);
  assert.equal(tabs.write(), true);
  assert.equal(errors.length, 0, "nothing is lost");
  type("A = 2");
  assert.equal(tabs.write(), false);
  assert.equal(tabs.write(), false, "the page asks before it is left");
  assert.equal(errors.length, 1);
});

test("the editor page gets a code of the nodes page once", () => {
  createPage();
  globalThis.localStorage.removeItem = (key) => globalThis.localStorage.setItem(key, "null");
  const passed = { code: "A = 1", chipName: "Chip", path: A, isDirty: true };
  for (const folder of ["expression2", "starfall"]) {
    assert.equal(takePassedCode(folder), null);
    passCode(passed, folder);
    assert.deepEqual(["starfall", "expression2", "starfall", "expression2"].map(takePassedCode), folder === "starfall" ? [passed, null, null, null] : [null, passed, null, null]);
    assert.equal(readEditorPage(new URL(getEditorPage(folder), "http://localhost").search), folder);
  }
  assert.equal(readEditorPage("?language=lua"), "expression2");
});

test("tabs from the last time whose file is gone or cannot be read", async () => {
  const stored = JSON.stringify([{ path: "gone.txt" }, { path: "lost.txt", code: "L = 1", isDirty: true }, { path: B, code: "B = 2", isDirty: true }, { path: A }]);
  const { tabs, show, site } = createPage({ stored });
  await tabs.ready;
  await assert.rejects(tabs.activate(tabs.list[0]), /no file "gone\.txt" any more/);
  await tabs.activate(tabs.list[0]);
  await new Promise(setImmediate); // the text of the user is shown before the file is looked for
  assert.equal(show(), `>lost.txt* ${B}* ${A}`);
  assert.equal(tabs.active.path, "");
  site.isDown = true;
  await tabs.openFile(B); // the user has the text of it
  await assert.rejects(tabs.openFile(A), /offline/);
  assert.equal(show(), `lost.txt* >${B}* ${A}`);
  for (const text of [null, "", "{", "7", '[null, {}, {"path": 5}]']) assert.deepEqual(readTabSet(text).tabs, []);
});

/** Windows of one browser: a common localStorage, and locks that are free again when a window is closed */
function createBrowser() {
  const storage = new Map(), held = new Map(), waiting = [];
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null, setItem: (key, text) => storage.set(key, text), removeItem: (key) => storage.delete(key),
    key: (i) => [...storage.keys()][i], get length() { return storage.size; }
  };
  const next = () => {
    for (const item of [...waiting]) {
      if (held.has(item.name)) continue;
      waiting.splice(waiting.indexOf(item), 1);
      held.set(item.name, item.owner);
      Promise.resolve(item.callback()).then((value) => { free(item.name); item.resolve(value); }, item.reject);
    }
  };
  const free = (name) => { held.delete(name); next(); };
  const openWindow = async (session = new Map()) => {
    const owner = {};
    globalThis.sessionStorage = { getItem: (key) => session.get(key) ?? null, setItem: (key, text) => session.set(key, text) };
    const locks = {
      request: (name, ...rest) => new Promise((resolve, reject) => {
        const callback = rest.pop(), item = { name, owner, callback, resolve, reject };
        waiting.push(item);
        rest[0]?.signal?.addEventListener("abort", () => {
          if (waiting.includes(item)) waiting.splice(waiting.indexOf(item), 1);
          reject(new Error("abort"));
        });
        next();
      }),
      query: async () => ({ held: Array.from(held.keys(), (name) => ({ name })), pending: waiting.map(({ name }) => ({ name })) })
    };
    const store = new TabStore(KEY, locks), { tabs, isFirstTime } = await store.open();
    const close = () => { for (const [name, by] of [...held]) if (by === owner) free(name); };
    return { store, tabs, isFirstTime, session, close, codes: tabs.map(({ path, code }) => code ?? path) };
  };
  return { openWindow, storage };
}
const unsaved = (code, path = "") => ({ path, title: path ? "" : "untitled", code, isDirty: true });

test("two windows do not take the codes of each other", async () => {
  const { openWindow, storage } = createBrowser();
  const one = await openWindow();
  assert.deepEqual([one.codes, one.isFirstTime], [[], true]);
  one.store.write([unsaved("A = 1")]);
  const two = await openWindow();
  assert.deepEqual([two.codes, two.isFirstTime], [[], false], "the first one is still open");
  two.store.write([unsaved("B = 1"), { path: B }]);
  one.store.write([unsaved("A = 2"), { path: A }]);

  two.close();
  const reloaded = await openWindow(two.session);
  assert.deepEqual(reloaded.codes, ["B = 1", B], "a reload has the tabs of its window");
  reloaded.close();
  one.close();
  const next = await openWindow();
  assert.deepEqual(next.codes, ["A = 2", A, "B = 1", B], "those of all closed windows");
  assert.equal([...storage.keys()].filter((key) => key.startsWith(KEY)).length, 1);
  next.close();
  assert.deepEqual((await openWindow()).codes, ["A = 2", A, "B = 1", B]);
});

test("an empty window that is closed last takes nothing away", async () => {
  const { openWindow } = createBrowser(), one = await openWindow();
  one.store.write([{ path: A, isActive: true }, { path: B }, unsaved("X = 1")]);
  const two = await openWindow();
  one.close();
  two.store.write([]);
  two.close();
  const reloaded = await openWindow(two.session);
  assert.deepEqual(reloaded.codes, [A, B, "X = 1"], "it has none of its own");
  reloaded.store.write([]);
  reloaded.close();
  one.store.write([{ path: A, isActive: true }, { path: B }, unsaved("X = 1")]);
  const next = await openWindow();
  assert.deepEqual([next.codes, next.tabs[0].isActive], [[A, B, "X = 1"], true]);
});

test("a window that the browser has duplicated gets a list of its own", async () => {
  const { openWindow } = createBrowser(), one = await openWindow();
  one.store.write([unsaved("A = 1")]);
  const copy = await openWindow(new Map(one.session));
  assert.deepEqual(copy.codes, ["A = 1"]);
  copy.store.write([unsaved("A = 3")]);
  one.close();
  assert.deepEqual((await openWindow(one.session)).codes, ["A = 1"]);
});

test("tabs of the version without windows are still there", async () => {
  const { openWindow, storage } = createBrowser();
  storage.set(KEY, JSON.stringify([{ path: A, isActive: true }, unsaved("X = 1")]));
  const one = await openWindow();
  assert.deepEqual([one.codes, one.isFirstTime, storage.has(KEY)], [[A, "X = 1"], false, false]);
});

test("nothing is lost if closed windows have different codes for a file", () => {
  const merge = (...lists) => mergeTabSets(lists.map((tabs, i) => ({ time: i, tabs }))).map(({ path, code, isDirty }) => [path ?? "", code, Boolean(isDirty)]);
  assert.deepEqual(merge([unsaved("A = 1", A)], [{ path: "PC/a.txt" }]), [["PC/a.txt", "A = 1", true]], "the last one had no changes");
  assert.deepEqual(merge([unsaved("A = 1", A)], [unsaved("A = 1", A)]), [[A, "A = 1", true]]);
  assert.deepEqual(merge([unsaved("A = 1", A)], [unsaved("A = 2", A)]), [[A, "A = 2", true], ["", "A = 1", true]]);
  assert.deepEqual(merge([{ path: B }, { title: "chip", code: "C = 1", isDirty: false }], [{ path: A }]), [[A, undefined, false], [B, undefined, false], ["", "C = 1", false]]);
  assert.deepEqual(merge([{ path: B }, unsaved("X = 1")], [{ path: "PC/B.txt" }, unsaved("X = 1")]), [["PC/B.txt", undefined, false], ["", "X = 1", true]], "nothing twice");
  assert.deepEqual(mergeTabSets([]), []);
});
