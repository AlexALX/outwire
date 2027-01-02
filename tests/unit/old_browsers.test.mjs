// The oldest browsers that the pages are for, see "Browsers" in docs/build_and_tests.md: what they get instead of newer functions, and that nothing
// is used that cannot be replaced.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { removeLoadNote } from "../../js/ui/common/load_note.js";
import { createTopLayer } from "../../js/ui/common/top_layer.js";
import { matchAfter } from "../../js/ui/editor/starfall/lua_context.js";

const ROOT = new URL("../../", import.meta.url);
const read = (name) => readFileSync(new URL(name, ROOT), "utf8");
const list = (folder, end) => readdirSync(new URL(folder, ROOT), { recursive: true })
  .map((name) => `${folder}${name.replaceAll("\\", "/")}`).filter((name) => name.endsWith(end) && !name.includes("/vendor/"));
const SCRIPT = read("js/platform/old_browsers.js"), PAGES = ["editor.html", "nodes.html", "tests.html"];

/** Runs the script in a browser that only has the functions of 2022. */
function runScript({ search = "", protocol = "https:", hasDialog = true } = {}) {
  const parts = {}, attributes = {};
  const note = { className: "load-note", querySelector: (name) => (parts[name] ??= { style: {}, textContent: "" }) };
  const context = createContext({
    document: { getElementById: () => note, documentElement: { setAttribute: (name, value) => { attributes[name] = value; } } },
    location: { search, protocol }, structuredClone, CSS: { supports: () => true }, HTMLFormElement: class {}, URL: class extends URL {},
    AbortSignal: class {}, AbortController, DOMException, setTimeout, HTMLDialogElement: hasDialog ? class {} : undefined
  });
  context.window = context;
  context.URL.canParse = undefined;
  runInContext("delete Map.groupBy; delete Array.prototype.toSorted; delete Array.prototype.toReversed;", context);
  runInContext(SCRIPT, context);
  return { context, note, parts, isOld: "data-old-browser" in attributes, run: (code) => JSON.parse(runInContext(`JSON.stringify(${code})`, context)) };
}

test("an older browser gets the functions that it does not have", async () => {
  const { context, run, isOld } = runScript();
  assert.equal(isOld, false);
  assert.deepEqual(run("[...Map.groupBy([1, 2, 3].values(), (n, i) => (i === 1 ? 'b' : 'a'))]"), [["a", [1, 3]], ["b", [2]]]);
  assert.deepEqual(run("(() => { const list = [10, 9, 1]; return [list.toSorted((a, b) => a - b), list.toSorted(), list.toReversed(), list]; })()"),
    [[1, 9, 10], [1, 10, 9], [1, 9, 10], [10, 9, 1]]);
  assert.deepEqual(run("[Object.keys([1]), URL.canParse('https://a.b'), URL.canParse('a'), URL.canParse('a', 'https://a.b')]"), [["0"], true, false, true]);
  const signal = context.AbortSignal.timeout(1);
  await new Promise((resolve) => signal.addEventListener("abort", resolve));
  assert.equal(signal.reason.name, "TimeoutError");
});

test("a browser that is too old says so, and ?oldbrowser shows it", () => {
  for (const options of [{ hasDialog: false }, { search: "?oldbrowser" }, { search: "?language=starfall&oldbrowser" }]) {
    const { isOld, note, parts } = runScript(options);
    assert.equal(isOld, true);
    assert.match(note.className, /is-shown/);
    assert.match(parts.strong.textContent, /too old/);
    assert.equal(parts[".load-note-file"].style.display, "none");
  }
  const { isOld, parts } = runScript({ protocol: "file:" });
  assert.equal(isOld, false);
  assert.equal(parts[".load-note-old"].style.display, "none");
});

test("a page does not start in a browser that is too old, or without a policy for its scripts", () => {
  let removed = 0;
  const dataset = {};
  let hasPolicy = true;
  const note = { textContent: "", classList: { add: (name) => { note.className = name; } }, remove: () => { removed += 1; } };
  globalThis.document = {
    documentElement: { dataset }, getElementById: () => note, querySelector: (name) => (name.includes("meta") && !hasPolicy ? null : { classList: { remove() {} } })
  };
  try {
    removeLoadNote();
    assert.equal(removed, 1);
    hasPolicy = false;
    assert.throws(removeLoadNote, /no policy/);
    assert.match(note.textContent, /security policy has not loaded/);
    assert.deepEqual([note.className, removed], ["is-shown", 1]);
    hasPolicy = true;
    dataset.oldBrowser = "";
    assert.throws(removeLoadNote, /too old/);
    assert.equal(removed, 1);
  } finally {
    delete globalThis.document;
  }
});

test("the script of older browsers runs before the modules of each page", () => {
  assert.doesNotMatch(SCRIPT.replace(/\/\/.*/g, ""), /=>|`|\?\.|\?\?|^\s*(import|export|class)\b/m, "a browser without modules has to understand it too");
  for (const name of PAGES) {
    const html = read(name);
    assert.ok(html.indexOf('id="load-note"') < html.indexOf("old_browsers.js\""), name);
    assert.match(html, /<script src="\.\/js\/platform\/old_browsers\.js"/, name);
    assert.equal([...html.matchAll(/rel="stylesheet" href="([^"]+)"/g)].at(-1)[1], "./css/old_browsers.css", name);
  }
});

test("only Safari before 16 may use eval(), or it would have no WebAssembly", () => {
  const code = read("js/platform/script_policy.js"), apple = "Apple Computer, Inc.";
  const getPolicy = (vendor, { isOld = false, lua = { Exception() {} } } = {}) => {
    const added = [], context = createContext({
      navigator: { vendor }, WebAssembly: lua, document: { createElement: () => ({}), head: { appendChild: (el) => added.push(el) } }
    });
    if (isOld) runInContext("delete Array.prototype.toSorted", context);
    runInContext(code, context);
    assert.deepEqual(added.map(({ httpEquiv }) => httpEquiv), ["Content-Security-Policy"]);
    return added[0].content;
  };
  const strict = "script-src 'self' 'wasm-unsafe-eval'";
  assert.equal(getPolicy(apple, { isOld: true }), "script-src 'self' 'unsafe-eval'");
  assert.equal(getPolicy(apple), strict);
  assert.equal(getPolicy("Google Inc.", { isOld: true }), strict); // Chrome 109
  assert.equal(getPolicy(""), strict); // Firefox
  for (const lua of ["none", {}]) assert.equal(getPolicy(apple, { isOld: true, lua }), strict);
});

test("each page has a policy for its scripts before the first of them", () => {
  for (const name of PAGES) {
    const html = read(name), first = /<script[^>]*>/.exec(html);
    const isInHtml = html.slice(0, first.index).includes("script-src 'self';");
    assert.ok(isInHtml || first[0].includes("./js/platform/script_policy.js"), name);
    assert.ok(first.index < html.indexOf("<link") || isInHtml, name);
    assert.doesNotMatch(html, /unsafe-|<script(?![^>]*src=)/, name);
  }
});

test("nothing is used that is too new and has no replacement", () => {
  const tooNew = [
    /\(\?<[=!]/, /^\s*static\s*\{/m, /\bObject\.groupBy\b/, /\bwithResolvers\b/, /\bfromAsync\b/, /\.toSpliced\(/, /\bAbortSignal\.any\b/, /\brequestIdleCallback\b/,
    /\.(isSubsetOf|isSupersetOf|isDisjointFrom|symmetricDifference)\(/, /:popover-open/, /\bwith\s*\{\s*type:/, /\.checkVisibility\(/
  ];
  for (const name of list("js/", ".js")) {
    const code = read(name).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const pattern of tooNew) assert.doesNotMatch(code, pattern, name);
  }
  for (const name of list("css/", ".css")) {
    const css = read(name).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(css, /:popover-open|^\s*&|\d(lh|rlh)\b/m, name);
  }
});

test("matches that depend on the letter before them", () => {
  const find = (text) => Array.from(matchAfter(text, /[a-z]+/g, (before) => before !== "."), ({ 0: word, index }) => `${index}${word}`);
  assert.deepEqual(find("ab .cd ef"), ["0ab", "5d", "7ef"]);
  assert.deepEqual(find(""), []);
});

test("without popovers an element goes into the opened dialog", () => {
  const classes = new Set(), dialog = { append: (el) => { el.parentNode = dialog; } }, body = { append: (el) => { el.parentNode = body; } };
  let opened = [dialog];
  const el = {
    parentNode: body, hidden: false, classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) },
    ownerDocument: { body, querySelectorAll: () => opened }
  };
  const layer = createTopLayer(el);
  assert.equal(el.hidden, true);
  layer.show();
  assert.deepEqual([el.hidden, el.parentNode === dialog, layer.isOpen, classes.has("is-open")], [false, true, true, true]);
  layer.hide();
  assert.deepEqual([el.hidden, layer.isOpen, classes.size], [true, false, 0]);
  opened = [];
  layer.show();
  assert.equal(el.parentNode, body);
});
