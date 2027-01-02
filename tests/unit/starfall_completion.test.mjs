// Suggestions, hints of arguments and the helper for Starfall code, without a page.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { Starfall } from "../../js/starfallex/starfall.js";
import { endsPair } from "../../js/ui/editor/assist/inserted_ends.js";
import { findSuggestions, getInsertion } from "../../js/ui/editor/starfall/completion.js";
import { getGroups, searchReference } from "../../js/ui/editor/starfall/helper_search.js";
import { findContext, findTextAtEnd, findUserFunctions, findVariables, hideTexts, maskTexts, readLastValue } from "../../js/ui/editor/starfall/lua_context.js";
import { findSignatures } from "../../js/ui/editor/starfall/signatures.js";
import { getEntryInsertion, starfallAssist } from "../../js/ui/editor/starfall/starfall_assist.js";
import { formatEntry, loadStarfallReference } from "../../js/ui/editor/starfall/starfall_reference.js";
import { loadLua, loadScripts, NO_STARFALL } from "./test_starfall.mjs";

const reference = await loadStarfallReference();

/** "|" is the cursor. */
function suggest(code, options = {}) {
  const position = code.indexOf("|");
  return findSuggestions({ code: code.replace("|", ""), position, reference, ...options });
}
const names = (code, options) => suggest(code, options)?.items.map(({ name }) => name) ?? null;

/** The code after a suggestion is taken, with the cursor. */
function accept(code, name, options) {
  const { start, end, items } = suggest(code, options), plain = code.replace("|", "");
  const { text, cursor } = getInsertion(items.find((item) => item.name === name), plain.slice(end));
  const written = plain.slice(0, start) + text + plain.slice(end);
  return `${written.slice(0, start + cursor)}|${written.slice(start + cursor)}`;
}

/** "name(a, [b])" for what is called at the cursor. */
function hint(code, options = {}) {
  const found = findSignatures({ code: code.replace("|", ""), position: code.indexOf("|"), reference, ...options });
  return found?.items.map(({ entry, active }) => `${entry.name}(${entry.args.map((arg, i) => (i === active ? `[${arg.name}]` : arg.name)).join(", ")})`) ?? null;
}

test("texts and comments of Lua are found, also without their end", () => {
  const code = "a('x\\'y') -- c\nb([[t\nu]]) /* d */ e // f";
  assert.equal(maskTexts(code).length, code.length);
  assert.equal(maskTexts(code), `a('    ')     \nb("  \n  ")         e     `);
  assert.equal(hideTexts('a("x)" .. [=[ ]] ]=]) -- b'), 'a("" .. "")  ');
  for (const [text, inside] of [["a", ""], ['"a', '"'], ['"a"', ""], ['"a\\"', '"'], ["'a\"", "'"], ['"a\n', ""], ["[[a]", "["], ["[[a]]", ""], ["[==[a]]", "["], ["-- a", "-"], ["--[[ a\n", "-"], ["--[[ a ]]", ""], ["/* a", "-"], ["/* a */", ""]]) {
    assert.equal(findTextAtEnd(text), inside, text);
  }
  assert.ok(endsPair(")", "a, b(1)", starfallAssist) && !endsPair(")", "a, b(1", starfallAssist) && !endsPair(")", "'a", starfallAssist));
});

test("the value before a place", () => {
  for (const [text, value] of [
    ["x = chip():getPos()", "chip():getPos()"], ["return a.b", "a.b"], ["print(a[1].c", "a[1].c"], ["x = ('a')", "('a')"], ["if (a) then b", "b"], ["a .. b", "b"], ["f(a, b)", "f(a, b)"], ["x +", ""]
  ]) assert.equal(readLastValue(text), value, text);
});

test("names of a code get the types that are easy to see", () => {
  const code = `
    local ent, count = chip(), 5
    local pos = ent:getPos() + Vector(0, 0, count)
    local owner = owner()
    local both = chip()
    both = owner
    local mixed = 5
    mixed = "text"
    local later
    later = Color(255, 0, 0)
    local tbl = { a = 1, b = { c = Vector() } }
    tbl.d = "x" .. count
    for i, ply in ipairs(find.allPlayers()) do end
    hook.add("KeyPress", "x", function(who, key) end)
    local function foo(who2) end`;
  const functions = findUserFunctions(maskTexts(code)), { variables } = findVariables(code, reference, functions);
  const types = Object.fromEntries(variables);
  assert.deepEqual(types, {
    ent: "Entity", count: "number", pos: "Vector", owner: "Player", both: "Entity", mixed: "", later: "Color", tbl: "table",
    "tbl.a": "number", "tbl.b": "table", "tbl.b.c": "Vector", "tbl.d": "string", i: "number", ply: "Player", who: "Player", key: "number", who2: ""
  });
  assert.deepEqual(functions.map(({ name, isLocal }) => [name, isLocal]), [["foo", true]]);
});

test("libraries, methods and names of the code are suggested", () => {
  assert.equal(names("holo|")[0], "hologram");
  assert.equal(accept("holo|", "hologram"), "hologram.|");
  assert.ok(names("hologram.|").includes("create"));
  assert.equal(accept("hologram.cr|", "create"), "hologram.create(|)");
  assert.equal(accept("x = chip():getPo|(5)", "getPos"), "x = chip():getPos(|5)");
  assert.deepEqual(names("local v = 2 * Vector()\nv.|"), ["x", "y", "z"]);
  assert.ok(names("local s = 'a'\ns:|").includes("rep"));
  assert.ok(names("chip():|").includes("getPos") && !names("chip():|").includes("isCrouching"));
  assert.ok(names("owner():|").includes("isCrouching") && names("owner():getPo|").includes("getPos"));
  assert.ok(names("chip():isCrou|").includes("isCrouching"), "it may be a player");
  assert.equal(names("unknown:|"), null);
  assert.ok(names("unknown:getPos|").includes("getPos"));
  assert.ok(names("KEY.|").includes("W"));
  assert.equal(accept("fun|", "function"), "function |");
  assert.equal(accept("x = fun|", "function"), "x = function(|)");
  const code = "local Foo = class('Foo')\nfunction Foo:load(url)\n  self.ent = chip()\nend\nfunction Foo.make(a) end\n";
  assert.deepEqual(names(`${code}Foo.|`), ["ent", "load", "make"]);
  assert.deepEqual(names(`${code}Foo:|`), ["load", "make"]);
  assert.ok(names(`${code}function Foo:go()\n  self.ent:|`).includes("getPos"));
  for (const text of ["-- holo|", "'holo|", "local holo|", "function holo|", "function foo(holo|", "for holo|", "x = 5.|", "x = 5|", "goto a|", "|"]) assert.equal(names(text), null, text);
  assert.ok(!names("chip():|", { isAsked: true }).some((name) => name.startsWith("__")), "metamethods");
});

test("what cannot run on the side of the file comes last", () => {
  assert.equal(names("--@client\nren|")[0], "render");
  assert.notEqual(names("--@server\nren|")[0], "render");
});

test("hooks are written with their function", () => {
  assert.equal(accept('  hook.add("KeyP|', "KeyPress"), '  hook.add("KeyPress", "|", function(ply, key)\n      \n  end)');
  assert.equal(accept("hook.add('KeyP|')\nx()", "KeyPress"), "hook.add('KeyPress', '|', function(ply, key)\n    \nend)\nx()");
  assert.equal(accept('hook.add("KeyP|", "a", f)', "KeyPress"), 'hook.add("KeyPress"|, "a", f)');
  assert.equal(accept('hook.remove("KeyP|)', "KeyPress"), 'hook.remove("KeyPress"|)');
});

test("directives and files", () => {
  const files = { path: "main.txt", list: [{ path: "main.txt" }, { path: "lib/a.txt" }, { path: "lib/b.lua", name: "B" }] };
  assert.equal(names("--@|").length, reference.directives.length);
  assert.equal(accept("--@incl|", "include"), "--@include |");
  assert.equal(accept("--@ser|", "server"), "--@server|");
  assert.equal(accept("--@include b|", "lib/b.lua", { files }), "--@include lib/b.lua|");
  assert.deepEqual(names("--@includedir |", { files }), ["lib"]);
  const code = "--@include lib/b.lua\n";
  assert.deepEqual(names(`${code}--@include |`, { files }), ["lib/a.txt", "lib/b.lua"]);
  assert.deepEqual(names(`${code}require("|`, { files }), ["lib/b.lua", "lib/a.txt"]);
  assert.equal(accept(`${code}require("|`, "lib/b.lua", { files }), `${code}require("lib/b.lua"|`);
  assert.equal(accept(`${code}require("|")`, "lib/b.lua", { files }), `${code}require("lib/b.lua"|)`);
  assert.equal(names("--@include https://a|", { files }), null);
});

test("functions of included files are known, without the local ones", () => {
  const includes = new Map([["lib.txt", "function shared_one(a, b) end\nlocal function shared_two() end"]]);
  assert.ok(names("shared|", { includes }).includes("shared_one") && !names("shared|", { includes }).includes("shared_two"));
  assert.deepEqual(hint("shared_one(1, |", { includes }), ["shared_one(a, [b])"]);
});

test("the arguments of the call at the cursor", () => {
  assert.deepEqual(hint("timer.create('a', |"), ["create(name, [delay], reps, func)"]);
  assert.deepEqual(hint("print(Vector(1, |"), ["Vector(x, [y], z)"]);
  assert.deepEqual(hint("('x'):rep(|"), ["rep([rep], sep)"]);
  assert.deepEqual(hint("local t = {}\nfunction t:go(a, b) end\nt:go(1, |"), ["go(a, [b])"]);
  assert.deepEqual(hint('hook.add("KeyPress", "a", function(|)'), ["KeyPress([ply], key)"]);
  assert.equal(hint("timer.simple(1, function()\n  x = |"), null, "the body of a function");
  assert.deepEqual(hint("timer.simple(1, function() x() end|"), ["simple(delay, [func])"]);
  assert.equal(hint("function foo(|"), null);
  assert.equal(hint("-- print(|"), null);
});

test("functions and hooks that do nothing here say it", () => {
  const getEntry = (code) => suggest(code).items[0].entries[0];
  assert.match(getEntry("chip():enableDrag|").limit, /^Does nothing here/);
  assert.match(getEntry("owner():setWalkSpeed|").limit, /^Always fails here/);
  assert.match(getEntry('hook.add("CalcView|').limit, /^Never comes here/);
  assert.equal(getEntry("chip():getPos|").limit, "");
  assert.ok([...reference.functions, ...reference.methods, ...reference.hooks].filter(({ limit }) => limit).length > 250);
});

test("the helper finds entries by names, owners, types and words of the description", () => {
  const find = (query, options) => searchReference(reference, { query, ...options }).map(({ entries: [entry] }) => formatEntry(entry).replace(/\(.*/, ""));
  assert.equal(find("hologram")[0], "hologram");
  assert.equal(find("hologram create")[0], "hologram.create");
  assert.ok(find("entity:getPos").every((name) => name.startsWith("Entity:")));
  assert.ok(find("", { type: "Quaternion" }).some((name) => name.startsWith("Quaternion:")));
  assert.ok(find("", { ret: "VMatrix" }).includes("Matrix"));
  assert.ok(find("", { ret: "void" }).includes("print"));
  assert.ok(find("--@server").includes("--@server"));
  assert.ok(find("", { isForGame: true }).length > find("").length);
  const groups = getGroups(reference);
  assert.equal(new Set(groups).size, groups.length);
  for (const { group, name } of searchReference(reference, { isForGame: true })) assert.ok(groups.includes(group), `${group} ${name}`);
});

test("the helper writes what goes with the code before", () => {
  const find = (query) => searchReference(reference, { query })[0].entries[0];
  const write = (query, before) => {
    const entry = find(query), { name, getText } = getEntryInsertion(entry, before), word = /\w*$/.exec(before)[0];
    const start = name.toLowerCase().includes(word.toLowerCase()) ? before.slice(0, before.length - word.length) : before; // as insertName() of the editor
    const { text, cursor } = getText("", start);
    return `${start}${text.slice(0, cursor)}|${text.slice(cursor)}`;
  };
  assert.equal(write("hologram.create", "x = "), "x = hologram.create(|)");
  assert.equal(write("hologram.create", "x = holo"), "x = hologram.create(|)");
  assert.equal(write("hologram.create", "x = hologram.cre"), "x = hologram.create(|)");
  assert.equal(write("Entity:getPos", "chip()"), "chip():getPos()|");
  assert.equal(write("Entity:getPos", "chip():get"), "chip():getPos()|");
  assert.equal(write("KEY.W", ""), "KEY.W|");
  assert.equal(write("--@include", ""), "--@include |");
  assert.equal(write("--@include", "--@inc"), "--@include |");
  assert.match(write("KeyPress", ""), /^hook\.add\("KeyPress", "\|", function\(ply, key\)/);
});

test("what always gives the same does it", { skip: NO_STARFALL }, async (t) => {
  const registry = createCoreRegistry(), printed = [];
  const starfall = new Starfall({ world: registry.world, loadLua, loadScripts, onError: (text) => printed.push(text) });
  t.after(() => starfall.close());
  registry.world.chat.subscribeOutput(({ text }) => printed.push(text));
  const world = new CircuitWorld(ENTITY_CLASSES, { e2: { registry }, starfall });
  const find = (value) => reference.methods.filter(({ self, args, limit, realm }) => (
    ["Entity", "Player", "PhysObj"].includes(self) && !args.length && realm !== "client" && limit.startsWith(`Always ${value} here`)
  )).map(({ self, name }) => `{ ${self}, "${name}" }`);
  const code = `--@server
    local Entity = prop.create(Vector(), Angle(), "models/a.mdl", true)
    local Player, PhysObj, wrong = owner(), Entity:getPhysicsObject(), {}
    local function check(value, list)
      for _, item in ipairs(list) do if item[1][item[2]](item[1]) ~= value then wrong[#wrong + 1] = item[2] end end
    end
    check(0, { ${find("0")} })
    check(1, { ${find("1")} })
    check(false, { ${find("false")} })
    print("wrong: " .. table.concat(wrong, " "))`;
  await world.spawnEntity("starfall_processor", { config: { files: { "main.txt": code }, mainFile: "main.txt" } });
  for (let i = 0; i < 5; i++) registry.world.clock.step(15);
  assert.deepEqual(printed.map((text) => text.trim()), ["wrong:"]);
});

test("everything that is suggested is there when a chip runs", { skip: NO_STARFALL }, async (t) => {
  const registry = createCoreRegistry(), errors = [], printed = [];
  const starfall = new Starfall({ world: registry.world, loadLua, loadScripts, onError: (text) => errors.push(text) });
  t.after(() => starfall.close());
  registry.world.chat.subscribeOutput(({ text }) => printed.push(text));
  const world = new CircuitWorld(ENTITY_CLASSES, { e2: { registry }, starfall });
  for (const realm of ["server", "client"]) {
    const isHere = (entry) => entry.isHere && ["shared", realm].includes(entry.realm);
    const functions = reference.functions.filter(isHere).map(({ self, name }) => `${self || "_G"}.${name}`);
    const methods = reference.methods.filter(isHere).map(({ self, name }) => `${self}.${name}`);
    const constants = reference.constants.filter((entry) => isHere(entry) && entry.self && !entry.self.includes(".")).map(({ self, name }) => `${self}.${name}`);
    const code = `--@${realm}
      local missing = {}
      for _, name in ipairs { ${[...functions, ...constants].map((name) => `"${name}"`)} } do
        local lib, key = string.match(name, "^(.-)%.(.+)$")
        local tbl = lib == "_G" and _G or _G[lib]
        if not tbl or tbl[key] == nil then missing[#missing + 1] = name end
      end
      local known = {}
      for _, name in ipairs { ${methods.map((name) => `"${name}"`)} } do
        local kind, key = string.match(name, "^(.-)%.(.+)$")
        if known[kind] == nil then known[kind] = getMethods(kind) or false end
        if known[kind] and known[kind][key] == nil then missing[#missing + 1] = kind .. ":" .. key end
      end
      print("missing ${realm}: " .. table.concat(missing, " "))`;
    await world.spawnEntity("starfall_processor", { config: { files: { "main.txt": code }, mainFile: "main.txt" } });
  }
  for (let i = 0; i < 20; i++) registry.world.clock.step(15);
  assert.deepEqual(errors, []);
  assert.deepEqual(printed.map((text) => text.trim()).sort(), ["missing client:", "missing server:"]);
});
