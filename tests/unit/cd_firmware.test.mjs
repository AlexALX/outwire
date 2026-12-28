// Runs the unchanged samples/expression2/alx_pc/CD_Drive.txt on the ready-made CD drives.
import test from "node:test";
import assert from "node:assert/strict";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { ALX_DISC_TYPES, ALX_DRIVES } from "../../js/libs/alx_pc/drives.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createTestCircuit, loadExample } from "./test_circuit.mjs";

const STEP = 50;

// Plays the part of HDD_Controller.txt
const CONTROLLER = `@name Controller
@inputs Drive:entity Cmd Sector Track Stack
@outputs Status:string Done NewDisc NoDisc Types
if (dsClk("hddinit")) { Types = dsGetTable()[5,table]:count() }
if (dsClk("read_disk")) { Status = dsGetTable()[1,string] }
if (dsClk("readDiskIO") | dsClk("writeDiskIO")) { Done++ }
if (dsClk("cd_newdisc")) { if (dsGetTable()[3,entity]) { NewDisc++ } else { NoDisc++ } }
if (~Cmd) {
  if (Cmd==1) { dsSendDirect("sata_init", Drive, table(entity(),0,1)) }
  elseif (Cmd==2) { Status = "", dsSendDirect("read_disk", Drive, table("init")) }
  elseif (Cmd==3) { dsSendDirect("readDiskIO", Drive, table(entity(),"",0,Sector,Track,Stack)) }
  elseif (Cmd==4) { dsSendDirect("writeDiskIO", Drive, table(entity(),"",0,Sector,Track,Stack)) }
}`;

/** A drive with its disc, the firmware and the controller, all wired. */
async function createSetup(name, { hydraulics = false, discType = null } = {}) {
  const circuit = createTestCircuit(loadExample, new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]));
  const { spawnChip, world } = circuit;

  const preset = ALX_DRIVES.find((drive) => drive.name === name);
  const drive = await world.spawnEntity("cd_drive", { node: { name } });
  await drive.setParts(preset.createParts(), world);
  const type = ALX_DISC_TYPES.find((entry) => entry.name === (discType ?? preset.disc));
  const disc = await world.spawnEntity("gmod_wire_cd_disk", { config: type.settings });

  const chip = await spawnChip(await loadExample("alx_pc/CD_Drive.txt"));
  const controller = await spawnChip(CONTROLLER);

  const { layout } = drive;
  const wire = (from, output, input) => world.connect(from.id, output, chip.id, input);
  layout.rays.forEach((ray, i) => {
    const up = i ? "Up" : "";
    wire(layout.getBase(ray), "Entity", `DriveBase${up}`);
    wire(ray, "Wirelink", `Reader${up}`);
    wire(ray, "LocalPos", `ReaderPos${up}`);
    const hydraulic = layout.getHydraulic(ray);
    wire(hydraulic, "HomeLength", `DefLength${up}`);
    world.connect(chip.id, `Length${up}`, hydraulic.id, "Length");
  });
  wire(drive, "MaxPos", "MaxPos");
  wire(layout.gear, "Entity", "Wheel");
  wire(layout.lock, "Wirelink", "Holder");
  wire(layout.lock, "Locked", "Locked");
  chip.setInput("Device_Name", preset.deviceName, world);
  chip.setInput("SupportedDiscs", preset.supportedDiscs, world);
  chip.setInput("UseHydraulics", hydraulics ? 1 : 0, world);
  chip.setInput("InA", controller.entIndex, world);
  controller.setInput("Drive", chip.chip.entity, world);
  world.propagateWires();
  // As after "Upload" of a wired chip
  await chip.compile(world);
  controller.setInput("Drive", chip.chip.entity, world);

  const step = async (count = 1) => {
    for (let i = 0; i < count; i += 1) {
      circuit.step(STEP);
      await new Promise((resolve) => setImmediate(resolve)); // datasignals
      assert.equal(chip.lastError, "");
      assert.equal(controller.lastError, "");
    }
  };
  const read = (port) => controller.outputs.get(port).value;
  /** Sends a command and waits for its answer, up to `seconds`. */
  const send = async (cmd, isDone, seconds = 60, place = []) => {
    ["Sector", "Track", "Stack"].forEach((port, i) => controller.setInput(port, place[i] ?? 0, world));
    controller.setInput("Cmd", cmd, world);
    let steps = 0;
    while (!isDone() && steps < (seconds * 1000) / STEP) {
      await step();
      steps += 1;
    }
    controller.setInput("Cmd", 0, world);
    return (steps * STEP) / 1000;
  };
  const transfer = async (cmd, place) => {
    const before = read("Done");
    const seconds = await send(cmd, () => read("Done") > before, 120, place);
    assert.ok(read("Done") > before, `no answer for sector ${place} after ${seconds} s`);
    return seconds;
  };
  await step(20);
  return { world, drive, disc, chip, controller, preset, step, read, send, transfer };
}

const DRIVES = [
  ["Mini-BD-ROM", [[0, 3, 0], [20, 6, 0], [7, 4, 0]]],
  ["LaserDisc-CD-RW", [[0, 1, 0], [30, 5, 0], [9, 2, 0]]],
  ["BDXL-RE", [[0, 5, 0], [90, 16, 0], [40, 9, 1], [3, 5, 1]]]
];

for (const hydraulics of [false, true]) {
  for (const [name, places] of DRIVES) {
    test(`${name} writes and reads a disc ${hydraulics ? "with hydraulics" : "with setPos"}`, async () => {
      const setup = await createSetup(name, { hydraulics });
      const { world, drive, disc, read, send, transfer, step } = setup;
      await send(1, () => read("Types") > 0, 5);
      assert.equal(read("Types"), 10);

      assert.equal(drive.insertDisc(disc, world), "");
      await step(5);
      assert.ok(read("NewDisc") > 0);

      if (hydraulics) drive.unfreezeRays();
      const seconds = await send(2, () => read("Status") !== "", 120);
      assert.equal(read("Status"), "OK", `after ${seconds} s`);

      for (const [i, place] of places.entries()) {
        const ray = drive.layout.rays[place[2]];
        ray.writeCell(512, 1000 + i);
        ray.writeCell(512 + 511, 2000 + i);
        await transfer(4, place);
      }
      assert.equal(disc.readSector(...places[0])[0], 1000);
      for (const [i, place] of places.entries()) {
        const ray = drive.layout.rays[place[2]];
        await transfer(3, place);
        assert.equal(ray.readCell(512), 1000 + i);
        assert.equal(ray.readCell(512 + 511), 2000 + i);
      }
    });
  }
}

test("the firmware reports the state of the drive like in the game", async () => {
  const { world, drive, disc, read, send, step } = await createSetup("Mini-BD-ROM");
  const start = async () => {
    await send(2, () => read("Status") !== "", 60);
    return read("Status");
  };
  assert.match(await start(), /No disc inserted/);

  await step(40);
  drive.insertDisc(disc, world);
  await step(10);
  // The gear does not touch the holder: nothing turns the disc, but the gear itself runs
  const records = drive.getPartRecords(world);
  const gear = records.find((record) => record.label === "Gear");
  gear.config.pos[2] -= 20;
  await drive.setParts(records, world);
  await send(2, () => read("Status") !== "", 20);
  assert.notEqual(read("Status"), "OK");
});

test("a drive refuses a disc type that it does not support", async () => {
  const { world, drive, disc, read, send, step } = await createSetup("LaserDisc-CD-RW", {
    discType: "DVD"
  });
  assert.equal(drive.insertDisc(disc, world), "");
  await step(5);
  await send(2, () => read("Status") !== "", 60);
  assert.match(read("Status"), /Unsupported disc/);
});

test("one disc right after another waits for the CD Lock, so the firmware sees the drive without one", async () => {
  const { world, drive, disc, read, send, step } = await createSetup("Mini-BD-ROM");
  const other = await world.spawnEntity("gmod_wire_cd_disk", { config: disc.config });
  assert.equal(drive.insertDisc(disc, world), "");
  assert.equal(drive.lockWait, 0, "nothing was in the drive");
  await step(5);
  await send(2, () => read("Status") !== "", 60);
  assert.deepEqual([read("Status"), read("NewDisc"), read("NoDisc")], ["OK", 1, 0]);

  drive.ejectDisc(world);
  assert.equal(drive.insertDisc(other, world), "");
  const shown = [], covers = [];
  for (let i = 0; i < 50; i += 1) {
    const [title, details] = drive.getStatus();
    if (shown.at(-1) !== details) shown.push(details);
    assert.ok(title.length > 0);
    assert.equal(drive.getScene().ghost, drive.lockWait ? other : null);
    const cover = drive.getCover()?.sign ?? "";
    if (covers.at(-1) !== cover) covers.push(cover);
    assert.equal(drive.getSceneActions()[0].disabled, drive.lockWait > 0, "Insert Disc");
    await step();
    if (i === 10) assert.deepEqual([read("NoDisc"), read("NewDisc"), other.lock], [1, 1, null], "ALX OS forgets the old files now");
  }
  assert.deepEqual(shown.slice(0, 3), ["Goes into the drive in 2...", "Goes into the drive in 1...", "The disc is in the drive"]);
  assert.deepEqual(covers.slice(0, 3), ["2", "1", "✓"]);
  assert.deepEqual([read("NoDisc"), read("NewDisc"), other.lock?.disk], [1, 2, other]);
  await send(2, () => read("Status") !== "", 60);
  assert.equal(read("Status"), "OK");

  // "Eject" while a disc waits: the drive stays empty
  drive.ejectDisc(world);
  drive.insertDisc(disc, world);
  await step(5);
  assert.equal(drive.getCover().sign, "2");
  assert.equal(drive.ejectDisc(world), disc);
  await step(60);
  assert.deepEqual([drive.getCover(), drive.disc, disc.lock, disc.hostNodeId, read("NewDisc"), read("NoDisc")], [null, null, null, null, 2, 2]);
});
