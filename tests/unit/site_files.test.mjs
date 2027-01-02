// Codes of the site: a built site has all of them in one file, the dev server has only single ones.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLuaState } from "../../js/glua/lua_state.js";
import { isBuiltSite } from "../../js/ui/common/packed_files.js";
import { createSiteFiles } from "../../js/ui/editor/files/site_files.js";
import { loadLua } from "../../js/ui/lua/lua_files.js";
import { StarfallScripts } from "../../js/ui/lua/starfall_scripts.js";
import { TestRunner } from "../../js/ui/tests/test_runner.js";
import { packCodes } from "../../scripts/manifests.mjs";
import { NO_LUA } from "./test_starfall.mjs";

const PACK = "./samples/expression2/codes.json";

/** @param {Record<string, string>} files what the server has */
function serve(t, files) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    requests.push(url);
    return url in files ? new Response(files[url]) : new Response("", { status: 404 });
  });
  return requests;
}

test("all codes come with one request, but only when the first one is needed", async (t) => {
  const requests = serve(t, { [PACK]: JSON.stringify({ "a.txt": "A", "pc/b c.txt": "" }), "./samples/expression2/new.txt": "N" });
  const site = createSiteFiles({ isPacked: true });
  assert.deepEqual(requests, []);
  assert.deepEqual(await Promise.all([site.loadFile("a.txt"), site.loadFile("pc/b c.txt")]), ["A", ""]);
  assert.deepEqual(requests, [PACK]);
  assert.equal(await site.loadFile("new.txt"), "N");
  assert.equal(await site.loadFile("constructor"), null);
});

test("without the file with all codes they are loaded one by one", async (t) => {
  const requests = serve(t, { "./samples/expression2/pc/b%20c.txt": "B" });
  assert.equal(await createSiteFiles().loadFile("pc/b c.txt"), "B");
  assert.equal(await createSiteFiles().loadFile("x.txt"), null);
  assert.ok(!requests.includes(PACK));

  t.mock.method(console, "warn", () => {});
  assert.equal(await createSiteFiles({ isPacked: true }).loadFile("pc/b c.txt"), "B");
  serve(t, { "./samples/expression2/pc/b%20c.txt": "B", [PACK]: "no JSON" });
  assert.equal(await createSiteFiles({ isPacked: true }).loadFile("pc/b c.txt"), "B");
});

test("the file with all codes has them by their paths, as a page would get them", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "codes-"));
  t.after(() => rm(root, { recursive: true }));
  await mkdir(join(root, "samples/expression2/pc"), { recursive: true });
  await writeFile(join(root, "samples/expression2/pc/a.txt"), "\uFEFF@name A\r\n");
  await writeFile(join(root, "samples/expression2/pc/b.lua"), "print(1)");
  await writeFile(join(root, "samples/expression2/manifest.json"), "[]");
  assert.deepEqual(await packCodes(join(root, "samples/expression2")), { "pc/a.txt": "@name A\r\n", "pc/b.lua": "print(1)" });
});

test("only the page of a build says that it is one", (t) => {
  assert.equal(isBuiltSite(), false);
  build(t, "");
  assert.equal(isBuiltSite(), true);
});

test("both sides of Starfall share one interpreter, and an error of its start is not lost", { skip: NO_LUA }, async (t) => {
  const root = new URL("../../", import.meta.url);
  globalThis.document = { baseURI: root.href };
  t.after(() => { delete globalThis.document; });
  const requests = serve(t, { "./external/lua51/lua51.wasm": await readFile(new URL("external/lua51/lua51.wasm", root)) });
  const states = await Promise.all([createLuaState({ loadLua }), createLuaState({ loadLua })]);
  states[0].run("x = 1");
  assert.deepEqual(states.map((lua) => lua.run("return x == 1")[0]), [true, false]);
  assert.deepEqual(requests, ["./external/lua51/lua51.wasm"]);
  t.mock.method(WebAssembly, "instantiate", async () => { throw new WebAssembly.LinkError("ups"); });
  await assert.rejects(createLuaState({ loadLua }), /ups/);
});

/** A built page, which says what folders have a file with all codes. */
function build(t, folders) {
  globalThis.document = { querySelector: (selector) => (selector === 'meta[name="e2js-packs"]' ? { content: folders } : null) };
  t.after(() => { delete globalThis.document; });
}

test("Starfall of a built site starts with two requests", async (t) => {
  build(t, "samples/expression2/ external/starfallex/");
  const requests = serve(t, {
    "./external/starfallex/manifest.json": '["starfall/sflib.lua", "starfall/instance.lua", "starfall/examples/a.lua"]',
    "./external/starfallex/codes.json": '{ "starfall/sflib.lua": "1", "starfall/instance.lua": "2", "starfall/examples/a.lua": "3" }'
  });
  assert.deepEqual([...(await new StarfallScripts().loadScripts())], [["starfall/sflib.lua", "1"], ["starfall/instance.lua", "2"]]);
  assert.deepEqual(requests, ["./external/starfallex/manifest.json", "./external/starfallex/codes.json"]);
});

test("E2 tests of a built site run without a request for each, also the second time", async (t) => {
  build(t, "tests/expression2/ external/tests/");
  t.mock.method(console, "log", () => {});
  const files = ["a.txt", "base/b.txt"];
  const requests = serve(t, {
    "./external/tests/manifest.json": '{ "tests": [], "lua_tests": [], "missing_header": [] }',
    "./tests/expression2/manifest.json": JSON.stringify({
      tests: files.map((file) => ({ path: `tests/expression2/${file}`, should: "PASS", step: "COMPILE" })), lua_tests: [], missing_header: []
    }),
    "./tests/expression2/codes.json": JSON.stringify(Object.fromEntries(files.map((file) => [file, "## SHOULD_PASS:COMPILE\r\nA = 1\r\n"])))
  });
  const runner = new TestRunner(() => {}, { hasServer: false });
  for (let i = 0; i < 2; i++) {
    await runner.runE2Tests();
    assert.equal(runner.error, "");
    assert.deepEqual(runner.tests.map(({ status }) => status), ["PASS", "PASS"]);
  }
  assert.deepEqual(requests, ["./tests/expression2/manifest.json", "./external/tests/manifest.json", "./tests/expression2/codes.json"]);
});
