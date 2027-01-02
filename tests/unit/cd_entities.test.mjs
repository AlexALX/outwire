import test from "node:test";
import assert from "node:assert/strict";
import { createChip } from "../../js/expression2/chip/chip.js";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { createTestCircuit } from "./test_circuit.mjs";

/** A disc lying flat at z = 0 and a ray under it, `offset` units from the centre. */
async function createReader({ offset = 22, disc = {}, ray = {} } = {}) {
  const { registry, world } = createTestCircuit();
  const disk = await world.spawnEntity("gmod_wire_cd_disk", { config: disc });
  const reader = await world.spawnEntity("gmod_wire_cd_ray", { config: ray });
  disk.resetPlacement([0, 0, 0]);
  reader.resetPlacement([0, offset, -20]);
  const spin = (degrees) => {
    disk.angles[1] += degrees;
    disk.angVel = [0, degrees * 20, 0];
    world.step(50);
  };
  const cell = (address) => reader.readCell(address);
  const write = (address, value) => reader.writeCell(address, value);
  return { registry, world, disk, reader, spin, cell, write };
}

test("CD Ray fills its registers from the disc under the beam", async () => {
  const { world, reader, disk, cell } = await createReader();
  world.step(50);
  assert.deepEqual([4, 3, 5].map(cell), [5, 15, 0]); // track, sector, stack
  assert.equal(cell(2), disk.geometry.trackSectors.get(5) + 15);
  assert.equal(cell(6), cell(2) * 512);
  assert.deepEqual([25, 26, 27, 28, 29].map(cell), [4, disk.geometry.sectors, 8, 2, 512]);
  assert.equal(cell(32), disk.entIndex);
  assert.equal(reader.outputs.get("Track").value, 5);
  assert.equal(reader.outputs.get("LocalSector").value, 15);

  // Too close to the centre: no position, but the disc is still there
  reader.pos[1] = 7;
  world.step(50);
  assert.deepEqual([4, 3, 7, 25].map(cell), [0, 0, 0, 4]);

  // Out of range: nothing at all
  reader.pos[1] = 22;
  reader.triggerInput("Range", 10, world);
  world.step(50);
  assert.deepEqual([4, 25, 26, 32].map(cell), [0, 0, 0, 0]);
});

test("a wirelink write to Range works even when the value of the port is the same", async () => {
  const { registry, world, reader, cell } = await createReader();
  world.step(50);
  assert.equal(cell(4), 5);
  const chip = await createChip(
    '@inputs Reader:wirelink\nReader["Range", number] = 0',
    registry,
    { inputs: { Reader: reader } }
  );
  world.step(50);
  assert.equal(reader.beamLength, 0);
  assert.equal(cell(4), 0);
  chip.stop();
});

test("CD Ray writes its buffer and reads it back from the same sector", async () => {
  const { world, disk, reader, cell, write } = await createReader();
  write(512, 11);
  write(600, 22);
  write(0, 1); // write ray
  write(12, 1);
  write(13, 15);
  write(14, 5);
  write(8, 1);
  world.step(50);
  assert.equal(cell(8), 0);
  assert.equal(disk.readSector(15, 5, 0)[88], 22);
  assert.equal(reader.getBeamMode(), "write");

  write(512, 0);
  write(600, 0);
  write(0, 0);
  write(1, 1);
  write(8, 1); // does the job at once, the ray already stands on the sector
  assert.equal(cell(8), 0);
  assert.equal(cell(512), 11);
  assert.equal(cell(600), 22);
  assert.equal(reader.getBeamMode(), "read");
  world.step(50);
  assert.equal(reader.outputs.get("Data").value, 11);
});

test("a job waits for its sector and for its track", async () => {
  const { world, reader, cell, write } = await createReader();
  write(1, 1);
  write(12, 1);
  write(13, 3);
  write(14, 5);
  write(8, 1);
  world.step(50);
  assert.equal(cell(8), 1);
  reader.pos[1] = 26; // track 6
  world.step(50);
  assert.equal(cell(8), 1);
});

for (const direction of [-1, 1]) {
  test(`a fast disc does not skip the sector (direction ${direction})`, async () => {
    const { disk, cell, write, spin } = await createReader();
    for (let sector = 0; sector < 32; sector += 1) disk.writeSector(sector, 5, 0, [100 + sector]);
    write(1, 1);
    write(12, 1);
    write(14, 5);
    for (const sector of [0, 7, 31, 30, 16]) {
      write(13, sector);
      write(8, 1);
      let steps = 0;
      while (cell(8) !== 0 && steps < 9) {
        spin(direction * 47); // about seven sectors at once
        steps += 1;
      }
      assert.ok(steps < 9, `sector ${sector} was not found in one turn`);
      assert.equal(cell(512), 100 + sector);
    }
  });
}

test("CD Lock grabs a free disc and carries it", async () => {
  const { registry, world } = createTestCircuit();
  const lock = await world.spawnEntity("gmod_wire_cd_lock");
  const disk = await world.spawnEntity("gmod_wire_cd_disk", { node: { position: { x: 500, y: 120 } } });
  world.step(50);
  assert.equal(lock.outputs.get("Locked").value, 0);

  disk.pos = lock.pos.map((v) => v + 5);
  world.step(50);
  assert.equal(lock.outputs.get("Locked").value, 1);
  assert.equal(lock.outputs.get("DiskEntity").value, disk);
  assert.deepEqual(disk.pos, lock.pos);
  lock.angles = [0, 30, 0];
  world.step(50);
  assert.deepEqual(disk.angles, [0, 30, 0]);

  const [noCollide, weld] = registry.world.constraints.getConstraintsFor(lock);
  assert.equal(noCollide.type, "NoCollide");
  assert.equal(weld.type, "Weld");
  assert.deepEqual([weld.ent1, weld.ent2], [lock, disk]);

  // Disable lets it go, and the lock waits two seconds before it grabs again
  lock.setInput("Disable", 1, world);
  assert.equal(lock.outputs.get("Locked").value, 0);
  assert.equal(registry.world.constraints.constraints.length, 0);
  lock.setInput("Disable", 0, world);
  for (let i = 0; i < 39; i += 1) world.step(50);
  assert.equal(lock.disk, null);
  world.step(50);
  assert.equal(lock.disk, disk);

  world.removeEntity(disk.id);
  assert.equal(lock.outputs.get("DiskEntity").value, null);
});

test("Hydraulic measures the distance and keeps the target length", async () => {
  const { world } = createTestCircuit();
  const base = await world.spawnEntity("prop_physics");
  const ray = await world.spawnEntity("gmod_wire_cd_ray", { config: { pos: [0, 30, 0] } });
  for (const part of [base, ray]) part.resetPlacement([0, 0, 0]);
  const hydraulic = await world.spawnEntity("gmod_wire_hydraulic", {
    config: { lpos1: [0, 0, 4], lpos2: [0, 0, 4], homeLengthOutput: true }
  });
  const out = (name) => hydraulic.outputs.get(name).value;
  hydraulic.setConstraint(ray, base);
  assert.equal(out("Length"), 30);
  assert.equal(out("Target Length"), 30);
  assert.equal(out("HomeLength"), 30);
  assert.deepEqual([out("Constant"), out("Damping")], [100, 20]); // the lighter prop has mass 1

  hydraulic.setInput("Length", 25, world);
  assert.equal(hydraulic.targetLength, 25);
  hydraulic.setInput("Length", -5, world);
  assert.equal(hydraulic.targetLength, 1);
  hydraulic.config.negate = true;
  hydraulic.setInput("Length", -40, world);
  assert.equal(hydraulic.targetLength, 40);

  hydraulic.setInput("Out", 1, world);
  world.step(500);
  assert.equal(out("Target Length"), 48); // 16 units per second
  world.step(50);
  assert.equal(out("HomeLength"), -30);
});

test("a dupe keeps the disc data, and hydraulics find their ends", async () => {
  const { world } = createTestCircuit();
  const disk = await world.spawnEntity("gmod_wire_cd_disk", {
    config: { precision: 2, skin: 3, color: "#5f97e6" }
  });
  disk.writeSector(1, 6, 1, [5, 0, 6]);
  const a = await world.spawnEntity("prop_physics", { config: { pos: [0, 10, 0] } });
  const b = await world.spawnEntity("prop_physics", { config: { pos: [0, 0, 0] } });
  const hydraulic = await world.spawnEntity("gmod_wire_hydraulic", { config: { speed: 4 } });
  hydraulic.setConstraint(a, b);

  const dupe = JSON.parse(JSON.stringify(exportBlueprint(world)));
  const { world: other } = createTestCircuit();
  const { errors, idMap } = await importBlueprint(other, dupe, { clearExisting: false });
  assert.deepEqual(errors, []);
  const get = (entity) => other.entities.get(idMap.get(entity.id));
  assert.equal(get(disk).geometry.stacks, 2);
  assert.equal(get(disk).config.color, "#5f97e6");
  assert.equal(get(disk).skin, 3);
  assert.deepEqual(get(disk).readSector(1, 6, 1), [5, 0, 6]);
  assert.deepEqual(get(hydraulic).linked, [get(a), get(b)]);
  assert.equal(get(hydraulic).config.speed, 4);
});
