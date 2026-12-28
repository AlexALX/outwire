import test from "node:test";
import assert from "node:assert/strict";
import { importBlueprint } from "../../js/circuit/blueprint.js";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { ALX_DISC_TYPES, ALX_DRIVES } from "../../js/libs/alx_pc/drives.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { CircuitHistory } from "../../js/ui/nodes/circuit_history.js";
import { createTestCircuit } from "./test_circuit.mjs";

function createCircuit() {
  const { world } = createTestCircuit({}, new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]));
  const history = new CircuitHistory({
    world,
    restore: async (nodes) => {
      const { errors } = await importBlueprint(world, nodes, { clearExisting: false, keepNumbers: true });
      assert.deepEqual(errors, []);
    }
  });
  const spawn = (className, x = 0, options = {}) => world.spawnEntity(className, { node: { position: { x, y: 0 } }, ...options });
  const remove = (...entities) => history.track(() => entities.forEach(({ id }) => world.removeEntity(id)), entities);
  const getX = ({ id }) => world.nodes.get(id).position.x;
  return { world, history, spawn, remove, getX };
}

const getIds = (entities) => entities?.map(({ id }) => id);

test("a card goes back and forth, and a new change ends the way forward", async () => {
  const { world, history, spawn, getX } = createCircuit();
  const [a, b] = [await spawn("gmod_wire_button", 1), await spawn("gmod_wire_button", 2)];
  const move = (entity, x) => {
    const end = history.begin([entity.id]);
    world.updateNode(entity.id, { position: { x: x / 2, y: 0 } }, { isDragging: true });
    world.updateNode(entity.id, { position: { x, y: 0 } });
    end();
  };
  move(a, 10);
  move(b, 20);
  move(b, 20); // it is there already

  assert.deepEqual(await history.undo(), [b]);
  assert.deepEqual([getX(a), getX(b)], [10, 2]);
  assert.deepEqual(await history.undo(), [a]);
  assert.equal(await history.undo(), null);
  assert.deepEqual([getX(a), getX(b)], [1, 2]);
  assert.deepEqual(a.worldOrigin, [2, 0, 64]); // the entity follows its card
  await history.redo();
  assert.deepEqual([getX(a), getX(b)], [10, 2]);

  move(a, 30);
  assert.equal(await history.redo(), null);
  await history.undo();
  assert.equal(getX(a), 10);
});

test("the buttons learn whether there is a way back or forward", async () => {
  const { history, spawn } = createCircuit();
  const states = [];
  history.onChange = () => states.push([history.canUndo, history.canRedo]);
  history.addCreated([await spawn("gmod_wire_button")]);
  await history.undo();
  await history.undo(); // nothing is left
  await history.redo();
  history.clear();
  assert.deepEqual(states, [[true, false], [false, true], [false, true], [true, false], [false, false]]);
});

test("removed nodes come back with their numbers, wires and variables", async () => {
  const { world, history, spawn, remove, getX } = createCircuit();
  const button = await spawn("gmod_wire_button", 0);
  const chip = await spawn("gmod_wire_expression2", 300, {
    config: { code: "@name Counter\n@inputs A\n@outputs B\n@persist Runs\nRuns += A\nB = Runs" }
  });
  const target = await spawn("gmod_wire_expression2", 600, { config: { code: "@inputs B\n@outputs Got\nGot = B" } });
  world.connect(button.id, "Out", chip.id, "A");
  world.connect(chip.id, "B", target.id, "B");
  button.pressDown(world);
  assert.equal(target.outputs.get("Got").value, 1);

  remove(chip);
  assert.equal(world.wires.size, 0);
  assert.equal(target.outputs.get("Got").value, 0);
  const other = await spawn("gmod_wire_button"); // does not take the number of the chip

  assert.deepEqual(getIds(await history.undo()), [chip.id]);
  const back = world.entities.get(chip.id);
  assert.notEqual(back, chip);
  assert.equal(back.entIndex, chip.entIndex);
  assert.notEqual(other.entIndex, chip.entIndex);
  assert.equal(world.entityWorld.getById(chip.entIndex), back);
  assert.equal(back.getName(), "Counter");
  assert.equal(getX(back), 300);
  assert.equal(world.wires.size, 2);
  assert.ok(target.outputs.get("Got").value >= 1); // it went on counting

  await history.redo();
  assert.equal(world.entities.has(chip.id), false);
  assert.equal(world.wires.size, 0);
  await history.undo();
  assert.equal(world.wires.size, 2);
});

test("steps before a removal still find their nodes after it was undone", async () => {
  const { world, history, spawn, remove } = createCircuit();
  const [a, b] = [await spawn("gmod_wire_button"), await spawn("gmod_wire_button")];
  const chip = await spawn("gmod_wire_expression2", 0, { config: { code: "@inputs A" } });
  const wire = history.track(() => world.connect(a.id, "Out", chip.id, "A"));
  remove(a, b);
  await history.undo();
  assert.deepEqual([...world.wires.keys()], [wire.id]);
  assert.deepEqual(await history.undo(), []);
  assert.equal(world.wires.size, 0);
  await history.redo();
  await history.redo();
  assert.deepEqual([...world.entities.keys()], [chip.id]);
});

test("new nodes are removed and come back", async () => {
  const { world, history, spawn } = createCircuit();
  const old = await spawn("gmod_wire_button");
  const chip = await spawn("gmod_wire_expression2", 0, { config: { code: "@inputs A" } });
  history.addCreated([chip]);
  history.track(() => world.connect(old.id, "Out", chip.id, "A"));

  await history.undo();
  assert.deepEqual(await history.undo(), []);
  assert.deepEqual([...world.entities.keys()], [old.id]);
  assert.deepEqual(getIds(await history.redo()), [chip.id]);
  await history.redo();
  assert.equal(world.wires.size, 1);
});

test("plugs are pulled out, put back and removed", async () => {
  const { world, history, spawn, remove, getX } = createCircuit();
  const socket = await spawn("gmod_wire_socket", 0);
  const plug = await spawn("gmod_wire_plug", 288);
  world.linkPlug(socket.id, plug.id);

  const end = history.begin([plug.id]);
  world.unlinkPlugByPlugId(plug.id);
  world.updateNode(plug.id, { position: { x: 900, y: 0 } });
  end();
  await history.undo(); // at once, while the socket would not take it from the mouse
  assert.equal(socket.linkedPlugId, plug.id);
  assert.equal(getX(plug), 288);
  await history.redo();
  assert.equal(socket.linkedPlugId, null);
  assert.equal(getX(plug), 900);
  await history.undo();

  for (const entity of [plug, socket]) {
    remove(world.entities.get(entity.id));
    assert.equal(world.plugLinks.size, 0);
    await history.undo();
    assert.equal(world.entities.get(socket.id).linkedPlugId, plug.id);
    assert.equal(world.entities.get(plug.id).linkedSocketId, socket.id);
  }
});

test("a drive comes back with its parts and its disc", async () => {
  const { world, history, spawn, remove } = createCircuit();
  const drive = await spawn("cd_drive", 1000);
  const [preset] = ALX_DRIVES;
  await drive.setParts(preset.createParts(), world);
  const disc = await spawn("gmod_wire_cd_disk", 100, {
    config: ALX_DISC_TYPES.find(({ name }) => name === preset.disc).settings
  });
  const button = await spawn("gmod_wire_button");
  const parts = getIds(drive.parts);
  const count = world.entities.size;

  const end = history.begin([disc.id]);
  assert.equal(drive.take(disc, world), true);
  end();
  await history.undo();
  assert.equal(drive.disc, null);
  assert.equal(disc.hostNodeId, null);
  assert.equal(world.nodes.get(disc.id).position.x, 100);
  await history.redo();
  assert.equal(drive.disc, disc);

  // The disc stays when its drive is removed
  remove(drive, button);
  assert.equal(world.entities.size, 1);
  await history.undo();
  const back = world.entities.get(drive.id);
  assert.equal(world.entities.size, count);
  assert.deepEqual(getIds(back.parts), parts);
  assert.equal(back.disc, disc);
  assert.equal(disc.hostNodeId, drive.id);

  // The other way round
  remove(disc);
  world.step(15);
  assert.equal(back.disc, null);
  await history.undo();
  assert.equal(back.disc?.id, disc.id);
});

test("a wire that took the place of another one gives it back", async () => {
  const { world, history, spawn } = createCircuit();
  const [a, b] = [await spawn("gmod_wire_button"), await spawn("gmod_wire_button")];
  const gate = await spawn("gmod_wire_gate", 300, { config: { action: "identity" } });
  const getSource = () => world.getInputSource(gate.id, "A");
  history.track(() => world.connect(a.id, "Out", gate.id, "A"));
  history.track(() => world.connect(b.id, "Out", gate.id, "A"));
  assert.deepEqual([getSource(), world.wires.size], [b, 1]);
  await history.undo();
  assert.deepEqual([getSource(), world.wires.size], [a, 1]);
  await history.undo();
  assert.equal(world.wires.size, 0);
  await history.redo();
  await history.redo();
  assert.deepEqual([getSource(), world.wires.size], [b, 1]);
});

test("another gate and the wires that it has lost", async () => {
  const { world, history, spawn } = createCircuit();
  const button = await spawn("gmod_wire_button");
  const gate = await spawn("gmod_wire_gate", 300, { config: { action: "+" } });
  world.connect(button.id, "Out", gate.id, "A");
  world.connect(button.id, "Out", gate.id, "C");
  button.pressDown(world);
  const look = () => [gate.config.action, world.wires.size, gate.outputs.get("Out").value + 0]; // no -0

  history.track(() => gate.setAction("negate"));
  assert.deepEqual(look(), ["negate", 1, -1]);
  history.track(() => gate.setAction("vector_mag"));
  assert.deepEqual(look(), ["vector_mag", 0, 0]);

  assert.deepEqual(await history.undo(), [gate]);
  assert.deepEqual(look(), ["negate", 1, -1]);
  await history.undo();
  assert.deepEqual(look(), ["+", 2, 2]);
  await history.redo();
  await history.redo();
  assert.deepEqual(look(), ["vector_mag", 0, 0]);
});

test("steps that have nothing left to do are skipped", async () => {
  const { world, history, spawn, getX } = createCircuit();
  const [a, b] = [await spawn("gmod_wire_button", 1), await spawn("gmod_wire_button", 2)];
  const chip = await spawn("gmod_wire_expression2", 0, { config: { code: "@inputs A" } });
  history.track(() => world.updateNode(a.id, { position: { x: 10, y: 0 } }));
  history.track(() => world.connect(a.id, "Out", chip.id, "A"));
  history.track(() => world.updateNode(b.id, { position: { x: 20, y: 0 } }));
  history.track(() => {}); // is no step

  // Not by the user: chips can do that
  world.removeEntity(b.id);
  world.disconnect([...world.wires.keys()][0]);
  assert.deepEqual(await history.undo(), [a]);
  assert.equal(getX(a), 1);
});

test("the history has an end and forgets everything with another circuit", async () => {
  const { world, history, spawn, getX } = createCircuit();
  const button = await spawn("gmod_wire_button", 0);
  for (let x = 1; x <= 60; x++) history.track(() => world.updateNode(button.id, { position: { x, y: 0 } }));
  while (await history.undo());
  assert.equal(getX(button), 10);
  history.clear();
  assert.equal(await history.redo(), null);
});
