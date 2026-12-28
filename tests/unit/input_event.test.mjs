import test from "node:test";
import assert from "node:assert/strict";
import { createE2Table } from "../../js/wire/types.js";
import { BaseEntity } from "../../js/entities/base_entity.js";
import { createTestCircuit } from "./test_circuit.mjs";

test("changed wired inputs trigger E2 input events once", async () => {
  const { world, registry, spawnChip, step } = createTestCircuit();
  const entity = await spawnChip(`
@inputs A:number Data:table
@outputs Out:number
@persist Count:number
event input(InputName:string) {
  Count++
  Out = A
}
`);
  const { chip } = entity;
  const data = createE2Table();
  const source = new BaseEntity({ id: "input-source" });
  source.defineOutput("Data", "t", data);
  world.entities.set(source.id, source);
  source.initialize(world);
  world.connect(source.id, "Data", entity.id, "Data");
  entity.setInput("A", 12);
  entity.setInput("A", 15);
  entity.setInput("A", 15);

  assert.equal(chip.vars.Count, 3);
  assert.equal(entity.outputs.get("Out").value, 15);
  step();
  assert.equal(chip.vars.Count, 3);

  const setTableValue = registry.operators.get("indexset(t,s,n)");
  assert.equal(typeof setTableValue?.fn, "function");
  setTableValue.fn(chip.context, data, "key", 1);
  source.setOutput("Data", data);
  assert.equal(chip.vars.Count, 4, "a table always triggers");
  world.propagateWires();
  assert.equal(chip.vars.Count, 4, "the input has it already");

  entity.setInput("A", 18);
  assert.equal(chip.vars.Count, 5);
  assert.equal(entity.outputs.get("Out").value, 18);
});
