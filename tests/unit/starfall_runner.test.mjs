// The Starfall chip of the editor page: it is in no circuit.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { Starfall } from "../../js/starfallex/starfall.js";
import { createStarfallRunner } from "../../js/ui/editor/page/starfall_runner.js";
import { loadLua, loadScripts, NO_STARFALL } from "./test_starfall.mjs";

function createPage({ files = {}, ...options } = {}) {
  const registry = createCoreRegistry(), errors = [], printed = [], seen = [], web = [];
  const starfall = new Starfall({ world: registry.world, loadLua, loadScripts, onPrint: (line) => printed.push(line), onError: (text) => errors.push(text), ...options });
  const runner = createStarfallRunner({
    registry, starfall, requestId: "starfall",
    readFile: async (path) => files[path] ?? null,
    listFiles: async () => Object.keys(files),
    loadCode: async (url) => `print("from ${url}")`,
    onError: (text) => errors.push(text)
  });
  registry.world.chat.subscribeOutput(({ text }) => printed.push(text));
  /** Messages of the server need a tick to the player. */
  const wait = async (ticks = 3) => {
    for (let i = 0; i < ticks; i += 1) {
      registry.world.clock.step(15);
      await new Promise(setImmediate);
    }
  };
  let round = 0;
  const run = (code, entryFile = "main.txt") => {
    const own = ++round;
    return runner.run(code, { entryFile, isOld: () => own !== round, onIncludes() {}, onWebFiles: (found) => web.push(Object.fromEntries(found)), onCompiled: (result) => seen.push(result) });
  };
  return { registry, runner, errors, printed, seen, web, run, wait, stop: () => { round += 1; runner.stop(); } };
}

test("a chip runs with its files until it is stopped", { skip: NO_STARFALL }, async () => {
  const { registry, runner, errors, printed, seen, run, wait, stop } = createPage({ files: { "pc/lib.txt": 'print("lib")' } });
  assert.equal(runner.isRunning, false);
  const starting = run('--@name Test\n--@server\n--@include lib.txt\n--@include https://example.com/a as web\nrequire("lib.txt") require("web")', "pc/main.txt");
  assert.deepEqual([runner.isStarting, runner.isRunning], [true, false]);
  await starting;
  assert.deepEqual([runner.isStarting, runner.isRunning, runner.chipName, seen.length, errors], [false, true, "Test", 1, []]);
  await wait();
  assert.match(printed.join("\n"), /lib[\s\S]*from https:\/\/example\.com\/a/);
  const count = () => registry.world.entities.getAll().length;
  const before = count();
  await run("--@name Other\n--@server");
  assert.deepEqual([runner.chipName, count()], ["Other", before]); // instead of the first one
  stop();
  assert.deepEqual([runner.isRunning, runner.chipName], [false, ""]);
});

test("errors at the start and later lead to their line", { skip: NO_STARFALL }, async () => {
  const { runner, errors, run, wait } = createPage({ files: { "lib.txt": "\nerror(1, 2" } });
  for (const [code, file, line] of [["--@server\n\nlocal = 1", "main.txt", 3], ["--@server\n--@include lib.txt\nrequire('lib.txt')", "lib.txt", 2], ["--@server\nnothing()", "main.txt", 2]]) {
    const text = await run(code).then(() => assert.fail(), (err) => err.message);
    assert.deepEqual(runner.findErrorPlace(text), { file, line, column: 1 }, text);
    assert.equal(runner.isRunning, false);
  }
  await assert.rejects(run("--@include gone.txt"), /Bad include in main\.txt: gone\.txt/);
  assert.equal(runner.isStarting, false);
  assert.deepEqual(errors, []);
  await run('--@server\ntimer.simple(0.1, function()\n  nothing()\nend)');
  assert.equal(runner.isRunning, true);
  await wait(20);
  assert.equal(errors.length, 1);
  assert.equal(runner.findErrorPlace(errors[0]).line, 3);
  assert.doesNotMatch(runner.shortenError(errors[0]), /\n/);
  assert.equal(runner.isRunning, false);
});

test("the page gets the codes from the Internet, also if one of them has a mistake", { skip: NO_STARFALL }, async () => {
  const { runner, web, run } = createPage({ files: { "lib.txt": "--@include https://example.com/b as net/b.txt" } });
  await run("--@server\n--@include lib.txt\n--@include https://example.com/a as SafeNet");
  const describe = (url) => ({ url, code: `print("from ${url}")` });
  assert.deepEqual(web, [{ "net/b.txt": describe("https://example.com/b"), SafeNet: describe("https://example.com/a") }]);
  const text = await run("--@server\n--@include https://example.com/\" as Bad").then(() => assert.fail(), (err) => err.message);
  assert.equal(runner.findErrorPlace(text).file, "Bad");
  assert.ok(web[1].Bad);
});

test("a stop and another code while the first one starts", { skip: NO_STARFALL }, async () => {
  const { runner, printed, seen, run, wait, stop } = createPage();
  const first = run('--@server\nprint("first")');
  const second = run('--@server\nprint("second")');
  await Promise.all([first, second]);
  await wait();
  assert.deepEqual([runner.isRunning, seen.length], [true, 1]);
  assert.deepEqual(printed, ["second"]);
  const third = run('--@server\nprint("third")');
  stop();
  await third;
  assert.deepEqual([runner.isRunning, runner.isStarting, seen.length], [false, false, 1]);
});

test("a site without the files of StarfallEx says so", async () => {
  const { runner, run } = createPage({ loadLua: async () => assert.fail(), loadScripts: async () => { throw new Error("This site has no Starfall"); } });
  await assert.rejects(run("--@server"), /no Starfall|WebAssembly/);
  assert.deepEqual([runner.isRunning, runner.isStarting], [false, false]);
});
