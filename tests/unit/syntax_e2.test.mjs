import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { highlightE2 } from "../../js/ui/editor/expression2/syntax_e2.js";

const registry = createCoreRegistry();

// Words of the code with their colors, e.g. "Array:variable"; operators are left out
function getColors(source) {
  return [...highlightE2(source, registry).matchAll(/<span class="tok-(\w+)">([^<]*)<\/span>/g)]
    .filter(([, color]) => color !== "operator")
    .map(([, color, text]) => `${text}:${color}`);
}

test("a variable with the name of a type is a variable", () => {
  assert.deepEqual(getColors("local Array = array(Table)"), [
    "local:keyword", "Array:variable", "array:function", "Table:variable"
  ]);
  assert.deepEqual(getColors("Array[1, array]"), ["Array:variable", "1:number", "array:typename"]);
  assert.deepEqual(getColors("foreach (Number:number, String:string = Table)"), [
    "foreach:keyword", "Number:variable", "number:typename", "String:variable", "string:typename",
    "Table:variable"
  ]);
  assert.deepEqual(getColors("event chat(Entity:entity, _:string)"), [
    "event:keyword", "chat:eventname", "Entity:variable", "entity:typename", "_:variable",
    "string:typename"
  ]);
});

test("built-in, own and unknown methods", () => {
  const source = "function number array:own(N) {}\nfunction b() {}\nArray:own(1) Array:count() Array:unknown() b()";
  assert.deepEqual(getColors(source), [
    "function:keyword", "number:typename", "array:typename", "own:userfunction", "N:variable",
    "function:keyword", "b:userfunction",
    "Array:variable", "own:userfunction", "1:number",
    "Array:variable", "count:function",
    "Array:variable", "unknown:notfound",
    "b:userfunction"
  ]);
  assert.deepEqual(getColors("Array:Count() X:tostring()").slice(-8).join(" "),
    "t:function o:function s:notfound t:function r:function i:function n:function g:function");
});

test("operators and short names of types are not functions", () => {
  assert.deepEqual(getColors("mul() neg() xv2() xwl()"), [
    "mul:notfound", "neg:notfound", "xv2:notfound", "xwl:notfound"
  ]);
});

test("types that libraries add are types too", () => {
  assert.deepEqual(getColors("function egpobject:own(D:damage) {}"), [
    "function:keyword", "egpobject:typename", "own:userfunction", "D:variable", "damage:typename"
  ]);
});

test("own methods of included files", () => {
  const html = highlightE2("Array:own()", registry, { lib: "function array:own() {}" });
  assert.match(html, /<span class="tok-userfunction">own<\/span>/);
});

test("a declaration has the color of an own function, a call of a built-in one does not", () => {
  assert.deepEqual(getColors("function array:count() {}\nArray:count()"), [
    "function:keyword", "array:typename", "count:userfunction", "Array:variable", "count:function"
  ]);
});

test("This has the color of a type, as in the original editor", () => {
  assert.deepEqual(getColors("This:pos()"), ["This:typename", "pos:function"]);
});

test("variables in directives", () => {
  assert.deepEqual(getColors("@persist Array:array [A Vector]:vector X"), [
    "@persist:directive", "Array:variable", "array:typename", "A:variable", "Vector:variable",
    "vector:typename", "X:variable"
  ]);
  assert.deepEqual(getColors("@persist X:unknown"), [
    "@persist:directive", "X:variable", "unknown:notfound"
  ]);
  assert.deepEqual(getColors("@trigger none"), ["@trigger:directive", "none:directive"]);
  assert.deepEqual(getColors("@trigger All Array"), [
    "@trigger:directive", "All:variable", "Array:variable"
  ]);
});
