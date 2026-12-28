// fileLoad(), fileWrite() and fileList() of E2, and where the browser keeps the files.
import test from "node:test";
import assert from "node:assert/strict";
import { registerFileExtension } from "../../js/expression2/core/files.js";
import { createBrowserFiles } from "../../js/platform/files.js";
import { UserFiles } from "../../js/platform/user_files.js";
import { createTestFileStore } from "./test_file_store.mjs";
import { toE2Array } from "../../js/wire/wirelib.js";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The functions of the library for one chip, which writes its events into `events`. */
function createFileFunctions(options) {
  const functions = new Map();
  registerFileExtension({
    registry: { constants: {} },
    defineFunction: ({ signature }, fn) => functions.set(signature, fn),
    registerCallback() {},
    registerEvent() {}
  }, options);
  const events = [];
  const errors = [];
  const state = {
    entity: { context: { chip: { executeEvent: (name, args) => events.push([name, ...args]) } } },
    throw: (message) => errors.push(message)
  };
  const run = async (signature, ...args) => {
    const result = functions.get(signature)(state, args);
    await settle();
    return result;
  };
  return { events, errors, run };
}

/** Files of a page of a site with these files in e2files/, null: there is no such folder. stored: what the browser has. */
function openSite(t, siteFiles, stored = {}) {
  const globals = {
    location: { protocol: "https:" },
    fetch: async (url) => {
      const path = decodeURIComponent(url.slice("./e2files/".length));
      if (siteFiles && path === "manifest.json") return Response.json(Object.keys(siteFiles));
      return siteFiles?.[path] ? new Response(siteFiles[path]) : new Response("", { status: 404 });
    }
  };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
  return createBrowserFiles(new UserFiles(createTestFileStore(stored)));
}

test("fileLoad and fileList know the files served from e2files", async (t) => {
  const bytes = Uint8Array.from([0, 127, 128, 255]);
  const files = openSite(t, {
    "disk.txt": bytes, "picture.png": bytes, "setup.exe": bytes, "nested/disk #1.txt": bytes, "nested/deep/a.txt": bytes, "nested2/disk.txt": bytes
  }, {
    "e2files/local.txt": "mine",
    "e2files/Disk.txt": "my disk",
    "e2files/nested/mine.txt": "mine",
    "sound/song.mp3": bytes
  });
  const { events, run } = createFileFunctions({ files });

  assert.equal(await run("fileLoad(s):n", "nested/disk #1.txt"), 1);
  await run("fileLoad(s):n", "disk.txt"); // the file of the browser hides the one of the site, as on Windows
  await run("fileList(s):n", "");
  await run("fileList(s):n", "Nested/");
  await run("fileList(s):n", "nested/deep"); // without "/" at the end the game lists the folder around it
  assert.deepEqual(events, [
    ["fileLoaded", "nested/disk #1.txt", String.fromCharCode(...bytes)],
    ["fileLoaded", "disk.txt", "my disk"],
    ["fileList", "", toE2Array(["Disk.txt", "local.txt", "picture.png", "nested/", "nested2/"])],
    ["fileList", "Nested/", toE2Array(["disk #1.txt", "mine.txt", "deep/"])],
    ["fileList", "nested/deep", toE2Array(["disk #1.txt", "mine.txt", "deep/"])]
  ]);
});

test("without e2files on the site there are only the files of the browser", async (t) => {
  const files = openSite(t, null, { "e2files/local.txt": "mine" });
  const { events, run } = createFileFunctions({ files });
  await run("fileList(s):n", "");
  await run("fileLoad(s):n", "missing.txt");
  assert.deepEqual(events, [["fileList", "", toE2Array(["local.txt"])], ["fileErrored", "missing.txt", 3]]);
});

test("a chip reads what it has written before that is saved", async (t) => {
  const { events, run } = createFileFunctions({ files: openSite(t, null) });
  await run("fileWrite(s,s):n", "dir/a.txt", "one");
  await run("fileAppend(s,s):n", "dir/a.txt", " two");
  events.length = 0;
  await run("fileLoad(s):n", "dir/a.txt");
  await run("fileList(s):n", "dir/");
  assert.deepEqual(events, [["fileLoaded", "dir/a.txt", "one two"], ["fileList", "dir/", toE2Array(["a.txt"])]]);
});

test("only files of known types are read and written, as in the game", async () => {
  const { errors, events, run } = createFileFunctions();
  for (const name of ["virus.exe", "page.html", "run.bat", "script.js", "photo.png.lnk", "no_type", "a.txt."]) {
    assert.equal(await run("fileWrite(s,s):n", name, "x"), -1, name);
    assert.equal(await run("fileLoad(s):n", name), 0, name);
    assert.deepEqual(errors.splice(0), Array(2).fill(`Invalid file name/path: ${name}`));
  }
  assert.equal(await run("fileWrite(s,s):n", "Photo.BMP", "x"), 1);
  assert.deepEqual(events, [["fileWritten", "Photo.BMP", "x"]]);
});

test("without a place for files they are kept in memory", async () => {
  const { events, run } = createFileFunctions();
  await run("fileWrite(s,s):n", "a.txt", "one");
  await run("fileAppend(s,s):n", "a.txt", " two");
  events.length = 0;
  await run("fileLoad(s):n", "a.txt");
  await run("fileList(s):n", "");
  await run("fileLoad(s):n", "b.txt");
  assert.deepEqual(events, [
    ["fileLoaded", "a.txt", "one two"],
    ["fileList", "", toE2Array(["a.txt"])],
    ["fileErrored", "b.txt", 3]
  ]);
});

// ALX OS cuts "file://bmp/1.bmp.txt" with sub(7), which leaves "/bmp/1.bmp.txt"
test("a leading slash is the root of e2files, as in Wiremod", async () => {
  const paths = [];
  const { events, errors, run } = createFileFunctions({
    files: {
      read(path) {
        paths.push(["read", path]);
        return Uint8Array.of(66, 77);
      },
      list(dir) {
        paths.push(["list", dir]);
        return [];
      },
      write: (path) => paths.push(["write", path])
    }
  });

  assert.equal(await run("fileLoad(s):n", "/bmp//1.bmp.txt"), 1);
  assert.equal(await run("fileWrite(s,s):n", "/out.txt", "abc"), 3);
  assert.equal(await run("fileList(s):n", "/"), 1);
  assert.deepEqual(errors, []);
  assert.deepEqual(paths, [["read", "bmp/1.bmp.txt"], ["write", "out.txt"], ["list", ""]]);
  // fileClk(s) and the events compare with the name that the chip has given
  assert.deepEqual(events, [
    ["fileLoaded", "/bmp//1.bmp.txt", "BM"],
    ["fileWritten", "/out.txt", "abc"],
    ["fileList", "/", toE2Array([])]
  ]);

  for (const name of ["/", "/../secret.txt", "bmp/../../secret.txt"]) {
    assert.equal(await run("fileLoad(s):n", name), 0);
    assert.equal(errors.pop(), `Invalid file name/path: ${name}`);
  }
  assert.equal(paths.length, 3);
});
