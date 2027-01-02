// A CD drive with the unchanged samples/expression2/alx_pc/CD_Drive.txt for the tests, and a chip that sends it commands.
import assert from "node:assert/strict";
import { CONTRAPTION_CLASSES } from "../../js/contraptions/index.js";
import { ALX_DISC_TYPES, ALX_DRIVES } from "../../js/libs/alx_pc/drives.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createTestCircuit, loadExample } from "./test_circuit.mjs";

const STEP = 50;
export const DRIVE_CLASSES = new Map([...ENTITY_CLASSES, ...CONTRAPTION_CLASSES]);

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

/**
 * A drive with its disc, the firmware and the controller, all wired.
 * circuit: another one than that of createTestCircuit(), it needs the classes of contraptions. tick: how long its steps are
 */
export async function createSetup(name, { hydraulics = false, discType = null, circuit = null, tick = STEP } = {}) {
  circuit ??= createTestCircuit(loadExample, DRIVE_CLASSES);
  const { world } = circuit;
  const spawnChip = (code) => world.spawnEntity("gmod_wire_expression2", { config: { code } });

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
  controller.setInput("Drive", chip, world);
  world.propagateWires();
  // As after "Upload" of a wired chip
  await chip.compile(world);
  controller.setInput("Drive", chip, world);

  const step = async (count = 1) => {
    for (let i = 0; i < count; i += 1) {
      circuit.registry.world.clock.step(tick);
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
    while (!isDone() && steps < (seconds * 1000) / tick) {
      await step();
      steps += 1;
    }
    controller.setInput("Cmd", 0, world);
    return (steps * tick) / 1000;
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
