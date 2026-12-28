import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import {
  ALX_DISC_TYPES,
  ALX_DRIVES,
  createAlxValue,
  findAlxDiscType,
  getAlxWiring,
  isAlxNegateWrong
} from "../../js/libs/alx_pc/drives.js";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { getDiscGeometry, sectorKey } from "../../js/libs/cd/disc.js";
import { DriveLayout, turnPart } from "../../js/libs/cd/layout.js";
import { DrivePreview } from "../../js/libs/cd/drive_preview.js";
import { DriveEditor } from "../../js/ui/nodes/cd/cd_drive_editor.js";
import { CircuitHistory } from "../../js/ui/nodes/circuit_history.js";
import { renderPartFields } from "../../js/ui/nodes/cd/cd_drive_fields.js";

function createWorld() {
  const registry = createCoreRegistry();
  return new CircuitWorld(new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]), {
    entityWorld: registry.world.entities,
    constraintGraph: registry.world.constraints
  });
}

const getDrive = (name) => ALX_DRIVES.find((drive) => drive.name === name);
const getDisc = (name) => ({ name, geometry: getDiscGeometry(getSettings(name)) });
const getSettings = (name) => ALX_DISC_TYPES.find((type) => type.name === name).settings;

async function createDrive(name, world = createWorld()) {
  const preset = getDrive(name);
  const drive = await world.spawnEntity("cd_drive", { node: { name }, config: { preset: name } });
  await drive.setParts(preset.createParts(), world);
  const disc = await world.spawnEntity("gmod_wire_cd_disk", {
    wireName: preset.disc,
    config: getSettings(preset.disc)
  });
  const part = (label) => drive.parts.find((p) => world.getDisplayName(p) === label);
  return { world, drive, disc, part, preset };
}

const near = (actual, expected, tolerance = 0.02) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);

test("presets give the constants of the original firmware", async () => {
  // name: MaxPos, then LocalPos of every ray, then the direction hydraulics pull in
  const expected = {
    "Mini-BD-ROM": [-15, [[-6, -21, 12]]],
    "LaserDisc-CD-RW": [-100, [[-6, -38, 12]]],
    "BDXL-RE": [-34, [[-6, -38, 12], [-6, -43, 12]]]
  };
  for (const [name, [maxPos, places]] of Object.entries(expected)) {
    const { drive } = await createDrive(name);
    assert.equal(drive.outputs.get("MaxPos").value, maxPos, name);
    drive.layout.rays.forEach((ray, i) => {
      const { x, y, z } = ray.outputs.get("LocalPos").value;
      [x, y, z].forEach((v, k) => near(v, places[i][k]));
    });
    for (const hydraulic of drive.layout.hydraulics) {
      assert.ok(!isAlxNegateWrong(drive.layout, hydraulic), `${name}: ${hydraulic.id}`);
      const home = hydraulic.outputs.get("HomeLength").value;
      near(Math.abs(home), hydraulic.getDistance());
      assert.equal(home < 0, hydraulic.config.negate);
    }
  }
});

test("every preset reads its disc in the editor preview", () => {
  for (const preset of ALX_DRIVES) {
    const layout = new DriveLayout(preset.createParts());
    const preview = new DrivePreview(layout);
    for (const name of preset.supportedDiscs.split(",").map((entry) => entry.split("=")[0])) {
      preview.insert(getDisc(name));
      let reads = 0;
      for (let i = 0; i < 1500; i += 1) {
        preview.step();
        if (preview.flash === 0.12) reads += 1;
      }
      assert.equal(preview.error, "", `${preset.name} with ${name}`);
      assert.ok(reads > 5, `${preset.name} reads ${name}: ${reads}`);
    }
  }
});

test("a disc that is too big for the drive does not go in", async () => {
  const { world, drive } = await createDrive("Mini-BD-ROM");
  const big = await world.spawnEntity("gmod_wire_cd_disk", { config: getSettings("LaserDisc") });
  assert.equal(drive.insertDisc(big, world), "The disc hits Stand");
  assert.equal(drive.disc, null);
  assert.equal(big.hostNodeId, null);
});

test("the disc is held by the CD Lock and leaves the drive when it is ejected", async () => {
  const { world, drive, disc, part } = await createDrive("BDXL-RE");
  assert.equal(drive.insertDisc(disc, world), "");
  const lock = part("CD Lock");
  assert.equal(lock.disk, disc);
  assert.equal(lock.outputs.get("Locked").value, 1);
  assert.equal(disc.hostNodeId, drive.id);

  const other = await world.spawnEntity("gmod_wire_cd_disk", {});
  assert.match(drive.insertDisc(other, world), /already/);

  drive.ejectDisc(world);
  world.step(50);
  assert.equal(drive.disc, null);
  assert.equal(lock.outputs.get("Locked").value, 0);
  assert.equal(disc.hostNodeId, null);
});

test("a read or written sector stays lit for some seconds", async (t) => {
  let time = 1000;
  t.mock.method(performance, "now", () => time);
  const { world, drive, disc } = await createDrive("Mini-BD-ROM");
  const step = (ms) => {
    time += ms;
    world.step(50);
  };
  // The drive shows the jobs of its rays on the next step
  const work = () => [50, 50].forEach(step);
  const [ray] = drive.layout.rays;
  drive.insertDisc(disc, world);
  work();
  assert.equal(drive.trail.length, 0);

  // A continuous job works on the same sector in every step
  ray.setInput("Read", 1, world);
  for (let i = 0; i < 5; i += 1) step(50);
  assert.deepEqual(drive.trail.map((mark) => mark.write), [false]);
  ray.setInput("Read", 0, world);
  ray.setInput("Write", 1, world);
  work();
  assert.deepEqual(drive.trail.map((mark) => mark.write), [true]);
  ray.setInput("Write", 0, world);
  ray.writeCell(9, 0); // not continuous any more
  ray.writeCell(8, 0);
  work();

  // Full light for 2 seconds, then it goes down
  const getLife = () => drive.getScene().trail[0].life;
  step(1900);
  assert.equal(getLife(), 1);
  step(1300);
  near(getLife(), 0.5, 0.05);
  step(1000);
  near(getLife(), 0.1, 0.05);
  step(500);
  assert.equal(drive.trail.length, 0);

  // The next disc does not get the marks of the last one
  ray.setInput("Read", 1, world);
  work();
  assert.equal(drive.trail.length, 1);
  drive.ejectDisc(world);
  step(50);
  assert.equal(drive.trail.length, 0);
});

test("the gear turns the holder and the holder turns the disc", async () => {
  const { world, drive, disc, part } = await createDrive("BDXL-RE");
  drive.insertDisc(disc, world);
  part("Gear").frozen = false;
  part("CD Lock").frozen = false;
  for (let i = 0; i < 30; i += 1) {
    part("Gear").angVel = [0, -600, 0];
    world.step(50);
  }
  near(disc.angVel[1], -600, 5);
  near(part("CD Lock").angVel[1], -600, 5);
  // Everything stays on the axis
  near(disc.angles[0], 0);
  near(disc.angles[2], 0);

  // Nothing pushes any more: it stops by itself
  for (let i = 0; i < 400; i += 1) world.step(50);
  assert.equal(disc.angVel[1], 0);
  assert.ok(!drive.isMoving());
});

test("a gear that does not touch the holder turns alone", async () => {
  const { world, drive, disc, part } = await createDrive("BDXL-RE");
  const records = drive.getPartRecords(world);
  records.find((record) => record.label === "Gear").config.pos[2] -= 10;
  await drive.setParts(records, world);
  drive.insertDisc(disc, world);
  part("Gear").frozen = false;
  part("CD Lock").frozen = false;
  part("Gear").angVel = [0, -600, 0];
  world.step(50);
  assert.ok(part("Gear").angVel[1] < -500);
  assert.equal(disc.angVel[1], 0);
});

test("hydraulics move the rays outwards and back", async () => {
  for (const { name } of ALX_DRIVES) {
    const { world, drive } = await createDrive(name);
    drive.unfreezeRays();
    for (const [i, ray] of drive.layout.rays.entries()) {
      const hydraulic = drive.layout.getHydraulic(ray);
      const home = hydraulic.outputs.get("HomeLength").value;
      const offset = () => {
        const moved = ray.pos.map((v, k) => v - drive.worldOrigin[k] - ray.config.pos[k]);
        return moved[1];
      };
      // What the firmware does: longer for the lower ray, shorter for the upper one
      const run = (value) => {
        hydraulic.setInput("Length", value, world);
        for (let k = 0; k < 100; k += 1) world.step(50);
      };
      run(home + (i ? -10 : 10));
      near(offset(), 10, 0.6);
      run(home + (i ? -500 : 500));
      assert.ok(offset() <= drive.layout.getReach(ray) + 1e-6);
      run(home);
      near(offset(), 0, 0.3);
    }
  }
});

test("a drive moves in the 3D world with everything that is in it", async () => {
  const { world, drive, disc, part } = await createDrive("BDXL-RE");
  drive.unfreezeRays();
  drive.insertDisc(disc, world);
  drive.layout.getHydraulic(part("CD Ray")).setInput("Length", 60, world);
  for (let i = 0; i < 20; i += 1) world.step(50);
  const getPlaces = () => drive.getHostedEntities().map(({ pos }) => pos);
  const before = getPlaces();
  assert.ok(before.length > 5);

  world.updateNode(drive.id, { position: { x: 220, y: 100 } }); // from 120, 120
  const moved = getPlaces();
  moved.forEach((pos, i) => pos.forEach((v, k) => near(v - before[i][k], [200, 40, 0][k], 1e-9)));
  for (let i = 0; i < 5; i += 1) world.step(50);
  const [ray] = drive.layout.rays;
  assert.ok(Math.hypot(...ray.pos.map((v, i) => v - moved[1 + drive.parts.indexOf(ray)][i])) < 1);

  // The disc that goes out stands next to the drive, on the canvas and in the 3D world
  drive.ejectDisc(world);
  const place = world.nodes.get(disc.id);
  assert.deepEqual(place.position, { x: 220 - 400, y: 140 });
  assert.deepEqual(disc.pos, place.getWorldPlace());
});

test("a drive survives export and import with its parts, wires and disc", async () => {
  const { world, drive, disc, part } = await createDrive("BDXL-RE");
  disc.writeSector(3, 6, 1, [1, 2, 3]);
  drive.insertDisc(disc, world);
  world.connect(drive.id, "MaxPos", part("Hydraulic").id, "Length");
  const dupe = JSON.parse(JSON.stringify(exportBlueprint(world)));

  const target = createWorld();
  await importBlueprint(target, dupe);
  const copy = [...target.entities.values()].find((entity) => entity.className === "cd_drive");
  const describe = (owner, { parts }) =>
    parts.map((p) => [owner.getDisplayName(p), p.className, p.config.pos, p.config.angles]);
  assert.deepEqual(describe(target, copy), describe(world, drive));
  assert.equal(target.getDisplayName(copy), "BDXL-RE");
  assert.ok(copy.parts.every((p) => p.hostNodeId === copy.id));
  assert.equal(copy.outputs.get("MaxPos").value, -34);
  assert.equal(copy.disc.wireName, "BDXL");
  assert.equal(copy.disc.hostNodeId, copy.id);
  assert.deepEqual(copy.disc.readSector(3, 6, 1).slice(0, 3), [1, 2, 3]);
  assert.equal(target.wires.size, 1);
  const hydraulic = copy.parts.find((p) => target.getDisplayName(p) === "Hydraulic 2");
  assert.deepEqual(hydraulic.linked.map((p) => target.getDisplayName(p)), ["CD Ray 2", "Column"]);
  near(hydraulic.outputs.get("HomeLength").value, part("Hydraulic 2").outputs.get("HomeLength").value);
});

test("editing the parts keeps their entities and wires", async () => {
  const { world, drive, disc, part } = await createDrive("Mini-BD-ROM");
  const ray = part("CD Ray");
  const { entIndex } = ray;
  world.connect(ray.id, "Track", part("Hydraulic").id, "Length");
  world.connect(ray.id, "Wirelink", part("Hydraulic").id, "In");
  const records = drive.getPartRecords(world);
  records.find((record) => record.id === ray.id).config.track = 9;
  records.push({
    id: "new",
    className: "prop_physics",
    label: "Shelf",
    config: { pos: [0, 0, -30], collider: { type: "box", min: [-5, -5, 0], max: [5, 5, 4] } }
  });
  records.find((record) => record.label === "Gear").label = "Wheel";
  await drive.setParts(records.filter((record) => record.label !== "Hydraulic"), world);
  // The names of the parts are only for the page
  assert.equal(part("Wheel"), drive.layout.gear);
  assert.deepEqual([part("Wheel").getName(), ray.getName()], ["", "Wire CD Ray"]);
  assert.equal(part("CD Ray"), ray);
  assert.equal(ray.entIndex, entIndex);
  assert.equal(drive.outputs.get("MaxPos").value, -9);
  assert.equal(part("Hydraulic"), undefined);
  assert.equal(world.wires.size, 0);
  assert.deepEqual(part("Shelf").boundsMax, [5, 5, 4]);

  // The disc is not a part: it stays when the drive is deleted
  drive.insertDisc(disc, world);
  world.removeEntity(drive.id);
  assert.deepEqual([...world.entities.keys()], [disc.id]);
  assert.equal(disc.hostNodeId, null);
});

test("a Constant Value on the canvas becomes a part of its drive", async () => {
  const { world, drive, part } = await createDrive("BDXL-RE");
  const code = "@name Firmware\n@inputs Reader:wirelink Device_Name:string SupportedDiscs:string";
  const spawn = (className, options) => world.spawnEntity(className, options);
  const chip = await spawn("gmod_wire_expression2", { config: { code } });
  for (const [name, type] of [["Reader", "xwl"], ["Device_Name", "s"], ["SupportedDiscs", "s"]]) chip.defineInput(name, type);
  const { config } = createAlxValue(getDrive("BDXL-RE"));
  const value = await spawn("gmod_wire_value", { wireName: "Drive Settings", config: structuredClone(config) });
  for (const { name } of config.values) world.connect(value.id, name, chip.id, name);
  world.connect(part("CD Ray").id, "Wirelink", chip.id, "Reader");

  const { size } = world.entities;
  const records = drive.getPartRecords(world, [...drive.parts, value]);
  records.at(-1).config.values[1].value = "LaserDisc=1";
  await drive.setParts(records, world);
  world.propagateWires();
  assert.equal(world.entities.size, size);
  assert.equal(value.hostNodeId, drive.id);
  assert.equal(drive.value, value);
  assert.equal(world.getDisplayName(value), "Drive Settings");
  assert.equal(drive.parts.at(-1), value);
  assert.equal(chip.inputs.get("SupportedDiscs").value, "LaserDisc=1");
  assert.ok(drive.isPartPortVisible(value, "SupportedDiscs"));
  // It has no place, so it is not in the way of anything
  assert.ok(!drive.layout.parts.includes(value));

  const target = createWorld();
  await importBlueprint(target, JSON.parse(JSON.stringify(exportBlueprint(world))));
  const copy = [...target.entities.values()].find((entity) => entity.className === "cd_drive");
  assert.equal(copy.value.hostNodeId, copy.id);
  assert.equal(copy.value.outputs.get("SupportedDiscs").value, "LaserDisc=1");

  world.removeEntity(drive.id);
  assert.equal(world.entities.has(value.id), false);
});

test("constraint functions of E2 see how the drive is put together", async () => {
  const { world, drive, part } = await createDrive("BDXL-RE");
  const types = (entity) =>
    world.constraintGraph.getConstraintsFor(entity).map((c) => c.type).sort();
  assert.deepEqual(types(part("CD Lock")), ["Weld"]);
  assert.deepEqual(types(part("CD Ray")), ["Slider", "Wirehydraulic"]);
  await drive.setParts([], world);
  assert.equal(world.entities.size, 2); // the drive and its disc
});

test("the wiring list names the ports of the firmware", () => {
  const preset = getDrive("Mini-BD-ROM");
  const parts = preset.createParts();
  const layout = new DriveLayout(parts);
  let value = null;
  const find = (port) => getAlxWiring(layout, value).find((row) => row.port === port);
  assert.equal(find("DriveBase").target, "Base: Entity");
  assert.equal(find("Holder").target, "CD Lock: Wirelink");
  assert.equal(find("ReaderUp"), undefined);
  assert.equal(find("SupportedDiscs").target, "Constant Value: discs that it takes");
  value = { ...createAlxValue(preset), label: "Settings" };
  assert.equal(find("Device_Name").target, "Settings: Device_Name");
  assert.equal(find("SupportedDiscs").target, "Settings: SupportedDiscs");
  assert.equal(find("UseHydraulics").target, "Constant Value: 1 to move the rays with hydraulics");
  assert.equal(find("Length").warning, "");
  parts.find((part) => part.label === "Hydraulic").config.negate = false;
  assert.equal(find("Length").warning, "switch Negate");
});

test("an empty drive leaves room for the disc that fits it", () => {
  const getRoom = (name) => new DriveLayout(getDrive(name).createParts()).getDiscRoom();
  for (const { name, disc } of ALX_DRIVES) assert.equal(getRoom(name), getDisc(disc).geometry.radius);
  assert.equal(new DriveLayout([]).getDiscRoom(), 0);
});

test("parts turn around their middle in both views", () => {
  const layout = new DriveLayout(getDrive("BDXL-RE").createParts());
  const { lock, gear } = layout;
  turnPart(gear, 0, 90);
  gear.config.angles.forEach((v, i) => near(v, [0, 0, 90][i]));
  layout.invalidate();
  assert.equal(layout.joined, false);
  assert.equal(layout.findProblem(), "The gear does not touch the holder");
  turnPart(gear, 0, -90);
  layout.invalidate();
  assert.equal(layout.joined, true);
  assert.deepEqual(lock.config.angles, [0, 0, 0]);
});

test("the firmware type of a disc depends only on its layout", () => {
  for (const type of ALX_DISC_TYPES) {
    const known = findAlxDiscType(getDiscGeometry(type.settings), getDiscGeometry);
    assert.equal(known.name, type.name);
  }
  assert.equal(findAlxDiscType(getDiscGeometry({ precision: 5 }), getDiscGeometry), null);
});

test("The window has fields for every part of the ready-made drives", () => {
  for (const { createParts } of ALX_DRIVES) {
    const layout = new DriveLayout(createParts());
    for (const part of layout.parts) assert.match(renderPartFields(layout, part), /name="label"/, part.label);
  }
});

test("arrow keys move a part of the editor, faster with Shift and in small steps with Ctrl", () => {
  const selected = { config: { pos: [0, 0, 0] } };
  const editor = Object.assign(Object.create(DriveEditor.prototype), { selected, changed() {} });
  const press = (key, options = {}) => {
    let isTaken = false;
    editor._onKeyDown({ key, ...options, preventDefault: () => { isTaken = true; } });
    return isTaken;
  };
  assert.equal(press("ArrowRight"), true);
  assert.equal(press("ArrowRight", { shiftKey: true }), true);
  assert.equal(press("ArrowUp", { ctrlKey: true }), true);
  assert.deepEqual(selected.config.pos, [0, 6, 0.1]);
  assert.equal(press("ArrowLeft", { altKey: true }), false);
  assert.equal(press("-", { ctrlKey: true }), false, "the zoom of the browser");
  assert.deepEqual(selected.config.pos, [0, 6, 0.1]);
});

test("one disc instead of another one is one step, and undo brings the first one back", async () => {
  const { world, drive, disc } = await createDrive("Mini-BD-ROM");
  const history = new CircuitHistory({ world, restore: (nodes) => importBlueprint(world, nodes, { clearExisting: false, keepNumbers: true }) });
  const other = await world.spawnEntity("gmod_wire_cd_disk", { config: disc.config });
  drive.insertDisc(disc, world);
  assert.deepEqual(drive.getSceneActions().map(({ id }) => id), ["insertDisc", "eject"]);
  const change = (next, created) => {
    const finish = history.begin();
    drive.ejectDisc(world);
    assert.equal(drive.insertDisc(next(), world), "");
    finish(created());
  };
  change(() => other, () => []);
  assert.deepEqual([drive.disc, disc.hostNodeId], [other, null]);
  await history.undo();
  assert.deepEqual([drive.disc, other.hostNodeId], [disc, null]);
  await history.redo();
  assert.deepEqual([drive.disc, disc.hostNodeId], [other, null]);

  // A saved disc is a new one of the circuit, which goes away again
  const finish = history.begin();
  const saved = await world.spawnEntity("gmod_wire_cd_disk", { config: disc.config });
  saved.load({ name: "Saved", settings: disc.config, memory: new Map([[sectorKey(1, 1, 0), [7]]]) });
  drive.ejectDisc(world);
  assert.equal(drive.insertDisc(saved, world), "");
  finish([saved]);
  await history.undo();
  assert.deepEqual([drive.disc, world.entities.has(saved.id)], [other, false]);
  await history.redo();
  assert.equal(world.getDisplayName(drive.disc), "Saved");
  assert.equal(drive.disc.memory.size, 1);
  assert.equal(other.hostNodeId ?? null, null);
  drive.ejectDisc(world);
  assert.deepEqual(drive.getSceneActions().map(({ id }) => id), ["insertDisc"]);
  assert.match(drive.findMisfit(200), /hits/);
});
