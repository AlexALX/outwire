// E2 makes and deletes wires of the circuit and sees them (wiring.lua, the i/o functions of selfaware.lua)
import test from "node:test";
import assert from "node:assert/strict";
import { createTestCircuit } from "./test_circuit.mjs";

const SOURCE = `@name Source
@outputs Out Text:string
if (first()) { Out = 5, Text = "abc" }`;

const getWires = (world) => [...world.wires.values()].map((wire) => `${wire.fromPort}->${wire.toPort}`);

test("a chip wires itself and is not executed by that", async () => {
  const { world, spawnChip, step } = createTestCircuit();
  const source = await spawnChip(SOURCE);
  const chip = await spawnChip(`@name Chip
@inputs In InText:string Command:string
@outputs [Runs Result Seen] Before
Runs++
local Source = entity(${source.entIndex})
if (first()) {
    Before = ->In
    Result = entity():createWire(Source, "In", "Out")
    Seen = In
}
if (~Command) {
    switch (Command) {
        case "again", Result = entity():createWire(Source, "In", "Out") break
        case "type", Result = entity():createWire(Source, "InText", "Out") break
        case "port", Result = entity():createWire(Source, "Nothing", "Out") break
        case "text", Result = entity():createWire(Source, "InText", "Text", 1, vec(255), "rope") break
        case "material", Result = entity():createWire(Source, "In", "Text", 1, vec(255), "wood") break
        case "delete", Result = entity():deleteWire("In") break
    }
    Seen = In
}`);
  assert.equal(chip.lastError, "");
  const read = () => Object.fromEntries(["Runs", "Result", "Seen"].map((name) => [name, chip.chip.vars[name]]));
  assert.deepEqual(getWires(world), ["Out->In"]);
  assert.equal(chip.chip.vars.Before, 0);
  // The new value is there at once, but the chip does not run for it
  assert.deepEqual(read(), { Runs: 1, Result: 1, Seen: 5 });
  step();
  assert.equal(chip.chip.vars.Runs, 1);

  const run = (command) => {
    chip.setInput("Command", command, world);
    return read();
  };
  assert.deepEqual(run("again"), { Runs: 2, Result: 0, Seen: 5 }, "there is this wire already");
  assert.deepEqual(run("port"), { Runs: 3, Result: 0, Seen: 5 });
  assert.deepEqual(run("type"), { Runs: 4, Result: 1, Seen: 5 }, "as in the original");
  assert.deepEqual(run("material"), { Runs: 5, Result: 0, Seen: 5 });
  assert.deepEqual(getWires(world), ["Out->In"]);
  assert.equal(run("text").Result, 1);
  assert.equal(chip.chip.vars.InText, "abc");
  assert.deepEqual(run("delete"), { Runs: 7, Result: 1, Seen: 0 });
  assert.deepEqual(getWires(world), ["Text->InText"]);
  step();
  assert.equal(chip.chip.vars.Runs, 7);
});

test("a new wire executes the chip at its end and replaces the old wire", async () => {
  const { world, spawnChip, step } = createTestCircuit();
  const source = await spawnChip(SOURCE);
  const other = await spawnChip("@name Other\n@outputs Out\nOut = 6");
  const target = await spawnChip(`@name Target\n@inputs In\n@outputs Log:string\nif (~In) { Log += In + ";" }`);
  world.connect(source.id, "Out", target.id, "In");
  assert.equal(target.chip.vars.Log, "5;");
  await spawnChip(`@name Chip\nentity(${target.entIndex}):createWire(entity(${other.entIndex}), "In", "Out")`);
  assert.equal(target.chip.vars.Log, "5;6;");
  assert.deepEqual([...world.wires.values()].map((wire) => wire.fromId), [other.id]);
  step();
  assert.equal(target.chip.vars.Log, "5;6;");
});

test("ports, wirelinks and what is wired", async () => {
  const { world, spawnChip } = createTestCircuit();
  const source = await spawnChip(SOURCE);
  const target = await spawnChip(`@name Target
@inputs In Link:wirelink
@outputs Seen Back:entity Unused
Seen = Link["Out", number]
Back = ioInputEntity("In")`);
  const chip = await spawnChip(`@name Chip
@outputs Inputs:string Outputs:string Linked Source:entity Wired:array Free Value
local S = entity(${source.entIndex})
local T = entity(${target.entIndex})
Value = S:createWirelink()["Out", number]
Linked = T:createWire(S, "Link", "wirelink") + T:createWire(S, "In", "Out")
Inputs = T:getWireInputs():concat(",")
Outputs = S:getWireOutputs():concat(",")
Source = T:wirelink():entity()`);
  const { vars: env } = chip.chip;
  assert.equal(chip.lastError, "");
  assert.equal(env.Inputs, "In,Link");
  assert.equal(env.Outputs, "Out,Text,wirelink");
  assert.equal(env.Linked, 2);
  assert.equal(env.Value, 5);
  assert.equal(env.Source, target);
  assert.deepEqual(getWires(world), ["Wirelink->Link", "Out->In"]);
  assert.equal(target.chip.vars.Seen, 5);
  assert.equal(target.chip.vars.Back, source);
});

test("a chip knows what its own ports are wired to", async () => {
  const { world, spawnChip } = createTestCircuit();
  const chip = await spawnChip(`@name Chip
@inputs In Other Go
@outputs Out Number:string Text:string [InWired OtherWired OutWired] Targets:array Source:entity Get Default:string
if (Go) {
    InWired = ->In, OtherWired = ->Other, OutWired = ->Out
    Targets = ioOutputEntities("Out")
    Source = ioInputEntity("In")
    Get = ioGetInputNumber("In")
    Default = ioGetInputString("In") + ioGetInputVector("None"):toString()
    ioSetOutput("Out", 7)
    ioSetOutput("Text", 7)
    ioSetOutput("Number", "text")
}`);
  const source = await spawnChip(SOURCE);
  const first = await spawnChip("@name First\n@inputs A B");
  const second = await spawnChip("@name Second\n@inputs A");
  world.connect(source.id, "Out", chip.id, "In");
  world.connect(chip.id, "Out", first.id, "A");
  world.connect(chip.id, "Out", second.id, "A");
  chip.setInput("Go", 1, world);
  const { vars: env } = chip.chip;
  assert.equal(chip.lastError, "");
  assert.deepEqual([env.InWired, env.OtherWired, env.OutWired], [1, 0, 2]);
  assert.deepEqual(env.Targets.slice(1), [first, second]);
  assert.equal(env.Source, source);
  assert.equal(env.Get, 5);
  assert.equal(env.Default, "vec(0,0,0)");
  // An output only takes values of its type
  assert.deepEqual([env.Out, env.Text, env.Number], [7, "", "text"]);
});

test("a wirelink writes to the inputs of a chip and executes it every time", async () => {
  const { world, spawnChip, step } = createTestCircuit();
  const target = await spawnChip("@name Target\n@inputs In\n@outputs Runs Double\n@trigger In\nRuns += !first()\nDouble = In * 2");
  const chip = await spawnChip(`@name Chip
@inputs Go
@outputs Seen
local Target = entity(${target.entIndex}):wirelink()
if (Go) { Target["In", number] = 4 }
Seen = Target["Double", number]`);
  for (const go of [1, 2]) chip.setInput("Go", go, world);
  assert.deepEqual([target.chip.vars.In, target.chip.vars.Runs], [4, 2]);
  step();
  step();
  assert.deepEqual([target.chip.vars.In, target.chip.vars.Runs], [4, 2]);
  chip.setInput("Go", 0, world);
  assert.equal(chip.chip.vars.Seen, 8);
});

test("errors of the wiring functions stop a strict chip", async () => {
  const { spawnChip } = createTestCircuit();
  const getError = (code) => spawnChip(`@name Chip\n@inputs In\n@strict\n${code}`).then(() => "", (err) => err.message);
  assert.match(await getError(`entity():deleteWire("In")`), /Invalid inputname!/);
  assert.match(await getError(`entity():linkTo(owner())`), /Entity can't be linked/);
  assert.match(await getError(`noentity():getWireInputs()`), /Invalid entity!/);
});

test("getConnectedEntities follows wires", async () => {
  const { world, spawnChip } = createTestCircuit();
  const source = await spawnChip(SOURCE);
  const chip = await spawnChip(`@name Chip
@inputs In Go
@outputs All:array Constraints:array
if (Go) { All = entity():getConnectedEntities("wires"), Constraints = entity():getConnectedEntities("constraints") }`);
  world.connect(source.id, "Out", chip.id, "In");
  chip.setInput("Go", 1, world);
  assert.deepEqual(chip.chip.vars.All.slice(1), [chip, source]);
  assert.deepEqual(chip.chip.vars.Constraints.slice(1), [chip]);
});
