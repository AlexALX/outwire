import test from "node:test";
import assert from "node:assert/strict";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { CircuitHistory } from "../../js/ui/nodes/circuit_history.js";
import { UnsavedChanges } from "../../js/ui/common/unsaved_changes.js";
import { createTestCircuit } from "./test_circuit.mjs";

const isAsked = (page) => !page.dispatchEvent(new Event("beforeunload", { cancelable: true }));

test("the browser asks only if there are changes that are not saved", () => {
  const page = new EventTarget();
  let canLose = true;
  const unsaved = new UnsavedChanges(page, () => canLose);
  assert.equal(isAsked(page), false);
  unsaved.mark();
  unsaved.mark();
  assert.equal(isAsked(page), true);
  canLose = false;
  assert.equal(isAsked(page), false, "nothing can get lost");
  canLose = true;
  unsaved.clear();
  assert.equal(isAsked(page), false);
});

test("steps of the user are changes, also undo, but not what chips do or another circuit", async () => {
  const { world } = createTestCircuit({}, new Map(ENTITY_CLASSES));
  const history = new CircuitHistory({ world, restore: async () => {} });
  let steps = 0;
  history.onStep = () => { steps += 1; };
  const button = await world.spawnEntity("gmod_wire_button", { node: { position: { x: 0, y: 0 } } });
  const move = (x) => world.updateNode(button.id, { position: { x, y: 0 } });
  move(5);
  assert.equal(steps, 0);
  history.track(() => move(10));
  history.track(() => move(10)); // it is there already
  assert.equal(steps, 1);
  await history.undo();
  assert.equal(steps, 2);
  await history.undo(); // there is nothing to do
  history.clear();
  assert.equal(steps, 2);
});
