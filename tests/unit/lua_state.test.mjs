// Lua for JavaScript, js/glua/lua_state.js: values, functions and errors between both.
import test from "node:test";
import assert from "node:assert/strict";
import { createLuaState, LuaError, LuaRef, LuaResults } from "../../js/glua/lua_state.js";
import { loadLua, NO_LUA as skip } from "./test_starfall.mjs";

const MB = 1024 * 1024;

test("simple values go both ways", { skip }, async () => {
  const lua = await createLuaState({ loadLua });
  assert.deepEqual(lua.run("return 1.5, 'text', true, nil, false"), [1.5, "text", true, undefined, false]);
  assert.deepEqual(lua.run("return ...", "=test", -0.5, "я😀", false, null, 2 ** 53), [-0.5, "я😀", false, undefined, 2 ** 53]);
  assert.deepEqual(lua.run(""), []);
});

test("strings keep all their bytes", { skip }, async () => {
  const lua = await createLuaState({ loadLua });
  assert.deepEqual(lua.run("local s = ... return #s, s", "=test", "a\0б"), [4, "a\0б"]);
  const [bytes] = lua.run(`local t = {} for i = 0, 255 do t[#t + 1] = string.char(i) end return table.concat(t)`);
  assert.deepEqual(lua.run("local s = ... return #s, s:byte(1), s:byte(129), s:byte(256)", "=test", bytes), [256, 0, 128, 255]);
  assert.deepEqual(lua.run("return (...):byte(1, -1)", "=test", Uint8Array.of(0, 255, 10)), [0, 255, 10]);
});

test("GLua is understood", { skip }, async () => {
  const lua = await createLuaState({ loadLua });
  assert.deepEqual(lua.run("local n = 0 for i = 1, 5 do if i == 3 || !i then continue end n = n + i end return n"), [12]);
  assert.deepEqual(lua.run("/* a */ return 1 != 2 // b"), [true]);
});

test("tables", { skip }, async () => {
  const lua = await createLuaState({ loadLua });
  const [table] = lua.run("return { 10, 20, name = 'x', list = { 1 } }");
  assert.ok(table instanceof LuaRef);
  assert.equal(table.type, "table");
  assert.deepEqual([table.get(1), table.get("name"), table.get("nothing"), table.get("list").get(1)], [10, "x", undefined, 1]);
  table.set("name", null);
  table.set(3, 30);
  assert.deepEqual(table.entries().filter(([key]) => key !== "list"), [[1, 10], [2, 20], [3, 30]]);
  assert.throws(() => table.set(undefined, 1), TypeError);

  const sent = { list: ["a", "b"], inner: new Map([[7, true]]) };
  assert.deepEqual(lua.run("local t = ... return #t.list, t.list[2], t.inner[7]", "=test", sent), [2, "b", true]);
  assert.deepEqual(lua.run("local a, b = ... return a == b", "=test", table, table), [true], "a table stays the same one");
  assert.throws(() => lua.run("", "=test", new Date()), TypeError);
  assert.throws(() => lua.globals.get("print").get(1), TypeError);
  assert.deepEqual(lua.run("return 1"), [1]);
});

test("functions go both ways", { skip }, async () => {
  const lua = await createLuaState({ loadLua });
  lua.globals.set("add", (a, b) => a + b);
  lua.globals.set("both", (a, b) => new LuaResults(b, a));
  lua.globals.set("nothing", () => {});
  lua.globals.set("twice", (fn, x) => fn.call(fn.call(x)[0])[0]);
  assert.deepEqual(lua.run("return add(1, 2), both(3, 4)"), [3, 4, 3]);
  assert.deepEqual(lua.run("return select('#', nothing()), nothing()"), [1, undefined]);
  assert.deepEqual(lua.run("return twice(function(x) return x * 3 end, 2)"), [18]);
  assert.deepEqual(lua.run("return twice(function(x) return twice(function(y) return y + 1 end, x) end, 1)"), [5]);
  const [fn] = lua.run("local n = 0 return function() n = n + 1 return n end");
  fn.call();
  assert.deepEqual(fn.call(), [2]);
});

test("errors of Lua have a text, a value and a traceback", { skip }, async () => {
  const lua = await createLuaState({ loadLua });
  assert.throws(() => lua.run("x =", "@a/b.txt"), (err) => err instanceof LuaError && err.message === "a/b.txt:1: unexpected symbol near '<eof>'");
  assert.throws(() => lua.run("local function inner() error('bad') end\ninner()", "@SF:main.txt"), (err) => {
    assert.equal(err.message, "SF:main.txt:1: bad");
    assert.match(err.traceback, /^stack traceback:\n[\s\S]*in function 'inner'\n\s*SF:main\.txt:2:/);
    return true;
  });
  assert.throws(() => lua.run("error(setmetatable({ code = 5 }, { __tostring = function() return 'five' end }))"), (err) =>
    err.message === "five" && err.value.get("code") === 5);
  assert.throws(() => lua.run("error()"), { message: "nil" });
  assert.deepEqual(lua.run("return 1"), [1]);
});

test("errors go through functions of JavaScript", { skip }, async () => {
  const lua = await createLuaState({ loadLua });
  const failure = new RangeError("from JavaScript");
  lua.globals.set("fail", () => { throw failure; });
  lua.globals.set("call", (fn, ...args) => new LuaResults(...fn.call(...args)));
  assert.deepEqual(lua.run("return pcall(fail)"), [false, "from JavaScript"]);
  assert.throws(() => lua.run("\nfail()", "=test"), (err) => err.message === "test:2: from JavaScript" && err.cause === failure);
  assert.deepEqual(lua.run(`
    local t = {}
    local function deep(n) if n == 0 then error(t) end return (call(deep, n - 1)) end
    local ok, err
    for i = 1, 200 do ok, err = pcall(deep, 20) end
    return ok, err == t`), [false, true], "also a table stays the same one");

  lua.globals.set("safe", (fn) => {
    try { return fn.call()[0]; } catch (err) { return `caught ${err.message}`; }
  });
  assert.deepEqual(lua.run("return safe(function() error('it', 0) end)"), ["caught it"]);
  assert.throws(() => lua.run("local function f() return (call(f)) end f()"), /stack overflow/);
  lua.globals.set("wrong", () => new Date());
  assert.match(lua.run("return select(2, pcall(wrong))")[0], /Lua cannot get a Date/);
});

test("functions of JavaScript in coroutines", { skip }, async () => {
  const lua = await createLuaState({ loadLua });
  lua.globals.set("call", (fn, ...args) => new LuaResults(...fn.call(...args)));
  lua.globals.set("name", () => lua.run("return tostring(coroutine.running())")[0]);
  assert.deepEqual(lua.run(`
    local co = coroutine.create(function(a)
      local own = name() == tostring(coroutine.running())
      local b = coroutine.yield(call(function(x) return x + 1 end, a))
      return own, b, pcall(call, error, "bad")
    end)
    local _, first = coroutine.resume(co, 1)
    return first, select(2, coroutine.resume(co, "b"))`), [2, true, "b", false, "bad"]);
  assert.match(lua.run(`
    return select(2, coroutine.resume(coroutine.create(function() call(coroutine.yield) end)))`)[0], /attempt to yield across/);
});

test("a code can use only so much memory and time", { skip }, async () => {
  const lua = await createLuaState({ loadLua, memoryLimit: 8 * MB });
  lua.globals.set("echo", (value) => value);
  assert.throws(() => lua.run("local t = {} while true do t[#t + 1] = {} end"), { message: "not enough memory" });
  assert.throws(() => lua.run("local s = ('x'):rep(3e6) local t = {} for i = 1, 9 do t[i] = echo(s .. i) end"), { message: "not enough memory" });
  lua.collectGarbage();
  assert.ok(lua.memory < MB, `${lua.memory} bytes`);

  lua.globals.set("now", () => performance.now());
  assert.throws(() => lua.run(`
    local stop = now() + 30
    debug.sethook(function() if now() > stop then error("too long", 0) end end, "", 2000)
    while true do end`), { message: "too long" });
  lua.run("debug.sethook()");
  assert.deepEqual(lua.run("return 1"), [1]);
});

test("there is nothing that reaches out of Lua, and states share nothing", { skip }, async () => {
  const lines = [];
  const [lua, other] = await Promise.all([createLuaState({ loadLua, onPrint: (line) => lines.push(line) }), createLuaState({ loadLua })]);
  assert.deepEqual(lua.run("print('hi', 1) return io, os, package, require, dofile, loadfile"), Array(6).fill(undefined));
  assert.deepEqual(lines, ["hi\t1"]);
  lua.globals.set("a", 1);
  assert.equal(other.globals.get("a"), undefined);
  assert.throws(() => other.run("a = ...", "=test", lua.globals), TypeError);

  other.close();
  assert.throws(() => other.run("return 1"), /already closed/);
  assert.deepEqual(lua.run("return a"), [1]);
});
