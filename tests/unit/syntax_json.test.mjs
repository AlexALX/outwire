// The colors of JSON in the tabs with the variables, the tokens and the AST of a chip.
import test from "node:test";
import assert from "node:assert/strict";
import { splitLines } from "../../js/ui/editor/page/json_view.js";
import { highlightJson } from "../../js/ui/editor/page/syntax_json.js";

const ENTITIES = { "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&amp;": "&" };
const unescape = (html) => html.replace(/&(?:lt|gt|quot|#39|amp);/g, (entity) => ENTITIES[entity]);
const getColors = (text) => [...highlightJson(text).matchAll(/<span class="tok-(\w+)">([^<]*)<\/span>/g)]
  .map(([, color, part]) => `${unescape(part)}:${color}`);

test("keys, strings, numbers and constants", () => {
  assert.deepEqual(getColors(JSON.stringify({ A: -1.5e30, "b c": ["x: 1", true, null], d: {} }, null, 2)), [
    "\"A\":key", "-1.5e+30:number", "\"b c\":key", "\"x: 1\":string", "true:constant", "null:constant", "\"d\":key"
  ]);
  assert.deepEqual(getColors("{\"a\":\"b\",\"c\" : 1}"), ["\"a\":key", "\"b\":string", "\"c\":key", "1:number"]);
});

test("quotes and backslashes in strings do not end them", () => {
  const text = JSON.stringify(["say \"5\"", "C:\\", "true"]);
  assert.deepEqual(getColors(text), ["\"say \\\"5\\\"\":string", "\"C:\\\\\":string", "\"true\":string"]);
});

test("nothing of the text is lost, also if it is no JSON", () => {
  for (const text of ["", "undefined", "[Unserializable: a \"b]", "\"open\nnext\": 1", "{\"<b>&\": '1'}", "\"\\", JSON.stringify("x".repeat(300000))]) {
    assert.equal(unescape(highlightJson(text).replace(/<\/?span[^>]*>/g, "")), text);
  }
});

test("parts have all lines of the text", () => {
  assert.deepEqual(splitLines("1\n2\n3\n4\n5", 2), ["1\n2", "3\n4", "5"]);
  assert.deepEqual(splitLines("", 2), [""]);
  assert.equal(splitLines("a\n".repeat(250)).join("\n"), "a\n".repeat(250));
});
