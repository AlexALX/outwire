// Files with the memory of DHDDs, and dupes of whole hard drives of ALX PC.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readDhdds, writeDhdds } from "../../js/circuit/dhdd_files.js";
import { findDhddUse, findUsbChip } from "../../js/libs/alx_pc/hdd.js";
import { decodeDupe, readDupeCode } from "../../js/libs/advdupe2.js";
import { createTestCircuit } from "./test_circuit.mjs";

const SIZE = 262144;
const loadTemplate = async (name) => new Uint8Array(await readFile(new URL(`../../samples/dupes/alx_pc/${name}.txt`, import.meta.url)));
const createBank = (numbers, props = {}) => {
  const cells = new Float64Array(SIZE);
  for (const [cell, value] of Object.entries(numbers)) cells[cell] = value;
  return { cells, allowWrite: true, rom: false, ...props };
};
/** Only what is written. */
const getNumbers = ({ cells }) => Object.fromEntries([...cells].map((value, cell) => [cell, value]).filter(([, value]) => value));
const listClasses = ({ Entities }) => Object.values(Entities).map((entity) => entity.Class).filter((name) => name !== "prop_physics").sort();

test("one DHDD goes into a dupe and comes back", () => {
  const bank = createBank({ 0: 5, 1: -52905, 262143: 1.5 }, { allowWrite: false, rom: true });
  for (const format of ["txt", "json"]) {
    const [found, ...others] = readDhdds(writeDhdds({ banks: [bank], name: "BIOS" }, format));
    assert.deepEqual([getNumbers(found), found.allowWrite, found.rom, others], [{ 0: 5, 1: -52905, 262143: 1.5 }, false, true, []]);
  }
  const dupe = decodeDupe(writeDhdds({ banks: [bank], name: "BIOS" }, "txt"));
  assert.equal(dupe.Entities[dupe.HeadEnt.Index].EntityMods.WireName.name, "BIOS");
  assert.deepEqual(getNumbers(readDhdds(writeDhdds({ banks: [createBank({})] }, "txt"))[0]), {});
});

test("an image has the bytes of all banks", () => {
  const image = writeDhdds({ banks: [createBank({ 0: 0x04030201 }), createBank({ 1: -1 })] }, "img");
  assert.equal(image.length, 2 * SIZE * 4);
  assert.deepEqual([[...image.subarray(0, 5)], [...image.subarray(SIZE * 4 + 3, SIZE * 4 + 9)]], [[1, 2, 3, 4, 0], [0, 255, 255, 255, 255, 0]]);
});

test("a hard drive gets into the dupe of the game, in the order of its banks", async () => {
  const template = await loadTemplate("hdd"), original = decodeDupe(template);
  const banks = [1, 2, 3, 4].map((number) => createBank({ 0: number }));
  const bytes = writeDhdds({ banks, device: { template, codes: {} } }, "txt");
  assert.deepEqual(readDhdds(bytes).map((bank) => bank.cells[0]), [1, 2, 3, 4]);
  // Except the data it is the one of the game
  const dupe = decodeDupe(bytes);
  for (const [index, entity] of Object.entries(dupe.Entities)) {
    if (entity.Class === "gmod_wire_dhdd") entity.EntityMods.WireDupeInfo.DHDD.Memory = original.Entities[index].EntityMods.WireDupeInfo.DHDD.Memory;
    if (entity._vars) entity._vars.lookup = original.Entities[index]._vars.lookup;
  }
  assert.deepEqual(dupe, original);
});

test("banks that a hard drive does not have go out of the dupe with their wires and welds", async () => {
  const template = await loadTemplate("hdd");
  const dupe = decodeDupe(writeDhdds({ banks: [createBank({ 7: 1 }), createBank({ 7: 2 })], device: { template, codes: {} } }, "txt"));
  assert.deepEqual(listClasses(dupe), ["gmod_wire_dhdd", "gmod_wire_dhdd", "gmod_wire_expression2", "gmod_wire_socket"]);
  const chip = Object.values(dupe.Entities).find(({ _original }) => _original), wires = chip.EntityMods.WireDupeInfo.Wires;
  assert.deepEqual(Object.keys(wires).sort(), ["Bank1", "Bank2", "InA", "PlugSocket"]);
  assert.deepEqual([wires.Bank1, wires.Bank2].map(({ Src }) => dupe.Entities[Src].EntityMods.WireDupeInfo.DHDD.Memory[7]), [1, 2]);
  assert.ok(dupe.Entities[dupe.HeadEnt.Index]);
  const ends = Object.values(dupe.Constraints).flatMap(({ Entity }) => Object.values(Entity).map(({ Index }) => Index));
  assert.ok(ends.length && ends.every((index) => dupe.Entities[index]));

  const five = Array.from({ length: 5 }, () => createBank({}));
  assert.throws(() => writeDhdds({ banks: five, device: { template, codes: {} } }, "json"), /up to 4 banks in the game, and here are 5/);
  assert.equal(writeDhdds({ banks: five }, "img").length, 5 * SIZE * 4);
});

test("a flash drive keeps its name, and chips get the newest codes", async () => {
  const template = await loadTemplate("flash_drive"), code = '@name HDD\n#include "a"\nprint("ü")';
  const codes = { "alx_pc/HDD.txt": { code, includes: { a: "#new" } } };
  const dupe = decodeDupe(writeDhdds({ banks: [createBank({ 0: 9 })], device: { template, codes, name: "My Drive" } }, "txt"));
  const entities = Object.values(dupe.Entities);
  assert.equal(entities.find(({ Class }) => Class === "gmod_wire_value").value[0].Value, "My Drive");
  const [hdd, ...others] = entities.filter(({ _original }) => _original).sort((a, b) => (b.filepath.endsWith("/HDD.txt") - a.filepath.endsWith("/HDD.txt")));
  assert.deepEqual([readDupeCode(hdd._original), hdd.inc_files], [code, { a: "#new" }]);
  assert.ok(!hdd._original.includes('"') && !hdd._original.includes("\n"));
  assert.ok(others.length === 2 && others.every(({ _original }) => _original.length > 1000), "the others stay");
});

test("a flash drive gets more DHDDs next to its only one", async () => {
  const template = await loadTemplate("flash_drive"), original = decodeDupe(template);
  const banks = [1, 2, 3, 4].map((number) => createBank({ 0: number }));
  const bytes = writeDhdds({ banks, device: { template, codes: {} } }, "txt");
  assert.deepEqual(readDhdds(bytes).map(getNumbers), [{ 0: 1 }, { 0: 2 }, { 0: 3 }, { 0: 4 }]);

  const dupe = decodeDupe(bytes), added = Object.keys(dupe.Entities).filter((index) => !original.Entities[index]);
  assert.equal(added.length, 3);
  const parse = (text) => text.slice(1, -1).split(" ").map(Number);
  const getPos = (index) => parse(dupe.Entities[index].PhysicsObjects[0].Pos);
  const isClose = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 0.001);
  // A row with equal steps from the chip on: nothing stands inside of something else
  const chip = Object.keys(dupe.Entities).find((index) => dupe.Entities[index].filepath?.endsWith("/HDD.txt"));
  const wires = dupe.Entities[chip].EntityMods.WireDupeInfo.Wires;
  const row = [chip, ...[1, 2, 3, 4].map((number) => wires[`Bank${number}`].Src)].map(getPos);
  const steps = row.slice(1).map((pos, i) => pos.map((value, axis) => value - row[i][axis]));
  assert.ok(steps.every((step) => step[0] > 0.8 && isClose(step, steps[0])));
  // Each one is welded to the stick, with the right distance
  for (const index of added) {
    const welds = Object.values(dupe.Constraints).filter(({ Entity }) => Object.values(Entity).some(({ Index }) => String(Index) === index));
    assert.equal(welds.length, 1);
    const [first, second] = Object.values(welds[0].Entity).map(({ Index }) => getPos(Index));
    assert.ok(isClose(parse(welds[0].BuildDupeInfo.EntityPos), first.map((value, axis) => value - second[axis])));
  }
  assert.throws(() => writeDhdds({ banks: [...banks, createBank({})], device: { template, codes: {} } }, "txt"), /up to 4 banks in the game, and here are 5/);
});

test("other files are no memory", () => {
  const encode = (text) => new TextEncoder().encode(text);
  assert.throws(() => readDhdds(encode('{"Entities":{"1":{"Class":"prop_physics"}}}')), /no DHDDs/);
  assert.throws(() => readDhdds(encode("{}")), /no DHDDs/);
  assert.throws(() => readDhdds(encode("text")), /not an AdvDupe2 file/);
});

test("a chip with more banks and a flash drive are found by the wires", async () => {
  const { world } = createTestCircuit();
  const spawn = (className, inputs = {}, outputs = {}) => world.spawnEntity(className).then((entity) => {
    for (const [name, type] of Object.entries(inputs)) entity.defineInput(name, type);
    for (const [name, type] of Object.entries(outputs)) entity.defineOutput(name, type);
    return entity;
  });
  const bankInputs = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`Bank${10 - i}`, "xwl"]));
  const chip = await spawn("gmod_wire_expression2", { InA: "n", ...bankInputs });
  const banks = await Promise.all(Array.from({ length: 10 }, () => spawn("gmod_wire_dhdd")));
  banks.forEach((bank, i) => {
    world.setSpecialOutput(bank.id, "Wirelink", true);
    world.connect(bank.id, "Wirelink", chip.id, `Bank${i + 1}`);
  });
  assert.deepEqual(findDhddUse(world, banks[3]).banks.map(({ id }) => id), banks.map(({ id }) => id));

  assert.equal(findUsbChip(world, chip), null);
  const controller = await spawn("gmod_wire_expression2", {}, { EntID: "n" });
  world.connect(controller.id, "EntID", chip.id, "InA");
  assert.equal(findUsbChip(world, chip), null, "a drive inside of a PC");
  const usb = await spawn("gmod_wire_expression2", { UsbBoard: "xwl", ContID: "n" });
  world.connect(controller.id, "EntID", usb.id, "ContID");
  assert.equal(findUsbChip(world, chip), usb);
});
