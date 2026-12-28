// js/libs/cell_memory.js
// Memory of a device made of cells with numbers. It counts the cells in use of each block, so
// that a picture or a search does not have to go through all of them.

export const CELLS_PER_BLOCK = 512;
// Zeros between two pieces of data. It has to be less than a cluster of a file system (64 cells
// on a small partition): a file fills the rest of its last cluster with fewer zeros than that.
const DATA_GAP = 16;

/** address -> number. The owner stores no zeros: a cell that is not here reads as 0. */
export class CellMemory extends Map {
  #cells = null; // see toArray()

  /** @param {number} length cells of the device */
  constructor(length) {
    super();
    this.length = length;
    this.used = new Uint16Array(Math.ceil(length / CELLS_PER_BLOCK));
    this.revision = 0;
  }

  set(address, value) {
    if (!this.has(address)) this.used[Math.floor(address / CELLS_PER_BLOCK)] += 1;
    this.revision += 1;
    if (this.#cells) this.#cells[address] = value;
    return super.set(address, value);
  }

  /** The cells as a list for E2. As a table of Lua it is always the same one, which changes together with the memory until that is cleared. */
  toArray() {
    if (!this.#cells) {
      this.#cells = [];
      for (const [address, value] of this) this.#cells[address] = value;
    }
    return this.#cells;
  }

  delete(address) {
    if (!super.delete(address)) return false;
    this.used[Math.floor(address / CELLS_PER_BLOCK)] -= 1;
    this.revision += 1;
    if (this.#cells) delete this.#cells[address];
    return true;
  }

  clear() {
    super.clear();
    this.#cells = null;
    this.used.fill(0);
    this.revision += 1;
  }
}

/** Several memories of the same length one after another, seen as one. The data is not copied. */
export class MemoryArea {
  /** @param {CellMemory[]} banks */
  constructor(banks) {
    this.banks = banks;
    this.bankLength = banks[0].length;
    this.length = this.bankLength * banks.length;
  }

  /** Changes with every write. */
  get revision() {
    return this.banks.reduce((sum, bank) => sum + bank.revision, 0);
  }

  /** Cells that are not 0. */
  get written() {
    return this.banks.reduce((sum, bank) => sum + bank.size, 0);
  }

  /** @returns {[number, number]} index of the bank and the cell in it */
  locate(cell) {
    return [Math.floor(cell / this.bankLength), cell % this.bankLength];
  }

  read(cell) {
    const [bank, address] = this.locate(cell);
    return this.banks[bank]?.get(address) ?? 0;
  }

  /** How many cells of a block are in use. */
  getUsed(block) {
    const [bank, address] = this.locate(block * CELLS_PER_BLOCK);
    return this.banks[bank]?.used[address / CELLS_PER_BLOCK] ?? 0;
  }
}

/**
 * Where a piece of data starts: a cell that is not 0 after at least `gap` zeros.
 * @param {{ length: number, read: (cell: number) => number, getUsed: (block: number) => number }} area
 * @param {number} from the search starts next to this cell
 * @param {1|-1} step down or up
 * @returns {number|null}
 */
export function findData(area, from, step, gap = DATA_GAP) {
  const isEmptyBlock = (cell) => !area.getUsed(Math.floor(cell / CELLS_PER_BLOCK));
  if (step < 0) {
    let start = null; // the topmost cell of the piece so far
    let zeros = 0;
    for (let cell = Math.min(from, area.length) - 1; cell >= 0; cell -= 1) {
      if (isEmptyBlock(cell)) {
        const first = cell - (cell % CELLS_PER_BLOCK);
        zeros += cell - first + 1;
        cell = first;
      } else if (area.read(cell)) {
        start = cell;
        zeros = 0;
      } else {
        zeros += 1;
      }
      if (start !== null && zeros >= gap) return start;
    }
    return start;
  }
  let zeros = 0;
  let before = from;
  while (before >= 0 && zeros < gap && !area.read(before)) {
    zeros += 1;
    before -= 1;
  }
  if (before < 0) zeros = gap; // nothing at all above
  for (let cell = from + 1; cell < area.length; cell += 1) {
    if (isEmptyBlock(cell)) {
      const last = cell - (cell % CELLS_PER_BLOCK) + CELLS_PER_BLOCK - 1;
      zeros += last - cell + 1;
      cell = last;
    } else if (!area.read(cell)) {
      zeros += 1;
    } else if (zeros >= gap) {
      return cell;
    } else {
      zeros = 0;
    }
  }
  return null;
}

/** As findData(), but zeros inside of the files do not count: only the rest is searched for them. */
function findFile(area, from, step, { starts, end }) {
  if (step > 0) return starts.find((start) => start > from) ?? findData(area, Math.max(from, end), 1);
  const cell = from > end ? findData(area, from, -1) : null;
  return cell > end ? cell : starts.findLast((start) => start < from) ?? null;
}

/** The last cell that is not 0. Null: there is no data. */
export function findDataEnd(area) {
  for (let block = Math.ceil(area.length / CELLS_PER_BLOCK) - 1; block >= 0; block -= 1) {
    if (!area.getUsed(block)) continue;
    const first = block * CELLS_PER_BLOCK;
    for (let cell = Math.min(area.length, first + CELLS_PER_BLOCK) - 1; cell >= first; cell -= 1) {
      if (area.read(cell)) return cell;
    }
  }
  return null;
}

/**
 * Where the buttons "Previous data" and "Next data" go to. Null: there is no more data.
 * @param {object} area see findData(), as from and step
 * @param {{ screenEnd: number, files?: { starts: number[], end: number }|null }} options
 *   screenEnd: the last visible cell. The last piece may be longer than the screen, then its end is
 *   what is left to see; files: where they start, if it is known, and the cell after the last one
 */
export function findJump(area, from, step, { screenEnd, files = null }) {
  const cell = files ? findFile(area, from, step, files) : findData(area, from, step);
  if (cell !== null || step < 0) return cell;
  const end = findDataEnd(area);
  return end > Math.max(from, screenEnd) ? end : null;
}
