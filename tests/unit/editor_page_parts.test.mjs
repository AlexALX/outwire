// Parts of the editor page around its editor: the lists of files, included files, its panels and the status line.
import test from "node:test";
import assert from "node:assert/strict";
import { getFolders } from "../../js/ui/common/folder_tree.js";
import { cleanName, drawFiles, formatTime } from "../../js/ui/editor/files/file_list.js";
import { findErrorPlace, shortenError } from "../../js/ui/editor/expression2/compiler_messages.js";
import { readIncludeFiles, watchIncludes } from "../../js/ui/editor/expression2/include_files.js";
import { getShare, SIDE_RANGE } from "../../js/ui/common/side_pane.js";
import { drawStatus } from "../../js/ui/editor/page/status_line.js";
import { readViewSettings } from "../../js/ui/editor/page/view_settings.js";

const TIME = new Date(2026, 11, 26, 9, 5).getTime();
const FILES = [
  { path: "pc/gpu/draw.txt", name: "draw", state: "site" },
  { path: "pc/BIOS.txt", name: "BIOS <1>", state: "changed", updatedAt: TIME },
  { path: "hello.txt", name: "Hello World", state: "site" }
];
const getFiles = (html) => [...html.matchAll(/data-file="(.*?)"/g)].map(([, file]) => file);
const getText = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

test("a missing or damaged view gives the defaults", () => {
  const defaults = readViewSettings(null);
  assert.equal(defaults.library, true);
  assert.equal(defaults.outputTab, "console");
  for (const text of ["", "{", "7", '{"below":1,"outputTab":"games","outputWidth":"40","outputHeight":99}']) {
    assert.deepEqual(readViewSettings(text), defaults, text);
  }
  const saved = { ...defaults, below: true, outputTab: "vars", outputWidth: 55.5, codeText: "l" };
  assert.deepEqual(readViewSettings(JSON.stringify(saved)), saved);
});

test("the output never takes all of the page", () => {
  assert.equal(getShare(333, 1000), 33.3);
  assert.equal(getShare(-50, 1000), SIDE_RANGE[0]);
  assert.equal(getShare(2000, 1000), SIDE_RANGE[1]);
});

test("a name that only repeats the file is no name", () => {
  assert.equal(cleanName("Hello World", "hello.txt"), "Hello World");
  for (const name of ["", undefined, "draw", "DRAW.txt", "pc/gpu/draw.txt", "---"]) assert.equal(cleanName(name, "pc/gpu/draw.txt"), "", name);
  assert.equal(cleanName("Zähler", "a.txt"), "Zähler");
});

test("files are in their folders and stand before other folders", () => {
  const html = drawFiles(FILES, { current: "pc/BIOS.txt", isOpen: (folder) => folder === "pc/" });
  assert.deepEqual(getFiles(html), ["hello.txt", "pc/BIOS.txt", "pc/gpu/draw.txt"]);
  assert.equal(getText(html), "Hello World hello.txt pc 2 BIOS &lt;1&gt; BIOS.txt gpu 1 draw.txt");
  assert.match(html, /data-folder="pc\/" open/);
  assert.match(html, /data-folder="pc\/gpu\/">/);
  assert.equal(html.match(/is-active/g).length, 1);
  assert.match(html, /is-active" data-file="pc\/BIOS.txt"/);
  assert.deepEqual(getFolders("pc/gpu/draw.txt"), ["pc/", "pc/gpu/"]);
  assert.deepEqual(getFolders("hello.txt"), []);
});

test("files are found by their name and path, without folders", () => {
  assert.deepEqual(getFiles(drawFiles(FILES, { query: "GPU" })), ["pc/gpu/draw.txt"]);
  assert.deepEqual(getFiles(drawFiles(FILES, { query: "bios" })), ["pc/BIOS.txt"]);
  assert.doesNotMatch(drawFiles(FILES, { query: "pc" }), /<details/);
  assert.equal(drawFiles(FILES, { query: "nothing like this" }), "");
});

test("files of the user say so and can be removed or compared", () => {
  assert.equal(formatTime(TIME), "2026-12-26 09:05");
  assert.equal(formatTime(undefined), "");
  const own = { path: "my/lib.txt", name: 'A "b"', state: "own", updatedAt: TIME + 1 };
  const outdated = { path: "old.txt", name: "", state: "outdated", updatedAt: TIME - 1 };
  const html = drawFiles([outdated, FILES[1], own], { current: "old.txt" });
  assert.deepEqual(getFiles(html), ["old.txt", "my/lib.txt", "pc/BIOS.txt"]);
  assert.match(html, /data-state="own" data-hint="my\/lib.txt&#10;Your file&#10;Saved 2026-12-26 09:05"/);
  assert.match(html, /is-active" data-file="old.txt" data-state="outdated"/);
  assert.match(drawFiles(FILES), /data-state="site" data-hint="hello.txt&#10;Comes with the site"/);
  assert.match(html, /data-remove="my\/lib.txt" data-hint="Delete it" aria-label="Delete it: A &quot;b&quot;"/);
  assert.match(html, /data-compare="pc\/BIOS.txt" data-hint="Compare with the original"/);
  assert.equal(html.match(/data-remove/g).length, 1);
  assert.equal(drawFiles(FILES).match(/data-compare/g).length, 1);
  assert.deepEqual(getFiles(drawFiles([own, outdated], { query: "LIB" })), ["my/lib.txt"]);
});

test("included files are read with all that they include, each of them once", async () => {
  const sources = {
    main: '#include "a"\n  #include "my chip"\n#include "missing"\nX = 1 #include "text"',
    a: 'function a() {}\r\n#include "deep/b"\r\n#include "a"',
    "deep/b": '#include "a"\n#include "deep/c"',
    "deep/c": "function c() {}",
    "my chip": '#include "deep/c"'
  };
  const read = [];
  const files = await readIncludeFiles(sources.main, async (path) => {
    read.push(path);
    if (!sources[path]) throw new Error("HTTP 404");
    return sources[path];
  });
  assert.deepEqual(read.sort(), ["a", "deep/b", "deep/c", "missing", "my chip"]);
  assert.deepEqual([...files.keys()].sort(), ["a", "deep/b", "deep/c", "my chip"]);
  assert.equal(files.get("deep/c"), sources["deep/c"]);
  assert.equal((await readIncludeFiles("X = 1", () => assert.fail())).size, 0);
});

test("the status line says what the chip does and what is wrong", () => {
  const stopped = { isRunning: false, findErrorPlace, shortenError }, running = { ...stopped, isRunning: true, describeLoad: () => ["2500 ops, 25%", "cpu time: 120us"] };
  const draw = (state) => getText(drawStatus({ runner: stopped, error: "", compileTime: null, warnings: 0, ...state }));
  assert.equal(draw({ runner: running, compileTime: 12.4, warnings: 2 }), "Running 2500 ops, 25% cpu time: 120us Compiled in 12 ms 2 warnings");
  assert.equal(draw({ error: "[E2 Error] (a.txt:2) <ups>", compileTime: 0.2, warnings: 1 }), "Error: (a.txt:2) &lt;ups&gt; 1 warning");
  assert.equal(draw({ compileTime: 0.2 }), "Stopped Compiled in &lt; 1 ms");
  assert.match(draw({ name: "a.txt", error: "ups" }), /^Error in a\.txt: ups$/);
  assert.equal(draw({}), "Stopped");
  assert.equal(draw({ runner: { ...stopped, isStarting: true }, name: "<a>" }), "Starting &lt;a&gt;...");
});

test("included files are read again when the user has changed the lines with #include", async () => {
  let code = "", count = 0;
  const check = watchIncludes(() => code, () => { count += 1; }, 5), wait = () => new Promise((done) => { setTimeout(done, 20); });
  const type = async (text) => {
    code = text;
    check();
    await wait();
    return count;
  };
  const first = await type('#include "a"');
  assert.equal(await type('#include "a"\nprint(1)'), first, "nothing new");
  code = '#include "ab"';
  check();
  assert.equal(await type('#include "abc"'), first + 1, "once after a pause");
});
