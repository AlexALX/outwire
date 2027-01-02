// The game for Lua, js/glua/game/: one side of it around a world.
import test from "node:test";
import assert from "node:assert/strict";
import { createRealm } from "../../js/glua/game/realm.js";
import { NetReader, NetWriter } from "../../js/glua/game/net_message.js";
import { World } from "../../js/world/world.js";
import { loadLua, NO_LUA as skip } from "./test_starfall.mjs";

const TICK_MS = 15;

async function start(t, options = {}) {
  const world = options.world ?? new World();
  const ply = world.localPlayer ?? world.players.createPlayer({ name: "Tester", steamId: "STEAM_0:1:7" });
  world.localPlayer = ply;
  const printed = [], errors = [], sent = [];
  const realm = await createRealm({
    world, loadLua, onPrint: (line) => printed.push(line), onError: (text) => errors.push(text), onMessage: (message) => sent.push(message), ...options
  });
  t.after(() => realm.close());
  const wait = (ms) => {
    for (let time = 0; time < ms; time += TICK_MS) world.clock.step(TICK_MS);
  };
  /** Each line of the code has to be true. */
  const check = (code, prepare = "") => {
    for (const line of code.trim().split("\n")) assert.deepEqual(realm.run(`${prepare}\nreturn ${line}`, "=test").slice(0, 1), [true], line.trim());
  };
  return { world, ply, realm, printed, errors, sent, wait, check };
}

test("messages keep values bit by bit", () => {
  const writer = new NetWriter("test");
  writer.writeUInt(1, 1);
  writer.writeUInt(-3, 7);
  writer.writeUInt(0xdeadbeef, 32);
  writer.writeDouble(Math.PI);
  writer.writeString("text");
  writer.writeFloat(0.5);
  writer.writeUInt64("76561197960265728");
  const reader = new NetReader(writer.bytes, writer.bits);
  assert.equal(reader.readUInt(1), 1);
  assert.equal(reader.readInt(7), -3);
  assert.equal(reader.readUInt(32), 0xdeadbeef);
  assert.equal(reader.readDouble(), Math.PI);
  assert.equal(reader.readString(), "text");
  assert.equal(reader.readFloat(), 0.5);
  assert.equal(String(reader.readUInt64()), "76561197960265728");
  assert.equal(reader.bitsLeft, 0);
});

test("types are those of the game", { skip }, async (t) => {
  const { check } = await start(t);
  check(`
    type(Vector()) == "Vector" and type(Angle()) == "Angle" and type(Matrix()) == "VMatrix" and type(Entity(1)) == "Player"
    TypeID(Vector()) == TYPE_VECTOR and TypeID({}) == TYPE_TABLE and TypeID(nil) == TYPE_NIL and TypeID(Entity(1)) == TYPE_ENTITY
    isvector(Vector()) and not istable(Vector()) and isentity(NULL) and not IsValid(NULL)
    type(setmetatable({}, { MetaName = "Entity" })) == "table"
    rawequal(Entity(1), Entity(1)) and Entity(1) == player.GetAll()[1]
  `);
});

test("vectors, angles and matrices", { skip }, async (t) => {
  const { check } = await start(t);
  check(`
    Vector(1, 2, 3) + Vector(1) * 2 == Vector(3, 2, 3) or Vector(1, 2, 3) + Vector(1, 0, 0) * 2 == Vector(3, 2, 3)
    tostring(Vector(1, 2, 3)) == "1.000000 2.000000 3.000000" and Vector("1 2 3") == Vector(1, 2, 3)
    Vector(3, 4):Length() == 5 and Vector(1):Cross(Vector(0, 1)) == Vector(0, 0, 1)
    near(Angle(0, 90, 0):Forward(), Vector(0, 1, 0)) and near(Angle(90, 0, 0):Forward(), Vector(0, 0, -1))
    near(LocalToWorld(Vector(1, 0, 0), Angle(), Vector(5, 0, 0), Angle(0, 90, 0)), Vector(5, 1, 0))
    near(WorldToLocal(Vector(5, 1, 0), Angle(), Vector(5, 0, 0), Angle(0, 90, 0)), Vector(1, 0, 0))
    near(matrix() * Vector(0, 0, 0), Vector(1, 2, 3)) and near(matrix():GetInverse() * (matrix() * Vector(4, 5, 6)), Vector(4, 5, 6))
    near(matrix():GetInverseTR() * (matrix() * Vector(4, 5, 6)), Vector(4, 5, 6))
    matrix():GetAngles().y > 19.99 and matrix():GetAngles().y < 20.01
  `, `
    local function near(a, b) return a:Distance(b) < 1e-4 end
    local function matrix() local m = Matrix() m:SetAngles(Angle(10, 20, 30)) m:SetTranslation(Vector(1, 2, 3)) return m end
  `);
});

test("additions to the standard library", { skip }, async (t) => {
  const { check } = await start(t);
  check(`
    string.Explode(",", "a,b,c")[3] == "c" and ("a.b"):Split(".")[2] == "b" and ("  x "):Trim() == "x"
    ("abc")[2] == "b" and string.StartsWith("abc", "ab") and string.EndsWith("abc", "bc")
    string.GetExtensionFromFilename("a/b.txt") == "txt" and string.GetFileFromFilename("a/b.txt") == "b.txt"
    math.Round(2.345, 2) == 2.35 and math.Clamp(5, 1, 3) == 3 and math.Remap(5, 0, 10, 0, 100) == 50 and math.Truncate(-1.5) == -1
    table.Count({ a = 1, 2 }) == 2 and table.HasValue({ 1, 2 }, 2) and table.Copy({ { 5 } })[1][1] == 5
    utf8.len("яй") == 2 and utf8.char(1103) == "я" and tobool("false") == false
    util.JSONToTable(util.TableToJSON({ a = { 1, 2, 3 }, b = "x" })).a[3] == 3
    util.Base64Decode(util.Base64Encode("some text")) == "some text" and util.CRC("123456789") == "3421780262"
    util.Decompress(util.Compress(("text"):rep(100))) == ("text"):rep(100)
  `);
});

test("hooks: the first result and an error stop them, as in the game", { skip }, async (t) => {
  const { realm, errors, printed } = await start(t);
  realm.run(`
    hook.Add("Test", "x", function(a) print("got " .. a) end)
    hook.Add("Bad", "x", function() error("broken") end)
  `);
  realm.runHook("Test", 5);
  realm.runHook("Bad");
  assert.deepEqual(printed, ["got 5"]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /broken/);
  realm.run(`hook.Add("Test", "x", function() return 1, 2 end)`);
  assert.deepEqual(realm.runHook("Test").slice(0, 2), [1, 2]);
});

test("timers and time are those of the world", { skip }, async (t) => {
  const { world, realm, printed, wait, check } = await start(t);
  realm.run(`
    timer.Create("t", 0.03, 2, function() print("run") end)
    timer.Simple(0, function() print("simple") end)
    timer.Create("gone", 0.03, 1, function() print("never") end) timer.Remove("gone")
  `);
  wait(300);
  assert.deepEqual(printed.sort(), ["run", "run", "simple"]);
  check(`math.abs(CurTime() - ${world.clock.nowSec()}) < 1e-6 and not timer.Exists("t")`);
});

test("entities of the world", { skip }, async (t) => {
  const { world, ply, realm, check } = await start(t);
  const ent = world.entities.createEntity({ className: "prop_physics", ownerId: ply.steamId, pos: [100, 0, 0] });
  realm.lua.globals.set("ent", realm.getEntity(ent));
  check(`
    ent:GetClass() == "prop_physics" and ent:GetPos() == Vector(100, 0, 0) and ent:EntIndex() == ${ent.entIndex}
    ent:CPPIGetOwner() == Entity(1) and Entity(1):Nick() == "Tester" and Entity(1):SteamID() == "STEAM_0:1:7"
    ents.FindByClass("prop_*")[1] == ent and #ents.FindInSphere(Vector(100, 0, 0), 1) == 1
    util.TraceLine({ start = Vector(100, 0, 100), endpos = Vector(100, 0, -100) }).Entity == ent
    not util.TraceLine({ start = Vector(100, 0, 100), endpos = Vector(100, 0, -100), filter = ent }).Hit
  `);
  realm.run(`ent:SetPos(Vector(1, 2, 3)) ent.field = 7 ent:SetNWString("name", "x") ent:GetPhysicsObject():SetMass(50)`);
  assert.deepEqual([ent.pos, ent.mass], [[1, 2, 3], 50]);
  check(`ent.field == 7 and ent:GetNWString("name") == "x" and ent:GetNWVarTable().name == "x"`);
  realm.run(`hook.Add("EntityRemoved", "x", function(e) removed = e:EntIndex() end)`);
  world.entities.remove(ent);
  check(`removed == ${ent.entIndex} and not ent:IsValid() and ent == NULL`);
  assert.throws(() => realm.run("ent:GetPos()"), /NULL/);
});

test("classes of entities from Lua", { skip }, async (t) => {
  const scripts = new Map([
    ["entities/test_thing/init.lua", `include("shared.lua") function ENT:Initialize() self.runs = 0 end
      function ENT:Think() self.runs = self.runs + 1 self:NextThink(CurTime() + 0.1) return true end
      function ENT:OnRemove() print("bye " .. self.runs) end`],
    ["entities/test_thing/shared.lua", `ENT.PrintName = "Thing"`]
  ]);
  const { world, realm, printed, errors, wait, check } = await start(t, { scripts });
  realm.loadClass("test_thing");
  const ent = world.entities.createEntity({ className: "test_thing" });
  realm.lua.globals.set("ent", realm.startEntity(ent, "test_thing"));
  check(`ent.PrintName == "Thing" and ent.runs == 0`);
  wait(300);
  world.entities.remove(ent);
  assert.deepEqual(errors, []);
  assert.match(printed[0], /^bye [34]$/);
});

test("players: keys and chat", { skip }, async (t) => {
  const { world, ply, realm, printed, check } = await start(t);
  realm.run(`
    hook.Add("PlayerButtonDown", "x", function(ply, key) print("button", key == 33) end)
    hook.Add("KeyPress", "x", function(ply, key) print("bind", key == IN_FORWARD) end)
    hook.Add("PlayerSay", "x", function(ply, text) if text == "!hide" then return "" end print(ply:Nick() .. ": " .. text) end)
  `);
  world.players.pressKey(ply, "w");
  check(`Entity(1):KeyDown(IN_FORWARD) and not Entity(1):KeyDown(IN_BACK)`);
  world.chat.say(ply, "hello");
  world.chat.say(ply, "!hide");
  assert.deepEqual(printed, ["bind\ttrue", "button\ttrue", "Tester: hello"]);
});

test("both sides talk through messages", { skip }, async (t) => {
  const server = await start(t);
  const client = await start(t, { world: server.world, isServer: false });
  client.check(`CLIENT and not SERVER and LocalPlayer() == Entity(1)`);
  client.realm.run(`net.Receive("hello", function(bits)
    print(net.ReadString(), net.ReadInt(8), net.ReadVector() == Vector(1, 2, 3), net.ReadEntity() == LocalPlayer(), net.ReadTable().a[1], bits > 0)
  end)`);
  server.realm.run(`util.AddNetworkString("hello")
    net.Start("hello") net.WriteString("text") net.WriteInt(-5, 8) net.WriteVector(Vector(1, 2, 3)) net.WriteEntity(Entity(1))
    net.WriteTable({ a = { "deep" } }) net.Send(Entity(1))`);
  assert.equal(server.sent.length, 1);
  assert.deepEqual(server.sent[0].players, [server.ply]);
  client.realm.receive(server.sent[0]);
  assert.deepEqual([client.printed, client.errors], [["text\t-5\ttrue\ttrue\tdeep\ttrue"], []]);
});

test("convars, commands and files", { skip }, async (t) => {
  const { world, realm, printed, check } = await start(t);
  realm.run(`
    CreateConVar("test_value", "5", 0, "Help") cvars.AddChangeCallback("test_value", function(_, old, new) print(old .. " -> " .. new) end)
    concommand.Add("test_command", function(ply, cmd, args) print(cmd, args[1]) end)
    file.CreateDir("dir") file.Write("dir/a.txt", "one") file.Append("dir/a.txt", "two")
  `);
  world.convars.set("test_value", 6);
  assert.match(world.convars.executeCommand("test_command x"), /test_command\tx/);
  assert.deepEqual(printed, ["5 -> 6"]);
  check(`
    GetConVar("test_value"):GetInt() == 6 and GetConVar("no_such_value") == nil
    file.Read("dir/a.txt") == "onetwo" and file.Exists("dir/a.txt", "DATA") and not file.Exists("dir/b.txt", "DATA")
    file.Find("dir/*.txt", "DATA")[1] == "a.txt"
  `);
});

test("HTTP", { skip }, async (t) => {
  const http = async (url) => {
    if (url.endsWith("bad")) throw new Error("no way");
    return new TextEncoder().encode(`body of ${url}`);
  };
  const { realm, printed } = await start(t, { http });
  realm.run(`http.Fetch("https://example.com/a", function(body, size, headers, code) print(body, size, code) end)
    http.Fetch("https://example.com/bad", nil, function(err) print("failed", err) end)`);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(printed.length, 2);
  assert.ok(printed.includes("body of https://example.com/a\t29\t200"), printed.join("\n"));
  assert.ok(printed.some((line) => line.startsWith("failed")));
});

test("nothing is left after a side is closed", { skip }, async (t) => {
  const { world, realm, errors } = await start(t);
  realm.run(`timer.Create("t", 0.01, 0, function() end) concommand.Add("test_command", function() end)`);
  realm.close();
  realm.close();
  world.clock.step(TICK_MS);
  world.entities.createEntity({});
  assert.equal(world.clock.timers.size, 0);
  assert.throws(() => world.convars.executeCommand("test_command"), /Unknown command/);
  assert.deepEqual(errors, []);
});
