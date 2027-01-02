// What the editor knows of Starfall: colors of Lua, the files that a code includes, and its files beside those of E2.
import test from "node:test";
import assert from "node:assert/strict";
import { CodeFiles, cleanPath } from "../../js/ui/editor/files/code_files.js";
import { compareWithFiles } from "../../js/ui/editor/files/foreign_files.js";
import { collectFiles as collectExport, suggestExportName } from "../../js/ui/editor/files/export_files.js";
import { STARFALL_LANGUAGE } from "../../js/ui/editor/languages/starfall_language.js";
import { collectFiles, findIncludePath, getCandidates, normalizePath, readDirectives } from "../../js/ui/editor/starfall/include_files.js";
import { highlightStarfall } from "../../js/ui/editor/starfall/syntax_starfall.js";
import { StarfallScripts } from "../../js/ui/lua/starfall_scripts.js";
import { createStarfallChips } from "../../js/ui/nodes/windows/starfall_chips.js";
import { makeManifest } from "../../scripts/manifests.mjs";

const getColors = (code) => [...highlightStarfall(code).matchAll(/<span class="sf-([\w-]+)"[^>]*>([^<]*)<\/span>/g)].map(([, kind, text]) => `${kind} ${text}`);
const getText = (html) => html.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

test("colors as in the editor of StarfallEx", () => {
  assert.deepEqual(getColors("local x = math.max(0x1F)"), [
    "storage-type local", "identifier x", "operator =", "library math", "operator .", "function max", "bracket (", "number 0x1F", "bracket )"
  ]);
  assert.deepEqual(getColors("function go(a) end"), ["storage-type function", "userfunction go", "bracket (", "identifier a", "bracket )", "keyword end"]);
  assert.deepEqual(getColors("local function go()").slice(0, 3), ["keyword local", "storage-type function", "userfunction go"]);
  assert.deepEqual(getColors("a:getPos() a:mine()").filter((text) => /get|mine/.test(text)), ["method getPos", "identifier mine"]);
  assert.deepEqual(getColors("chip() chip"), ["function chip", "bracket ()", "notfound chip"]); // a function that is not called
  assert.deepEqual(getColors("nil self ..."), ["constant nil", "constant self", "constant ..."]);
  assert.deepEqual(getColors('print"a" -- "b'), ["function print", "string &quot;a&quot;", "comment -- &quot;b"]);
  assert.deepEqual(getColors("x // y"), ["identifier x", "comment // y"]);
  assert.deepEqual(getColors("--@name My chip"), ["comment --", "directive @name My chip"]);
  assert.deepEqual(getColors("--@nam x"), ["comment --@nam x"]);
});

test("numbers of a color have that color behind them", () => {
  const find = (code) => [...new Set([...highlightStarfall(code).matchAll(/background: ([^"]+)"/g)].map(([, color]) => color))];
  assert.deepEqual(find("local c = Color(255, 0, 16)"), ["rgb(255 0 16 / 100%)"]);
  assert.deepEqual(find("render.setRGBA(1, 2, 3, 0)"), ["rgb(1 2 3 / 0%)"]);
  assert.deepEqual(find("Color(r, g, b) render.setRGBA(1, 2, 3)"), []);
});

test("strings and comments over several lines, each line has its own elements", () => {
  assert.deepEqual(getColors("a[==[\nx]]\n]==] b"), ["identifier a", "string [==[", "string x]]", "string ]==]", "identifier b"]);
  assert.deepEqual(getColors("--[[ a\nb ]] c"), ["comment --[[ a", "comment b ]]", "identifier c"]);
  assert.deepEqual(getColors("/* a\n\nb */c"), ["comment /* a", "comment b */", "identifier c"]);
  assert.deepEqual(getColors('"a\nb'), ["string &quot;a", "identifier b"]); // without its end
  assert.deepEqual(getColors("'a\\'b' c").at(-1), "identifier c");
});

test("colors change nothing of the text", () => {
  for (const code of [
    "", "\n\n", 'local s = [[<b>&]]\n\n\tfor i = 1, 10 do t[i] = "\\"" .. i end -- end\nx = a // b\n::go:: goto go\n"',
    "Color( 0xFF,2 , 3,4 ) render.setRGBA(1,2,3,4) render.nothing math. math", "function\nfunction (a, b) end\n  local  function  f  (", "\u043f\u0440\u0438 \ud83d\ude00 $ | \\ \"\\", "[==[ a \\]==] \\\nb ]==] c"
  ]) assert.equal(getText(highlightStarfall(code)), code);
});

test("where an included file can be", () => {
  assert.deepEqual(getCandidates("lib.txt", "pc/main.txt"), ["pc/lib.txt", "lib.txt"]);
  assert.deepEqual(getCandidates("../lib.txt", "pc/a/main.txt"), ["pc/lib.txt", "lib.txt"]);
  assert.deepEqual(getCandidates("/lib.txt", "pc/main.txt"), ["lib.txt"]);
  assert.equal(normalizePath("a\\.\\b//..//c"), "a/c");
  assert.deepEqual(findIncludePath("--@include libs/a.txt\n"), { path: "libs/a.txt", start: 11, end: 21 });
  assert.equal(findIncludePath("--@include https://example.com/a as a"), null);
  assert.throws(() => readDirectives("--@include https://example.com/a"), /Expected/);
});

const createSource = (codes) => ({
  read: async (path) => codes[path] ?? null,
  list: () => Object.keys(codes),
  load: async (url) => {
    if (url.endsWith("bad")) throw new Error("offline");
    return "--@include libs/b.txt";
  }
});

test("a chip gets all files that its code needs", async () => {
  const source = createSource({
    "pc/a.txt": "--@include b.txt\n--@includedata d.txt", "pc/b.txt": "--@include main.txt", "pc/d.txt": "--@include nothing.txt",
    "pc/main.txt": "M", "libs/b.txt": "B", "libs/deep/c.txt": "C", "other.txt": "O"
  });
  const { files, data } = await collectFiles("pc/main.txt", "--@include a.txt\n--@includedir libs\n--@include https://example.com/x as SafeNet", source);
  assert.deepEqual(Object.keys(files).sort(), ["SafeNet", "libs/b.txt", "pc/a.txt", "pc/b.txt", "pc/d.txt", "pc/main.txt"]);
  assert.match(files["pc/main.txt"], /SafeNet/); // as it is in the editor, not as it is saved
  assert.deepEqual([...data], ["pc/d.txt"]);
  await assert.rejects(collectFiles("main.txt", "--@include nothing.txt", source), /Bad include in main\.txt: nothing\.txt/);
  await assert.rejects(collectFiles("main.txt", "--@includedir nothing", source), /Bad include/);
  await assert.rejects(collectFiles("main.txt", "--@include https://example.com/bad as x", source), /Could not fetch .*offline/);
});

const createFiles = (codes = {}) => new CodeFiles({
  language: STARFALL_LANGUAGE,
  store: { getAll: async () => Object.entries(codes).map(([path, code]) => ({ path, code, original: null, updatedAt: 1 })), put: async () => {}, remove: async () => {}, watch() {} },
  site: { loadList: async () => [{ file: "examples/hello.lua", label: "" }], loadFile: async (path) => (path === "examples/hello.lua" ? "print(1)" : null) }
});

test("files of Starfall", async () => {
  const files = createFiles({ "pc/main.txt": "--@name My PC\n--@include lib.txt", "pc/lib.txt": "" });
  await files.loadList();
  assert.equal(files.find("pc/main.txt").name, "My PC");
  assert.equal(await files.read("examples/hello.lua"), "print(1)");
  assert.equal(files.isIncluded("pc/lib.txt", "pc/main.txt"), true);
  assert.deepEqual(files.findMains("pc/lib.txt"), ["pc/main.txt"]);
  await files.save("SafeNet", "x"); // files of chips can have no type
  assert.equal(await files.read("SafeNet"), "x");
  assert.deepEqual(["my lib", "a.lua", "b.txt", ""].map((path) => cleanPath(path, STARFALL_LANGUAGE.completePath)), ["my_lib.txt", "a.lua", "b.txt", ""]);
  assert.equal(suggestExportName("all", null, STARFALL_LANGUAGE), "starfall_all");
  const main = { path: "pc/main.txt", code: "--@include lib.txt\n--@include gone.txt" }, tabs = { active: main, list: [main], find: () => null };
  const exported = await collectExport("includes", { files, tabs });
  assert.deepEqual([exported.list.map(({ path }) => path), exported.missing], [["pc/main.txt", "pc/lib.txt"], ["gone.txt"]]);
  main.code = "--@includedir pc\n--@include https://example.com/x as SafeNet\n--@include https://example.com/y as Other";
  assert.deepEqual((await collectExport("includes", { files, tabs })).list.map(({ path }) => path).sort(), ["SafeNet", "pc/lib.txt", "pc/main.txt"]);
  const [same, other] = await compareWithFiles([{ path: "examples/hello.lua", code: "print(1)", isMain: true }, { path: "pc/lib.txt", code: "1" }], files);
  assert.deepEqual([same.state, other.state], ["same", "different"]);
});

test("the window gives a chip its files and finds the lines of errors", async () => {
  const files = createFiles({ "lib.txt": "old" });
  await files.loadList();
  const uploads = [], starfall = { start: async () => {}, check: (codes) => (codes["lib.txt"] === "bad" ? "SF:lib.txt:3: no" : "") };
  const kind = createStarfallChips({
    starfall, files, loadCode: async (url) => url,
    upload: async (_entity, codes, mainFile) => { uploads.push([mainFile, codes]); return ""; }
  });
  const code = "--@include lib.txt", read = async (path) => (path === "lib.txt" ? "bad" : null);
  await kind.upload({}, code, null, read);
  assert.deepEqual(uploads, [["main", { main: code, "lib.txt": "bad" }]]);
  await assert.rejects(kind.check(code, "main.txt", read, () => false), /SF:lib\.txt:3: no/);
  assert.deepEqual(await kind.check(code, "main.txt", (path) => files.read(path), () => false), []);
  assert.equal(await kind.check(code, "main.txt", (path) => files.read(path), () => true), null);
  assert.deepEqual(kind.findErrorPlace("SF:pc/a b.txt:12: attempt to call"), { file: "pc/a b.txt", line: 12, column: 1 });
  assert.equal(kind.findErrorPlace("Starfall is not installed"), null);
  const entity = { files: { "a.txt": "A", "b.txt": "B" }, mainFile: "a.txt" };
  assert.deepEqual([kind.getCode(entity), [...kind.getFiles(entity)]], ["A", [["b.txt", "B"]]]);
  assert.deepEqual(kind.getWebNames({ files: { "a.txt": "--@include b.txt", "b.txt": "--@include https://example.com/x as Net", "c.txt": "--@include https://bad" } }), ["Net"]);
});

test("files of the site are the examples of StarfallEx and the codes of ALX PC", async (t) => {
  const codes = { "./samples/starfall/manifest.json": '[{ "file": "pc/A.txt", "label": "Reader" }]', "./samples/starfall/pc/A.txt": "print(2)" };
  const web = {
    "./external/starfallex/manifest.json": '["starfall/sflib.lua", "starfall/examples/hello.lua"]', "./external/starfallex/starfall/examples/hello.lua": "print(1)"
  };
  t.mock.method(globalThis, "fetch", async (url) => (url in web ? new Response(web[url]) : new Response("", { status: 404 })));
  t.mock.method(console, "warn", () => {});
  assert.deepEqual((await new StarfallScripts().site.loadList()).map(({ file }) => file), ["examples/hello.lua"], "the codes are missing");
  Object.assign(web, codes);
  const { site } = new StarfallScripts();
  assert.deepEqual(await site.loadList(), [{ file: "pc/A.txt", label: "Reader" }, { file: "examples/hello.lua", label: "" }]);
  assert.deepEqual(await Promise.all(["pc/a.txt", "examples/hello.lua", "sflib.lua"].map((path) => site.loadFile(path))), ["print(2)", "print(1)", null]);
});

test("a project without StarfallEx has an empty list of its files, pages are not told that it is missing", async () => {
  assert.deepEqual(await makeManifest("nowhere", "external/starfallex/manifest.json"), []);
  assert.deepEqual(await makeManifest("nowhere", "samples/starfall/manifest.json"), []);
  assert.equal(await makeManifest("nowhere", "samples/discs/manifest.json"), null);
});
