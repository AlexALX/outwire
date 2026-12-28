import test from "node:test";
import assert from "node:assert/strict";
import { createProgram } from "../../js/expression2/base/program.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { Chip, createChip } from "../../js/expression2/chip/chip.js";
import { createTestCircuit, loadExample } from "./test_circuit.mjs";

// A chip that works as memory: it doubles what is written, cell 9 is broken
const MEMORY_CHIP = `@name Memory
@outputs Me:wirelink Written
@persist Cells:array
if (first()) { Me = wirelink() }
event writeCell(Address:number, Value:number) {
  Written++
  Cells[Address + 1, number] = Value * 2
  if (Address == 9) { hispeedSetError(1) }
}
event readCell(Address:number) {
  hispeedReturnValue(Cells[Address + 1, number])
  if (Address == 9) { hispeedSetError(1) }
}`;

const USER_CHIP = `@name User
@inputs W:wirelink
@outputs Value Vec:vector Good Bad Fast
if (->W) {
  W[1] = 21
  W[2] = vec(1, 2, 3)
  Value = W[1]
  Vec = W[2, vector]
  Good = W:writeCell(5, 1)
  Bad = W:writeCell(9, 1) + W[9]
  Fast = W:isHiSpeed()
}`;

function checkUser(env) {
  assert.equal(env.Value, 42);
  assert.deepEqual([env.Vec.x, env.Vec.y, env.Vec.z], [2, 4, 6]);
  assert.deepEqual([env.Good, env.Bad, env.Fast], [1, 0, 1]);
}

test("a chip handles its cells when it gives out wirelink()", async () => {
  const registry = createCoreRegistry();
  const memory = await createChip(MEMORY_CHIP, registry);
  const user = await createChip(USER_CHIP, registry);
  user.ports.setInput("W", memory.vars.Me);
  checkUser(user.vars);
  assert.equal(memory.vars.Written, 6);
});

test("the Wirelink port of a chip reaches the same events", async () => {
  const { world, spawnChip } = createTestCircuit(loadExample);
  const memory = await spawnChip(MEMORY_CHIP);
  const user = await spawnChip(USER_CHIP);
  memory.setSpecialOutput("Wirelink", true);
  world.connect(memory.id, "Wirelink", user.id, "W");
  world.propagateWires();
  checkUser(user.chip.vars);
});

test("a chip without the events reads as 0 and does not take values", async () => {
  const registry = createCoreRegistry();
  const target = await createChip("@outputs Me:wirelink\nMe = wirelink()", registry);
  const user = await createChip(`@inputs W:wirelink
@outputs Value Written
if (->W) { Written = W:writeCell(1, 5), Value = W[1] }`, registry);
  user.ports.setInput("W", target.vars.Me);
  assert.deepEqual([user.vars.Written, user.vars.Value], [0, 0]);
});

test("an error in writeCell stops only the chip with the event", async () => {
  const registry = createCoreRegistry();
  const target = await createChip(`@strict
@outputs Me:wirelink
if (first()) { Me = wirelink() }
event writeCell(Address:number, Value:number) { error("broken") }`, registry);
  const user = await createChip(`@inputs W:wirelink
@outputs Written Done
if (->W) { Written = W:writeCell(1, 5), Done = 1 }`, registry);
  user.ports.setInput("W", target.vars.Me);
  assert.equal(target.entity.error, true);
  assert.match(target.entity.errorMessage, /broken/);
  assert.equal(user.entity.error, false);
  assert.deepEqual([user.vars.Written, user.vars.Done], [0, 1]);
});

test("a chip that writes to itself without end runs out of its stack", async () => {
  const registry = createCoreRegistry();
  const chip = new Chip(registry);
  const program = await createProgram(`@persist W:wirelink Depth
event writeCell(Address:number, Value:number) { Depth++, W[Address] = Value }
W = wirelink()
W[1] = 1`, registry);
  assert.throws(() => chip.upload(program), /stack quota/);
  assert.equal(chip.entity.error, true);
  assert.equal(chip.vars.Depth, 148, "with the main code 149 executions fit into each other");
});

test("QuadConsoleScreen shows one picture on four console screens", async () => {
  const { world, spawnChip } = createTestCircuit(loadExample);
  const quad = await spawnChip(await loadExample("alx_pc/QuadConsoleScreen.txt"));
  const screens = [];
  for (const place of ["TopLeft", "TopRight", "BottomLeft", "BottomRight"]) {
    const screen = await world.spawnEntity("gmod_wire_consolescreen", {});
    world.setSpecialOutput(screen.id, "Wirelink", true);
    world.connect(screen.id, "Wirelink", quad.id, `Link${place}`);
    screens.push(screen);
  }
  world.propagateWires();
  assert.equal(quad.lastError, "");

  const user = await spawnChip(`@inputs CS:wirelink
if (->CS) {
  for (Y = 0, 1) {
    for (X = 0, 1) { CS[(Y * 18 * 60 + X * 30) * 2] = 65 + Y * 2 + X }
  }
}`);
  world.connect(quad.id, "VirtualScreen", user.id, "CS");
  world.propagateWires();
  assert.equal(quad.chip.entity.errorMessage, "");
  assert.deepEqual(screens.map((screen) => screen.memory[0]), [65, 66, 67, 68]);
});
