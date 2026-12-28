import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { CircuitHistory } from "../../js/ui/nodes/circuit_history.js";
import { copyNodes } from "../../js/ui/nodes/node_clipboard.js";
import { createTestCircuit } from "./test_circuit.mjs";

const RADIO = "gmod_wire_twoway_radio";
const getOutputs = (radio) => [...radio.outputs.values()].map(({ value }) => value);
const getRadios = (world) => [...world.entities.values()].filter(({ className }) => className === RADIO);

async function createRadios(count) {
  const { world, ...circuit } = createTestCircuit();
  const radios = [];
  for (let i = 0; i < count; i++) radios.push(await world.spawnEntity(RADIO));
  return { ...circuit, world, radios };
}

test("paired radios send their inputs to each other", async () => {
  const { radios: [a, b] } = await createRadios(2);
  assert.deepEqual([[...a.inputs.keys()], [...a.outputs.keys()]], [["A", "B", "C", "D"], ["A", "B", "C", "D"]]);
  a.setInput("A", 5);
  b.setInput("D", 7);
  assert.deepEqual(getOutputs(b), [0, 0, 0, 0]);

  assert.equal(a.linkTo(b), true);
  assert.deepEqual([getOutputs(a), getOutputs(b)], [[0, 0, 0, 7], [5, 0, 0, 0]]);
  b.setInput("B", 3);
  assert.deepEqual([getOutputs(a), getOutputs(b)], [[0, 3, 0, 7], [5, 0, 0, 0]]);

  // As in the original they keep what they have received
  b.unlink();
  a.setInput("A", 6);
  assert.deepEqual([a.other, b.other, getOutputs(b)], [null, null, [5, 0, 0, 0]]);
});

test("a radio has one partner", async () => {
  const { world, radios: [a, b, c, d] } = await createRadios(4);
  const button = await world.spawnEntity("gmod_wire_button");
  assert.equal(a.linkTo(a), false);
  assert.equal(a.linkTo(button), false);
  assert.equal(a.linkTo(undefined), false);
  a.linkTo(b);
  c.linkTo(d);
  assert.equal(b.linkTo(a), false);
  assert.deepEqual([a, b, c, d].map(({ pairId }) => pairId), [1, 1, 2, 2]);

  c.linkTo(a);
  assert.deepEqual([a.other, b.other, c.other, d.other], [c, null, a, null]);
  world.removeEntity(a.id);
  assert.equal(c.other, null);
  assert.equal(c.linkTo(a), false);
});

test("the inspector pairs radios", async () => {
  const { world, radios: [a, b, c] } = await createRadios(3);
  b.linkTo(c);
  const [pair] = a.getInspectorActions();
  assert.deepEqual([pair.id, pair.kind, pair.options.map(({ value }) => value)], ["pair", "select", [b.id, c.id]]);
  assert.match(pair.options[0].label, /\(Pair ID: 1\)$/);

  await a.performAction("pair", c.id, { world });
  assert.equal(a.other, c);
  assert.deepEqual(a.getInspectorActions().map(({ id }) => id), ["unpair"]);
  await a.performAction("unpair", null, { world });
  assert.equal(c.other, null);
});

test("blueprints and copies keep pairs of radios", async () => {
  const source = await createRadios(2);
  const [a, b] = source.radios;
  a.linkTo(b);
  const chip = await source.spawnChip("@outputs Data\nData = 42");
  source.world.connect(chip.id, "Data", a.id, "C");

  const { world } = createTestCircuit();
  const { errors } = await importBlueprint(world, JSON.stringify(exportBlueprint(source.world)));
  assert.deepEqual(errors, []);
  const [pastedA, pastedB] = getRadios(world);
  assert.equal(pastedA.other, pastedB);
  assert.deepEqual(getOutputs(pastedB), [0, 0, 42, 0]);

  // A copy of one radio does not take the partner of the other one
  const copy = copyNodes(source.world, [a], () => ({ x: 0, y: 0, width: 10, height: 10 }));
  await importBlueprint(source.world, copy, { clearExisting: false });
  assert.equal(getRadios(source.world).length, 3);
  assert.deepEqual([a.other, getRadios(source.world)[2].other], [b, null]);
});

test("a removed radio gets its partner back", async () => {
  const { world, radios: [a, b] } = await createRadios(2);
  const history = new CircuitHistory({
    world,
    restore: (nodes) => importBlueprint(world, nodes, { clearExisting: false, keepNumbers: true })
  });
  a.linkTo(b);
  b.setInput("A", 9);
  history.track(() => world.removeEntity(a.id), [a]);
  assert.equal(b.other, null);

  await history.undo();
  const back = world.entities.get(a.id);
  assert.equal(b.other, back);
  assert.deepEqual(getOutputs(back), [9, 0, 0, 0]);
});
