// Files that chips write with fileWrite()/fileAppend(), which the page offers to save.
import test from "node:test";
import assert from "node:assert/strict";
import { registerFileExtension } from "../../js/expression2/core/files.js";
import { toFileBytes } from "../../js/libs/files.js";
import { createZip } from "../../js/libs/zip.js";
import { addFileType, createWrittenFiles, findDanger, findUnsafeFiles, isOsDownload, suggestFileName } from "../../js/ui/nodes/windows/written_files.js";
import { createMemoryFiles } from "../../js/libs/memory_files.js";

const settle = () => new Promise((resolve) => setImmediate(resolve));

function createFileFunctions(options = {}) {
  const functions = new Map();
  registerFileExtension({
    registry: { constants: {} },
    defineFunction: ({ signature }, fn) => functions.set(signature, fn),
    registerCallback() {},
    registerEvent() {}
  }, options);
  const events = [];
  const state = {
    chipId: "chip_1",
    entity: { context: { chip: { executeEvent: (name, args) => events.push([name, ...args]) } } },
    throw: (message) => assert.fail(message)
  };
  return { events, call: (signature, ...args) => functions.get(signature)(state, args) };
}

test("a file written in parts is offered once, when the chip has finished", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ready = [];
  const files = createMemoryFiles();
  const written = createWrittenFiles({ onReady: (file) => ready.push([file.name, file.chipId, files.read(file.path)]) });
  const { call } = createFileFunctions({ files, onFileWritten: written.add });

  call("fileWrite(s,s):n", "/logo.bmp_1798023243.txt", "");
  for (const part of ["BM", "\0\xff", "end"]) {
    await settle();
    t.mock.timers.tick(900);
    call("fileAppend(s,s):n", "/logo.bmp_1798023243.txt", part);
  }
  await settle();
  assert.deepEqual(ready, []);
  t.mock.timers.tick(1000);
  assert.deepEqual(ready, [["/logo.bmp_1798023243.txt", "chip_1", "BM\0\xffend"]]);
  t.mock.timers.tick(10000);
  assert.equal(ready.length, 1);
});

test("nothing is offered while the page is hidden", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let hidden = true;
  const ready = [];
  const files = createWrittenFiles({ onReady: ({ path }) => ready.push(path), isPaused: () => hidden });
  files.add({ path: "a.txt" });
  t.mock.timers.tick(5000);
  hidden = false;
  t.mock.timers.tick(1000); // the chip may only now go on with the next part
  assert.deepEqual(ready, []);
  t.mock.timers.tick(1000);
  assert.deepEqual(ready, ["a.txt"]);
});

test("a download of ALX OS gets its own name back", () => {
  assert.equal(suggestFileName("logo.bmp_1798023243.txt"), "logo.bmp");
  assert.equal(suggestFileName("/dir/logo.bmp_1798023243.txt"), "logo.bmp");
  assert.equal(suggestFileName("readme_1798023243.txt"), "readme_1798023243.txt");
  assert.equal(suggestFileName("save.bmp.txt"), "save.bmp.txt");
  assert.equal(suggestFileName("test123.txt"), "test123.txt");
});

test("only files of known types are saved", () => {
  const getDanger = (...names) => findDanger(names, new TextEncoder().encode("data"));
  for (const name of ["a.TXT", "logo.bmp", "song.mid", "hl2.gms", "paint.e2e", "prog.e2z", "video.mp4"]) assert.equal(getDanger(name), "", name);
  for (const name of ["setup.exe", "a.txt.bat", "a.js", "a.html", "a.svg", "a.iso", "a.sys", "a.xyz", "a"]) assert.match(getDanger(name), /unsafe/, name);
  assert.match(getDanger("a.txt", "a.exe"), /\.exe are not allowed/); // the name of the user
  assert.match(getDanger("a.exe", "a.txt"), /unsafe/); // or the one of the chip
  assert.deepEqual(["name", "a.exe. ", "a.bmp", "a.SYS", " ."].map(addFileType), ["name.txt", "a.exe", "a.bmp", "a.SYS.txt", ""]);
  assert.equal(suggestFileName("boot.sys_1798023243.txt"), "boot.sys.txt");
});

test("a zip file is only saved if all in it is of known types", async () => {
  const pack = (...paths) => createZip(paths.map((path) => ({ path, content: "x" })));
  const good = await pack("a.txt", "pictures/b.BMP");
  assert.deepEqual(findUnsafeFiles(good), []);
  for (const name of ["pack.zip", "pack.zip.txt", "prog.e2z"]) assert.equal(findDanger([name], good), "", name);
  for (const path of ["setup.exe", "dir/run.bat", "inner.zip", "../a.txt", "/a.txt", "a.exe:b.txt", "a.txt.", "no_type"]) {
    const bad = await pack("a.txt", path);
    assert.deepEqual(findUnsafeFiles(bad), [path]);
    for (const name of ["pack.zip", "pack.zip.txt", "prog.e2z"]) assert.ok(findDanger([name, "a.txt"], bad).includes(path), name);
  }
  assert.match(findDanger(["pack.zip"], good.subarray(0, 30)), /damaged/);
  assert.match(findDanger(["pack.zip"], new TextEncoder().encode("MZ, this is no zip file")), /not a zip file/);
});

test("only a download of ALX OS is removed from the browser", () => {
  const now = 1798023243_000;
  assert.equal(isOsDownload("logo.bmp_1798023243.txt", now), true);
  assert.equal(isOsDownload("readme_1798023100.txt", now), true);
  for (const name of [
    "test123.txt",
    "logo.bmp",
    "save_76561198012345678.txt", // SteamID64
    "save_1234567890.txt",
    "logo.bmp_1798023243.txt.txt"
  ]) {
    assert.equal(isOsDownload(name, now), false, name);
  }
});

test("binary data keeps its bytes, other text becomes UTF-8", () => {
  assert.deepEqual([...toFileBytes("BM\0\x80\xff")], [66, 77, 0, 128, 255]);
  assert.deepEqual([...toFileBytes("é№")], [0xc3, 0xa9, 0xe2, 0x84, 0x96]);
  assert.equal(toFileBytes("").length, 0);
});
