import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { createTestCircuit } from "./test_circuit.mjs";

const INDICATOR = "gmod_wire_indicator";
const getColor = ({ color: { r, g, b, a } }) => [r, g, b, a];

test("an indicator goes from color A to color B", async () => {
  const { world } = createTestCircuit();
  const lamp = await world.spawnEntity(INDICATOR);
  assert.deepEqual([[...lamp.inputs.keys()], [...lamp.outputs.keys()]], [["A"], []]);
  assert.deepEqual(getColor(lamp), [255, 0, 0, 255]);

  for (const [value, color] of [
    [1, [0, 255, 0, 255]],
    [0.5, [127, 127, 0, 255]],
    [-7, [255, 0, 0, 255]],
    [100, [0, 255, 0, 255]]
  ]) {
    lamp.setInput("A", value);
    assert.deepEqual(getColor(lamp), color, `for ${value}`);
  }
});

test("the settings of an indicator", async () => {
  const { world } = createTestCircuit();
  const lamp = await world.spawnEntity(INDICATOR, {
    config: { a: 10, aColor: "#000000", aAlpha: 0, b: -10, bColor: "#1D00FF", bAlpha: 999 }
  });
  assert.deepEqual(getColor(lamp), [0, 0, 0, 0]); // value A until the input changes
  lamp.setInput("A", -10);
  assert.deepEqual(getColor(lamp), [29, 0, 255, 255]);

  lamp.updateConfig({ bColor: "#ffbf00" });
  assert.deepEqual(getColor(lamp), [255, 191, 0, 255]);
  lamp.updateConfig({ a: -10 }); // A and B are the same value
  assert.deepEqual(getColor(lamp), [0, 0, 0, 0]);
});

test("E2 lights an indicator and sees its color", async () => {
  const { world, spawnChip } = createTestCircuit();
  const lamp = await world.spawnEntity(INDICATOR);
  world.setSpecialOutput(lamp.id, "Wirelink", true);
  const chip = await spawnChip(`@inputs Wl:wirelink Run
@outputs Color:vector
if (Run == 1) { Wl["A", number] = 1 }
if (Run == 2) { Color = Wl:entity():getColor() }`);
  world.connect(lamp.id, "Wirelink", chip.id, "Wl");
  chip.setInput("Run", 1); // the input gets its value after the execution
  chip.setInput("Run", 2);
  assert.equal(chip.lastError, "");
  const { x, y, z } = chip.outputs.get("Color").value;
  assert.deepEqual([x, y, z], [0, 255, 0]);
});

test("a blueprint keeps the settings of an indicator", async () => {
  const source = createTestCircuit();
  const button = await source.world.spawnEntity("gmod_wire_button", { config: { toggle: true, toggledOn: true } });
  const lamp = await source.world.spawnEntity(INDICATOR, { config: { bColor: "#ffbf00" } });
  source.world.connect(button.id, "Out", lamp.id, "A");

  const { world } = createTestCircuit();
  const { errors } = await importBlueprint(world, JSON.stringify(exportBlueprint(source.world)));
  assert.deepEqual(errors, []);
  const pasted = [...world.entities.values()].find(({ className }) => className === INDICATOR);
  assert.deepEqual(pasted.config, lamp.config);
  assert.deepEqual(getColor(pasted), [255, 191, 0, 255]);
});
