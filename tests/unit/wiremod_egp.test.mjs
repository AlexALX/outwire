// EGP screens while E2 chips run the original code of Wiremod, js/wiremod/lua_screen.js. It needs `npm run fetch-wire`, without its files nothing is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { Renderer } from "../../js/glua/render/renderer.js";
import { WIRELINK_OUTPUT_NAME } from "../../js/wire/wirelib.js";
import { createLuaCircuit, NO_WIREMOD as skip } from "./test_wiremod.mjs";

const out = (entity, name = "Out") => entity.outputs.get(name)?.value;

/** Colors of what is drawn go to `drawn`, for each target. */
function createScreenCircuit(t, options) {
  const drawn = [], nothing = () => {};
  const device = {
    draw({ target }, vertices) {
      target.handle = "in use";
      drawn.push({ target: target.name, color: [...vertices.slice(6, 10)].map((part) => Math.round(part * 255)).join() });
    },
    clear: nothing, show: nothing, remove: nothing, writePicture: nothing
  };
  const circuit = createLuaCircuit(t, { createRenderer: () => new Renderer({ device }), ...options }), { world, wiremod } = circuit;
  return {
    ...circuit,
    addScreen: (config = {}) => world.spawnEntity("gmod_wire_egp", { config }),
    link: (screen, chip, input = "Egp") => world.connect(screen.id, WIRELINK_OUTPUT_NAME, chip.id, input),
    /** What the player has of a screen. */
    readScreen: (screen) => wiremod.client.run("local list = {} for i, object in ipairs(Entity(...).RenderTable) do list[i] = object.index .. object.Name end return table.concat(list, ' ')",
      "=test", screen.entIndex)[0],
    draw(screen) {
      drawn.length = 0;
      screen.luaScreen.draw(null);
      return [...drawn];
    }
  };
}

test("a chip draws on a screen, and the player gets it a tick later", { skip }, async (t) => {
  const { addScreen, chip, link, step, draw, readScreen, problems } = createScreenCircuit(t);
  const screen = await addScreen();
  assert.equal(screen.luaScreen, null); // there is no chip yet
  const own = await chip(`@inputs Egp:wirelink
@outputs Count Width Queue
    if (~Egp) {
      Egp:egpClear()
      Egp:egpBox(1, vec2(100, 100), vec2(50, 50))
      Egp:egpColor(1, vec4(1, 2, 3, 255))
      Egp:egpText(2, "Hello", vec2(10, 10))
      Egp:egpTextLayout(3, "Several words in a small box", vec2(100, 100), vec2(50, 200))
      Egp:egpRunOnQueue(1)
      Count = Egp:egpNumObjects()
      Width = egpScrW(owner())
    }
    if (egpQueueClk(Egp)) { Queue++ }`);
  link(screen, own);
  assert.equal(readScreen(screen), "");
  step(5);
  assert.deepEqual([own.lastError, out(own, "Count"), out(own, "Width")], ["", 3, 1280]);
  assert.ok(out(own, "Queue") > 0);
  assert.equal(readScreen(screen), "1Box 2Text 3TextLayout");
  assert.ok(screen.luaScreen.isChanged);
  const pictures = draw(screen);
  assert.ok(pictures.some(({ target, color }) => target.toLowerCase().startsWith("wiregpu_rt") && color === "1,2,3,255"));
  assert.equal(pictures.at(-1).target, "picture");
  assert.ok(!screen.luaScreen.isChanged);
  assert.deepEqual(problems, []);
});

test("a click has its place and its player", { skip }, async (t) => {
  const { world, addScreen, chip, link, step, draw } = createScreenCircuit(t);
  const screen = await addScreen();
  const own = await chip(`@inputs Egp:wirelink User:entity
@outputs Cursor:vector2 Clicks Mine
    if (~Egp) { Egp:egpCircle(1, vec2(), vec2(5, 5)), Egp:egpParentToCursor(1) }
    if (~User & User) { Clicks++, Cursor = round(Egp:egpCursor(User) * 10) / 10, Mine = User == owner() }`);
  link(screen, own);
  world.connect(screen.id, "User", own.id, "User");
  const click = (cursor) => {
    screen._cursor = cursor;
    screen.use(world);
    step(20);
    const { x, y } = out(own, "Cursor");
    return [x, y];
  };
  assert.deepEqual(click([100.5, 400]), [100.5, 400]);
  assert.ok(screen.isClickable(world));
  assert.equal(out(screen, "User"), null);
  assert.deepEqual(click(null), [-1, -1]);
  assert.deepEqual([out(own, "Clicks"), out(own, "Mine"), own.lastError], [2, 1, ""]);
  // What follows the cursor changes all the time
  draw(screen);
  assert.ok(screen.luaScreen.isChanged);
});

test("a screen that nobody sees can be a material", { skip }, async (t) => {
  const { addScreen, chip, link, step, draw, problems } = createScreenCircuit(t);
  const hidden = await addScreen(), shown = await addScreen({ translucent: true });
  const own = await chip(`@inputs Hidden:wirelink Shown:wirelink
    if (Hidden & Shown) {
      Hidden:egpBox(1, vec2(100, 100), vec2(50, 50)), Hidden:egpColor(1, vec4(9, 8, 7, 255))
      Shown:egpBox(1, vec2(256, 256), vec2(512, 512)), Shown:egpMaterialFromScreen(1, Hidden:entity())
    }`);
  link(hidden, own, "Hidden");
  link(shown, own, "Shown");
  step(5);
  assert.equal(own.lastError, "");
  assert.ok(draw(shown).some(({ color }) => color === "9,8,7,255"));
  assert.ok(!hidden.luaScreen.isChanged);
  assert.deepEqual(problems, []);
});

test("screens come, go and change with both modes", { skip }, async (t) => {
  const { world, wiremod, addScreen, chip, link, step, readScreen, problems, chat } = createScreenCircuit(t, { isLua: false });
  const code = `@inputs Egp:wirelink
    interval(100)
    Egp:egpBox(1, vec2(100, 100), vec2(50, 50))`;
  const first = await addScreen(), own = await chip(code);
  link(first, own);
  step(20);
  assert.deepEqual([first.luaScreen, first.RenderTable.length], [null, 1]);
  await world.setWiremod(wiremod);
  assert.equal(first.RenderTable.length, 0);
  step(20);
  assert.equal(readScreen(first), "1Box");
  const second = await addScreen({ translucent: true }), other = await chip(code);
  link(second, other);
  step(20);
  assert.equal(readScreen(second), "1Box");
  const isTranslucent = () => wiremod.client.run("return Entity(...).GPU.translucent", "=test", second.entIndex)[0];
  assert.equal(isTranslucent(), true);
  second.updateConfig({ translucent: false });
  assert.equal(isTranslucent(), false);
  world.removeEntity(first.id);
  step(20);
  await world.setWiremod(null);
  assert.equal(second.luaScreen, null);
  step(20);
  assert.deepEqual([second.RenderTable.length, problems, chat], [1, [], []]);
});
