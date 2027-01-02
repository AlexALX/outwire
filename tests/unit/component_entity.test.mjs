import test from "node:test";
import assert from "node:assert/strict";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createTestCircuit } from "./test_circuit.mjs";

const createWorld = () => createTestCircuit({}, new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES])).world;

/** Spawns a chip that has `entity` as Wl. It runs the code when it starts and with every write to Run. */
async function link(world, entity, outputs, code) {
  world.setSpecialOutput(entity.id, "Wirelink", true);
  const chip = await world.spawnEntity("gmod_wire_expression2", {
    config: { code: `@inputs Run Wl:wirelink\n@outputs ${outputs}\n${code}` }
  });
  world.connect(entity.id, "Wirelink", chip.id, "Wl");
  world.propagateWires();
  assert.equal(chip.lastError, "");
  let runs = 0;
  const run = () => {
    runs += 1;
    chip.setInput("Run", runs, world);
    assert.equal(chip.lastError, "");
  };
  return { chip, run, env: chip.chip.vars };
}

test("E2 sees every component as an entity", async () => {
  const world = createWorld();
  for (const [className, Cls] of ENTITY_CLASSES) {
    const entity = await world.spawnEntity(className, { node: { position: { x: 10, y: 0 } } });
    const { run, env } = await link(world, entity, "Valid Id Name:string Pos:vector", `Ent = Wl:entity()
Valid = Ent:isValid() & entity(Ent:id()) == Ent
Id = Ent:id()
Name = Ent:getName()
Pos = Ent:pos()`);
    run();
    assert.deepEqual([env.Valid, env.Id], [1, entity.entIndex], className);
    assert.equal(entity.id, `${className}_${env.Id}`);
    const { x, y } = Cls.cardAnchor;
    assert.deepEqual([env.Pos.x, env.Pos.y, env.Pos.z], [20 + 2 * x, 0 - 2 * y, 64], className);
    // Chips have the name of their code
    if (entity.gateName === undefined) assert.equal(env.Name, Cls.printName, className);
  }
});

test("a contraption is not an entity", async () => {
  const world = createWorld();
  const drive = await world.spawnEntity("cd_drive");
  assert.equal(world.entityWorld.getById(drive.entIndex), null);
});

test("E2 gives a button a name", async () => {
  const world = createWorld();
  const button = await world.spawnEntity("gmod_wire_button", { wireName: "Start" });
  const { env } = await link(world, button, "Old:string", `if (~Wl) {
    Old = Wl:entity():getName()
    Wl:entity():setName("Stop")
}`);
  assert.equal(env.Old, "Start");
  assert.equal(button.wireName, "Stop");
  assert.equal(button.getDupeSpawnData().wireName, "Stop");
  assert.equal(world.getDisplayName(button), "Stop");
});

test("a wirelink reads and writes the ports of a component", async () => {
  const world = createWorld();
  const button = await world.spawnEntity("gmod_wire_button", { config: { toggle: true, onValue: 7 } });
  const { run, env } = await link(world, button, "Out HasSet HasOut Type:string", `Out = Wl["Out", number]
HasSet = Wl:hasInput("Set")
HasOut = Wl:hasOutput("Out")
Type = Wl:inputType("Set")
if (~Run) { Wl["Set", number] = 1 }`);
  assert.deepEqual([env.Out, env.HasSet, env.HasOut, env.Type], [0, 1, 1, "number"]);
  run();
  assert.equal(button.config.toggledOn, true);
  run();
  assert.equal(env.Out, 7);

  // The ports are new after a change of the settings
  button.updateConfig({ toggle: false }, world);
  run();
  assert.deepEqual([env.HasSet, env.HasOut], [0, 1]);

  const screen = await world.spawnEntity("gmod_wire_textscreen");
  await link(world, screen, "", 'if (~Wl) { Wl["String", string] = "Hello" }');
  assert.equal(screen.text, "Hello");

  const pixels = await world.spawnEntity("gmod_wire_digitalscreen");
  await link(world, pixels, "", 'if (~Wl) { Wl["PixelX", number] = 3, Wl["PixelG", number] = 5 }');
  assert.equal(pixels.readCell(3), 5);
});

test("a component reacts to every write of a wirelink, also of the same value", async () => {
  const world = createWorld();
  const disk = await world.spawnEntity("gmod_wire_dhdd");
  const { run } = await link(world, disk, "", 'if (~Run) { Wl["Clear", number] = 1 }');
  for (let i = 0; i < 2; i += 1) {
    disk.writeCell(5, 1);
    run();
    assert.equal(disk.readCell(5), 0);
  }
});

test("the entity of a component goes together with it", async () => {
  const world = createWorld();
  for (const className of ENTITY_CLASSES.keys()) {
    const entity = await world.spawnEntity(className);
    const { chip, run, env } = await link(world, entity, "Valid Linked", `Ent = Wl:entity()
Valid = Ent:isValid()
Linked = Wl ? 1 : 0`);
    const { entIndex } = entity;
    assert.deepEqual([env.Valid, env.Linked], [1, 1], className);

    world.removeEntity(entity.id);
    chip.setInput("Wl", entity, world); // a chip may have kept it in a variable
    run();
    assert.deepEqual([env.Valid, env.Linked], [0, 0], className);
    assert.equal(entity.valid, false, className);
    assert.equal(world.entityWorld.getById(entIndex), null, className);
  }
});

test("only entities with cells are hi-speed devices", async () => {
  const world = createWorld();
  const isHiSpeed = async (className) => {
    const { env } = await link(world, await world.spawnEntity(className), "Is Cell", "Is = Wl:isHiSpeed(), Cell = Wl[1]");
    assert.equal(env.Cell, 0, className);
    return env.Is;
  };
  for (const className of ["gmod_wire_dhdd", "gmod_wire_keyboard", "gmod_wire_plug", "gmod_wire_value"]) {
    assert.equal(await isHiSpeed(className), 1, className);
  }
  for (const className of ["gmod_wire_button", "gmod_wire_egp"]) assert.equal(await isHiSpeed(className), 0, className);
});

test("what a wirelink writes into a socket is read from its plug, and the other way round", async () => {
  const world = createWorld();
  const socket = await world.spawnEntity("gmod_wire_socket");
  const plug = await world.spawnEntity("gmod_wire_plug");
  const [atSocket, atPlug] = [
    await link(world, socket, "Cell Ok", "Ok = Wl:writeCell(3, 7), Cell = Wl[3]"),
    await link(world, plug, "Cell Ok", "Ok = Wl:writeCell(3, 9), Cell = Wl[3]")
  ];
  assert.deepEqual([atSocket.env.Ok, atPlug.env.Ok], [0, 0], "nothing is plugged in");
  world.linkPlug(socket.id, plug.id);
  atSocket.run();
  atPlug.run();
  atSocket.run();
  assert.deepEqual([atSocket.env.Ok, atSocket.env.Cell], [1, 9]);
  assert.deepEqual([atPlug.env.Ok, atPlug.env.Cell], [1, 7]);
});

test("the wirelink stays when an entity gets other ports", async () => {
  const world = createWorld();
  for (const [className, patch] of [
    ["gmod_wire_button", { entityout: true }], ["gmod_wire_socket", { arrayInput: true }], ["gmod_wire_plug", { arrayInput: true }]
  ]) {
    const entity = await world.spawnEntity(className, { config: { wirelinkOutput: true } });
    assert.equal([...entity.outputs.keys()].at(-1), "Wirelink", className);
    entity.updateConfig(patch, world);
    assert.equal(entity.outputs.get("Wirelink").value, entity, className);
    assert.equal(entity.getDupeSpawnData().config.wirelinkOutput, true, className);
    world.setSpecialOutput(entity.id, "Wirelink", false);
    assert.equal("wirelinkOutput" in entity.getDupeSpawnData().config, false, className);
  }
});

test("a button gives the player who presses it", async () => {
  const world = createWorld();
  const button = await world.spawnEntity("gmod_wire_button", { config: { entityout: true } });
  const read = () => ["Out", "EntID", "Entity"].map((name) => button.outputs.get(name).value);
  button.pressDown(world);
  assert.deepEqual(read().slice(0, 2), [1, world.localPlayer.entIndex]);
  assert.equal(read()[2], world.localPlayer);
  button.pressUp(world);
  assert.deepEqual(read(), [0, 0, null]);
});
