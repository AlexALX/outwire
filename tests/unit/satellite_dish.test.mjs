import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { createTestCircuit } from "./test_circuit.mjs";

const DISH = "gmod_wire_data_satellitedish";

test("a satellite dish gives E2 an entity of its class", async () => {
  const { world, spawnChip, step } = createTestCircuit();
  const dish = await world.spawnEntity(DISH);
  const chip = await spawnChip(`@inputs Dish:entity
@outputs Type:string Model:string Name:string
Type = Dish:type()
Model = Dish:model()
Name = Dish:getName()`);
  assert.deepEqual([...dish.inputs.keys(), ...dish.outputs.keys()], ["Entity"]);

  world.connect(dish.id, "Entity", chip.id, "Dish");
  step();
  assert.equal(chip.outputs.get("Type").value, DISH);
  assert.equal(chip.outputs.get("Model").value, "models/props_wasteland/prison_lamp001c.mdl");
  assert.equal(chip.outputs.get("Name").value, "Wire Data Satellite Dish");
});

test("a blueprint keeps the model of a satellite dish and its wire", async () => {
  const source = createTestCircuit();
  const dish = await source.world.spawnEntity(DISH);
  dish.updateConfig({ model: "models/props_rooftop/satellitedish02.mdl" });
  const chip = await source.spawnChip("@inputs Dish:entity");
  source.world.connect(dish.id, "Entity", chip.id, "Dish");

  const { world } = createTestCircuit();
  const { errors } = await importBlueprint(world, JSON.stringify(exportBlueprint(source.world)));
  assert.deepEqual(errors ?? [], []);
  const pasted = [...world.entities.values()].find((entity) => entity.className === DISH);
  assert.equal(pasted.model, "models/props_rooftop/satellitedish02.mdl");
  assert.equal(world.wires.size ?? world.wires.length, 1);
});
