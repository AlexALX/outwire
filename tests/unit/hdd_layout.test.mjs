// The layout of a hard drive that the unchanged file system of ALX PC has written.
import test from "node:test";
import assert from "node:assert/strict";
import { getCellBytes } from "../../js/libs/alx_pc/cells.js";
import { findDhddUse } from "../../js/libs/alx_pc/hdd.js";
import { describeBankLoss, readHddLayout } from "../../js/libs/alx_pc/hdd_layout.js";
import { CellMemory, MemoryArea } from "../../js/libs/cell_memory.js";
import { createTestCircuit, loadExample } from "./test_circuit.mjs";

// Plays the part of HDD_Controller.txt: runs the steps one after another
const FILE_SYSTEM = `@name File System
@inputs Bank1:wirelink Bank2:wirelink
@outputs Step
@persist HDD:table FS:table Song:table
if (first()) {
  #include "alx_pc/hdd/raw_fs"
  #include "alx_pc/hdd/wm1_fs"
  CurTask = table()
  HDD = table()
  HDD["type",number] = 0
  HDD["banks",number] = 2
  HDD["bank_size",number] = 262144
  HDD["size",number] = 2*262144
  HDD["fs_max_size",number] = 2*262144-10
  HDD["sector_size",number] = 4
  local Banks = array()
  Banks:pushWirelink(Bank1)
  Banks:pushWirelink(Bank2)
  HDD["bank",array] = Banks
  timer("step",50)
}
if (clk("step")) {
  if (CmdLastQueue==0) {
    Step++
    if (Step==1) { wm1_mkfs(table(HDD,table(),0,4000,32,"SYSTEM","boot")) }
    elseif (Step==2) { wm1_mkfs(table(HDD,readfstbl(HDD),1,300000,256,"Data","")) }
    elseif (Step==3) {
      FS = wm1_readfs(table(HDD,readfstbl(HDD)[0,table]))
      wm1_mkfile(table(FS,"Music","",1,2))
    }
    elseif (Step==4) { wm1_mkfile(table(FS,"Long name!","txt",0,CmdResult["cluster",number])) }
    elseif (Step==5) {
      Song = CmdResult
      wm1_writefile(table(FS,Song["cluster",number],Song["data_sector",number],"Hello":repeat(100)))
    }
    elseif (Step==6) { wm1_mkfile(table(FS,"boot","",0,2)) }
  }
  timer("step",50)
} elseif (clkName():left(4)=="cmd_") {
  cmd_timer(clkName())
}`;

test("folders and files of a real hard drive are found", async () => {
  const { world, spawnChip, step } = createTestCircuit(loadExample);
  const first = await world.spawnEntity("gmod_wire_dhdd");
  const second = await world.spawnEntity("gmod_wire_dhdd");
  const chip = await spawnChip(FILE_SYSTEM);
  world.setSpecialOutput(first.id, "Wirelink", true);
  world.connect(first.id, "Wirelink", chip.id, "Bank1");
  world.setSpecialOutput(second.id, "Wirelink", true);
  world.connect(second.id, "Wirelink", chip.id, "Bank2");
  await chip.compile(world);
  for (let i = 0; i < 4000 && chip.outputs.get("Step").value < 7; i += 1) {
    step();
    assert.equal(chip.lastError, "");
  }
  assert.equal(chip.outputs.get("Step").value, 7);

  const { banks, readLayout } = findDhddUse(world, second);
  assert.deepEqual(banks, [first, second]);
  const area = new MemoryArea(banks.map(({ memory }) => memory));
  const { parts, describe } = readLayout(area);
  const system = 'Partition 1, WM1 "SYSTEM"';
  const data = 'Partition 2, WM1 "Data"';
  assert.deepEqual(
    parts.map(({ group, name }) => [group, name]),
    [
      ["Hard drive", "Table of partitions"],
      ...["Header", "FAT 1", "FAT 2", "/ (root folder)", "/Music/", "/Music/Long name!.txt", "/boot"].map((name) => [system, name]),
      ...["Header", "FAT 1", "FAT 2", "/ (root folder)"].map((name) => [data, name])
    ]
  );
  const text = parts.find(({ name }) => name.endsWith(".txt")).cell;
  assert.deepEqual(getCellBytes(area.read(text)), [...Buffer.from("Hell")]);
  const cells = { "/Music/Long name!.txt, cluster 4 (1 of 4)": text, "/Music/Long name!.txt, cluster 5 (2 of 4)": text + 32 };
  Object.assign(cells, { header: 22, "FAT 2, clusters 8 and 9": 89, "cluster 1, never used": 147, "cluster 9, free": 403 });
  for (const [name, cell] of Object.entries(cells)) assert.equal(describe(cell), `${system}: ${name}`);
  assert.deepEqual([3, 8].map(describe), ["partition 2", "signature"].map((name) => `Table of partitions: ${name}`));
  // The second partition goes on in the second bank
  assert.match(describe(262144), /^Partition 2, WM1 "Data": cluster \d+, free$/);
  assert.equal(describe(area.length - 1), "Outside of the partitions");
});

test("one bank of a hard drive is only fine without data in the others and with partitions that fit", () => {
  const createBank = (cells = {}) => Object.assign(new Float64Array(1024), cells);
  const getTable = (size) => ({ 0: 9 << 8, 1: 1 + (size << 8), 8: 0x55aa });
  assert.equal(describeBankLoss([createBank(getTable(1000)), createBank()], 0), "");
  assert.match(describeBankLoss([createBank(getTable(1000)), createBank({ 5: 1 })], 0), /it will not be in this file/, "not in a partition");
  assert.match(describeBankLoss([createBank(getTable(1000)), createBank()], 1), /will be damaged: its table of partitions is in bank 1/);
  assert.match(describeBankLoss([createBank(getTable(2000)), createBank()], 0), /will be damaged: its partitions take 2 banks/, "the other one is empty");
  assert.match(describeBankLoss([createBank({ 0: 1 }), createBank()], 1), /it will not be in this file/, "no file system");
  assert.equal(describeBankLoss([createBank(), createBank({ 3: 1 })], 1), "");
});

test("memory without a table of partitions has no layout, the one of the BIOS has its own", async () => {
  const memory = new CellMemory(1024);
  assert.equal(readHddLayout(new MemoryArea([memory])), null);
  // A partition of another type or without a file system
  memory.set(8, 0x55aa).set(0, 9 << 8).set(1, 1 + (100 << 8)).set(2, 109 << 8).set(3, 2 + (100 << 8));
  const { parts, describe } = readHddLayout(new MemoryArea([memory]));
  assert.deepEqual(parts.map(({ cell }) => cell), [0, 9, 109]);
  assert.deepEqual([9, 109].map(describe), ["Partition 1, RAW: no file system", "Partition 2, WM1: no file system"]);

  const { world } = createTestCircuit();
  const rom = await world.spawnEntity("gmod_wire_dhdd");
  assert.equal(findDhddUse(world, rom).chip, null);
  const chip = await world.spawnEntity("gmod_wire_expression2");
  chip.defineInput("ROM", "xwl");
  world.setSpecialOutput(rom.id, "Wirelink", true);
  world.connect(rom.id, "Wirelink", chip.id, "ROM");
  const use = findDhddUse(world, rom);
  assert.deepEqual([use.chip, use.banks], [chip, [rom]]);
  assert.match(use.readLayout().describe(3), /USB port/);
});
