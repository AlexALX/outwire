// js/ui/nodes/memory/edit_buffer.js
// What the user has changed in a window with cells of a memory. It is shown there at once, but
// written only when the user saves it. Every edit can be undone, before and after that.
//
// A device is where the cells are: { read(cell), write(cells) }. Its object has to stay the same.

const MAX_STEPS = 1000;

export class EditBuffer {
  constructor() {
    this.clear();
  }

  /** Forgets the changes and the edits that could be undone. */
  clear() {
    this.changes = new Map(); // device -> Map of its cells -> their new numbers
    this.steps = []; // { restore, place }, the last one is the newest
    this.saves = 0;
  }

  get isEmpty() {
    return Array.from(this.changes.values()).every(({ size }) => !size);
  }

  /** The number that is shown: the new one or the one in the memory. */
  read(device, cell) {
    return this.changes.get(device)?.get(cell) ?? device.read(cell);
  }

  /** The number in the memory if the user has changed it here, otherwise null. */
  getOld(device, cell) {
    const value = this.changes.get(device)?.get(cell);
    if (value === undefined) return null;
    const old = device.read(cell);
    return old === value ? null : old; // a chip may have written the same
  }

  _set(device, cell, value) {
    if (!this.changes.has(device)) this.changes.set(device, new Map());
    const cells = this.changes.get(device);
    if (value === device.read(cell)) cells.delete(cell);
    else cells.set(cell, value);
  }

  /**
   * @param {object} device
   * @param {Map<number, number>} cells cell -> its new number
   * @param {*} [place] see undo()
   */
  edit(device, cells, place = null) {
    // An edit that changes nothing would be an undo that does nothing
    if (Array.from(cells).every(([cell, value]) => value === this.read(device, cell))) return;
    const { saves } = this;
    const unsaved = this.changes.get(device);
    const before = Array.from(cells.keys(), (cell) => ({
      cell,
      value: this.read(device, cell),
      wasChanged: unsaved?.has(cell) ?? false
    }));
    this.pushStep(() => {
      for (const { cell, value, wasChanged } of before) {
        // After a save the old number is a change again. Without one the memory still has it, or
        // what a chip has written since
        if (wasChanged || saves !== this.saves) this._set(device, cell, value);
        else this.changes.get(device)?.delete(cell);
      }
    }, place);
    for (const [cell, value] of cells) this._set(device, cell, value);
  }

  /** @param {() => void} restore brings back what was there before something else than edit() */
  pushStep(restore, place = null) {
    this.steps.push({ restore, place });
    if (this.steps.length > MAX_STEPS) this.steps.shift();
  }

  /** @returns {{ place: * }|null} place: what the edit was given; null: there is nothing to undo */
  undo() {
    const step = this.steps.pop();
    step?.restore();
    return step ?? null;
  }

  /** Writes the changes. @returns {number} how many cells */
  save() {
    let count = 0;
    for (const [device, cells] of this.changes) {
      if (cells.size) device.write(cells);
      count += cells.size;
    }
    this.changes.clear();
    this.saves += 1;
    return count;
  }

  /** Takes the changes of some cells away, for put(). */
  take(device, first, length) {
    const cells = this.changes.get(device) ?? new Map();
    const taken = new Map(Array.from(cells).filter(([cell]) => cell >= first && cell < first + length));
    for (const cell of taken.keys()) cells.delete(cell);
    return taken;
  }

  put(device, cells) {
    for (const [cell, value] of cells) this._set(device, cell, value);
  }
}
