// Starfall on the side of the player: messages with the server, chat, keys, files, and what screens and HUDs draw.
// It needs `npm run fetch-sf`, without the files of StarfallEx nothing is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { DataFiles } from "../../js/glua/game/data_files.js";
import { Renderer, VERTEX_SIZE } from "../../js/glua/render/renderer.js";
import { Starfall } from "../../js/starfallex/starfall.js";
import { loadStarfallFiles } from "../../js/ui/lua/starfall_files.js";
import { encodeByteText } from "../../js/libs/lua/byte_text.js";
import { UserFiles } from "../../js/platform/user_files.js";
import { loadLua, loadScripts, NO_STARFALL as skip } from "./test_starfall.mjs";

async function start(t, options = {}) {
  const registry = createCoreRegistry();
  const errors = [], printed = [], notes = [], drawn = [], removed = [];
  const nothing = () => {};
  const device = {
    draw({ target }, vertices) {
      target.handle = "in use";
      drawn.push({ target, count: vertices.length / VERTEX_SIZE, color: [...vertices.slice(6, 10)].map((part) => Math.round(part * 255)) });
    },
    clear: nothing, show: nothing, remove: (texture) => removed.push(texture), writePicture: nothing
  };
  const starfall = new Starfall({
    world: registry.world, loadLua, loadScripts, onError: (text) => errors.push(text), createRenderer: () => new Renderer({ device }), ...options
  });
  t.after(() => starfall.close());
  registry.world.chat.subscribeOutput(({ destination, text }) => (destination === "chat" ? printed : notes).push(text.replaceAll("\t", " ")));
  const world = new CircuitWorld(ENTITY_CLASSES, { e2: { registry }, starfall });
  const add = (code) => world.spawnEntity("starfall_processor", { config: { files: { "main.txt": code }, mainFile: "main.txt" } });
  const tick = (count = 1) => {
    for (let i = 0; i < count; i += 1) registry.world.clock.step(15);
  };
  const frame = (screen) => {
    drawn.length = 0;
    starfall.startFrame(0.015);
    starfall.drawScreen(screen, null);
    starfall.startFrame(0);
    return [...drawn];
  };
  return { world, game: registry.world, ply: registry.world.localPlayer, starfall, errors, printed, notes, removed, add, tick, frame };
}

test("both sides of a chip talk to each other", { skip }, async (t) => {
  const { add, tick, printed, errors } = await start(t);
  const chip = await add(`--@shared
    if SERVER then
      hook.add("ClientInitialized", "", function(ply) net.start("hi") net.writeString("there") net.writeTable({ 1, "b" }) net.send(ply) end)
      net.receive("back", function(_, ply) print("server: " .. net.readString(), ply == owner()) end)
    else
      net.receive("hi", function() print("client: " .. net.readString(), net.readTable()[2], player() == owner()) net.start("back") net.writeString("thanks") net.send() end)
    end`);
  tick(10);
  assert.deepEqual([chip.lastError, printed, errors], ["", ["client: there b true", "server: thanks true"], []]);
});

test("the client reads and hides messages of the chat", { skip }, async (t) => {
  const { add, tick, printed, game, ply } = await start(t);
  await add(`--@client
    hook.add("PlayerChat", "", function(ply, text) print("heard " .. text) if text == "!secret" then return true end end)`);
  tick(5);
  assert.deepEqual([game.chat.say(ply, "hello"), game.chat.say(ply, "!secret")], ["hello", ""]);
  tick();
  assert.deepEqual(printed, ["heard hello", "heard !secret"]);
});

test("an error on the client is that of the chip, and a note for the player", { skip }, async (t) => {
  const { add, tick, notes } = await start(t);
  const chip = await add(`--@client\ntimer.simple(0.03, function() error("broken") end)`);
  tick(10);
  assert.match(chip.lastError, /main\.txt:2: broken/);
  assert.match(notes.join(), /broken/);
});

test("a screen shows what the client draws, and knows where the player points and clicks", { skip }, async (t) => {
  const { world, game, ply, add, tick, frame, starfall, printed, errors, removed } = await start(t);
  const chip = await add(`--@shared
    if SERVER then hook.add("starfallUsed", "", function(_, ent) print("used " .. ent:getClass()) end) return end
    render.createRenderTarget("rt")
    hook.add("renderoffscreen", "", function()
      render.selectRenderTarget("rt") render.setViewPort(3, 4, 1, 1) render.clear(Color(1, 2, 3)) render.selectRenderTarget()
    end)
    hook.add("render", "", function()
      local x, y = render.cursorPos()
      if x then print(math.round(x), math.round(y), render.getResolution()) end
      render.setRGBA(255, 0, 0, 255) render.drawRect(0, 0, 10, 10)
    end)
    hook.add("inputPressed", "", function(key) print("key", key == KEY.E) end)`);
  const screen = await world.spawnEntity("starfall_screen");
  screen.linkTo(chip);
  tick(3);
  const drawn = frame(screen);
  assert.ok(drawn.some(({ color, target }) => color.join() === "1,2,3,255" && target.width === 1024));
  const red = drawn.find(({ color }) => color.join() === "255,0,0,255");
  assert.equal(red.count, 6);
  starfall.pointAt(screen, 100, 200);
  frame(screen);
  starfall.pointAt(null);
  frame(screen);
  game.players.pressKey(ply, "e");
  game.players.useEntity(ply, screen);
  game.players.releaseKey(ply, "e");
  tick(3);
  assert.deepEqual([errors, printed], [[], ["100 200 512 512", "key true", "used starfall_screen"]]);
  world.removeEntity(screen.id);
  assert.ok(removed.includes(red.target)); // its picture needs no memory any more
});

test("whoever uses a HUD gets what its chip draws", { skip }, async (t) => {
  const { world, game, ply, add, tick, printed, errors } = await start(t);
  const chip = await add(`--@client\nhook.add("drawhud", "", function() print("hud", render.getResolution()) hook.remove("drawhud", "") end)`);
  const hud = await world.spawnEntity("starfall_hud");
  hud.linkTo(chip);
  tick(3);
  assert.deepEqual([hud.updateHud(), hud.hasPicture, hud.hasBarePicture], [false, false, false]);
  const { events, children } = hud.renderCardPreview();
  assert.match(children.map(({ text }) => text).join(), /^Linked to .*,Click to put it on your HUD$/);
  events.pointerdown({ button: 0, pointerType: "mouse", stopPropagation() {} }, { entity: hud, world });
  tick(3);
  assert.deepEqual([hud.updateHud(), hud.hasPicture, hud.hasBarePicture], [true, true, true]);

  hud.starfall.drawHud(null);
  tick();
  assert.ok(printed.includes("hud 1280 720"), printed.join());
  game.players.useEntity(ply, hud);
  tick(3);
  assert.deepEqual([hud.updateHud(), hud.hasPicture, errors], [true, false, []]);
});

test("files: text, numbers and bytes", { skip }, async (t) => {
  const changes = [];
  const files = new DataFiles([["sf_filedata/there.dat", { data: Uint8Array.of(1, 200, 0, 255), time: 5 }]],
    (path, data) => path.startsWith("sf_filedata/") && changes.push([path, data]));
  const { add, tick, printed } = await start(t, { loadFiles: async () => files });
  const chip = await add(`--@client
    local f = file.open("there.dat", "rb") print(f:readByte(), f:readByte(), f:size(), f:tell()) f:seek(0) print(f:readULong()) f:close()
    file.append("there.dat", "\\128")
    print(#file.read("there.dat"), string.byte(file.read("there.dat"), 2), string.byte(file.read("there.dat"), 5))
    file.createDir("dir") file.write("dir/new.txt", "text")
    print(file.exists("dir/new.txt"), file.isDir("dir"), file.find("dir/*")[1], file.exists("nothing.txt"))
    file.delete("dir/new.txt") print(file.exists("dir/new.txt"))`);
  tick(5);
  assert.equal(chip.lastError, "");
  assert.deepEqual(printed, ["1 200 4 2", `${(1 + 200 * 256 + 255 * 2 ** 24)}`, "5 200 128", "true true new.txt false", "false"]);
  assert.deepEqual([...new Set(changes.map(([path, data]) => `${path} ${data === null ? "removed" : "written"}`))],
    ["sf_filedata/there.dat written", "sf_filedata/dir/new.txt written", "sf_filedata/dir/new.txt removed"]);
});

test("files of Starfall are among those of the user", async () => {
  const kept = new Map(), toFile = ({ data: _, ...file }) => file;
  const userFiles = new UserFiles({
    getAll: async () => [...kept.values()].map(toFile), getData: async (key) => kept.get(key)?.data ?? null,
    put: async (files) => files.forEach((file) => kept.set(file.key, file)), remove: async (keys) => keys.forEach((key) => kept.delete(key)),
    rename: async () => {}, watch: () => {}
  });
  const addFile = (path, ...bytes) => userFiles.add([{ path, size: bytes.length, read: async () => Uint8Array.from(bytes) }]);
  const settle = () => new Promise((resolve) => { setTimeout(resolve, 5); });
  await addFile("sf_filedata/Mine.dat", 1, 255);
  await addFile("e2files/other.txt", 1);
  const files = await loadStarfallFiles(userFiles);
  assert.deepEqual(files.listAll(), ["sf_filedata/mine.dat"]);
  // What Lua writes, with bytes that are no text. Another folder is only in memory
  files.write("sf_filedata/new.dat", "a\u0416");
  files.write("sf_perms_cl.txt", "{}");
  assert.deepEqual(await userFiles.readBytes("sf_filedata/new.dat"), encodeByteText("a\u0416"));
  files.write("sf_filedata/mine.dat", "b", true);
  await userFiles.save();
  await settle();
  assert.deepEqual([...kept.keys()].sort(), ["e2files/other.txt", "sf_filedata/mine.dat", "sf_filedata/new.dat"]);
  assert.deepEqual(await userFiles.readBytes("sf_filedata/mine.dat"), Uint8Array.of(1, 255, 98));
  files.remove("sf_filedata/new.dat");
  await addFile("sf_filedata/later.dat", 7); // while the other one is being removed
  await settle();
  assert.deepEqual(files.listAll().sort(), ["sf_filedata/later.dat", "sf_filedata/mine.dat", "sf_perms_cl.txt"]);
  assert.equal(kept.has("sf_filedata/new.dat"), false);
  await userFiles.remove(["sf_filedata/later.dat"]);
  await settle();
  assert.equal(files.get("sf_filedata/later.dat"), null);
});

test("values of entities and global ones get from the server to the client", { skip }, async (t) => {
  const { add, tick, starfall, errors } = await start(t);
  const chip = await add("--@server");
  starfall.realm.run(`local ent = Entity(${chip.entIndex}) ent:SetNWString("a", "b") ent:SetNW2Int("n", 3) SetGlobalBool("g", true)`, "=test");
  tick(5);
  const read = () => starfall.client.run(`local ent = Entity(${chip.entIndex}) return ent:GetNWString("a"), ent:GetNW2Int("n"), GetGlobalBool("g")`, "=test");
  assert.deepEqual([read(), errors], [["b", 3, true], []]);
});
