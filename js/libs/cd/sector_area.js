// js/libs/cd/sector_area.js
// Sectors of a disc one after another, seen as one memory, as MemoryArea does it with banks. A
// sector is as large as a block of cell_memory.js, so its number is also the number of a block.

import { BYTES_PER_BLOCK as CELLS, sectorKey } from "./disc.js";

const usedCells = new WeakMap(); // data of a sector -> numbers in it that are not 0

function countUsed(block) {
  if (!usedCells.has(block)) usedCells.set(block, block.filter((value) => Number(value)).length);
  return usedCells.get(block);
}

export class SectorArea {
  /**
   * @param {{ memory: Map<string, number[]>, writeSector: (sector: number, track: number,
   *   stack: number, block: number[]) => void }} disc its arrays are replaced, never changed
   * @param {{ sector: number, track: number, stack: number }[]} places in the order of the cells
   * @param {number} [stacks] that the places are on, each with the same number of them
   */
  constructor(disc, places, stacks = 1) {
    this.disc = disc;
    this.places = places;
    this.keys = places.map(({ sector, track, stack }) => sectorKey(sector, track, stack));
    this.length = places.length * CELLS;
    this.bankLength = this.length / stacks;
  }

  /** Data of a sector, or null if nothing is written there. */
  getBlock(index) {
    return this.disc.memory.get(this.keys[index]) ?? null;
  }

  read(cell) {
    return Number(this.getBlock(Math.floor(cell / CELLS))?.[cell % CELLS] ?? 0);
  }

  /** How many cells of a sector are in use. */
  getUsed(index) {
    const block = this.getBlock(index);
    return block ? countUsed(block) : 0;
  }

  /**
   * Every sector is written once. Zeros alone do not make a sector a written one.
   * @param {Iterable<[number, number]>} cells cell -> its new number
   */
  write(cells) {
    const blocks = new Map();
    for (const [cell, value] of cells) {
      const index = Math.floor(cell / CELLS);
      let block = blocks.get(index);
      if (!block) {
        const before = this.getBlock(index);
        if (!before && !value) continue;
        block = [...(before ?? [])];
        blocks.set(index, block);
      }
      while (block.length <= cell % CELLS) block.push(0);
      block[cell % CELLS] = value;
    }
    for (const [index, block] of blocks) {
      const { sector, track, stack } = this.places[index];
      this.disc.writeSector(sector, track, stack, block);
    }
  }
}
