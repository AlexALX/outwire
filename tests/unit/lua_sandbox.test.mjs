// The border between Lua and JavaScript: nothing that a script can do gives it functions or objects of JavaScript, see docs/starfall.md.
// Most of these tests use Lua with everything that our own files have there, which is much more than what scripts get.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { DataFiles } from "../../js/glua/game/data_files.js";
import { createRealm } from "../../js/glua/game/realm.js";
import { createLuaState } from "../../js/glua/lua_state.js";
import { Renderer } from "../../js/glua/render/renderer.js";
import { Starfall } from "../../js/starfallex/starfall.js";
import { loadLua, loadScripts, NO_LUA, NO_STARFALL } from "./test_starfall.mjs";

/** Names that every object of JavaScript has. */
const INHERITED = ["constructor", "__proto__", "valueOf", "toString", "hasOwnProperty", "__defineGetter__", "__lookupGetter__"];

/** StarfallEx gives these to chips as they are: they only calculate something or tell the time. Look at a function well before it gets into this list. */
const HARMLESS = new Set(["os_time", "sys_time", "cur_time", "frame_time", "tick_interval", "tick_count", "crc32", "md5", "sha1", "sha256", "encode_base64", "decode_base64",
  "steam_id_to_64", "steam_id_from_64"]);

/** The table with our functions of JavaScript, which only our files in Lua have. */
const FIND_HOST = `
  for _, fn in pairs(FindMetaTable("Entity")) do
    for i = 1, type(fn) == "function" and 60 or 0 do
      local name, value = debug.getupvalue(fn, i)
      if not name then break end
      if name == "host" then return value end
    end
  end`;

async function startRealm(t, options = {}) {
  const { world } = createCoreRegistry();
  const nothing = () => {};
  const device = { draw: nothing, clear: nothing, show: nothing, remove: nothing, writePicture: nothing };
  const realm = await createRealm({ world, loadLua, onError: nothing, onPrint: nothing, renderer: new Renderer({ device }), ...options });
  t.after(() => realm.close());
  const [host] = realm.run(FIND_HOST);
  return { world, realm, host };
}

test("Lua gets no functions of JavaScript in results, and no list of them", { skip: NO_LUA }, async () => {
  const lua = await createLuaState({ loadLua });
  const list = { a: 1 };
  lua.globals.set("read", (name) => list[name]);
  lua.globals.set("wrap", (name) => [{ value: new Map([[1, list[name]]]) }]);
  lua.globals.set("self", function () { return this === undefined; });
  assert.deepEqual(lua.run("return read('a'), self()"), [1, true]);
  for (const name of ["constructor", "valueOf", "toString"]) {
    for (const fn of ["read", "wrap"]) {
      assert.deepEqual(lua.run(`return pcall(${fn}, '${name}')`), [false, "Lua cannot get a function of JavaScript."], `${fn} ${name}`);
    }
  }
  assert.deepEqual(lua.run("return ...", "=test", 1), [1], "Lua still works after that");
});

test("Lua does not run compiled code, which could break its memory", { skip: NO_LUA }, async () => {
  const lua = await createLuaState({ loadLua });
  const [fn, message] = lua.run("return loadstring(string.dump(function() return 1 end))");
  assert.equal(fn, undefined);
  assert.match(message, /wrong mode/);
});

for (const isServer of [true, false]) {
  test(`no function for our files in Lua gives away JavaScript, ${isServer ? "server" : "client"}`, { skip: NO_LUA }, async (t) => {
    const { realm, host } = await startRealm(t, { isServer });
    assert.ok(host, "the table was found");
    const before = [Object.prototype, Array.prototype, Function.prototype].map((proto) => Object.getOwnPropertyNames(proto).join());
    // Every function with these names at every place. What it does is often nonsense, but a function of JavaScript must never come back
    const [found, count] = realm.run(`
      local host, names = ...
      local known, found, count = {}, {}, 0
      for _, value in pairs(host) do known[value] = true end
      local function check(value, path)
        if type(value) == "function" and not known[value] then found[#found + 1] = path
        elseif type(value) == "table" and not known[value] then for key, item in pairs(value) do check(item, path .. "." .. tostring(key)) end end
      end
      for key, fn in pairs(host) do
        if type(fn) == "function" and debug.getinfo(fn).what == "C" then
          for _, name in ipairs(names) do
            for _, args in ipairs({ { name }, { 1, name }, { 1, name, name }, { 1, "inputs", name }, { 1, "keyValues", name }, { name, name, name } }) do
              count = count + 1
              local results = { pcall(fn, unpack(args)) }
              if results[1] then table.remove(results, 1) check(results, key .. "(" .. table.concat(args, ", ") .. ")") end
            end
          end
        end
      end
      return table.concat(found, "\\n"), count`, "=test", host, INHERITED);
    assert.equal(found, "");
    assert.ok(count > 1000, `${count} calls`);
    assert.deepEqual([Object.prototype, Array.prototype, Function.prototype].map((proto) => Object.getOwnPropertyNames(proto).join()), before);
  });
}

test("only the known fields of entities are for Lua", { skip: NO_LUA }, async (t) => {
  const { world, host } = await startRealm(t);
  const index = world.localPlayer.entIndex;
  const call = (name, ...args) => host.get(name).call(...args);
  assert.deepEqual(call("get_field", index, "name"), [world.localPlayer.name]);
  for (const name of ["constructor", "onRemove", "keystate", "subMaterials"]) assert.throws(() => call("get_field", index, name), /There is no field/, name);
  assert.throws(() => call("set_field", index, "__proto__", 1), /There is no field/);
  assert.throws(() => call("set_field", index, "steamId", "1"), /There is no field/);
  assert.throws(() => call("get_slot", index, "constructor", "constructor"), /There is no field/);
  assert.deepEqual(call("get_slot", index, "keyValues", "constructor"), [undefined]);
});

test("files stay in the folder of the game", { skip: NO_LUA }, async (t) => {
  const written = [], files = new DataFiles([], (path) => written.push(path));
  const { realm } = await startRealm(t, { files });
  realm.run(`for _, path in ipairs({ "../a.txt", "sf_filedata/../../a.txt", "a/./b.txt", "a\\\\..\\\\..\\\\b.txt", "good/a.txt" }) do file.Write(path, "x") end`);
  assert.deepEqual(written, ["good/a.txt"]);
});

test("scripts do not run commands of the page", { skip: NO_LUA }, async (t) => {
  const { world, realm } = await startRealm(t);
  const { convars } = world, run = [];
  convars.registerCommand("restart", () => run.push("restart"), { isForUser: true });
  convars.registerCommand("usual", () => run.push("usual"));
  realm.run(`RunConsoleCommand("restart") RunConsoleCommand("RESTART") RunConsoleCommand("usual")`);
  assert.deepEqual(run, ["usual"]);
  convars.executeCommand("restart");
  assert.deepEqual(run, ["usual", "restart"]);
});

test("a Starfall chip reaches neither the real globals nor our functions", { skip: NO_STARFALL }, async (t) => {
  const registry = createCoreRegistry(), errors = [];
  const nothing = () => {};
  const device = { draw: nothing, clear: nothing, show: nothing, remove: nothing, writePicture: nothing };
  const starfall = new Starfall({ world: registry.world, loadLua, loadScripts, onError: (text) => errors.push(text), createRenderer: () => new Renderer({ device }) });
  t.after(() => starfall.close());
  const world = new CircuitWorld(ENTITY_CLASSES, { e2: { registry }, starfall });
  const printed = [];
  registry.world.chat.subscribeOutput(({ text }) => printed.push(text));
  const chip = await world.spawnEntity("starfall_processor", { config: { files: { "main.txt": `--@shared
    local env = _G
    local bad = {}
    for _, name in ipairs({ "RunString", "CompileString", "FindMetaTable", "host", "SF", "package", "io", "newproxy", "getfenv", "javascript" }) do
      if env[name] ~= nil then bad[#bad + 1] = name end
    end
    for _, name in ipairs({ "getregistry", "getupvalue", "setupvalue", "sethook", "setmetatable", "setfenv" }) do
      if debug and debug[name] then bad[#bad + 1] = "debug." .. name end
    end
    if loadstring("return RunString or host or SF")() then bad[#bad + 1] = "loadstring" end
    local ok, compiled = pcall(loadstring, string.dump(function() return 1 end))
    if ok and type(compiled) == "function" then bad[#bad + 1] = "compiled code" end
    if getmetatable("") then bad[#bad + 1] = "metatable of strings" end
    print("bad: " .. table.concat(bad, ", "))` }, mainFile: "main.txt" } });
  for (let i = 0; i < 20; i += 1) registry.world.clock.step(15);
  assert.equal(chip.lastError, "");
  assert.deepEqual(errors, []);
  assert.ok(printed.length > 0);
  for (const text of printed) assert.equal(text.trim(), "bad:");

  // All that is in the environment of the chip, looked at from outside with the functions that it must not have
  for (const realm of [starfall.realm, starfall.client]) {
    const [host] = realm.run(FIND_HOST);
    const [found, count] = realm.run(`
      local host = ...
      local secret = { [_G] = "_G", [host] = "host", [debug] = "debug", [getfenv] = "getfenv", [setfenv] = "setfenv", [RunString or 0] = "RunString", [load or 0] = "load", [loadstring] = "loadstring",
        [CompileString] = "CompileString", [SF] = "SF", [debug.getregistry()] = "registry" }
      for name, fn in pairs(debug) do if name ~= "traceback" and name ~= "getinfo" then secret[fn] = "debug." .. name end end
      for name, fn in pairs(host) do if type(fn) == "function" and debug.getinfo(fn).what == "C" then secret[fn] = "host." .. name end end
      local seen, found, count = {}, {}, 0
      local function walk(value, path)
        if secret[value] then found[#found + 1] = path .. " is " .. secret[value] return end
        if type(value) ~= "table" or seen[value] then return end
        seen[value] = true
        count = count + 1
        for key, item in next, value do walk(key, path .. ".key") walk(item, path .. "." .. tostring(key)) end
      end
      for instance in pairs(SF.allInstances) do walk(instance.env, "env") end
      return table.concat(found, "\\n"), count`, "=test", host);
    const bad = found.split("\n").filter((line) => line && !HARMLESS.has(line.split(" is host.")[1]));
    assert.deepEqual(bad, []);
    assert.ok(count > 20, `${count} tables`);
  }
});
