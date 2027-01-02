// The dev server: static files, e2files/, manifests that are made anew for each request, and unit tests.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { hashText } from "../../js/libs/text_hash.js";
import { createServer } from "../../serve.js";

const BINARY = Uint8Array.from({ length: 256 }, (_, i) => i);

let root;
let server;
let baseUrl;

// encodeURIComponent() keeps "..", but with "/" as %2F the client does not remove it from the address
const read = (path) => fetch(`${baseUrl}/e2files/${encodeURIComponent(path)}`);
const readJson = async (path) => (await fetch(`${baseUrl}/${path}`)).json();

async function write(path, content) {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), content);
}

before(async () => {
  root = await mkdtemp(join(tmpdir(), "e2js-"));
  await write("editor.html", "<title>Editor</title>");
  await write("nodes.html", "<title>Nodes</title>");
  await write("js/ui/editor_page.js", "export {};");
  await write("css/editor.css", "body {}");
  await write("outside/secret.txt", "secret");
  await write("e2files/sample.txt", "sample content");
  await write("e2files/binary.dat", BINARY);
  await write("e2files/nested/inside.txt", "nested content");
  // A junction needs no special rights on Windows, other systems ignore the type
  await symlink(join(root, "outside"), join(root, "e2files/link"), "junction");

  server = createServer(root);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(root, { recursive: true, force: true });
});

test("reads a file from e2files", async () => {
  const response = await read("nested/inside.txt");
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "nested content");
});

test("reads a binary file without changing its bytes", async () => {
  const response = await read("binary.dat");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/octet-stream");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), BINARY);
});

test("a file that does not exist is 404, and so is a folder", async () => {
  for (const path of ["missing.txt", "nested", ""]) assert.equal((await read(path)).status, 404, path);
});

test("the list of e2files has files of subfolders, but no links and not itself", async () => {
  await write("e2files/manifest.json", "[]");
  assert.deepEqual(await readJson("e2files/manifest.json"), ["binary.dat", "nested/inside.txt", "sample.txt"]);
});

test("a new example is in the list at once, an old manifest.json does not matter", async () => {
  const folder = "samples/expression2";
  assert.equal((await fetch(`${baseUrl}/${folder}/manifest.json`)).status, 404);
  await write(`${folder}/manifest.json`, "[]");
  await write(`${folder}/a-b.txt`, "print(1)");
  assert.deepEqual(await readJson(`${folder}/manifest.json`), [{ file: "a-b.txt", label: "a-b.txt", hash: hashText("print(1)"), size: 8 }]);
  await write(`${folder}/a/First.txt`, "#comment\r\n@name  My chip \r\n@persist A\r\n");
  assert.deepEqual(await readJson(`${folder}/manifest.json`), [
    { file: "a/First.txt", label: "My chip", hash: hashText("#comment\n@name  My chip \n@persist A\n"), size: 36 },
    { file: "a-b.txt", label: "a-b.txt", hash: hashText("print(1)"), size: 8 }
  ]);
});

test("codes of Starfall are in a list of their own", async () => {
  await write("samples/starfall/pc/main.txt", "--@name Reader\n--@include lib.txt");
  assert.deepEqual(await readJson("samples/starfall/manifest.json"), [
    { file: "pc/main.txt", label: "Reader", hash: hashText("--@name Reader\n--@include lib.txt"), size: 33, includes: ["pc/lib.txt", "lib.txt"] }
  ]);
});

test("parts are in the list only if the codes of their chips are there", async () => {
  await write("samples/parts/my_pc/cables/hdmi.json", JSON.stringify({ info: { name: "HDMI" }, entities: [] }));
  assert.deepEqual(await readJson("samples/parts/manifest.json"), []);
  await write("samples/expression2/my_pc/CPU.txt", "@name CPU");
  assert.deepEqual(await readJson("samples/parts/manifest.json"), [{ file: "my_pc/cables/hdmi.json", name: "HDMI", nodes: 0, isCircuit: false }]);
});

test("parts with a Starfall chip are in the list only if its files and its Lua are there", async () => {
  const getFiles = async () => (await readJson("samples/parts/manifest.json")).map(({ file }) => file).filter((file) => file.startsWith("my_sf/"));
  await write("samples/expression2/my_sf/CPU.txt", "@name CPU");
  await write("samples/parts/my_sf/reader.json", JSON.stringify({ entities: [{ id: "a", className: "starfall_processor" }] }));
  assert.deepEqual(await getFiles(), []);
  await write("external/starfallex/starfall/sflib.lua", "");
  assert.deepEqual(await getFiles(), []);
  await write("external/lua51/lua51.mjs", "");
  assert.deepEqual(await getFiles(), ["my_sf/reader.json"]);
});

test("the list of E2 tests tells what they expect", async () => {
  await write("tests/expression2/base/pass.txt", "## SHOULD_PASS:EXECUTE\n");
  await write("tests/expression2/fail.txt", "# note\n## SHOULD_FAIL:COMPILE\n");
  await write("tests/expression2/none.txt", "print(1)");
  await write("tests/expression2/old.lua.txt", "## SHOULD_PASS:EXECUTE\n");
  assert.deepEqual(await readJson("tests/expression2/manifest.json"), {
    tests: [
      { name: "pass.txt", path: "tests/expression2/base/pass.txt", should: "PASS", step: "EXECUTE" },
      { name: "fail.txt", path: "tests/expression2/fail.txt", should: "FAIL", step: "COMPILE" }
    ],
    lua_tests: ["tests/expression2/old.lua.txt"],
    missing_header: ["tests/expression2/none.txt"]
  });
});

test("rejects paths that lead out of e2files", async () => {
  const paths = ["../outside/secret.txt", "nested/../../outside/secret.txt", "..\\outside\\secret.txt",
    "./sample.txt", "/etc/passwd", "sample.txt\0", "link/secret.txt"];
  if (process.platform === "win32") paths.push("C:/Windows/win.ini", "//127.0.0.1/c$/Windows/win.ini");
  for (const path of paths) assert.equal((await read(path)).status, 404, path);
});

test("a browser has to ask for changes of a file", async () => {
  const url = `${baseUrl}/editor.html`;
  const response = await fetch(url);
  await response.arrayBuffer();
  assert.equal(response.headers.get("cache-control"), "no-cache");
  const changed = response.headers.get("last-modified");
  assert.equal((await fetch(url, { headers: { "If-Modified-Since": changed } })).status, 304);
  const old = new Date(0).toUTCString();
  assert.equal((await fetch(url, { headers: { "If-Modified-Since": old } })).status, 200);
});

test("serves pages and modules with the types that browsers require", async () => {
  const types = { "/": "text/html", "/js/ui/editor_page.js": "text/javascript", "/css/editor.css": "text/css" };
  for (const [path, type] of Object.entries(types)) {
    const response = await fetch(baseUrl + path);
    await response.arrayBuffer();
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("content-type"), `${type}; charset=utf-8`, path);
  }
});

/** Asks for unit tests like the test page. */
const runTests = (files, { origin = baseUrl, signal } = {}) => (
  fetch(`${baseUrl}/api/unit-tests`, { method: "POST", headers: { origin }, body: JSON.stringify(files), signal })
);

// node:test does not run other tests while it sees that it runs in a test itself
delete process.env.NODE_TEST_CONTEXT;

test("runs the unit tests that the page asks for and says what is wrong with them", async () => {
  await write("tests/unit/good.test.mjs", `import test from "node:test";
test("works", () => console.log("text of a test"));
test("not now", { skip: "no time" }, () => {});`);
  await write("tests/unit/bad.test.mjs", `import test from "node:test";
import assert from "node:assert/strict";
test("is not equal", () => assert.equal(1, 2, "one is not two"));
test("throws", () => { throw new TypeError("no way"); });`);
  await write("tests/unit/broken.test.mjs", 'import "./missing.mjs";');
  await write("tests/unit/helper.mjs", "throw new Error();");
  const [bad, broken, good] = ["bad", "broken", "good"].map((name) => `tests/unit/${name}.test.mjs`);
  assert.deepEqual(await readJson("api/unit-tests"), [bad, broken, good]);

  const response = await runTests([good, bad, broken, "tests/unit/helper.mjs", "outside/secret.txt"]);
  assert.equal(response.status, 200);
  const lines = (await response.text()).trimEnd().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual(lines.filter(({ isDone }) => isDone).map(({ path }) => path).sort(), [bad, broken, good]);
  assert.equal(lines.at(-1).isDone, true);
  // Files run at the same time, so only the results of the same file have an order
  const results = lines.filter(({ isDone }) => !isDone).sort((a, b) => a.path.localeCompare(b.path));
  assert.deepEqual(results.map(({ path, line, name, status }) => [path, line, name, status]), [
    [bad, 3, "is not equal", "FAIL"],
    [bad, 4, "throws", "FAIL"],
    [broken, 1, "(whole file)", "FAIL"],
    [good, 2, "works", "PASS"],
    [good, 3, "not now", "SKIP"]
  ]);
  const [notEqual, throws, missing, , skipped] = results;
  assert.match(notEqual.reason, /^one is not two/);
  assert.equal(throws.reason, "TypeError: no way");
  assert.match(throws.error, /^TypeError: no way\n    at .*\(tests\/unit\/bad\.test\.mjs:4:\d+\)$/);
  assert.match(missing.reason, /Cannot find module .*missing\.mjs/);
  assert.equal(skipped.reason, "no time");
});

test("unit tests are only for the page and only those of the project", async () => {
  const files = ["tests/unit/good.test.mjs"];
  assert.equal((await runTests(files, { origin: "http://example.com" })).status, 403);
  assert.equal((await runTests(files, { origin: "" })).status, 403);
  for (const names of [[], ["outside/secret.txt"], null, "tests/unit/good.test.mjs"]) {
    assert.equal((await runTests(names)).status, 400, JSON.stringify(names));
  }
  assert.equal((await fetch(`${baseUrl}/editor.html`, { method: "POST" })).status, 405);
});

test("unit tests run once at a time and stop when the page is closed", async () => {
  await write("tests/unit/slow.test.mjs", `import test from "node:test";
import { writeFileSync } from "node:fs";
test("starts", () => {});
test("takes long", async () => {
  await new Promise((resolve) => setTimeout(resolve, 1500));
  writeFileSync(new URL("./finished.txt", import.meta.url), "");
});`);
  const page = new AbortController();
  const response = await runTests(["tests/unit/slow.test.mjs"], { signal: page.signal });
  const { value } = await response.body.getReader().read(); // the first result comes before the end
  assert.match(new TextDecoder().decode(value), /"starts"/);
  assert.equal((await runTests(["tests/unit/good.test.mjs"])).status, 409);

  page.abort();
  let status = 409;
  for (let i = 0; i < 100 && status === 409; i += 1) {
    await wait(20);
    const next = await runTests(["tests/unit/good.test.mjs"]);
    await next.text();
    ({ status } = next);
  }
  assert.equal(status, 200);
  await wait(1700);
  assert.equal((await fetch(`${baseUrl}/tests/unit/finished.txt`)).status, 404);
});

test("static files are only those of the project", async () => {
  for (const path of ["/missing.js", "/js/", "/..%2f..%2fsecret.txt", "/..%5csecret.txt", "/C:/Windows/win.ini", "/%00"]) {
    assert.equal((await fetch(baseUrl + path)).status, 404, path);
  }
  assert.equal((await fetch(`${baseUrl}/%zz`)).status, 400);
});

test("a page has an address without .html too, as on GitHub Pages, but nothing else has", async () => {
  await write("nodes.html", "<title>Nodes</title>");
  await write("nodes/circuit.json", "{}"); // a folder with the same name
  await write("e2files/page.html", "page");
  for (const path of ["editor", "editor?nounit", "nodes", "nodes.html"]) {
    const response = await fetch(`${baseUrl}/${path}`);
    assert.deepEqual([response.status, response.headers.get("content-type")], [200, "text/html; charset=utf-8"], path);
  }
  assert.equal(await (await fetch(`${baseUrl}/nodes`)).text(), "<title>Nodes</title>");
  for (const path of ["nothing", "e2files/page", "js/ui/editor_page", "css"]) assert.equal((await fetch(`${baseUrl}/${path}`)).status, 404, path);
});
