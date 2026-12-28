// The E2 files of the pages: those of the user stand above those of the site, for the editor and for #include.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createProgram } from "../../js/expression2/base/program.js";
import { hashText } from "../../js/libs/text_hash.js";
import { cleanPath, CodeFiles, getFileTitle, isSameFile, suggestPath } from "../../js/ui/editor/files/code_files.js";
import { listUpdates, settleUpdates } from "../../js/ui/editor/files/updates_modal.js";

/** The database of a browser, pages that share it hear of each other. */
function createDatabase() {
  const files = new Map(), pages = [];
  return {
    files,
    isFull: false,
    openPage() {
      const page = { listener: null };
      pages.push(page);
      const change = (path, action) => {
        if (this.isFull) throw new Error("no room");
        action();
        for (const other of pages) if (other !== page) other.listener?.(path);
      };
      return {
        getAll: async () => [...files.values()].map((file) => ({ ...file })),
        get: async (path) => files.get(path),
        put: async (file) => change(file.path, () => files.set(file.path, { ...file })),
        remove: async (path) => change(path, () => files.delete(path)),
        watch: (listener) => { page.listener = listener; }
      };
    }
  };
}

function createSite(codes) {
  const site = {
    codes,
    isDown: false,
    reads: [],
    loadFile: async (path) => {
      site.reads.push(path);
      if (site.isDown) throw new Error("no answer");
      return site.codes[path] ?? null;
    },
    loadList: async () => {
      if (site.isDown) throw new Error("no answer");
      return Object.entries(site.codes).map(([file, code]) => ({ file, label: code.match(/@name (.*)/)?.[1] ?? file, hash: hashText(code) }));
    }
  };
  return site;
}

const ORIGINALS = { "pc/CPU.txt": '@name CPU\r\n#include "pc/lib"', "pc/lib.txt": "function number a() { return 1 }" };

async function openPage(database = createDatabase(), site = createSite({ ...ORIGINALS })) {
  const files = new CodeFiles({ store: database.openPage(), site });
  await files.loadList();
  return { files, database, site };
}
const getStates = (files) => Object.fromEntries(files.list().map(({ path, state }) => [path, state]));

test("a changed file of the site is used instead of it until the original comes back", async () => {
  const { files, database } = await openPage();
  assert.equal(await files.read("pc/lib"), ORIGINALS["pc/lib.txt"]);
  assert.equal(files.find("pc/lib").state, "site");

  await files.save("pc/lib.txt", "function number a() { return 2 }");
  assert.equal(await files.read("pc/lib"), "function number a() { return 2 }");
  assert.deepEqual(getStates(files), { "pc/CPU.txt": "site", "pc/lib.txt": "changed" });
  assert.equal(database.files.get("pc/lib.txt").original, ORIGINALS["pc/lib.txt"]);

  await files.remove("pc/lib.txt");
  assert.equal(await files.read("pc/lib"), ORIGINALS["pc/lib.txt"]);
  assert.deepEqual(getStates(files), { "pc/CPU.txt": "site", "pc/lib.txt": "site" });
});

test("a file that only the user has is there until it is deleted", async () => {
  const { files } = await openPage();
  assert.equal(await files.read("my/lib"), null);
  await assert.rejects(files.readInclude("my/lib"), /Could not find include 'my\/lib'/);
  await files.save("my/lib.txt", "@name Mine\nX = 1");
  assert.deepEqual({ ...files.find("my/lib"), updatedAt: 0 }, { path: "my/lib.txt", name: "Mine", state: "own", size: 16, updatedAt: 0 });
  assert.equal(await files.readInclude("/my/./lib.txt"), "@name Mine\nX = 1");
  await files.remove("my/lib.txt");
  assert.equal(files.find("my/lib"), null);
  assert.equal(await files.read("my/lib"), null);
});

test("the next run gets the saved file and not the one of the run before", async () => {
  const { files } = await openPage();
  const registry = createCoreRegistry();
  const getInclude = async () => {
    const { source } = await createProgram('#include "PC/lib"\nX = a()', registry, {
      loadInclude: (path) => files.readInclude(path), includeCache: files.includeCache
    });
    return Object.values(source.includeFiles)[0];
  };
  assert.match(await getInclude(), /return 1/);
  await files.save("pc/lib.txt", "function number a() { return 2 }");
  assert.match(await getInclude(), /return 2/);
  await files.remove("pc/lib.txt");
  assert.match(await getInclude(), /return 1/);
});

test("upper and lower case do not make another file, as in the game", async () => {
  const { files, site } = await openPage();
  await files.read("PC/cpu");
  assert.deepEqual(site.reads, ["pc/CPU.txt"]);
  await files.save("PC/cpu.txt", "X = 1");
  await files.save("my/Lib.txt", "X = 1");
  await files.save("My/lib.txt", "X = 2");
  assert.deepEqual(getStates(files), { "pc/CPU.txt": "changed", "pc/lib.txt": "site", "my/Lib.txt": "own" });
  assert.equal(await files.read("MY/LIB"), "X = 2");
  assert.ok(isSameFile("pc/cpu.txt", "pc/CPU.txt") && isSameFile(null, "a.txt") && !isSameFile("a.txt", "b.txt"));
});

test("a file with the text of the original is no file of the user", async () => {
  const { files, database } = await openPage();
  await files.save("pc/CPU.txt", ORIGINALS["pc/CPU.txt"].replace("\r\n", "\n"));
  assert.equal(database.files.size, 0);
  await files.save("pc/CPU.txt", "X = 1");
  await files.save("pc/CPU.txt", ORIGINALS["pc/CPU.txt"].replace("\r\n", "\n"));
  assert.equal(database.files.size, 0);
  assert.equal(files.find("pc/CPU").state, "site");
});

test("a new version of the site is told, and the file of the user stays", async () => {
  const { files, database, site } = await openPage();
  await files.save("pc/lib.txt", "mine");
  site.codes["pc/lib.txt"] = "newer";
  const next = await openPage(database, site);
  assert.equal(next.files.find("pc/lib").state, "outdated");
  assert.equal(await next.files.read("pc/lib"), "mine");

  await next.files.save("pc/lib.txt", "mine 2"); // it still does not have what is new
  assert.equal(next.files.find("pc/lib").state, "outdated");

  site.codes["pc/lib.txt"] = "mine 2\r\n".trim(); // the site has got the changes of the user
  const last = await openPage(database, site);
  assert.equal(last.files.find("pc/lib").state, "site");
  assert.equal(database.files.size, 0);
});

test("newer originals are taken or not, for several files at once", async () => {
  const { files, database, site } = await openPage(), paths = ["pc/CPU.txt", "pc/lib.txt"];
  for (const path of paths) await files.save(path, `mine ${path}`);
  await files.save("my/own.txt", "own");
  for (const path of paths) site.codes[path] = `newer ${path}`;
  const next = (await openPage(database, site)).files, getStates = () => paths.map((path) => next.find(path).state);
  assert.deepEqual(listUpdates(next).map(({ path }) => path), paths);

  const { loadFile } = site;
  site.loadFile = async (path) => {
    if (path === "pc/lib.txt") throw new Error("offline");
    return loadFile(path);
  };
  const failed = await settleUpdates(next, paths, "take");
  assert.deepEqual([failed.isError, getStates()], [true, ["site", "outdated"]]);
  assert.match(failed.text, /1 of 2 files are done, then "pc\/lib\.txt": offline/);
  assert.equal(await next.read("pc/lib"), "mine pc/lib.txt", "nothing is deleted without the new one");
  site.loadFile = loadFile;
  assert.deepEqual(await settleUpdates(next, ["pc/lib.txt"], "keep"), { text: 'Kept your changes in "pc/lib.txt"', isError: false });
  assert.deepEqual([getStates(), await next.read("pc/lib"), await next.read("pc/CPU")], [["site", "changed"], "mine pc/lib.txt", "newer pc/CPU.txt"]);
  assert.deepEqual(listUpdates(next), []);
});

test("what the user has changed is what the page has read, also if the site has another version by now", async () => {
  const { files, database, site } = await openPage();
  await files.read("pc/lib");
  site.codes["pc/lib.txt"] = "newer";
  await files.save("pc/lib.txt", "mine");
  assert.equal(database.files.get("pc/lib.txt").original, ORIGINALS["pc/lib.txt"]);
  assert.equal((await openPage(database, site)).files.find("pc/lib").state, "outdated");
});

test("a changed file can be compared with its original, and with a newer one until the user has seen it", async () => {
  const { files, database, site } = await openPage();
  const original = ORIGINALS["pc/lib.txt"], getVersions = async (page, path) => ({ ...await page.getVersions(path), updatedAt: 0 });
  await files.save("my/lib.txt", "own");
  await files.save("pc/lib.txt", "mine");
  assert.deepEqual(await getVersions(files, "PC/lib.txt"), { code: "mine", original, older: null, updatedAt: 0 });
  for (const path of ["pc/CPU.txt", "my/lib.txt", "nothing.txt"]) assert.equal(await files.getVersions(path), null, path);

  site.codes["pc/lib.txt"] = "newer";
  const next = await openPage(database, site);
  assert.deepEqual(await getVersions(next.files, "pc/lib.txt"), { code: "mine", original: "newer", older: original, updatedAt: 0 });
  site.codes["pc/lib.txt"] = "newest"; // while the page is open
  const { original: newest } = await next.files.getVersions("pc/lib.txt");
  await next.files.acceptOriginal("pc/lib.txt", newest);
  assert.equal(next.files.find("pc/lib").state, "changed");
  assert.deepEqual(await getVersions(next.files, "pc/lib.txt"), { code: "mine", original: "newest", older: null, updatedAt: 0 });
  assert.equal(await next.files.read("pc/lib"), "mine");
  assert.equal((await openPage(database, site)).files.find("pc/lib").state, "changed");
});

test("a file whose original is not known is compared with the one that the site has now", async () => {
  const { files, database, site } = await openPage();
  await files.save("pc/lib.txt", "mine");
  database.files.get("pc/lib.txt").original = null;
  const next = await openPage(database, site);
  const { original, older } = await next.files.getVersions("pc/lib.txt");
  assert.deepEqual([original, older], [ORIGINALS["pc/lib.txt"], null]);
  site.isDown = true;
  await assert.rejects(next.files.getVersions("pc/lib.txt"), /no answer/);
});

test("another page hears what was saved and removed", async () => {
  const { files, database, site } = await openPage();
  const other = await openPage(database, site);
  const heard = [];
  other.files.subscribe((path) => heard.push(path));
  await other.files.read("pc/lib");
  other.files.includeCache.set("pc/lib.txt", "old").set("pc/CPU.txt", "same");

  await files.save("pc/lib.txt", "mine");
  await new Promise(setImmediate);
  assert.equal(await other.files.read("pc/lib"), "mine");
  assert.deepEqual([...other.files.includeCache.keys()], ["pc/CPU.txt"]);
  await files.remove("pc/lib.txt");
  await new Promise(setImmediate);
  assert.equal(await other.files.read("pc/lib"), ORIGINALS["pc/lib.txt"]);
  assert.deepEqual(heard, ["pc/lib.txt", "pc/lib.txt"]);
});

test("without room nothing looks as if it was saved", async () => {
  const { files, database } = await openPage();
  database.isFull = true;
  await assert.rejects(files.save("pc/lib.txt", "mine"), /no room/);
  assert.equal(files.find("pc/lib").state, "site");
  assert.equal(await files.read("pc/lib"), ORIGINALS["pc/lib.txt"]);
});

test("files of the user work without the site and without its list", async () => {
  const site = createSite({ ...ORIGINALS });
  site.isDown = true;
  const files = new CodeFiles({ store: createDatabase().openPage(), site });
  await assert.rejects(files.loadList(), /no answer/);
  await files.save("pc/lib.txt", "mine");
  assert.equal(await files.read("pc/lib"), "mine");
  assert.equal(files.isListed, false);
  site.isDown = false;
  await files.loadList();
  assert.deepEqual(getStates(files), { "pc/CPU.txt": "site", "pc/lib.txt": "changed" });
});

test("a browser that keeps no data still shows the files of the site", async (t) => {
  t.mock.method(console, "warn", () => {});
  const fail = async () => { throw new Error("not allowed"); };
  const files = new CodeFiles({ store: { getAll: fail, get: fail, put: fail, remove: fail, watch() {} }, site: createSite({ ...ORIGINALS }) });
  await files.loadList();
  assert.equal(await files.read("pc/lib"), ORIGINALS["pc/lib.txt"]);
  await assert.rejects(files.save("a.txt", "X = 1"), /not allowed/);
});

test("a path has no characters that files of the game cannot have", () => {
  assert.equal(cleanPath(" my\\folder/New lib?.txt "), "my/folder/New_lib.txt");
  assert.equal(cleanPath("../../a/../b"), "b.txt");
  for (const text of ["", null, "  ", "/", "my/.txt", "***"]) assert.equal(cleanPath(text), "", text);
  assert.equal(suggestPath("BIOS / Chipset"), "BIOS_Chipset");
  assert.equal(suggestPath("???"), "untitled");
  assert.equal(getFileTitle("a/b/CPU.txt"), "CPU");
});

test("the hash does not depend on the ends of lines", () => {
  assert.equal(hashText("a\r\nb"), hashText("a\nb"));
  assert.equal(hashText("\uFEFFa"), hashText("a"));
  assert.notEqual(hashText("a\nb"), hashText("a\nc"));
  assert.notEqual(hashText(""), hashText(" "));
});
