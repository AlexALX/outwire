import test from "node:test";
import assert from "node:assert/strict";
import { importBlueprint } from "../../js/circuit/blueprint.js";
import { copyNodes, moveCopy } from "../../js/ui/nodes/node_clipboard.js";
import { createTestCircuit } from "./test_circuit.mjs";

const getCardBox = (world) => (id) => ({ ...world.nodes.get(id).position, width: 200, height: 100 });

async function paste(world, copy) {
  const { errors, idMap } = await importBlueprint(world, copy, { clearExisting: false });
  assert.deepEqual(errors, []);
  return copy.ids.map((id) => world.entities.get(idMap.get(id)));
}

test("nodes are copied with the wires between them and keep their places", async () => {
  const { world } = createTestCircuit();
  const spawn = (className, x, y, options) => world.spawnEntity(className, { node: { position: { x, y } }, ...options });
  const button = await spawn("gmod_wire_button", 300, 50);
  const chip = await spawn("gmod_wire_expression2", 600, 0, {
    config: { code: "@name Copied\n@inputs A\n@outputs B\nB = A + 1" }
  });
  const other = await spawn("gmod_wire_button", 0, 0);
  const socket = await spawn("gmod_wire_socket", 300, 400);
  const plug = await spawn("gmod_wire_plug", 600, 400);
  world.connect(button.id, "Out", chip.id, "A");
  world.connect(chip.id, "B", plug.id, "A");
  world.connect(other.id, "Out", plug.id, "B");
  world.linkPlug(socket.id, plug.id);

  const copy = copyNodes(world, [plug, chip, button, socket], getCardBox(world));
  assert.deepEqual(copy.box, { x: 300, y: 0, width: 500, height: 500 });
  assert.equal(copy.wires.length, 2);

  const [newPlug, newChip, newButton, newSocket] = await paste(world, moveCopy(copy, { x: 1000, y: 10 }));
  const getPlace = ({ id }) => world.nodes.get(id).position;
  assert.deepEqual([newButton, newChip, newSocket, newPlug].map(getPlace), [
    { x: 1000, y: 60 }, { x: 1300, y: 10 }, { x: 1000, y: 410 }, { x: 1300, y: 410 }
  ]);
  assert.deepEqual(getPlace(button), { x: 300, y: 50 });
  assert.equal(newSocket.linkedPlugId, newPlug.id);
  assert.equal(socket.linkedPlugId, plug.id);

  // The copies are wired to each other and to nothing else
  assert.equal(world.wires.size, 5);
  newButton.pressDown(world);
  assert.equal(newChip.getName(), "Copied");
  assert.equal(newSocket.outputs.get("A").value, 2);
  assert.equal(socket.outputs.get("A").value, 1);
  other.pressDown(world);
  assert.equal(socket.outputs.get("B").value, 1);
  assert.equal(newSocket.outputs.get("B").value, 0);
});

test("a copy can be moved and pasted again without changing the first one", async () => {
  const { world } = createTestCircuit();
  const button = await world.spawnEntity("gmod_wire_button", { node: { position: { x: 5, y: 5 } } });
  const copy = copyNodes(world, [button], getCardBox(world));
  const moved = moveCopy(copy, { x: 45, y: 45 });
  world.removeEntity(button.id);

  await paste(world, moved);
  await paste(world, moveCopy(moved, { x: 85, y: 85 }));
  assert.deepEqual(copy.entities[0].node.position, { x: 5, y: 5 });
  assert.deepEqual([...world.nodes.values()].map(({ position }) => position), [{ x: 45, y: 45 }, { x: 85, y: 85 }]);
});
