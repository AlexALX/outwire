// Data Transferers and Satellite Dishes while the original code of Wiremod runs, js/wiremod/lua_part.js. It needs `npm run fetch-wire`, without its files
// only the code of this project is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { createLuaCircuit, NO_WIREMOD } from "./test_wiremod.mjs";

const [LASER, DISH] = ["gmod_wire_data_transferer", "gmod_wire_data_satellitedish"];
const [WHITE, GREEN, RED] = [[255, 255, 255, 255], [0, 255, 0, 255], [255, 0, 0, 255]];
const out = (ent, name) => ent.outputs.get(name).value;
const getColor = ({ color: { r, g, b, a } }) => [r, g, b, a];
const isReceiving = (laser) => JSON.stringify(laser.renderCardPreview()).includes("Receives values");

async function createLasers(t, isLua) {
  const circuit = createLuaCircuit(t, { isLua }), { world } = circuit;
  await circuit.chip("@outputs Out\nOut = 1"); // Lua has started after it
  const spawn = (x, y, config = {}, className = LASER) => world.spawnEntity(className, { node: { position: { x, y } }, config });
  return { ...circuit, spawn };
}

/** The same test for the code of this project and for that of Wiremod. */
function testBoth(name, run) {
  for (const isLua of [false, true]) {
    test(`${name}, ${isLua ? "the original code" : "this project"}`, { skip: isLua && NO_WIREMOD }, async (t) => {
      const circuit = await createLasers(t, isLua);
      await run({ ...circuit, isLua });
      assert.deepEqual(circuit.problems, []);
    });
  }
}

testBoth("a beam sends what comes in to the Transferer that it hits", async ({ spawn, step, world, isLua }) => {
  const [a, b] = [await spawn(0, 0), await spawn(800, 0, { defaultZero: true })];
  assert.equal(Boolean(a.original), isLua);
  assert.deepEqual([[...a.inputs.keys()].join(" "), [...a.outputs.keys()].join(" ")], ["Send Range A B C D E F G H", "A B C D E F G H"]);
  a.setInput("B", 5, world);
  step(20);
  assert.deepEqual([out(b, "B"), out(b, "A"), out(a, "B"), getColor(a), getColor(b)], [5, 0, 0, GREEN, WHITE]);
  assert.deepEqual([isReceiving(a), isReceiving(b)], [false, true]);

  a.setInput("Range", 100, world);
  assert.equal(a.beamLength, 100);
  step(70);
  assert.deepEqual([out(b, "B"), getColor(a), isReceiving(b)], [0, WHITE, false]); // "Default To Zero"
  a.setInput("Range", 99999, world);
  assert.equal(a.beamLength, 32000);
  step(20);
  assert.equal(out(b, "B"), 5);
  a.updateConfig({ direction: 90 });
  assert.equal(a.beamLength, 32000);
  step(20);
  assert.deepEqual(getColor(a), WHITE);
  a.updateConfig({ direction: 0, range: 300 });
  assert.equal(a.beamLength, 300);
});

testBoth("without \"Default To Zero\" the values stay, \"Ignore Zero\" keeps the last one that was not 0", async ({ spawn, step, world }) => {
  const [a, b] = [await spawn(0, 0), await spawn(800, 0, { ignoreZero: true })];
  a.setInput("A", 3, world);
  step(20);
  a.setInput("A", 0, world);
  step(20);
  assert.equal(out(b, "A"), 3);
  b.updateConfig({ ignoreZero: false });
  a.setInput("C", 4, world);
  step(20);
  a.updateConfig({ direction: 90 });
  step(100);
  assert.deepEqual([out(b, "A"), out(b, "C")], [0, 4]);
});

testBoth("a dish receives for the Transferer that it is linked to", async ({ spawn, step, world }) => {
  const sender = await spawn(0, 0), receiver = await spawn(0, 900), dish = await spawn(800, 0, {}, DISH);
  assert.deepEqual([...dish.outputs.keys()], ["Entity"]);
  sender.setInput("A", 9, world);
  step(20);
  assert.deepEqual([out(receiver, "A"), getColor(sender)], [0, RED]);
  assert.equal(dish.linkTo(sender), true);
  assert.equal(dish.linkTo(receiver), true);
  step(20);
  assert.deepEqual([out(receiver, "A"), getColor(sender)], [9, GREEN]);
  dish.unlink();
  sender.setInput("A", 10, world);
  step(20);
  assert.deepEqual([out(receiver, "A"), getColor(sender)], [9, RED]);
  dish.transmitterId = receiver.id; // as undo does it
  step(20);
  assert.equal(out(receiver, "A"), 10);
  world.removeEntity(receiver.id);
  step(20);
  assert.deepEqual(getColor(sender), RED);
});

test("beams, links and values stay when the mode changes", { skip: NO_WIREMOD }, async (t) => {
  const { spawn, step, world, wiremod, chip, problems } = await createLasers(t, true);
  const sender = await spawn(0, 0), receiver = await spawn(0, 900), dish = await spawn(800, 0, {}, DISH), lonely = await spawn(5000, 5000);
  dish.linkTo(receiver);
  sender.setInput("Range", 2000, world);
  sender.setInput("A", 1, world);
  step(20);
  for (const isLua of [false, true]) {
    await world.setWiremod(isLua ? wiremod : null);
    if (isLua) await chip("@outputs Out\nOut = 1");
    assert.deepEqual([Boolean(sender.original), sender.beamLength, dish.transmitter], [isLua, 2000, receiver]);
    assert.equal(out(receiver, "A"), isLua ? 2 : 1);
    step(20);
    assert.equal(out(receiver, "A"), isLua ? 2 : 1);
    sender.setInput("A", isLua ? 3 : 2, world);
    step(20);
    assert.deepEqual([out(receiver, "A"), getColor(sender), getColor(lonely)], [isLua ? 3 : 2, GREEN, WHITE]);
  }
  assert.deepEqual(problems, []);
});
