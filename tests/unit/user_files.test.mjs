// Files and sounds that the browser keeps for chips, and what the user adds in the window "Files and Sounds".
import test from "node:test";
import assert from "node:assert/strict";
import { DATA_TYPES, getFileType, isDataFile, isSoundFile } from "../../js/libs/files.js";
import { createZip } from "../../js/libs/zip.js";
import { createBrowserSound } from "../../js/platform/sound.js";
import { UserFiles } from "../../js/platform/user_files.js";
import { findContentType } from "../../js/ui/common/user_file_preview.js";
import { cleanPath, preparePicked } from "../../js/ui/common/user_files_input.js";
import { createTestFileStore } from "./test_file_store.mjs";

const bytes = (text) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));
const pick = (path, text = "x") => ({ path, size: text.length, read: async () => bytes(text) });
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("a file that a chip writes in parts is saved once, and read whole at any time", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000 });
  const store = createTestFileStore({ "e2files/log.txt": bytes("old ") });
  const files = new UserFiles(store);
  await files.ready;
  for (const part of ["a", "b", "c"]) {
    files.write("e2files/LOG.txt", part, true);
    t.mock.timers.tick(400);
  }
  assert.equal(store.puts, 0);
  assert.equal(await files.read("e2files/log.txt"), "old abc");
  files.write("e2files/log.txt", "d", true);
  t.mock.timers.tick(500);
  await files.save();
  assert.equal(store.puts, 1);
  assert.equal(store.files.get("e2files/log.txt").data, "old abcd");
  assert.equal(store.files.get("e2files/log.txt").path, "e2files/log.txt"); // it keeps its name

  files.write("e2files/log.txt", "new");
  assert.equal(await files.read("e2files/log.txt"), "new");
  await files.save();
  assert.equal(store.files.get("e2files/log.txt").data, "new");
});

test("a chip that never pauses has its file saved now and then", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000 });
  const store = createTestFileStore(), files = new UserFiles(store);
  await files.ready;
  for (let i = 0; i < 60; i += 1) {
    files.write("e2files/a.txt", "x", true);
    t.mock.timers.tick(100);
  }
  await settle();
  assert.ok(store.puts >= 1);
  assert.equal(await files.read("e2files/a.txt"), "x".repeat(60));
});

test("what is written while a file is being saved is not lost", async () => {
  const store = createTestFileStore(), files = new UserFiles(store), { put } = store;
  store.put = async (added) => {
    files.write("e2files/a.txt", "2", true);
    store.put = put;
    await put(added);
  };
  files.write("e2files/a.txt", "1");
  await files.save();
  assert.equal(await files.read("e2files/a.txt"), "12");
  await files.save();
  assert.equal(store.files.get("e2files/a.txt").data, "12");
});

test("without room a written file stays in memory, and the list says so", async (t) => {
  t.mock.method(console, "warn", () => {});
  const store = createTestFileStore(), files = new UserFiles(store);
  store.isFull = true;
  files.write("e2files/big.txt", "text");
  await files.save();
  assert.equal(await files.read("e2files/big.txt"), "text");
  assert.equal(files.list("e2files/")[0].isUnsaved, true);
  store.isFull = false;
  await files.save();
  assert.ok(!files.list("e2files/")[0].isUnsaved);
  assert.equal(store.files.size, 1);
});

test("texts with other letters are the same again, and become UTF-8 for the user", async () => {
  const files = new UserFiles(createTestFileStore());
  files.write("e2files/a.txt", "\u2116");
  await files.save();
  assert.equal(await files.read("e2files/a.txt"), "\u2116");
  assert.deepEqual([...await files.readBytes("e2files/a.txt")], [0xe2, 0x84, 0x96]);
  assert.equal(files.find("e2files/a.txt").size, 3);
});

test("files are added, renamed and removed whatever their letters are", async () => {
  const store = createTestFileStore({ "sound/a.wav": bytes("a") }), files = new UserFiles(store);
  await files.ready;
  let changes = 0;
  files.subscribe(() => { changes += 1; });
  await files.add([pick("sound/music/Song.mp3", "song"), pick("sound/A.wav", "b")]);
  assert.deepEqual(files.list("sound/").map(({ path }) => path).sort(), ["sound/A.wav", "sound/music/Song.mp3"]);
  assert.deepEqual(files.list("sound/music/").length, 1);
  await assert.rejects(files.rename("sound/A.wav", "sound/MUSIC/song.mp3"), /another/);
  await files.rename("sound/A.wav", "sound/a.wav"); // only other letters
  await files.rename("sound/music/song.mp3", "sound/b.mp3");
  assert.deepEqual(await files.readBytes("sound/B.mp3"), bytes("song"));
  await files.remove(["sound/a.wav", "sound/b.mp3"]);
  assert.equal(await files.read("sound/b.mp3"), null);
  assert.equal(files.list().length, 0);
  assert.ok(changes >= 4);

  store.files.set("e2files/x.txt", { key: "e2files/x.txt", path: "e2files/x.txt", size: 1, updatedAt: 1, data: "x" });
  store.announce();
  await settle();
  assert.equal(files.list("e2files/").length, 1);
});

test("nothing that a computer runs is allowed", () => {
  for (const type of ["exe", "bat", "cmd", "com", "msi", "scr", "ps1", "vbs", "js", "jar", "lnk", "dll", "sh", "html", "htm", "svg", "hta", "reg", "url", "sys", "iso", "img", "pdf", "lua", "zip"]) {
    assert.ok(!DATA_TYPES.includes(type), type);
  }
  assert.equal(getFileType("a.b/c"), "");
  assert.ok(isDataFile("a.zip.TXT") && isDataFile("a.bmp") && !isDataFile("a.zip"));
  assert.ok(isSoundFile("a.MP3") && !isSoundFile("a.txt"));
});

test("picked files get the paths of the game", async () => {
  const zip = await createZip([
    { path: "sound/music/two.mp3", content: "2" }, { path: "readme.txt", content: "?" }, { path: "../../evil.mp3", content: "!" }
  ]);
  const { files, refused } = await preparePicked([
    pick("garrysmod/sound/music/one.mp3"), pick("my\\three.wav"), pick("setup.exe"), { path: "pack.zip", size: zip.length, read: async () => zip }
  ], { kind: "sounds" });
  assert.deepEqual(files.map(({ path }) => path), ["sound/music/one.mp3", "sound/my/three.wav", "sound/music/two.mp3"]);
  assert.deepEqual(refused, ["setup.exe", "readme.txt", "../../evil.mp3"]);

  const inFolder = await preparePicked([pick("e2files/a.txt"), pick("cat.bmp")], { kind: "files", folder: "bmp/" });
  assert.deepEqual(inFolder.files.map(({ path }) => path), ["e2files/bmp/a.txt", "e2files/bmp/cat.bmp"]);
  assert.equal(cleanPath(" a / b:c.txt "), "a/bc.txt");
});

test("a preview knows what is in a file, whatever it is called", () => {
  assert.equal(findContentType(bytes("\x89PNG\r\n")), "image/png");
  assert.equal(findContentType(bytes("BM1234\0\0\0\0")), "image/bmp");
  assert.equal(findContentType(bytes("RIFF1234WAVE")), "audio/wav");
  assert.equal(findContentType(bytes("ID3")), "audio/mpeg");
  assert.equal(findContentType(bytes("BMW is a car, no picture")), "text/plain");
  assert.equal(findContentType(bytes("a\0b")), "");
});

test("a sound of the user is played instead of the one of the site, a new version of it too", async (t) => {
  const decoded = [], fetched = [], started = [];
  const param = () => ({ value: 1, setValueAtTime() {} });
  const globals = {
    fetch: async (url) => {
      fetched.push(url);
      return new Response("site");
    },
    AudioContext: class {
      state = "running";
      currentTime = 0;
      async decodeAudioData(data) {
        decoded.push(new TextDecoder().decode(data));
        return { duration: decoded.at(-1) === "long" ? 200 : 1 };
      }
      createBufferSource = () => ({ playbackRate: param(), connect() {}, disconnect() {}, stop() {}, start: () => started.push(1) });
      createGain = () => ({ gain: param(), connect() {}, disconnect() {} });
    }
  };
  for (const [name, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => (previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]));
  }
  const userFiles = new UserFiles(createTestFileStore({ "sound/music/Song.mp3": bytes("mine"), "e2files/a.wav": bytes("e2") }));
  const sound = createBrowserSound({ userFiles });
  const play = async (path) => {
    sound.emit({}, path);
    for (let i = 0; i < 5; i += 1) await settle();
  };
  await play("#music/song.mp3"); // before the list of files is read
  await play("sound/music/song.mp3");
  await play("e2files/a.wav");
  await play("synth/square.wav");
  assert.deepEqual(decoded, ["mine", "e2", "site"]);
  assert.deepEqual(fetched, ["./external/sound/synth/square.wav"]);

  await userFiles.add([pick("sound/music/song.mp3", "long")]);
  await play("music/song.mp3");
  await play("music/song.mp3");
  assert.deepEqual(decoded.slice(3), ["long", "long"]); // too long to be kept
  assert.equal(started.length, 6);
});
