import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { createTestCircuit } from "./test_circuit.mjs";

const WATCHER = `@persist Log:string
event entityCreated(Ent:entity) { Log += "+" + Ent:getClass() + ";" }
event entityRemoved(Ent:entity) { Log += "-" + Ent:getClass() + ";" }`;

test("chips see how entities are created and removed", async () => {
  const { registry, world, spawnChip, settle } = createTestCircuit();
  const { vars: env } = await createChip(WATCHER, registry);
  await settle();
  env.Log = "";

  const chip = await spawnChip("@name Chip");
  await chip.compile(world);
  await settle();
  assert.equal(env.Log, "+gmod_wire_expression2;");

  // The entity stays when its code is replaced
  await chip.compile(world);
  await settle();
  assert.equal(env.Log, "+gmod_wire_expression2;");

  world.removeEntity(chip.id);
  assert.equal(env.Log, "+gmod_wire_expression2;-gmod_wire_expression2;");
  assert.equal(chip.valid, false);
  assert.equal(registry.world.entities.getById(chip.entIndex), null);
});

test("entityRemoved runs once, while the entity is still valid", async () => {
  const registry = createCoreRegistry();
  const world = registry.world.entities;
  const { vars: env } = await createChip(`@persist Valid Count
event entityRemoved(Ent:entity) { Count++, Valid = Ent:isValid() }`, registry);
  const ent = world.createEntity();
  world.onRemove.add(() => world.remove(ent));
  assert.equal(world.remove(ent), true);
  assert.equal(world.remove(ent), false);
  assert.deepEqual([env.Count, env.Valid, ent.valid], [1, 1, false]);
});
