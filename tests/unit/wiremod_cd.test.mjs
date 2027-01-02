// CD Disks, CD Locks and CD Rays while E2 chips run the original code of Wiremod, js/wiremod/lua_part.js. It needs `npm run fetch-wire`, without its files
// nothing is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { stepSpin, UnevenFriction } from "../../js/libs/cd/drive_physics.js";
import { getTurnedInertia } from "../../js/world/entity_methods.js";
import { loadExample } from "./test_circuit.mjs";
import { createSetup, DRIVE_CLASSES } from "./test_drive.mjs";
import { createLuaCircuit, NO_WIREMOD as skip } from "./test_wiremod.mjs";

const TICK = 15;
const getTypes = (world, ent) => world.constraintGraph.getConstraintsFor(ent).map(({ type }) => type);

/** A disc lying flat at z = 0 and a ray under it, as in cd_entities.test.mjs. */
async function createReader(t, options) {
  const circuit = createLuaCircuit(t, options), { world } = circuit;
  const chip = await circuit.chip("@inputs Ray:wirelink\n@outputs Out\nOut = 1");
  const disk = await world.spawnEntity("gmod_wire_cd_disk"), ray = await world.spawnEntity("gmod_wire_cd_ray", { config: { localPosOutput: true } });
  disk.resetPlacement([0, 0, 0]);
  ray.resetPlacement([0, 22, -20]);
  return { ...circuit, chip, disk, ray, cell: (address) => ray.readCell(address), write: (address, value) => ray.writeCell(address, value) };
}

test("a CD Ray of Wiremod reads and writes the disc that the windows show", { skip }, async (t) => {
  const { disk, ray, cell, write, step, problems } = await createReader(t);
  assert.ok(ray.original && disk.original);
  assert.deepEqual([...ray.outputs.keys()], ["Data", "Sector", "LocalSector", "Track", "Stack", "Address", "LocalPos"]);
  step(2);
  assert.deepEqual([4, 3, 5].map(cell), [5, 15, 0]); // track, sector, stack
  assert.deepEqual([25, 26, 27, 28, 29].map(cell), [4, disk.geometry.sectors, 8, 2, 512]);
  assert.equal(cell(2), disk.geometry.trackSectors.get(5) + 15);
  assert.deepEqual([cell(32), ray.outputs.get("Track").value, ray.beam.disk], [disk.entIndex, 5, disk]);

  for (const [address, value] of [[512, 0.1 + 0.2], [600, -22], [0, 1], [12, 1], [13, 15], [14, 5], [8, 1]]) write(address, value);
  step(2);
  assert.equal(cell(8), 0);
  const block = disk.readSector(15, 5, 0);
  assert.deepEqual([block.length, block[0], block[1], block[88]], [89, 0.1 + 0.2, 0, -22]);
  assert.deepEqual([ray.getBeamMode(), ray.color.b, ray.color.r], ["write", 255, 0]);
  assert.deepEqual(ray.jobs.map(({ write: isWrite, sector, track, disk: on }) => [isWrite, sector, track, on]), [[true, 15, 5, disk]]);

  // A window changes the sector
  disk.writeSector(15, 5, 0, [7, 8]);
  for (const [address, value] of [[0, 0], [1, 1], [8, 1]]) write(address, value);
  step(2);
  assert.deepEqual([cell(512), cell(513), cell(600), ray.outputs.get("Data").value, ray.getBeamMode()], [7, 8, 0, 7, "read"]);
  disk.setup({ precision: 2 });
  ray.pos[1] = 100;
  step(2);
  assert.equal(cell(25), 0);
  ray.pos[1] = 22;
  step(2);
  assert.deepEqual([cell(25), cell(4)], [2, 11]);
  assert.deepEqual(problems, []);
});

test("a CD Lock of Wiremod takes a disc and lets it go", { skip }, async (t) => {
  const { world, step, chip, problems } = createLuaCircuit(t);
  await chip("@outputs Out\nOut = 1");
  const lock = await world.spawnEntity("gmod_wire_cd_lock"), disk = await world.spawnEntity("gmod_wire_cd_disk", { node: { position: { x: 500, y: 120 } } });
  step(30);
  assert.equal(lock.outputs.get("Locked").value, 0);
  disk.pos = lock.pos.map((v) => v + 5);
  step(20);
  assert.deepEqual([lock.outputs.get("Locked").value, lock.outputs.get("DiskEntity").value, lock.disk, disk.lock], [1, disk, disk, lock]);
  assert.deepEqual(getTypes(world, lock), ["NoCollide", "Weld"]);
  lock.angles = [0, 30, 0];
  step();
  assert.deepEqual([disk.pos, disk.angles], [lock.pos, [0, 30, 0]]);

  lock.setInput("Disable", 1, world);
  step(2);
  assert.deepEqual([lock.outputs.get("Locked").value, lock.disk, disk.lock, getTypes(world, lock)], [0, null, null, []]);
  lock.setInput("Disable", 0, world);
  step(100);
  assert.equal(lock.disk, null, "two seconds, and up to one more");
  step(110);
  assert.equal(lock.disk, disk);

  lock.releaseDisk(world); // somebody has pulled it out
  assert.deepEqual([lock.outputs.get("DiskEntity").value, disk.lock, getTypes(world, lock)], [null, null, []]);
  assert.ok(lock.waitTime > 1.9 && lock.waitTime <= 2.1);
  step(140);
  assert.deepEqual([lock.disk, lock.waitTime], [disk, 0]);
  world.removeEntity(disk.id);
  step();
  assert.deepEqual([lock.outputs.get("DiskEntity").value, lock.disk], [null, null]);
  world.removeEntity(lock.id);
  step(5);
  assert.deepEqual(problems, []);
});

test("both modes in turn: the disc stays in the lock with its data", { skip }, async (t) => {
  const { world, wiremod, disk, ray, cell, write, step, problems } = await createReader(t, { isLua: false });
  const lock = await world.spawnEntity("gmod_wire_cd_lock");
  lock.resetPlacement([0, 0, 0]);
  step(2);
  assert.equal(lock.disk, disk);
  for (const [address, value] of [[512, 5], [0, 1], [8, 1]]) write(address, value);
  step(2);
  ray.triggerInput("Range", 30, world);
  for (const [runtime, isLua] of [[wiremod, true], [null, false], [wiremod, true]]) {
    await world.setWiremod(runtime);
    assert.deepEqual([Boolean(ray.original), Boolean(lock.original)], [isLua, isLua]);
    assert.deepEqual([lock.disk, disk.lock, lock.outputs.get("Locked").value, lock.waitTime], [disk, lock, 1, 0]);
    assert.deepEqual(getTypes(world, lock), ["NoCollide", "Weld"]);
    step(5);
    assert.deepEqual([cell(4), disk.readSector(15, 5, 0)[0], ray.beamLength], [5, 5, 30]);
  }
  await world.setWiremod(null);
  lock.releaseDisk(world);
  assert.deepEqual(getTypes(world, lock), []);
  assert.deepEqual(problems, []);
});

test("a push turns the gear of a drive as fast in both modes", { skip }, async (t) => {
  const speeds = [];
  for (const isLua of [false, true]) {
    const { world, chip, step, problems } = createLuaCircuit(t, { isLua });
    const gear = await world.spawnEntity("prop_physics");
    gear.frozen = false;
    gear.mass = 200;
    gear.inertia = getTurnedInertia(gear);
    const pusher = await chip("@inputs Wheel:entity\nif (Wheel) { Wheel:applyAngForce(ang(0, -4000, 0)) }");
    pusher.setInput("Wheel", gear, world);
    step();
    assert.deepEqual([pusher.lastError, problems], ["", []]);
    speeds.push(gear.angVel[1]);
  }
  assert.equal(speeds[0], -1);
  assert.ok(Math.abs(speeds[1] - speeds[0]) < 1e-6, String(speeds));
});

test("screens and CD parts run in Lua without a chip too", { skip }, async (t) => {
  const { world, wiremod, problems } = createLuaCircuit(t, { isLua: false });
  const names = ["gmod_wire_cd_ray", "gmod_wire_textscreen"], ents = [];
  for (const name of names) ents.push(await world.spawnEntity(name));
  await world.setWiremod(wiremod);
  assert.ok(wiremod.isStarted && ents.every((ent) => ent.original));
  await world.setWiremod(null);
  assert.ok(ents.every((ent) => !ent.original));
  for (const { id } of ents) world.removeEntity(id);

  await world.setWiremod(wiremod);
  await world.spawnEntity("gmod_wire_button");
  assert.equal(wiremod.isStarted, false, "nothing needs it");
  const disk = await world.spawnEntity("gmod_wire_cd_disk");
  await wiremod.start();
  assert.ok(disk.original);
  await world.setWiremod(null);
  await world.setWiremod(wiremod);
  const closed = world.spawnEntity("gmod_wire_cd_lock");
  await world.setWiremod(null); // before Lua is ready
  await closed;
  assert.deepEqual(problems, []);
});

test("without the files of CD parts they stay those of this project", { skip }, async (t) => {
  const { disk, ray, cell, step, problems } = await createReader(t, {
    changeScripts: (scripts) => { for (const name of ["disk", "lock", "ray"]) scripts.delete(`entities/gmod_wire_cd_${name}.lua`); }
  });
  assert.deepEqual([disk.original, ray.original], [null, null]);
  step(2);
  assert.equal(cell(4), 5);
  assert.deepEqual(problems, []);
});

for (const [name, places] of [["Mini-BD-ROM", [[0, 3, 0], [20, 6, 0]]], ["BDXL-RE", [[0, 5, 0], [40, 9, 1]]]]) {
  test(`${name} works with the original code, chip and drive`, { skip }, async (t) => {
    const circuit = createLuaCircuit(t, { includes: loadExample, classes: DRIVE_CLASSES });
    const { world, drive, disc, read, send, transfer, step } = await createSetup(name, { circuit, tick: TICK, hydraulics: true });
    await send(1, () => read("Types") > 0, 5);
    assert.equal(drive.insertDisc(disc, world), "");
    assert.equal(disc.lock, drive.layout.lock);
    await step(20);
    assert.ok(read("NewDisc") > 0);
    drive.unfreezeRays();
    await send(2, () => read("Status") !== "", 120);
    assert.equal(read("Status"), "OK");
    for (const [i, place] of places.entries()) {
      const ray = drive.layout.rays[place[2]];
      assert.ok(ray.original);
      ray.writeCell(512, 1000 + i);
      await transfer(4, place);
      assert.equal(disc.readSector(...place)[0], 1000 + i);
    }
    for (const [i, place] of places.entries()) {
      await transfer(3, place);
      assert.equal(drive.layout.rays[place[2]].readCell(512), 1000 + i);
    }
    drive.ejectDisc(world);
    assert.deepEqual([disc.lock, disc.hostNodeId], [null, null]);
    assert.equal(drive.insertDisc(disc, world), "");
    assert.ok(drive.lockWait > 1.9);
    await step(150);
    assert.deepEqual([disc.lock, drive.lockWait], [drive.layout.lock, 0]);
    assert.deepEqual(circuit.problems, []);
  });
}

test("the friction of a drive changes in every turn, and a narrow sector comes under a ray soon", () => {
  let seed = 1;
  const friction = new UnevenFriction(() => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; });
  const spin = { gearSpeed: 500, lockSpeed: 500, gearAngle: 0, lockAngle: 0 }, seen = new Set();
  let longest = 0;
  for (let tick = 0, last = 0; tick < 60000; tick += 1) {
    if (spin.gearSpeed < 500) spin.gearSpeed += (500 - spin.gearSpeed) * 0.065; // as the firmware pushes it
    stepSpin(spin, { joined: true, driven: true, friction: friction.value });
    friction.turn(spin.gearSpeed * 0.015);
    seen.add(friction.value);
    assert.ok(tick < 200 || (spin.lockSpeed > 488 && spin.lockSpeed < 499), `${spin.lockSpeed}`);
    if (spin.lockAngle >= 359.4) last = tick; // sector 69 of track 11
    longest = Math.max(longest, tick - last);
  }
  assert.ok(seen.size > 1000);
  assert.ok(longest * 0.015 < 80, `${longest * 0.015} s`);
});
