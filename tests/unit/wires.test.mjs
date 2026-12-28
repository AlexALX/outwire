// WireLib.TriggerOutput() and TriggerInput(): a new value of an output goes through the wires at once.
import test from "node:test";
import assert from "node:assert/strict";
import { getQuotas } from "../../js/expression2/chip/quotas.js";
import { createTestCircuit } from "./test_circuit.mjs";

const PASS_ON = `@inputs A
@outputs B
B = A + 1`;

const COUNT = `@inputs A
@persist Runs Got:string
if (~A & inputClk()) { Runs++, Got += A + " " }`;

test("a value goes through several chips without a tick", async () => {
  const { spawnChip, world } = createTestCircuit();
  const chips = [];
  for (let i = 0; i < 6; i += 1) chips.push(await spawnChip(PASS_ON));
  for (let i = 1; i < 6; i += 1) world.connect(chips[i - 1].id, "B", chips[i].id, "A");
  chips[0].setInput("A", 10, world);
  assert.equal(chips[5].outputs.get("B").value, 16);
});

test("a wired chip sees every value that an output had in one tick", async () => {
  const { spawnChip, world } = createTestCircuit();
  const source = await spawnChip(PASS_ON);
  const target = await spawnChip(COUNT);
  world.connect(source.id, "B", target.id, "A");
  for (const value of [1, 0, 1, 1, 0]) source.triggerInput("A", value, world);
  assert.equal(target.chip.vars.Got, "1 2 1 2 1 ", "the first one comes with the wire");
});

test("a chip runs again for a value only if it is another one", async () => {
  const { spawnChip, world } = createTestCircuit();
  const source = await spawnChip(`@inputs X
@outputs V:vector
V = vec(X, 0, 0)`);
  const target = await spawnChip(`@inputs V:vector
@persist Runs
Runs++`);
  world.connect(source.id, "V", target.id, "V");
  assert.equal(target.chip.vars.Runs, 2);
  source.triggerInput("X", 0, world);
  assert.equal(target.chip.vars.Runs, 2, "another vector with the same numbers");
  source.triggerInput("X", 1, world);
  assert.equal(target.chip.vars.Runs, 3);
});

test("arrays and tables go through the wires whenever the chip writes or changes them", async () => {
  const { spawnChip, step, world } = createTestCircuit();
  const source = await spawnChip(`@inputs Do:string
@outputs T:table R:array
@persist Kept:table
if (first()) { Kept = table(1, 2), T = Kept, R = array(1) }
switch (Do) {
  case "write", T = Kept, break
  case "change", Kept["x", number] = 1, break
  case "set", ioSetOutput("T", Kept), break
  case "push", R:pushNumber(5), break
}`);
  const count = "@persist Runs\nRuns++";
  const table = await spawnChip(`@inputs T:table\n${count}`);
  const array = await spawnChip(`@inputs R:array\n${count}`);
  world.connect(source.id, "T", table.id, "T");
  world.connect(source.id, "R", array.id, "R");
  const run = (what) => {
    step();
    const before = [table.chip.vars.Runs, array.chip.vars.Runs];
    source.triggerInput("Do", what, world);
    return [table.chip.vars.Runs - before[0], array.chip.vars.Runs - before[1]];
  };
  assert.deepEqual(run("nothing"), [0, 0]);
  assert.deepEqual(run("write"), [1, 0], "the same table again");
  assert.deepEqual(run("change"), [1, 0]);
  assert.deepEqual(run("set"), [1, 0]);
  assert.deepEqual(run("push"), [0, 1]);
  assert.deepEqual(run("nothing"), [0, 0], "what was written before does not count");

  // Somebody else changes the table of the output
  const other = await spawnChip(`@inputs T:table Go
if (Go) { T["y", number] = Go }`);
  world.connect(source.id, "T", other.id, "T");
  other.triggerInput("Go", 1, world);
  assert.deepEqual(run("nothing"), [0, 0]);
});

test("wires in a circle stop until the next tick", async () => {
  const { spawnChip, step, world } = createTestCircuit();
  const a = await spawnChip(PASS_ON);
  const b = await spawnChip(PASS_ON);
  step();
  world.connect(a.id, "B", b.id, "A");
  world.connect(b.id, "B", a.id, "A");
  const reached = a.outputs.get("B").value;
  assert.ok(reached > 8 && reached < 20, `${reached}`);
  assert.deepEqual([a.lastError, b.lastError], ["", ""]);

  for (let i = 0; i < 5; i += 1) step();
  assert.equal(a.outputs.get("B").value, reached, "nothing triggers it any more");
  a.triggerInput("A", 100, world);
  assert.ok(a.outputs.get("B").value > 100, "in another tick it goes on");
});

test("chips that write into each other by wirelinks stop until the next tick too", async () => {
  const { spawnChip, step, world } = createTestCircuit();
  const code = `@inputs Other:wirelink A
@persist Runs
if (~A & A) { Runs++, Other["A", number] = A + 1 }`;
  const a = await spawnChip(code);
  const b = await spawnChip(code);
  for (const chip of [a, b]) chip.setSpecialOutput("Wirelink", true);
  world.connect(a.id, "Wirelink", b.id, "Other");
  world.connect(b.id, "Wirelink", a.id, "Other");
  step();
  a.triggerInput("A", 1, world);
  assert.deepEqual([a.lastError, b.lastError], ["", ""]);
  assert.deepEqual([a.chip.vars.Runs, b.chip.vars.Runs], [9, 9]);
  assert.equal(a.inputs.get("A").value, 19, "the input has the last value, it only does not react to it");
});

test("a value goes through a plug and a socket at once, in both directions", async () => {
  const { spawnChip, world } = createTestCircuit();
  const socket = await world.spawnEntity("gmod_wire_socket", { config: { arrayInput: false } });
  const plug = await world.spawnEntity("gmod_wire_plug", { config: { arrayInput: false } });
  const [source, target] = [await spawnChip(PASS_ON), await spawnChip(COUNT)];
  world.linkPlug(socket.id, plug.id);

  for (const [from, to] of [[plug, socket], [socket, plug]]) {
    const wires = [world.connect(source.id, "B", from.id, "A"), world.connect(to.id, "A", target.id, "A")];
    source.triggerInput("A", 6, world);
    source.triggerInput("A", 4, world);
    assert.equal(target.chip.vars.Got.slice(-4), "7 5 ");
    for (const { id } of wires) world.disconnect(id);
  }
});

test("values follow the wires that are there now", async () => {
  const { spawnChip, world } = createTestCircuit();
  const source = await spawnChip(PASS_ON);
  const [first, second] = [await spawnChip(PASS_ON), await spawnChip(PASS_ON)];
  const read = () => [first, second].map((chip) => chip.inputs.get("A").value);
  const wire = world.connect(source.id, "B", first.id, "A");
  assert.deepEqual(read(), [1, 0]);
  world.connect(source.id, "B", second.id, "A");
  world.disconnect(wire.id);
  source.triggerInput("A", 5, world);
  assert.deepEqual(read(), [0, 6]);
  world.removeEntity(second.id);
  source.triggerInput("A", 7, world);
  assert.equal(second.inputs.get("A").value, 6, "a removed chip gets nothing");
});

test("changes that the user makes while no time goes by do not add up to one quota", async () => {
  const { registry, spawnChip, world } = createTestCircuit();
  getQuotas(registry); // their convars
  registry.world.convars.set("wire_expression2_unlimited", 0);
  registry.world.convars.set("wire_expression2_quotatick", 1500);
  const chip = await spawnChip(`@inputs A
@persist Runs Sum
Runs++
for (I = 1, 100) { Sum += A * I }`);
  for (let i = 1; i <= 50; i += 1) {
    chip.setInput("A", i, world);
    world.propagateWires();
  }
  assert.equal(chip.lastError, "");
  assert.equal(chip.chip.vars.Runs, 51);

  for (let i = 1; i <= 9; i += 1) chip.setInput("A", -i, world);
  assert.match(chip.lastError, /tick quota exceeded/, "in one change they do");
});

test("the circuit lives in the time of the world of E2", async () => {
  const { registry, spawnChip, world } = createTestCircuit();
  const chip = await spawnChip("@outputs T\ninterval(30)\nT = curtime()");
  const { clock } = registry.world;
  const thinks = [];
  let ticks = 0;
  chip.think = (deltaMs) => thinks.push(deltaMs);
  world.subscribe(({ type }) => { if (type === "world:tick") ticks += 1; });
  for (let i = 0; i < 4; i += 1) clock.step(15);
  assert.deepEqual(thinks, [15, 15, 15, 15]);
  assert.equal(ticks, 4);
  assert.equal(chip.outputs.get("T").value, clock.nowSec());
});
