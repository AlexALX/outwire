// The colors of JavaScript in the sources of unit tests.
import test from "node:test";
import assert from "node:assert/strict";
import { highlightJs } from "../../js/ui/tests/syntax_js.js";

const ENTITIES = { "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&amp;": "&" };
const unescape = (html) => html.replace(/&(?:lt|gt|quot|#39|amp);/g, (entity) => ENTITIES[entity]);

/** Tokens with their colors, e.g. "test:function"; operators are left out. */
function getColors(source) {
  return [...highlightJs(source).matchAll(/<span class="tok-(\w+)">([^<]*)<\/span>/g)]
    .filter(([, color]) => color !== "operator")
    .map(([, color, text]) => `${unescape(text)}:${color}`);
}

test("names, numbers and comments", () => {
  assert.deepEqual(getColors("import { a as b } from \"./x.js\"; // why"), [
    "import:keyword", "a:variable", "as:keyword", "b:variable", "from:keyword", "\"./x.js\":string", "// why:comment"
  ]);
  assert.deepEqual(getColors("const MAX_SIZE = new Map([[0x1F, 1.5e-3]]) ?? null; /* a\nb */ this.size = run(...this.list)"), [
    "const:keyword", "MAX_SIZE:constant", "new:keyword", "Map:typename", "0x1F:number", "1.5e-3:number", "null:constant",
    "/* a\nb */:comment", "this:constant", "size:variable", "run:function", "this:constant", "list:variable"
  ]);
});

test("capital letters are a constant, but after \"new\" a class", () => {
  assert.deepEqual(getColors("new URL(BASE)"), ["new:keyword", "URL:typename", "BASE:constant"]);
});

test("words that are not always keywords", () => {
  assert.deepEqual(getColors("for (const from of list) set(get, async);"), [
    "for:keyword", "const:keyword", "from:variable", "of:keyword", "list:variable", "set:function", "get:variable",
    "async:variable"
  ]);
  assert.deepEqual(getColors("({ get size() {}, async run() {}, delete: 1 }).delete(list.default)"), [
    "get:keyword", "size:function", "async:keyword", "run:function", "delete:variable", "1:number",
    "delete:function", "list:variable", "default:variable"
  ]);
});

test("a slash divides after a value and starts a regular expression elsewhere", () => {
  assert.deepEqual(getColors("a / b / 2; (a) / b; x[0] / c"), [
    "a:variable", "b:variable", "2:number", "a:variable", "b:variable", "x:variable", "0:number", "c:variable"
  ]);
  assert.deepEqual(getColors("return /[/\"]\\/`/g.test(text)"), [
    "return:keyword", "/[/\"]\\/`/g:regex", "test:function", "text:variable"
  ]);
});

test("templates with code in them, also with other templates", () => {
  assert.deepEqual(getColors("`a \\` $ ${list.map((x) => ({ x: `<${x}>` }))} b` + c"), [
    "`a \\` $ :string", "list:variable", "map:function", "x:variable", "x:variable", "`<:string", "x:variable", ">`:string", " b`:string",
    "c:variable"
  ]);
});

test("nothing of the text is lost, also if it is not finished", () => {
  for (const source of ["", "\n\n", "\"open", "'open\nnext", "`open ${a", "/* open", "a = /open", "}}`", "x = 'é' + \"\\\\\";\n", "<b>&amp;</b>", "@ # ~"]) {
    assert.equal(unescape(highlightJs(source).replace(/<\/?span[^>]*>/g, "")), source);
  }
  assert.equal(highlightJs("a\r\nb").split("\n").length, 2);
});
