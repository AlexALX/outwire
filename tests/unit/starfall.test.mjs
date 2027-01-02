// The original code of StarfallEx in js/glua/game/. It needs `npm run fetch-sf`, without its files nothing is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { KEY_CODES } from "../../js/glua/game/constants.js";
import { createRealm } from "../../js/glua/game/realm.js";
import { startStarfall } from "../../js/starfallex/starfall.js";
import { World } from "../../js/world/world.js";
import { loadLua, loadScripts, NO_STARFALL as skip } from "./test_starfall.mjs";

const TICK_MS = 15;

// What the client side will do with these messages
const READ_MESSAGES = `
  net.Receive("starfall_print", function()
    net.ReadBool()
    local parts = {}
    for i = 1, net.ReadUInt(32) do
      local part = net.ReadType()
      if not IsColor(part) then parts[#parts + 1] = tostring(part) end
    end
    print((table.concat(parts):Trim()))
  end)
  net.Receive("starfall_error", function(bits) print("error") end)`;

async function start(t) {
  const scripts = await loadScripts();
  const world = new World();
  const ply = world.players.createPlayer({ name: "Tester" });
  world.localPlayer = ply;
  const printed = [], errors = [], onError = (text) => errors.push(text);
  const client = await createRealm({ world, loadLua, isServer: false, onError, onPrint: (line) => printed.push(line) });
  client.run(READ_MESSAGES);
  const isForUs = ({ name }) => name === "starfall_print" || name === "starfall_error";
  const realm = await createRealm({ world, loadLua, scripts, onError, onMessage: (message) => isForUs(message) && client.receive(message) });
  t.after(() => [realm, client].forEach((side) => side.close()));
  startStarfall(realm);
  const compile = realm.run(`return function(chip, ply, code, library)
    chip:Compile({ owner = ply, files = { ["main.txt"] = code, ["lib.txt"] = library }, mainfile = "main.txt" })
    return chip.error and chip.error.message or ""
  end`)[0];
  /** @returns {{ ent: object, error: string }} */
  const addChip = (code, library) => {
    const ent = world.entities.createEntity({ className: "starfall_processor", ownerId: ply.steamId });
    return { ent, error: compile.call(realm.startEntity(ent, "starfall_processor"), realm.getEntity(ply), `--@server\n${code}`, library)[0] };
  };
  const wait = (ms) => {
    for (let time = 0; time < ms; time += TICK_MS) world.clock.step(TICK_MS);
  };
  return { world, ply, realm, printed, errors, addChip, wait };
}

test("a chip runs with its libraries", { skip }, async (t) => {
  const { addChip, printed, errors, wait } = await start(t);
  const { error } = addChip(`--@name Test
    --@include lib.txt
    print("start", chip():getChipName(), owner():getName(), require("lib.txt"))
    print(Vector(3, 4, 0):getLength(), Angle(0, 90, 0):getForward():getDistance(Vector(0, 1, 0)) < 1e-6, math.round(1.6))
    print(json.decode(json.encode({ a = { 1, 2 } })).a[2], ("x"):rep(3), pcall(error) == false)
    local co = coroutine.wrap(function() for i = 1, 3 do coroutine.yield(i) end end)
    print(co() + co(), chip():getOwner() == owner(), #find.allPlayers())
    timer.simple(0.1, function() print("timer") end)
    local n = 0
    hook.add("think", "x", function() n = n + 1 if n == 10 then print("think") end end)`, `return 42`);
  assert.equal(error, "");
  wait(300);
  assert.deepEqual(errors, []);
  assert.deepEqual(printed.map((line) => line.replaceAll("\t", " ")).sort(), ["5 true 2", "2 xxx true", "3 true 1", "start Test Tester 42", "think", "timer"].sort());
});

test("errors stop only the chip that has them", { skip }, async (t) => {
  const { addChip, printed, errors, wait } = await start(t);
  assert.match(addChip("local a = ").error, /main\.txt:2/);
  assert.match(addChip("\nlocal a = nil + 1").error, /main\.txt:3: attempt to perform arithmetic/);
  assert.match(addChip("while true do end").error, /CPU/i);
  assert.match(addChip("while true do pcall(function() while true do end end) end").error, /CPU/i);
  const late = addChip(`timer.simple(0.05, function() error("late") end) hook.add("think", "x", function() print("bad") end)`);
  const good = addChip(`timer.simple(0.2, function() print("good") end)`);
  assert.deepEqual([late.error, good.error], ["", ""]);
  printed.length = 0;
  wait(300);
  assert.equal(printed.at(-1), "good");
  assert.ok(printed.includes("error"));
  assert.ok(printed.filter((line) => line === "bad").length <= 5);
  assert.deepEqual(errors, []);
});

test("scripts can not leave their sandbox", { skip }, async (t) => {
  const { addChip, printed } = await start(t);
  const { error } = addChip(`print(RunString, CompileString, concommand, net.Receive, debug.getupvalue, debug.getregistry, getfenv, SF)
    print(_G.print == print, Entity, _G._G == nil or _G._G == _G)`);
  assert.equal(error, "");
  assert.equal(printed[0].replaceAll("\t", " "), Array(8).fill("nil").join(" "));
  assert.equal(printed[1].replaceAll("\t", " "), "true nil true");
});

test("a chip that is removed stops, and a new code replaces the old one", { skip }, async (t) => {
  const { world, addChip, printed, errors, wait } = await start(t);
  const { ent } = addChip(`hook.add("think", "x", function() print("run") end) hook.add("Removed", "x", function() print("removed") end)`);
  wait(30);
  world.entities.remove(ent);
  const count = printed.length;
  wait(100);
  assert.ok(count >= 2);
  assert.equal(printed.length, count);
  assert.deepEqual(errors, []);
});

test("chips change their entities, hear players and read the world", { skip }, async (t) => {
  const { world, ply, addChip, printed } = await start(t);
  const { ent, error } = addChip(`
    chip():setPos(Vector(10, 20, 30)) chip():setColor(Color(255, 0, 0))
    print(trace.line(Vector(10, 20, 100), Vector(10, 20, -100)).Entity == chip())
    hook.add("PlayerSay", "x", function(ply, text) print(ply == owner(), text) if text == "!hide" then return "" end end)
    hook.add("KeyPress", "x", function(ply, key) print(key == IN_KEY.FORWARD) end)`);
  assert.equal(error, "");
  assert.deepEqual(ent.pos, [10, 20, 30]);
  world.chat.say(ply, "hello");
  world.players.pressKey(ply, "w");
  assert.deepEqual(printed.map((line) => line.replaceAll("\t", " ")), ["true", "true hello", "true"]);
});

test("numbers of keys are those of Starfall", { skip }, async () => {
  const [text] = (await loadScripts()).get("starfall/libs_sh/enum.lua").split(/^env\.MOUSE|MOUSE\s*=\s*\{/m);
  const codes = new Map([...text.matchAll(/^\s*\["?(\w+)"?\]\s*=\s*(\d+)/gm), ...text.matchAll(/^\s*(\w+)\s*=\s*(\d+),/gm)].map(([, name, code]) => [name, Number(code)]));
  const both = [...KEY_CODES].filter(([name]) => codes.has(name.toUpperCase()));
  assert.ok(both.length > 90, `${both.length} keys`);
  for (const [name, code] of both) assert.equal(code, codes.get(name.toUpperCase()), name);
});
