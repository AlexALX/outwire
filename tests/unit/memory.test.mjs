// Cells of a memory: how they are counted, searched, shown and joined into a hard drive.
import test from "node:test";
import assert from "node:assert/strict";
import {
  createCellImage,
  fitsCell,
  getCellBytes,
  getCellNumber,
  readCellImage
} from "../../js/libs/alx_pc/cells.js";
import { findDhddUse } from "../../js/libs/alx_pc/hdd.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { SectorArea } from "../../js/libs/cd/sector_area.js";
import { CellMemory, MemoryArea, findData, findDataEnd, findJump } from "../../js/libs/cell_memory.js";
import { createMapLayout, getMapGrid } from "../../js/libs/memory_map_view.js";
import { parseCell } from "../../js/ui/nodes/memory/dhdd_modal.js";
import { EditBuffer } from "../../js/ui/nodes/memory/edit_buffer.js";
import { createGrid, getChangedBytes, getCopyText, getMarkBoxes } from "../../js/ui/nodes/memory/memory_dump.js";
import { parseBytes, parseCellValue, parseCellValues, replaceBytes } from "../../js/ui/nodes/memory/memory_edit.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";

test("a cell keeps the lowest byte first", () => {
  assert.deepEqual(getCellBytes(0x00444357), [0x57, 0x43, 0x44, 0]);
  assert.deepEqual(getCellBytes(-1), [255, 255, 255, 255]);
  assert.deepEqual(getCellBytes(4294967295), getCellBytes(-1));
  assert.ok([0, -5, 4294967295, -2147483648].every(fitsCell));
  assert.ok(![0.5, 4294967296, -2147483649, NaN].some(fitsCell));
});

test("bytes are copied as HEX, as text or as numbers", () => {
  const read = (cell) => [0x00444357, -1, 0x0a216948, 1.5][cell];
  assert.equal(getCopyText(read, "hex", 1, 5), "43 44 00 FF FF");
  assert.equal(getCopyText(read, "text", 0, 4), "WCD..");
  assert.equal(getCopyText(read, "text", 8, 11), "Hi!\n");
  assert.equal(getCopyText(read, "raw", 5, 15), "-1, 169961800, 1.5");
});

test("a selection covers whole rows between its ends", () => {
  const hex = createGrid({ bytes: 1, width: 2, gap: 1, cellGap: 1 });
  assert.deepEqual(getMarkBoxes(hex, 17, 18), [{ row: 1, rows: 1, column: 3, columns: 5 }]);
  assert.deepEqual(getMarkBoxes(hex, 3, 4), [{ row: 0, rows: 1, column: 9, columns: 6 }]);
  assert.deepEqual(getMarkBoxes(hex, 15, 64), [
    { row: 0, rows: 1, column: 48, columns: 2 },
    { row: 1, rows: 3, column: 0, columns: 50 },
    { row: 4, rows: 1, column: 0, columns: 2 }
  ]);
  assert.equal(getMarkBoxes(createGrid({ bytes: 1, width: 1 }), 10, 20).length, 2);
});

test("a memory counts the cells in use of every block", () => {
  const memory = new CellMemory(2048);
  for (const cell of [0, 1, 511, 512, 2047]) memory.set(cell, 5);
  memory.set(1, 6);
  assert.deepEqual([...memory.used], [3, 1, 0, 1]);
  const { revision } = memory;
  memory.delete(1);
  assert.equal(memory.delete(1), false);
  assert.deepEqual([memory.used[0], memory.size, memory.revision], [2, 4, revision + 1]);
  memory.clear();
  assert.deepEqual([...memory.used], [0, 0, 0, 0]);
});

test("several memories are read as one", () => {
  const banks = [new CellMemory(1024), new CellMemory(1024)];
  banks[0].set(1023, 1);
  banks[1].set(0, 2).set(600, 3);
  const area = new MemoryArea(banks);
  assert.deepEqual([1022, 1023, 1024, 1624, 5000].map((cell) => area.read(cell)), [0, 1, 2, 3, 0]);
  assert.deepEqual([0, 1, 2, 3, 4].map((block) => area.getUsed(block)), [0, 1, 1, 1, 0]);
  assert.deepEqual([area.length, area.written, area.locate(1624)], [2048, 3, [1, 600]]);
});

test("the sectors of a disc are read and written as one memory", () => {
  const writes = [];
  const disc = {
    memory: new Map([["1.5.0", [7, 0, 9]]]),
    writeSector(sector, track, stack, block) {
      writes.push([sector, track, stack]);
      this.memory.set(`${sector}.${track}.${stack}`, block);
    }
  };
  const places = [0, 1].flatMap((stack) => [0, 1].map((sector) => ({ sector, track: 5, stack })));
  const area = new SectorArea(disc, places, 2);
  assert.deepEqual([area.length, area.bankLength], [2048, 1024]);
  assert.deepEqual([0, 512, 513, 514, 515, 1023, 9999].map((cell) => area.read(cell)), [0, 7, 0, 9, 0, 0, 0]);
  assert.deepEqual([0, 1, 2, 3].map((index) => area.getUsed(index)), [0, 2, 0, 0]);
  assert.deepEqual([area.getBlock(0), area.getBlock(1)], [null, [7, 0, 9]]);

  // Over the end of a sector: each is written once, and the old data is not touched
  const before = disc.memory.get("1.5.0");
  area.write([[1021, 0], [516, 4], [1026, 5], [1027, 6]]);
  assert.deepEqual(writes, [[1, 5, 0], [0, 5, 1]]);
  assert.deepEqual(before, [7, 0, 9]);
  assert.deepEqual([area.read(512), area.read(516), area.getUsed(1), area.getBlock(1).length], [7, 4, 3, 510]);
  assert.deepEqual(disc.memory.get("0.5.1"), [0, 0, 5, 6]);
  // Nothing was there and nothing is there now
  area.write([[0, 0], [1, 0]]);
  assert.equal(area.getBlock(0), null);
  assert.equal(disc.memory.size, 2);
});

test("every block of a memory has a box on its map", () => {
  // A hard drive, a CD, both stacks of a BDXL, a disc with more sectors than there are pixels
  const sizes = [[512, 2], [18, 1], [431, 2], [33607, 1]];
  for (const [blocks, banks] of sizes) {
    const area = { bankLength: blocks * 512, length: blocks * banks * 512 };
    const size = { width: 68, height: 510 };
    const grid = getMapGrid(blocks * banks, size.width, size.height);
    const layout = createMapLayout({ area, ...grid }, size);
    const seen = [];
    let end = 0;
    for (let box = 0; box < layout.count; box += 1) {
      const [x, y, w, h] = layout.getRect(box);
      assert.ok(w > 0 && h > 0 && x >= 0 && x + w <= size.width && y + h <= size.height, `box ${box} of ${blocks}`);
      assert.equal(layout.getBoxAt(x + w / 2, y + h / 2), box);
      for (const block of layout.getBlocks(box)) assert.equal(layout.getBox(block), box);
      seen.push(...layout.getBlocks(box));
      end = y + h;
    }
    assert.deepEqual(seen, Array.from({ length: blocks * banks }, (_, i) => i));
    assert.equal(layout.getBoxAt(size.width + 50, end + 50), layout.count - 1);
    assert.equal(layout.getBoxAt(-5, -5), 0);
  }
  assert.deepEqual(getMapGrid(33607, 68, 510), { perBox: 22, columns: 14 });
});

test("the search stops where a piece of data starts", () => {
  const memory = new CellMemory(8192);
  const area = new MemoryArea([memory]);
  assert.deepEqual([findData(area, 0, 1), findData(area, 8191, -1), findDataEnd(area)], [null, null, null]);
  // Zeros inside of a piece do not split it: 200..216 and 230, then 1000 and the last cell
  for (const cell of [0, 200, 201, 216, 230, 1000, 8191]) memory.set(cell, 1);
  const collect = (from, step) => {
    const found = [];
    for (let cell = findData(area, from, step); cell !== null; cell = findData(area, cell, step)) found.push(cell);
    return found;
  };
  assert.deepEqual(collect(0, 1), [200, 1000, 8191]);
  assert.deepEqual(collect(8191, -1), [1000, 200, 0]);
  assert.equal(findData(area, 220, 1), 1000);
  assert.equal(findData(area, 220, -1), 200);
  assert.equal(findDataEnd(area), 8191);
  // The first cell counts even with no zeros above
  memory.clear();
  memory.set(3, 1);
  assert.deepEqual([findData(area, 0, 1), findData(area, 3, 1), findData(area, 3, -1)], [3, null, null]);
  assert.equal(findDataEnd(area), 3);
});

test("the search finds each file of a partition with clusters of 64 cells", () => {
  const memory = new CellMemory(8192);
  const area = new MemoryArea([memory]);
  // Small files in neighbouring clusters, the last one is longer
  for (const [start, length] of [[1024, 40], [1088, 4], [1152, 1], [1216, 500]]) {
    for (let cell = start; cell < start + length; cell += 1) memory.set(cell, 1);
  }
  const found = [];
  for (let cell = findData(area, 0, 1); cell !== null; cell = findData(area, cell, 1)) found.push(cell);
  assert.deepEqual(found, [1024, 1088, 1152, 1216]);
  assert.equal(findDataEnd(area), 1715);
});

test("the buttons go to the end of the last piece only if it is below the screen", () => {
  const memory = new CellMemory(8192);
  const area = new MemoryArea([memory]);
  for (let cell = 1000; cell < 1500; cell += 1) memory.set(cell, 1);
  assert.equal(findJump(area, 0, 1, { screenEnd: 99 }), 1000);
  assert.equal(findJump(area, 1000, 1, { screenEnd: 1099 }), 1499);
  assert.equal(findJump(area, 1000, 1, { screenEnd: 1499 }), null);
  // At the end of the memory the last row can be cut off, although it was jumped to
  assert.equal(findJump(area, 1499, 1, { screenEnd: 1495 }), null);
  assert.equal(findJump(area, 1499, -1, { screenEnd: 1599 }), 1000);
  assert.equal(findJump(area, 1000, -1, { screenEnd: 1099 }), null);
});

test("known files are found with no zeros between them, zeros inside do not stop the search", () => {
  const memory = new CellMemory(8192);
  const area = new MemoryArea([memory]);
  // Files at 14, 20, 21 and 400 (with zeros in the middle), other data after them
  for (const cell of [0, 14, 20, 21, 22, 400, 700, 999, 3000, 3001]) memory.set(cell, 1);
  const files = { starts: [14, 20, 21, 400], end: 1000 };
  const collect = (from, step) => {
    const found = [];
    const find = (cell) => findJump(area, cell, step, { screenEnd: 8191, files });
    for (let cell = find(from); cell !== null; cell = find(cell)) found.push(cell);
    return found;
  };
  assert.deepEqual(collect(0, 1), [14, 20, 21, 400, 3000]);
  assert.deepEqual(collect(8191, -1), [3000, 400, 21, 20, 14]);
});

test("a cell is typed as its number or as a byte", () => {
  assert.deepEqual(["12", " 0x30 ", "0X33", "0"].map(parseCell), [12, 12, 12, 0]);
  assert.deepEqual(["", "x", "-1", "1.5", "0x", "0xZZ"].map(parseCell), [null, null, null, null, null, null]);
});

test("the banks of a hard drive are found by the wires of its chip", async () => {
  const registry = createCoreRegistry();
  const world = new CircuitWorld(ENTITY_CLASSES, {
    entityWorld: registry.world.entities
  });
  const [rom, first, second] = await Promise.all([1, 2, 3].map(() => world.spawnEntity("gmod_wire_dhdd")));
  const screen = await world.spawnEntity("gmod_wire_digitalscreen");
  const chip = await world.spawnEntity("gmod_wire_expression2");
  for (const name of ["ROM", "Bank1", "Bank2", "Bank3", "Bank4"]) chip.defineInput(name, "xwl");
  assert.deepEqual(findDhddUse(world, first).banks, [first]);
  world.setSpecialOutput(rom.id, "Wirelink", true);
  world.connect(rom.id, "Wirelink", chip.id, "ROM");
  world.setSpecialOutput(second.id, "Wirelink", true);
  world.connect(second.id, "Wirelink", chip.id, "Bank1");
  world.setSpecialOutput(screen.id, "Wirelink", true);
  world.connect(screen.id, "Wirelink", chip.id, "Bank2");
  world.setSpecialOutput(first.id, "Wirelink", true);
  world.connect(first.id, "Wirelink", chip.id, "Bank3");
  world.setSpecialOutput(second.id, "Wirelink", true);
  world.connect(second.id, "Wirelink", chip.id, "Bank4");
  for (const dhdd of [first, second]) {
    const { chip: owner, banks } = findDhddUse(world, dhdd);
    assert.deepEqual([owner, banks], [chip, [second, first]]);
  }
  assert.deepEqual(findDhddUse(world, rom).banks, [rom]);
});

test("numbers and bytes that the user types are understood", () => {
  assert.deepEqual(["12", " -1 ", "1.5", "1,5", "0xFF", "-0x10"].map(parseCellValue), [12, -1, 1.5, 1.5, 255, -16]);
  assert.deepEqual(["", " ", "x", "0x", "1 2", "Infinity"].map(parseCellValue), [null, null, null, null, null, null]);
  assert.deepEqual(parseCellValues("1, -2\n0x10;1.5"), [1, -2, 16, 1.5]);
  assert.deepEqual([parseCellValues("1, two"), parseCellValues("")], [null, null]);
  assert.deepEqual(parseBytes("57 43 44\n00ff"), [0x57, 0x43, 0x44, 0, 255]);
  assert.deepEqual(parseBytes("0x01, 0x02"), [1, 2]);
  assert.deepEqual(["5", "", "hello", "5 7 4"].map(parseBytes), [null, null, null, null]);
});

test("replaced bytes change the numbers of their cells", () => {
  const cells = [0x00444357, -1, 0, 1.5];
  const source = { read: (cell) => cells[cell] };
  assert.deepEqual([...replaceBytes(source, 1, [0x41])], [[0, 0x00444157]]);
  assert.deepEqual([...replaceBytes(source, 2, [1, 2, 3, 4])], [[0, 0x02014357], [1, 0xffff0403 | 0]]);
  assert.deepEqual([...replaceBytes(source, 8, [255, 255, 255, 255])], [[2, 4294967295]]);
  assert.deepEqual([...replaceBytes({ ...source, isSigned: true }, 8, [255, 255, 255, 255])], [[2, -1]]);
  assert.deepEqual([...replaceBytes(source, 12, [7])], [[3, 7]]);
});

/** A device for an EditBuffer that remembers what was written. */
function createDevice(numbers) {
  const cells = new Map(Object.entries(numbers).map(([cell, value]) => [Number(cell), value]));
  const writes = [];
  return {
    cells,
    writes,
    read: (cell) => cells.get(cell) ?? 0,
    write: (changes) => {
      writes.push([...changes]);
      for (const [cell, value] of changes) cells.set(cell, value);
    }
  };
}

test("changes are shown at once and written only when they are saved", () => {
  const edits = new EditBuffer();
  const [disc, other] = [createDevice({ 1: 5 }), createDevice({ 1: 8 })];
  edits.edit(disc, new Map([[1, 6], [2, 0]]));
  assert.deepEqual([edits.read(disc, 1), edits.getOld(disc, 1), disc.read(1), edits.read(other, 1)], [6, 5, 5, 8]);
  assert.equal(edits.getOld(disc, 2), null, "the same number is no change");
  edits.edit(other, new Map([[1, 9]]));
  assert.equal(edits.save(), 2);
  assert.deepEqual([disc.writes, other.writes], [[[[1, 6]]], [[[1, 9]]]]);
  assert.deepEqual([edits.isEmpty, edits.getOld(disc, 1), edits.read(disc, 1)], [true, null, 6]);
  // The old number typed again is no change either
  edits.edit(disc, new Map([[1, 7]]));
  edits.edit(disc, new Map([[1, 6]]));
  assert.equal(edits.isEmpty, true);
});

test("edits are undone before and after they are saved", () => {
  const edits = new EditBuffer();
  const disc = createDevice({ 1: 5 });
  edits.edit(disc, new Map([[1, 6]]), "first");
  edits.edit(disc, new Map([[1, 7]]), "second");
  edits.edit(disc, new Map([[1, 7]]), "the same again");
  assert.equal(edits.undo().place, "second");
  assert.deepEqual([edits.read(disc, 1), edits.getOld(disc, 1)], [6, 5]);
  edits.edit(disc, new Map([[1, 8]]));
  edits.save();
  // Nothing is written by it: the old numbers are changes that have to be saved again
  edits.undo();
  assert.deepEqual([edits.read(disc, 1), edits.getOld(disc, 1), disc.read(1)], [6, 8, 8]);
  assert.equal(edits.undo().place, "first");
  assert.deepEqual([edits.read(disc, 1), edits.getOld(disc, 1), disc.read(1)], [5, 8, 8]);
  assert.equal(edits.undo(), null);
  edits.save();
  assert.deepEqual([disc.read(1), disc.writes.length], [5, 2]);
});

test("what a chip writes is seen under the changes of the user", () => {
  const edits = new EditBuffer();
  const disc = createDevice({ 1: 5, 2: 5 });
  edits.edit(disc, new Map([[1, 6]]));
  disc.cells.set(1, 7);
  disc.cells.set(2, 7);
  assert.deepEqual([edits.read(disc, 1), edits.getOld(disc, 1), edits.read(disc, 2)], [6, 7, 7]);
  edits.undo();
  assert.deepEqual([edits.read(disc, 1), edits.isEmpty], [7, true], "the undo does not bring 5 back");
});

test("an image over unsaved changes is undone with them", () => {
  const edits = new EditBuffer();
  const disc = createDevice({ 1: 5, 9: 5 });
  edits.edit(disc, new Map([[1, 6]]));
  edits.edit(disc, new Map([[9, 6]]));
  const unsaved = edits.take(disc, 0, 4);
  edits.pushStep(() => {
    edits.take(disc, 0, 4);
    disc.cells.set(1, 5);
    edits.put(disc, unsaved);
  });
  disc.cells.set(1, 100);
  assert.deepEqual([edits.read(disc, 1), edits.read(disc, 9)], [100, 6]);
  edits.edit(disc, new Map([[1, 101]]));
  edits.save();
  edits.undo();
  edits.undo();
  assert.deepEqual([edits.read(disc, 1), edits.getOld(disc, 1)], [6, 5]);
});

test("only the changed bytes of a cell are marked", () => {
  assert.deepEqual(getChangedBytes(0x00444157, 0x00444357), [false, true, false, false]);
  assert.deepEqual(getChangedBytes(-1, 4294967295), [true, true, true, true]);
  assert.deepEqual(getChangedBytes(5, 5), [false, false, false, false]);
});

test("an image of a memory keeps the bytes of every cell", () => {
  const cells = [1, 0, -1, 0x55aa, 0];
  const image = createCellImage((cell) => cells[cell], cells.length);
  assert.deepEqual([...image.subarray(8, 14)], [255, 255, 255, 255, 0xaa, 0x55]);
  assert.deepEqual([...readCellImage(image)], [[0, 1], [2, 4294967295], [3, 0x55aa]]);
  assert.deepEqual([...readCellImage(image, true)], [[0, 1], [2, -1], [3, 0x55aa]]);
  assert.deepEqual([...readCellImage(image.subarray(12, 13))], [[0, 0xaa]]);
  assert.equal(getCellNumber(getCellBytes(-5), true), -5);
});

test("the user writes to a DHDD even when chips may not", () => {
  const dhdd = new (ENTITY_CLASSES.get("gmod_wire_dhdd"))({ id: "hdd" });
  dhdd.onInputChange("AllowWrite", 0);
  dhdd.writeCell(5, 1);
  assert.deepEqual([dhdd.readCell(5), dhdd.size], [0, 0]);
  dhdd.setCell(5, 1);
  dhdd.think();
  assert.deepEqual([dhdd.readCell(5), dhdd.outputs.get("Size").value], [1, 6]);
  dhdd.setCell(5, 0);
  assert.equal(dhdd.memory.size, 0);
  dhdd.replaceMemory(new Map([[2, 7]]));
  assert.deepEqual([dhdd.readCell(2), dhdd.size, [...dhdd.memory.used].slice(0, 2)], [7, 3, [1, 0]]);
});
