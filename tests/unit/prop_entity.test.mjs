import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { BaseEntity } from "../../js/entities/base_entity.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";

test("prop exposes a non-physical entity to E2 and cleans it up on removal", async () => {
  const soundCalls = [];
  const registry = createCoreRegistry({
    sound: {
      emit: (entity, path) => soundCalls.push(["emit", entity, path]),
      stopEmitted: (entity, path) => soundCalls.push(["stop", entity, path])
    }
  });
  const world = new CircuitWorld(ENTITY_CLASSES, { entityWorld: registry.world.entities });
  const prop = await world.spawnEntity("prop_physics", {
    id: "prop-test"
  });
  const entity = prop.outputs.get("Entity").value;
  const reader = new BaseEntity({ id: "reader" });
  reader.defineInput("Target", "e");
  world.entities.set(reader.id, reader);
  world.connect(prop.id, "Entity", reader.id, "Target");

  assert.equal(reader.inputs.get("Target").value, entity);
  assert.equal(entity, prop);
  assert.equal(entity.model, "");
  assert.equal(entity.solid, 0);
  assert.equal(entity.gravity, false);

  const chip = await createChip(`
event chat(Target:entity, Said:string, Team:number) {
  Target:setColor(255, 20, 30)
  Target:emitSound("test.wav")
  Target:emitSoundStop("test.wav")
}
`, registry);
  chip.executeEvent("chat", [entity, "", 0]);

  assert.deepEqual(entity.color, { r: 255, g: 20, b: 30, a: 255 });
  assert.deepEqual(soundCalls, [
    ["emit", entity, "test.wav"],
    ["stop", entity, "test.wav"]
  ]);

  world.removeEntity(prop.id);
  assert.equal(registry.world.entities.getById(entity.id), null);
});
