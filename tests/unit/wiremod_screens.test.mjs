// Screens without EGP, and the EGP HUD, while E2 chips run the original code of Wiremod, js/wiremod/lua_screen.js. It needs `npm run fetch-wire`, without its
// files nothing is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { Renderer } from "../../js/glua/render/renderer.js";
import { WIRELINK_OUTPUT_NAME } from "../../js/wire/wirelib.js";
import { createLuaCircuit, NO_WIREMOD as skip } from "./test_wiremod.mjs";

const out = (entity, name = "Out") => entity.outputs.get(name)?.value;

function createScreenCircuit(t, options) {
  const pictures = [], nothing = () => {};
  const device = {
    draw({ target }) { target.handle = "in use"; },
    show: ({ name, width, height }) => pictures.push([name, width, height]),
    clear: nothing, remove: nothing, writePicture: nothing
  };
  const circuit = createLuaCircuit(t, { createRenderer: () => new Renderer({ device }), ...options }), { world, wiremod } = circuit;
  return {
    ...circuit,
    add: (className, config = {}) => world.spawnEntity(className, { config }),
    /** An expression of Lua about the entity E of the player. */
    ask: (entity, expression) => wiremod.client.run(`local E = Entity(...) return ${expression}`, "=test", entity.entIndex),
    /** @returns {Array} name, width and height of the picture on the card */
    draw(screen) {
      pictures.length = 0;
      screen.luaScreen.draw({});
      return pictures[0];
    }
  };
}

test("a Wire Screen has its settings and values in Lua", { skip }, async (t) => {
  const { add, ask, chip, step, draw, world, problems } = createScreenCircuit(t);
  const screen = await add("gmod_wire_screen", { textA: "Speed", floor: true });
  const own = await chip("@outputs Out\nOut = 12.7");
  world.connect(own.id, "Out", screen.id, "A");
  assert.ok(draw(screen)); // the player does not know anything of it yet
  step(3);
  assert.deepEqual([...ask(screen, "E:GetTextA(), E:GetDisplayA(), E:GetFloor(), E:GetSingleValue()")], ["Speed", "12.7", true, false]);
  assert.ok(screen.luaScreen.isChanged);
  assert.deepEqual(draw(screen), ["picture", 188, 188]);
  assert.ok(!screen.luaScreen.isChanged);
  screen.updateConfig({ singleValue: true, formatTime: true }, world);
  step(3);
  assert.deepEqual([[...screen.inputs.keys()], ...ask(screen, "E:GetSingleValue(), E:GetFormatTime()")], [["A"], true, true]);
  assert.ok(screen.luaScreen.isChanged);
  draw(screen);
  assert.equal(world.wires.size, 1);
  assert.deepEqual(problems, []);
});

test("a Text Screen sends its text and its look", { skip }, async (t) => {
  const { add, ask, chip, step, draw, world, problems } = createScreenCircuit(t);
  const screen = await add("gmod_wire_textscreen", { text: "Hello", chrPerLine: 8, textJust: 2, tfont: "Verdana" });
  const own = await chip("@outputs Text:string Color:vector\nText = \"one<br>two\"\nColor = vec(1, 2, 3)");
  step(4);
  assert.deepEqual([...ask(screen, "E.text, E.chrPerLine, E.textJust, E.tfont, E.fgcolor.r")], ["Hello", 8, 2, "Verdana", 255]);
  world.connect(own.id, "Text", screen.id, "String");
  world.connect(own.id, "Color", screen.id, "BGColor");
  step(20);
  assert.deepEqual([...ask(screen, "E.text, E.bgcolor.r, E.bgcolor.b")], ["one\ntwo", 1, 3]);
  assert.ok(screen.luaScreen.isChanged);
  assert.deepEqual(draw(screen), ["picture", 1024, 1024]);
  assert.ok(!screen.luaScreen.isChanged);
  assert.deepEqual(problems, []);
});

test("a Digital Screen is written by chips and by wires", { skip }, async (t) => {
  const { add, ask, chip, step, draw, world, wiremod, problems } = createScreenCircuit(t);
  const screen = await add("gmod_wire_digitalscreen", { screenWidth: 64, screenHeight: 48 });
  screen.writeCell(7, 999); // nobody runs yet
  const own = await chip(`@inputs S:wirelink
@outputs Old X
    if (~S) { S[1048569] = 2, S[1048573] = 100, S[5] = 255, Old = S[7], X = 3 }`);
  screen.setSpecialOutput(WIRELINK_OUTPUT_NAME, true);
  world.connect(screen.id, WIRELINK_OUTPUT_NAME, own.id, "S");
  world.connect(own.id, "X", screen.id, "PixelX");
  step(30);
  assert.deepEqual([own.lastError, out(own, "Old"), screen.readCell(5)], ["", 999, 255]);
  assert.deepEqual([...ask(screen, "E.Memory1[5], E.Memory1[7], E.ScreenWidth, E.ScreenHeight")], [255, 999, 100, 48]);
  for (let i = 0; screen.luaScreen.isChanged; i += 1) {
    assert.ok(i < 200);
    assert.deepEqual(draw(screen), ["picture", 100, 48]);
  }
  const { config } = screen.getDupeSpawnData();
  assert.deepEqual([config.screenWidth, config.screenHeight], [100, 48]);
  screen.writeCell(6, 77); // as a device of this project does it
  step(20);
  assert.deepEqual([...ask(screen, "E.Memory1[6]")], [77]);
  await world.setWiremod(null);
  assert.deepEqual([screen.luaScreen, screen.screenWidth, screen.readCell(5), screen.visibleMemory.get(5)], [null, 64, 0, undefined].with(1, screen.screenWidth));
  await world.setWiremod(wiremod);
  assert.ok(screen.luaScreen);
  assert.deepEqual(problems, []);
});

test("a Digital Screen gets its size only as often as in the game, or it draws all rows again", { skip }, async (t) => {
  const { add, chip, step, wiremod, problems } = createScreenCircuit(t);
  await chip(""); // Lua starts with the first one
  const screen = await add("gmod_wire_digitalscreen", { screenWidth: 64, screenHeight: 48 });
  wiremod.client.run(`local E = Entity(...)
    SIZES = 0
    local write = E.WriteCell
    function E:WriteCell(address, value)
      if address == 1048573 then SIZES = SIZES + 1 end
      return write(self, address, value)
    end`, "=test", screen.entIndex);
  step(60);
  assert.deepEqual([...wiremod.client.run("return SIZES", "=test")], [2]); // ENT:Setup(), and all that the client asks for
  assert.deepEqual(problems, []);
});

// In the first moment the client asks for all cells. They end with those that clear the screen, in the game too, so what was written before is gone
test("a Console Screen keeps its characters in Lua", { skip }, async (t) => {
  const { add, ask, chip, step, draw, world, wiremod, problems } = createScreenCircuit(t);
  const screen = await add("gmod_wire_consolescreen");
  screen.writeCell(4, 67); // nobody runs yet
  await chip(""); // Lua starts with the first one
  step(20);
  const own = await chip(`@inputs S:wirelink
@outputs Old Columns
    if (~S) { S[0] = 65, S[1] = 999, S:writeString("Hi", 2, 1), Old = S[4], Columns = S[2032] }`);
  screen.setSpecialOutput(WIRELINK_OUTPUT_NAME, true);
  world.connect(screen.id, WIRELINK_OUTPUT_NAME, own.id, "S");
  step(30);
  assert.deepEqual([own.lastError, out(own, "Old"), out(own, "Columns")], ["", 67, 29]);
  assert.deepEqual([0, 1, 64, 66].map((address) => screen.readCell(address)), [65, 999, 72, 105]);
  assert.ok(screen.luaScreen.isChanged);
  for (let i = 0; screen.luaScreen.isChanged; i += 1) {
    assert.ok(i < 20);
    assert.deepEqual(draw(screen), ["picture", 1024, 1024]);
    step(1);
  }
  assert.deepEqual([...ask(screen, "E.Memory1[0], E.Memory1[1], E.Memory1[64]")], [65, 999, 72]);
  screen.writeCell(2041, 1); // as a device of this project does it
  step(20);
  assert.ok(screen.luaScreen.isChanged);
  assert.equal(screen.readCell(0), 0);
  await world.setWiremod(null);
  assert.equal(screen.luaScreen, null);
  await world.setWiremod(wiremod);
  assert.ok(screen.luaScreen);
  assert.deepEqual(problems, []);
});

test("an EGP HUD is for whoever has used it", { skip }, async (t) => {
  const { add, ask, chip, step, chat, world, wiremod, problems } = createScreenCircuit(t);
  const hud = await add("gmod_wire_egp_hud");
  const own = await chip(`@inputs Egp:wirelink
@outputs Connected Users
    if (~Egp) { Egp:egpBox(1, vec2(256, 256), vec2(512, 512)) }
    event egpHudConnect(Screen:wirelink, Player:entity, On:number) { Connected = On, Users = Egp:egpConnectedUsers():count() }`);
  world.connect(hud.id, WIRELINK_OUTPUT_NAME, own.id, "Egp");
  step(5);
  assert.equal(hud.isOn, false);
  const before = hud.luaScreen.hudRevision;
  hud.use(world);
  step(5);
  assert.deepEqual([own.lastError, hud.isOn, out(own, "Connected"), out(own, "Users")], ["", true, 1, 1]);
  assert.ok(chat.some((text) => text.startsWith("[EGP] EGP HUD Connected.")), chat.join("|"));
  assert.notEqual(hud.luaScreen.hudRevision, before);
  hud.luaScreen.drawHud({});
  const shown = hud.luaScreen.hudRevision;
  step(5);
  assert.equal(hud.luaScreen.hudRevision, shown);
  assert.deepEqual([...ask(hud, "E.RenderTable[1].w")], [512]);
  hud.setInput("0 to 512", 1);
  step(5);
  hud.luaScreen.drawHud({});
  assert.deepEqual([...ask(hud, "E.RenderTable[1].w, E.RenderTable[1].h")], [1280, 720]);
  hud.use(world);
  step(5);
  assert.deepEqual([hud.isOn, out(own, "Connected"), out(own, "Users")], [false, 0, 0]);
  await world.setWiremod(null);
  hud.use(world);
  assert.equal(hud.isOn, true);
  await world.setWiremod(wiremod);
  assert.equal(hud.isOn, true);
  world.removeEntity(hud.id);
  step(20);
  assert.deepEqual(problems, []);
});
