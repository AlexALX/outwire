// Suggestions of the editor and the E2 Helper: what can be written at a place of a code, what a suggestion writes, and the
// descriptions of all functions.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { findContext, findUserFunctions, findVariables, hideTexts, returnsValue } from "../../js/ui/editor/expression2/code_context.js";
import { rateName, ratePath } from "../../js/ui/common/rate_names.js";
import { findSuggestions, getInsertion } from "../../js/ui/editor/expression2/completion.js";
import { placeHint } from "../../js/ui/editor/assist/argument_hint.js";
import { placeList } from "../../js/ui/editor/assist/completion_list.js";
import { formatEntry, loadE2Reference } from "../../js/ui/editor/expression2/e2_reference.js";
import { GROUP_NAMES, getGroup, searchReference } from "../../js/ui/editor/expression2/helper_search.js";
import { e2Assist } from "../../js/ui/editor/expression2/e2_assist.js";
import { endsPair } from "../../js/ui/editor/assist/inserted_ends.js";
import { findCall, findSignatures, readParams } from "../../js/ui/editor/expression2/signatures.js";

const reference = await loadE2Reference();

/** @param {string} text code with "|" where the cursor is */
const suggest = (text, options) => findSuggestions({ code: text.replace("|", ""), position: text.indexOf("|"), reference, ...options });
const getNames = (text, options) => suggest(text, options)?.items.map(({ name }) => name) ?? null;
const getItem = (text, name, options) => suggest(text, options).items.find((item) => item.name === name);

test("the descriptions have all functions, events and constants of this project", () => {
  const hint = "run node scripts/build_e2_docs.mjs", registry = createCoreRegistry(), sort = (names) => [...new Set(names)].sort();
  const isHere = (entry) => entry.isHere, getName = ({ name }) => name;
  const functions = Object.keys(registry.functions).filter((key) => !key.startsWith("op:")).map((key) => key.split("(")[0].split(":").pop());
  assert.deepEqual(sort(reference.functions.filter(isHere).map(getName)), sort(functions), hint);
  assert.deepEqual(sort(reference.constants.filter(isHere).map(getName)), sort(Object.keys(registry.constants)), hint);
  assert.deepEqual(sort(reference.events.filter(isHere).map(getName)), sort(Object.keys(registry.events)), hint);
  const costs = Object.entries(registry.functions).filter(([key]) => !key.startsWith("op:") && key.includes("("))
    .map(([key, { cost }]) => `${key.split("(")[0].split(":").pop()} ${cost}`);
  assert.deepEqual(sort(reference.functions.filter(isHere).map(({ name, cost }) => `${name} ${cost}`)), sort(costs), hint);
  for (const { self, args, ret, name } of reference.functions) {
    for (const type of [self, ret, ...args.map((arg) => arg.type)]) {
      assert.ok(!type || type === "..." || reference.types.includes(type), `${name}: type ${type}`);
    }
  }
});

test("functions that cannot do here what they do in the game say so", () => {
  const getLimit = (name, self, types = null) =>
    reference.byName.get(name).find((entry) => entry.self === self && (!types || entry.args.map(({ type }) => type).join() === types)).limit;
  for (const self of ["", "entity", "bone"]) assert.match(getLimit("applyForce", self), /no physics/);
  assert.match(getLimit("pos", "collision"), /nothing collides/, "all methods of a type");
  assert.equal(getLimit("pos", "entity"), "");
  assert.match(getLimit("soundLevel", "", "number,number"), /does not change the sound/);
  assert.equal(getLimit("soundLevel", "", "number"), "", "only the one that sets it");
  assert.match(getLimit("findExcludePlayerProps", "", "string"), /in the game too/);
  assert.equal(getLimit("findExcludePlayerProps", "", "entity"), "");
  assert.match(reference.events.find(({ name }) => name === "entityCollision").limit, /Never happens here/);
  assert.equal(reference.events.find(({ name }) => name === "tick").limit, "");
  for (const { isHere, limit } of [...reference.functions, ...reference.events]) assert.ok(isHere || !limit, "the rest is only in the game");
});

test("a function is written with its arguments", () => {
  const [entry] = reference.byName.get("applyForce").filter(({ self }) => self === "entity");
  assert.equal(formatEntry(entry), "entity:applyForce(force:vector)");
  assert.ok(entry.text && entry.cost > 0);
  assert.match(formatEntry(reference.byName.get("print").find(({ args }) => args[0].type === "...")), /^print\(\.\.\./);
});

test("nothing is suggested in texts, comments and numbers", () => {
  for (const code of ['print("pri|', "# pri|", "#[ pri|", "#[ a\nb\npri|", "#[\n@in|", "#[\n#inc|", "@name pri|", "X = 12a|", 'X = "a \\" pri|', "|", "X = |"]) assert.equal(suggest(code), null, code);
  for (const code of ["#[ a ]# pri|", '@name a "b\npri|', 'X = "a" pri|']) assert.ok(getNames(code).includes("print"), code);
});

test("what fits to the place", () => {
  assert.deepEqual(getNames("@in|"), ["@inputs"]);
  assert.ok(getNames("#inc|").includes("#include"));
  assert.ok(getNames("@inputs A:ve|").includes("vector2"));
  assert.ok(getNames("function num|").includes("number"));
  assert.ok(getNames("foreach(K, V:en|").includes("entity"));
  assert.ok(getNames("event ch|").includes("chat"));
  assert.ok(getNames("_P|").includes("_PI"));
  assert.deepEqual(getNames("Foo = 1 Fob = 2 Fo|"), ["Fob", "Foo"]);
  assert.equal(getNames("whi|")[0], "while");
});

test("methods of the type come first, also of calls and elements", () => {
  const isOf = (code, type) => {
    const { items } = suggest(code);
    assert.ok(items.length && items.every(({ entries }) => entries[0].self === type), code);
  };
  isOf("E = entity()\nE:|", "entity");
  isOf('@persist S:string\nS:|', "string");
  isOf("owner():|", "entity");
  isOf("owner():pos():|", "vector");
  isOf("R = array()\nR[1, vector]:|", "vector");
  isOf("foreach(K, V:entity = players()) { V:|", "entity");
  assert.equal(suggest("E = entity()\nE:pos|").items[0].entries[0].self, "entity");
  assert.equal(getNames("X = A ? E:|"), null, "it may be no method");
});

test("variables have types if they are always the same", () => {
  const types = (code) => Object.fromEntries(findVariables(hideTexts(code), (name) => (name === "vec" ? "vector" : "")));
  assert.deepEqual(types("@inputs [A B]:entity C\nD = vec(1, 2, 3)\nE = 5 F = D"), { A: "entity", B: "entity", C: "number", D: "vector", E: "", F: "" });
  assert.deepEqual(types("#[ A = 1\nB = 2\n]#\nC = 3"), { C: "number" }, "a comment of several lines");
  assert.deepEqual(types('X = 1\nX = "a"\nY = "#[ Z"'), { X: "", Y: "string" });
});

test("functions of the user, also of included files", () => {
  assert.deepEqual(findUserFunctions("function number entity:foo( A:string,  B )\n{}\n# function no()"), [
    { name: "foo", self: "entity", ret: "number", params: "A:string, B" }
  ]);
  const code = "function vector entity:mine(A:string) {}\nE = entity()\nE:mi|";
  assert.deepEqual([getItem(code, "mine").kind, getItem(code, "mine").params], ["userfunction", "(A:string)"]);
  assert.equal(getItem("libS|", "libStart", { includes: { lib: "function libStart() {}" } }).kind, "userfunction");
});

test("only what works here, unless the game is asked for", () => {
  assert.equal(getNames("customPropSpaw|"), null);
  assert.ok(getNames("customPropSpaw|", { isForGame: true }).includes("customPropSpawn"));
});

test("names that have the word inside are found from three letters on, after the others", () => {
  assert.deepEqual([rateName("setColor", "se"), rateName("setColor", "SE"), rateName("setColor", "co")], [0, 1, -1]);
  assert.ok(rateName("setColor", "col") < rateName("setColor", "olo"));
  assert.equal(getNames("print|")[0], "print");
});

test("Ctrl+Space shows everything without a word", () => {
  assert.ok(suggest("Foo = 1\n|", { isAsked: true }).items.length > 100);
});

test("a suggestion replaces the whole word", () => {
  const { start, end, word } = suggest("X = pri|nt(1)");
  assert.deepEqual([start, end, word], [4, 9, "pri"]);
  assert.equal(findContext("X = pri", 7).kind, "name");
});

test("what a suggestion writes, and where the cursor is then", () => {
  const insert = (code, name, rest = "") => getInsertion(getItem(code, name), rest);
  assert.deepEqual(insert("prin|", "print"), { text: "print()", cursor: 6 });
  assert.deepEqual(insert("prin|", "print", "(1)"), { text: "print", cursor: 6 }, "the bracket is there already");
  assert.deepEqual(insert("firs|", "first"), { text: "first()", cursor: 7 }, "no arguments");
  assert.deepEqual(insert("@inp|", "@inputs"), { text: "@inputs ", cursor: 8 });
  const { text, cursor } = insert("event tic|", "tick", "\n");
  assert.equal(text, "tick() {\n    \n}");
  assert.equal(cursor, text.length - 2);
  assert.equal(insert("event tic|", "tick", "() {").text, "tick");
});

test("the list is below the line, above it only with more room there, and always on the screen", () => {
  const view = { width: 400, height: 600 }, size = { width: 300, height: 200 };
  assert.deepEqual(placeList({ left: 50, top: 100, bottom: 120 }, size, view), { left: 50, top: 124, maxHeight: 468 });
  assert.deepEqual(placeList({ left: 350, top: 500, bottom: 520 }, size, view), { left: 92, top: 296, maxHeight: 488 });
  assert.deepEqual(placeList({ left: 0, top: 100, bottom: 120 }, size, { ...view, height: 250 }), { left: 8, top: 124, maxHeight: 118 }, "a screen keyboard");
});

test("the helper finds names, descriptions and types", () => {
  const search = (filter) => searchReference(reference, filter), getKinds = (items) => [...new Set(items.map(({ kind }) => kind))];
  const all = search({});
  assert.deepEqual(getKinds(all), ["function", "event", "constant"]);
  for (const { entries: [entry] } of all) assert.ok(GROUP_NAMES.includes(getGroup(entry)));
  assert.equal(search({ query: "applyForce" })[0].name, "applyForce");
  assert.ok(search({ query: "entity:pos(" }).every(({ entries }) => entries.every(({ self }) => self === "entity")));
  assert.ok(search({ query: "velocity" }).some(({ name }) => !/velocity/i.test(name)), "in descriptions");
  assert.ok(search({ type: "wirelink", ret: "string" }).every(({ entries }) => entries.every(({ ret }) => ret === "string")));
  assert.ok(search({ ret: "void" }).every(({ entries }) => entries.every(({ kind, ret }) => kind === "function" && !ret)));
  assert.deepEqual(search({ query: "npcStop" }), []);
  assert.equal(search({ query: "npcStop", isForGame: true })[0].name, "npcStop");
  assert.deepEqual(search({ query: "nothing like this" }), []);
});

/** What a suggestion makes of a code with "|" at the cursor, which is there afterwards too */
const accept = (code, name) => {
  const { start, end, items } = suggest(code, { isAsked: true }), plain = code.replace("|", "");
  const { text, cursor } = getInsertion(items.find((item) => item.name === name), plain.slice(end));
  const result = plain.slice(0, start) + text + plain.slice(end), position = start + cursor;
  return `${result.slice(0, position)}|${result.slice(position)}`;
};

test("words that always have something behind them write it too", () => {
  assert.equal(accept("func|", "function"), "function |");
  assert.equal(accept("func| void", "function"), "function |void", "the space is there");
  assert.equal(accept("F = func|", "function"), "F = function(|)", "a function as a value");
  assert.equal(accept("eve|", "event"), "event |");
  assert.equal(accept("whi|", "while"), "while (|)");
  assert.equal(accept("fore|", "foreach"), "foreach(|)");
  assert.equal(accept("whi| (A)", "while"), "while (|A)");
  assert.equal(accept("defa|", "default"), "default,|");
  assert.equal(accept("brea|", "break"), "break|");
  assert.equal(accept("#inc|", "#include"), '#include "|"');
  assert.equal(accept('#inc| "a"', "#include"), '#include "|a"');
  assert.equal(accept("@stri|", "@strict"), "@strict|");
});

test("a type has a space behind it only where one belongs", () => {
  assert.equal(accept("function num|", "number"), "function number |");
  assert.equal(accept("function number ent|", "entity"), "function number entity:|");
  assert.equal(accept("@inputs E:ent|", "entity"), "@inputs E:entity |");
  assert.equal(accept("foreach(K, V:ent|", "entity"), "foreach(K, V:entity |");
  assert.equal(accept("function foo(A:str|)", "string"), "function foo(A:string|)");
  assert.equal(accept("R[1, str|]", "string"), "R[1, string|]");
});

test("void is there where the language has it", () => {
  assert.equal(accept("function vo|", "void"), "function void |");
  assert.equal(accept("function void foo() { return vo|", "void"), "function void foo() { return void|");
  for (const code of ["@inputs A:vo|", "function void vo|", "function foo(A:vo|", "vo|"]) assert.ok(!getNames(code)?.includes("void"), code);
});

test("return has a space only if the function gives a value back", () => {
  assert.equal(accept("function number foo(A) {\n  if (A) { X = 1 }\n  while (A) { retu|", "return").slice(-8), " return |".slice(-8));
  assert.equal(returnsValue("function number entity:foo(A) { if (A) {"), true);
  assert.equal(returnsValue("F = function(A) {"), true);
  for (const code of ["function void foo() {", "function foo() {", "function entity:foo() { if (A) {", "event tick() {", "if (A) {", "", "function number foo() { } "]) {
    assert.equal(returnsValue(code), false, code);
  }
});

test("events and types are shown without a word", () => {
  assert.ok(getNames("event |").includes("tick"));
  assert.ok(getNames("@inputs A:|").includes("entity"));
  assert.equal(getNames("function |"), null);
});

test("the call around the cursor, and the arguments before it", () => {
  const find = (code) => {
    const call = findCall(code.replace("|", ""), code.indexOf("|"));
    return call && [call.name, call.args];
  };
  assert.deepEqual(find("print(|"), ["print", []]);
  assert.deepEqual(find('foo("a, (", vec(1, 2), 3 + |)'), ["foo", ['""', "vec(1, 2)"]]);
  assert.deepEqual(find("foo(1, vec(2, |"), ["vec", ["2"]]);
  assert.deepEqual(find("foo(1, (2 + |"), ["foo", ["1"]]);
  assert.deepEqual(find("foo(1, A[2, |"), ["foo", ["1"]]);
  assert.deepEqual(find('print("a, b|'), ["print", []], "in a string");
  assert.deepEqual(find("foo(1, # a, b(\n 2, |"), ["foo", ["1", "2"]]);
  assert.deepEqual(find('timer("a", function() { X = 1, Y = 2 }, |'), ["timer", ['""', "function() { X = 1, Y = 2 }"]]);
  for (const code of ["print(1)|", "if (|", "function foo(|", "function number entity:foo(A, |", "event chat(|", "F(|", "print(1 # |", "foo(function() { |", "|"]) {
    assert.equal(find(code), null, code);
  }
});

test("the function with fitting arguments is the first one", () => {
  const find = (code, options) => findSignatures({ code: code.replace("|", ""), position: code.indexOf("|"), reference, ...options });
  const getFirst = (code) => {
    const { items: [{ entry, active }] } = find(code);
    return [formatEntry(entry), entry.args[active]?.type];
  };
  const [text, type] = getFirst("E = entity()\nE:applyForce(|");
  assert.deepEqual([text, type], ["entity:applyForce(force:vector)", "vector"]);
  assert.ok(find("X = max(1, 2, |").items[0].entry.args.length >= 3);
  assert.equal(find("V = vec()\nX = round(V, |").items[0].entry.args[0].type, "vector");
  assert.equal(find("function foo(A:string, B) {}\nfoo(1, |").items[0].entry.args[1].name, "B");
  assert.equal(find("lib(|", { includes: { lib: "function lib(Name:string) {}" } }).items[0].entry.args[0].name, "Name");
  assert.equal(find("X = A ? B : max(|").items[0].entry.name, "max", "no method");
  assert.equal(find("first(1, |").items[0].active, -1, "it has no such argument");
  assert.ok(find("vec(1, |").items.every(({ entry }) => entry.args[0]?.type === "number"), "others are left out");
  assert.equal(find("nothingLikeThis(|"), null);
  assert.deepEqual(readParams("A:string, [B C]:vector, D, ...E:array"), [
    { name: "A", type: "string" }, { name: "B", type: "vector" }, { name: "C", type: "vector" }, { name: "D", type: "number" }, { name: "E", type: "..." }
  ]);
});

test("the hint is above the line and never over the list", () => {
  const view = { width: 400, height: 600 }, size = { width: 300, height: 50 }, line = { left: 50, top: 100, bottom: 120 };
  assert.deepEqual(placeHint(line, size, view), { left: 50, top: 46 });
  assert.deepEqual(placeHint(line, size, view, { top: 124 }), { left: 50, top: 46 });
  assert.deepEqual(placeHint(line, size, view, { top: 10 }), { left: 50, top: 124 }, "the list is above");
  assert.deepEqual(placeHint({ ...line, left: 390, top: 20, bottom: 40 }, size, view), { left: 92, top: 44 }, "no room above");
  assert.equal(placeHint({ ...line, top: 20, bottom: 40 }, size, view, { top: 44 }), null);
});

test("a bracket that was written with the function does not come twice", () => {
  assert.ok(endsPair(")", "A, foo(1)", e2Assist));
  assert.ok(endsPair(")", '"("', e2Assist));
  assert.ok(!endsPair(")", "A, foo(1", e2Assist), "it ends another call");
  assert.ok(!endsPair(")", '"a', e2Assist), "in a string");
  assert.ok(endsPair('"', "my/lib", e2Assist) && !endsPair('"', 'a"', e2Assist));
});

test("files for an #include, by any part of their paths", () => {
  const list = ["hello.txt", "pc/BIOS.txt", "pc/gpu/draw.txt", "pc/gpu/main.txt", "pc/gpu/text_draw.txt", "zoo/bios_old.txt"].map((path) => ({ path, name: path === "hello.txt" ? "Hello World" : "" }));
  const files = { list, path: "pc/gpu/main.txt" }, find = (code) => getNames(code, { files });
  assert.deepEqual(find('#include "|"'), ["pc/gpu/draw", "pc/gpu/text_draw", "hello", "pc/BIOS", "zoo/bios_old"], "those beside it first, and not itself");
  assert.deepEqual(find('#include "bios|'), ["pc/BIOS", "zoo/bios_old"]);
  assert.deepEqual(find('#include "dr|"'), ["pc/gpu/draw", "pc/gpu/text_draw"]);
  assert.deepEqual(find('#include "pc/b|"'), ["pc/BIOS"]);
  assert.deepEqual(find('#include "pc/bios.txt|"'), ["pc/BIOS"]);
  assert.deepEqual(find('#include "pc/gpu/draw"\n#include "dr|"'), ["pc/gpu/text_draw", "pc/gpu/draw"], "included already");
  for (const code of ['#include "nothing|"', '#include "hello"|', '#[\n#include "h|', 'print("h|']) assert.equal(find(code), null, code);
  assert.equal(getNames('#include "h|"'), null, "without a list");
  assert.equal(suggest('#include "hel|"', { files }).items[0].text, "Hello World");
  assert.deepEqual([ratePath("a/b", "a"), ratePath("a/bios", "bi"), ratePath("a/my_bios", "bi"), ratePath("a/mybios", "bi"), ratePath("a/b", "x")], [0, 1, 2, 3, -1]);

  const write = (code) => {
    const { start, end, items: [item] } = suggest(code, { files }), plain = code.replace("|", ""), { text, cursor } = getInsertion(item, plain.slice(end));
    const result = plain.slice(0, start) + text + plain.slice(end);
    return `${result.slice(0, start + cursor)}|${result.slice(start + cursor)}`;
  };
  assert.equal(write('#include "hel|"\nA = 1'), '#include "hello"|\nA = 1');
  assert.equal(write('#include "hel| # why'), '#include "hello"| # why', "the quote was missing");
  assert.equal(write('#include "hel|x/y"'), '#include "hello"|', "the whole path is another one");
});
