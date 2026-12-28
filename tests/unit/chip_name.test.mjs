import test from "node:test";
import assert from "node:assert/strict";
import { createTestCircuit } from "./test_circuit.mjs";

const getCode = (name) => `@name ${name}
@outputs Own:string Link:string Wl:wirelink
if (first()) {
    Own = entity():getName()
    Link = wirelink():entity():getName()
    Wl = wirelink()
}`;

/** Runs code that sees a screen as Screen:entity(), returns its outputs A, B and C. */
async function runWithScreen(world, spawn, screen, code) {
  world.setSpecialOutput(screen.id, "Wirelink", true);
  const chip = await spawn(`@name Probe
@inputs Wl:wirelink
@outputs A:string B:string C:string
Screen = Wl:entity()
if (Screen:isValid()) {
${code}
}`);
  world.connect(screen.id, "Wirelink", chip.id, "Wl");
  world.propagateWires();
  assert.equal(chip.lastError, "");
  return ["A", "B", "C"].map((name) => chip.chip.vars[name]);
}

const READER = `@name Reader
@inputs Run Wl:wirelink
@outputs Seen:string
Seen = Wl:entity():getName()`;

test("a chip gets the @name of the code that is uploaded to it", async () => {
  const { world, spawnChip: spawn } = createTestCircuit();
  const chip = await spawn(getCode("Digital Screen"));
  const reader = await spawn(READER);
  world.connect(chip.id, "Wl", reader.id, "Wl");
  const { entIndex } = chip;
  const getNames = () => [chip.chip.vars.Own, chip.chip.vars.Link, reader.chip.vars.Seen];
  assert.deepEqual(getNames(), Array(3).fill("Digital Screen"));

  chip.code = getCode("Quad Digital Screen");
  await chip.compile(world);
  world.propagateWires();
  // The wirelink is the same one, so nothing has executed the reader yet
  assert.deepEqual(getNames(), ["Quad Digital Screen", "Quad Digital Screen", "Digital Screen"]);
  reader.setInput("Run", 1, world);
  assert.deepEqual(getNames(), Array(3).fill("Quad Digital Screen"));
  assert.equal(chip.getName(), "Quad Digital Screen");
  assert.equal(chip.entIndex, entIndex);
});

test("a chip has the ports of its header before it compiles, and only those of its program after it", async () => {
  const { registry, world } = createTestCircuit({ "ports.txt": "@inputs C" });
  const header = "@inputs [A B]:vector\n@outputs Out:string\n";
  const chip = await world.spawnEntity("gmod_wire_expression2", { deferCompile: true, config: { code: `${header}#include "ports"` } });
  const getInputs = () => [...chip.inputs].map(([name, { type }]) => `${name}:${type}`);
  assert.equal(registry.world.entities.getById(chip.entIndex), chip, "E2 sees the chip without a program too");
  assert.deepEqual(getInputs(), ["A:v", "B:v"]);
  await chip.compile(world);
  assert.deepEqual(getInputs(), ["A:v", "B:v", "C:n"]);

  // The old program goes on until the new code compiles
  chip.code = "@inputs A D\nif (";
  await assert.rejects(chip.compile(world));
  assert.deepEqual(getInputs(), ["A:v", "B:v", "C:n", "D:n"]);
  chip.code = "@inputs A D";
  await chip.compile(world);
  assert.deepEqual(getInputs(), ["A:n", "D:n"]);
  assert.equal(chip.outputs.size, 0);
});

test("a component is called like in the game", async () => {
  const { world, spawnChip: spawn } = createTestCircuit();
  const screen = await world.spawnEntity("gmod_wire_digitalscreen");
  const code = "A = Screen:getName()\nB = Screen:name()\nC = Screen:toString()";
  const number = screen.entIndex;
  const text = `Entity [${number}][gmod_wire_digitalscreen]`;
  assert.deepEqual(await runWithScreen(world, spawn, screen, code), ["Wire Digital Screen", "", text]);
  assert.equal(screen.id, `gmod_wire_digitalscreen_${number}`);
  assert.equal(world.getDisplayName(screen), `Wire Digital Screen [${number}]`);

  world.setWireName(screen.id, "Monitor");
  assert.deepEqual(await runWithScreen(world, spawn, screen, code), ["Monitor", "", text]);
  assert.equal(world.getDisplayName(screen), "Monitor");
  world.setWireName(screen.id, null);
  assert.equal(screen.getName(), "Wire Digital Screen");

  const prop = await world.spawnEntity("prop_physics");
  assert.deepEqual([prop.getName(), prop.getTipName()], ["", `prop_physics [${prop.entIndex}]`]);
});

test("a chip without @name is a generic one", async () => {
  const { world, spawnChip: spawn } = createTestCircuit();
  const chip = await spawn("@outputs Own:string\nOwn = entity():getName()");
  assert.equal(chip.chip.vars.Own, "generic");
  assert.equal(world.getDisplayName(chip), `Wire Expression 2 [${chip.entIndex}]`);

  // The name counts even if the code has an error
  chip.code = "@name Broken\nA = ";
  await assert.rejects(chip.compile(world));
  assert.deepEqual([chip.getName(), world.getDisplayName(chip)], ["Broken", "Broken"]);
});

test("setName() renames the chip and other components", async () => {
  const { world, spawnChip: spawn } = createTestCircuit();
  const chip = await spawn(`@name Old
@outputs A:string B:string
setName("New")
A = entity():getName()
setName("Too fast")
B = entity():getName()`);
  assert.deepEqual([chip.chip.vars.A, chip.chip.vars.B], ["New", "New"]);
  assert.equal(world.getDisplayName(chip), "New");
  chip.code = `@name Other\nsetOverlayText("")`;
  await chip.compile(world);
  assert.equal(chip.getName(), "generic");

  const screen = await world.spawnEntity("gmod_wire_digitalscreen");
  const rename = (code) => runWithScreen(world, spawn, screen, code);
  const [name, can, canString] = await rename(`Screen:setName("Left")
A = Screen:getName()
B = Screen:canSetName():toString() + canSetName():toString() + Screen:canSetName("a"):toString()
C = canSetName("a"):toString()`);
  assert.deepEqual([name, can, canString], ["Left", "010", "0"]);
  assert.deepEqual([screen.wireName, world.getDisplayName(screen)], ["Left", "Left"]);

  // Bad names are refused, long ones are cut at 200 bytes
  await rename('Screen:setName("a\\nb")');
  assert.equal(screen.wireName, "Left");
  await rename(`Screen:setName("\u0416":repeat(150))`);
  assert.equal(screen.wireName, "\u0416".repeat(100));
  await rename('Screen:setName("")');
  assert.deepEqual([screen.getName(), screen.getTipName()], ["", `Wire Digital Screen [${screen.entIndex}]`]);
});

test("@strict tells why setName() was refused", async () => {
  const { spawnChip } = createTestCircuit();
  await assert.rejects(spawnChip('@name A\n@strict\nsetName("B")\nsetName("C")'), /You are using setName too fast!/);
});
