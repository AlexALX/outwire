// js/ui/nodes/windows/chip_target.js
// Which file a chip gets from its window. A chip runs one file with all that it includes, while the editor can have any of them.

import { isSameFile } from "../../editor/files/code_files.js";

/** @typedef {{ path: string, isEdited: boolean }} CodeFile isEdited: the chip has got a code that is not the one of the file */

export class ChipTarget {
  /** The file that the chip runs now, null: its code is from none. @type {CodeFile|null} */
  main = null;
  #running = []; // paths of the files that the chip has included
  #files;
  #chosen = "";

  /** @param {import("../../editor/files/code_files.js").CodeFiles} files */
  constructor(files) {
    this.#files = files;
  }

  /** Another chip, or this one has got a file. @param {CodeFile|null} main @param {string[]} [includes] what the chip has included */
  reset(main, includes = []) {
    this.main = main;
    this.#running = includes;
    this.#chosen = "";
  }

  /** The user wants the chip to have this file. It counts as long as the opened file belongs to it. */
  choose(path) {
    this.#chosen = path;
  }

  /** Is the opened file a part of the program of this one? The chip knows it best, but the files can have changed since its start. */
  isUsedBy(path, opened) {
    if (!path || !opened) return false;
    const isRunning = path === this.main?.path && this.#running.some((include) => isSameFile(include, opened));
    return isRunning || isSameFile(path, opened) || this.#files.isIncluded(opened, path);
  }

  /**
   * What the chip gets with an upload now: what they have chosen, or the file of the chip if the opened one is a part of it,
   * or else the opened file itself.
   * @param {string} opened path of the file in the editor, "": a code without a file
   */
  get(opened) {
    if (!opened) return "";
    return [this.#chosen, this.main?.path ?? ""].find((path) => this.isUsedBy(path, opened)) ?? opened;
  }

  /** Files to choose from: that of the chip, others that include the opened one, and the opened one itself. @returns {string[]} */
  getChoices(opened) {
    if (!opened) return [];
    const mains = this.#files.findMains(opened), main = this.main?.path;
    const first = main && !isSameFile(main, opened) && this.isUsedBy(main, opened) ? [main] : [];
    return [...first, ...mains.filter((path) => !first.some((other) => isSameFile(other, path))), opened];
  }
}
