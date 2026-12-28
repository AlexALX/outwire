import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { WireEgpEntity } from "../../js/entities/gmod_wire_egp.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { buildRenderView, createHomeScreen, hasObject } from "../../js/wire/egp/egplib.js";

async function runOnScreen(body, { persist = "" } = {}) {
  const registry = createCoreRegistry();
  const screen = new WireEgpEntity({ id: "egp" });
  const chip = await createChip(`@inputs W:wirelink
@persist [O P]:egpobject ${persist}
${body}`, registry);
  chip.ports.setInput("W", screen);
  return { registry, screen, chip };
}

function objects(screen) {
  return screen.RenderTable.map((o) => `${o.index}:${o.Name}`);
}

test("EGP screen is registered as a node entity", () => {
  assert.equal(ENTITY_CLASSES.get("gmod_wire_egp"), WireEgpEntity);
});

test("egpBox creates objects and updates the screen after the execution", async () => {
  const { screen, chip } = await runOnScreen(`
if (->W) {
  O = W:egpBox(1, vec2(256, 256), vec2(100, 50))
  W:egpColor(1, vec(255, 0, 0))
  W:egpText(2, "Hello", vec2(10, 20))
  W:egpAlign(2, 1, 1)
  Pos = W:egpPos(1)
  Size = O:getSize()
  Type = W:egpObjectType(2)
  Num = W:egpNumObjects()
  Valid = O ? 1 : 0
}`);
  assert.equal(screen.showHomeScreen, false);
  assert.deepEqual(objects(screen), ["1:Box", "2:Text"]);
  const [, , box] = hasObject(screen, 1);
  assert.deepEqual([box.r, box.g, box.b, box.a], [255, 0, 0, 255]);
  assert.deepEqual([chip.vars.Pos.x, chip.vars.Pos.y], [256, 256]);
  assert.deepEqual([chip.vars.Size.x, chip.vars.Size.y], [100, 50]);
  assert.equal(chip.vars.Type, "Text");
  assert.equal(chip.vars.Num, 2);
  assert.equal(chip.vars.Valid, 1);
  const [, , text] = hasObject(screen, 2);
  assert.deepEqual([text.halign, text.valign, text.text], [1, 1, "Hello"]);
});

test("creating an object of another kind on the same index replaces it", async () => {
  const { screen, chip } = await runOnScreen(`
if (->W) {
  O = W:egpBox(1, vec2(10, 10), vec2(5, 5))
  P = W:egpCircle(1, vec2(20, 20), vec2(5, 5))
  Same = O == P
  OType = O:getObjectType()
  PType = P:getObjectType()
}`);
  assert.deepEqual(objects(screen), ["1:Circle"]);
  assert.equal(chip.vars.Same, 0);
  assert.equal(chip.vars.PType, "Circle");
});

test("egpobject methods and index operators edit the object on the screen", async () => {
  const { screen, chip } = await runOnScreen(`
if (->W) {
  O = W:egpRoundedBox(3, vec2(100, 100), vec2(40, 40))
  O:setPos(50, 60)
  O["radius", number] = 5
  O["w"] = 80
  O:setColor(vec4(1, 2, 3, 4))
  R = O["radius", number]
  X = O["x", number]
  Txt = O["text", string]
  O:modify(table("h" = 70, "text" = "ignored", "r" = "bad"))
  Str = O:toString()
  NullStr = noegpobject():toString()
}`);
  const [, , obj] = hasObject(screen, 3);
  assert.deepEqual([obj.x, obj.y, obj.w, obj.h, obj.radius], [50, 60, 80, 70, 5]);
  assert.deepEqual([obj.r, obj.g, obj.b, obj.a], [1, 2, 3, 4]);
  assert.equal(obj.text, undefined);
  assert.equal(chip.vars.R, 5);
  assert.equal(chip.vars.X, 50);
  assert.equal(chip.vars.Txt, "");
  assert.equal(chip.vars.Str, "[EGPObject] RoundedBox");
});

test("polygons accept vertices as arguments and arrays", async () => {
  const { screen, chip } = await runOnScreen(`
if (->W) {
  W:egpPoly(1, vec2(0, 0), vec2(100, 0), vec2(100, 100), vec2(0, 100))
  O = W:egpPolyOutline(2, array(vec2(0, 0), vec2(10, 0), vec2(10, 10)))
  O:setVertices(vec2(0, 0), vec2(20, 0), vec2(20, 20), vec2(0, 20))
  V = W:egpVertices(1)
  Inside = W:egpObjectContainsPoint(1, vec2(50, 50))
  Outside = W:egpObjectContainsPoint(1, vec2(150, 50))
  Center = W:egpPos(1)
}`);
  const [, , poly] = hasObject(screen, 1);
  assert.equal(poly.vertices.length, 4);
  assert.equal(chip.vars.V.length - 1, 4);
  assert.equal(chip.vars.Inside, 1);
  assert.equal(chip.vars.Outside, 0);
  assert.deepEqual([chip.vars.Center.x, chip.vars.Center.y], [50, 50]);
  const [, , outline] = hasObject(screen, 2);
  assert.equal(outline.vertices.length, 4);
  assert.deepEqual([outline.x, outline.y], [10, 10]);
});

test("moving a polygon moves its vertices", async () => {
  const { screen } = await runOnScreen(`
if (->W) {
  W:egpTriangle(1, vec2(0, 0), vec2(30, 0), vec2(0, 30))
  W:egpPos(1, vec2(110, 110))
}`);
  const [, , poly] = hasObject(screen, 1);
  assert.deepEqual(poly.vertices.map((v) => [v.x, v.y]), [[100, 100], [130, 100], [100, 130]]);
});

test("parenting keeps the local position and resolves the global one", async () => {
  const { screen, chip } = await runOnScreen(`
if (->W) {
  W:egpBox(1, vec2(100, 100), vec2(10, 10))
  W:egpBox(2, vec2(10, 0), vec2(5, 5))
  W:egpParent(2, 1)
  W:egpAngle(1, 90)
  G = W:egpGlobalPos(2)
  Parent = W:egpParent(2)
  W:egpRemove(1)
  After = W:egpParent(2)
}`);
  assert.equal(chip.vars.Parent, 1);
  // LocalToWorld(Vector(10, 0), Angle(0, -90, 0)) from the parent at (100, 100)
  assert.ok(Math.abs(chip.vars.G.x - 100) < 1e-9);
  assert.ok(Math.abs(chip.vars.G.y - 90) < 1e-9);
  assert.equal(chip.vars.G.z, 90);
  assert.equal(chip.vars.After, 0);
  assert.deepEqual(objects(screen), ["2:Box"]);
});

test("egpOrder moves objects when the screen updates", async () => {
  const { screen, chip } = await runOnScreen(`
if (->W) {
  W:egpBox(1, vec2(0, 0), vec2(1, 1))
  W:egpBox(2, vec2(0, 0), vec2(1, 1))
  W:egpBox(3, vec2(0, 0), vec2(1, 1))
  W:egpOrder(3, 1)
  W:egpOrderAbove(1, 2)
}`);
  assert.deepEqual(objects(screen), ["3:Box", "2:Box", "1:Box"]);
});

test("frames, clear, hide and draw", async () => {
  const { screen, chip } = await runOnScreen(`
if (->W) {
  O = W:egpBox(1, vec2(0, 0), vec2(1, 1))
  W:egpSaveFrame("a")
  W:egpClear()
  Cleared = W:egpNumObjects()
  W:egpLoadFrame("a")
  Loaded = W:egpNumObjects()
  P = W:egpBox(5, vec2(0, 0), vec2(1, 1))
  P:hide()
  Hidden = W:egpNumObjects()
  Visible = P:isVisible()
  P:draw()
  Drawn = W:egpNumObjects()
  P:remove()
  Removed = P ? 1 : 0
}`);
  assert.equal(chip.vars.Cleared, 0);
  assert.equal(chip.vars.Loaded, 1);
  assert.equal(chip.vars.Hidden, 1);
  assert.equal(chip.vars.Visible, 0);
  assert.equal(chip.vars.Drawn, 2);
  assert.equal(chip.vars.Removed, 0);
  assert.deepEqual(objects(screen), ["1:Box"]);
});

test("table constructors only take allowed fields of the right type", async () => {
  const { screen } = await runOnScreen(`
if (->W) {
  O = W:egpBox(4, table("x" = 5, "y" = 6, "w" = 7, "h" = 8, "text" = "x", "r" = "9"))
}`);
  const [, , box] = hasObject(screen, 4);
  assert.deepEqual([box.x, box.y, box.w, box.h, box.r], [5, 6, 7, 8, 255]);
});

test("scaling converts objects for drawing but E2 sees its own units", async () => {
  const { screen, chip } = await runOnScreen(`
if (->W) {
  W:egpScale(vec2(0, 100), vec2(0, 100))
  W:egpBox(1, vec2(50, 50), vec2(10, 10))
  W:egpLine(2, vec2(0, 0), vec2(100, 100))
  Pos = W:egpPos(1)
  Cursor = W:egpCursor(owner())
}`);
  assert.deepEqual([chip.vars.Pos.x, chip.vars.Pos.y], [50, 50]);
  assert.deepEqual([chip.vars.Cursor.x, chip.vars.Cursor.y], [-1, -1]);
  const view = buildRenderView(screen);
  const [box, line] = view.RenderTable;
  assert.deepEqual([box.x, box.y, box.w, box.h], [256, 256, 51.2, 51.2]);
  assert.deepEqual([line.x2, line.y2], [512, 512]);
});

test("objects are drawn where their parents are", async () => {
  const { registry, screen } = await runOnScreen(`
if (->W) {
  W:egpDrawTopLeft(1)
  W:egpBox(1, vec2(100, 50), vec2(200, 100))
  W:egpText(2, "In the box", vec2(10, 20))
  W:egpParent(2, 1)
  W:egpBox(3, vec2(4, 6), vec2(20, 10))
  W:egpParent(3, 1)
  W:egpText(400, "In the box in the box", vec2(1, 2))
  W:egpParent(400, 3)
}`);
  const getDrawn = () => buildRenderView(screen).RenderTable.map(({ index, x, y }) => [index, x, y]);
  // With "draw from top left" boxes are drawn around their center, which is also where they turn
  assert.deepEqual(getDrawn(), [[1, 200, 100], [2, 110, 70], [3, 114, 61], [300, 105, 58]]);
  assert.deepEqual([screen.RenderTable[1].x, screen.RenderTable[1].y], [10, 20]);

  // The limit of objects is a setting of the world
  screen.convars = registry.world.convars;
  registry.world.convars.set("wire_egp_max_objects", 500);
  await createChip(`@inputs W:wirelink
if (->W) {
  W:egpClear()
  W:egpBox(400, vec2(100, 50), vec2(200, 100))
  W:egpText(2, "In the box", vec2(10, 20))
  W:egpParent(2, 400)
}`, registry, { inputs: { W: screen } });
  assert.deepEqual(getDrawn(), [[400, 200, 100], [2, 110, 70]]);
});

test("the home screen shows until the first update", () => {
  const screen = new WireEgpEntity({ id: "egp" });
  assert.equal(screen.showHomeScreen, true);
  const home = createHomeScreen(screen);
  assert.deepEqual(home.map((o) => o.Name), ["Box", "Text"]);
  assert.equal(home[1].text, "EGP 3");
});

test("User output holds the player for one tick", () => {
  const screen = new WireEgpEntity({ id: "egp" });
  const ply = { entIndex: 1, isPlayer: true, valid: true };
  screen.use({ localPlayer: ply });
  assert.equal(screen.outputs.get("User").value, ply);
  screen.think(0.05, {});
  assert.equal(screen.outputs.get("User").value, null);
});

test("egpRunOnQueue chips run once the screen took the changes", async () => {
  const { screen, chip } = await runOnScreen(`
if (->W) {
  W:egpRunOnQueue(1)
  W:egpBox(1, vec2(0, 0), vec2(1, 1))
}
if (egpQueueClk()) {
  QueueRuns++
  Same = egpQueueScreenWirelink() == W
}`, { persist: "QueueRuns Same" });
  assert.equal(chip.vars.QueueRuns, 0);
  screen.think(0.05, {});
  assert.equal(chip.vars.QueueRuns, 1);
  assert.equal(chip.vars.Same, 1);
});

test("the size of the screen is known for the player of this page only", async () => {
  const code = "@persist [A B]:vector2 W H\nA = egpScrSize(owner()), B = egpScrSize(entity()), W = egpScrW(owner()), H = egpScrH(owner())";
  const { vars: env } = await createChip(code, createCoreRegistry({ getScreenSize: () => [1920, 1080] }));
  assert.deepEqual([env.A.x, env.A.y, env.B.x, env.B.y, env.W, env.H], [1920, 1080, -1, -1, 1920, 1080]);
  assert.equal((await createChip(code, createCoreRegistry())).vars.W, -1);
});

test("a screen can be clicked if a chip reads its cursor or gets its user", async () => {
  const world = { wires: new Map() };
  const { screen } = await runOnScreen(`if (->W) { W:egpBox(1, vec2(0, 0), vec2(9, 9)) W:egpParentToCursor(1) }`);
  screen._cursor = [10, 20];
  assert.deepEqual(screen._cursorForRender(), [10, 20]);
  assert.equal(screen.isClickable(world), false, "drawing is not reading");

  world.wires.set("a", { fromId: "egp", fromPort: "wirelink" });
  assert.equal(screen.isClickable(world), false);
  world.wires.set("b", { fromId: "egp", fromPort: "User" });
  assert.equal(screen.isClickable(world), true);

  const { screen: read } = await runOnScreen(`if (->W) { C = W:egpCursor(owner()) }`);
  assert.equal(read.isClickable({ wires: new Map() }), true);
});
