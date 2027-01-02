// js/glua/game/data_files.js
// The folder data/ of the game, as Lua needs it: everything can be read at once. Both sides use the same one.

import { decodeByteText } from "../../libs/lua/byte_text.js";

/** @typedef {{ data: string|Uint8Array, time: number }} DataFile time: of its last change, in seconds */

export class DataFiles {
  /** By paths in small letters. @type {Map<string, DataFile>} */
  #files = new Map();
  #folders = new Set();
  #onChange;

  /**
   * @param {[string, DataFile][]} [files] what is there from the beginning, by their paths
   * @param {(path: string, data: string|Uint8Array|null, isPart: boolean) => void} [onChange] hears what Lua has written. null: the file is removed,
   *   isPart: this belongs behind what it had
   */
  constructor(files = [], onChange = () => {}) {
    this.#onChange = onChange;
    for (const [path, file] of files) this.load(path, file);
  }

  /** A file that came from somewhere else, null: it is gone. */
  load(path, file) {
    if (file) this.#files.set(path.toLowerCase(), file);
    else this.#files.delete(path.toLowerCase());
  }

  /** @returns {DataFile|null} */
  get(path) {
    return this.#files.get(path) ?? null;
  }

  /** @param {string} data as decodeByteText() makes it */
  write(path, data, isPart = false) {
    const old = isPart ? this.#files.get(path)?.data ?? "" : "";
    const before = typeof old === "string" ? old : decodeByteText(old);
    this.#files.set(path, { data: before + data, time: Math.floor(Date.now() / 1000) });
    this.#onChange(path, data, isPart);
  }

  addFolder(path) {
    this.#folders.add(path);
  }

  /** A file, or a folder with nothing in it. @returns {boolean} false: it is still there, or was not there at all */
  remove(path) {
    if (this.#files.delete(path)) {
      this.#onChange(path, null, false);
      return true;
    }
    return !this.listAll().some((name) => name.startsWith(`${path}/`)) && this.#folders.delete(path);
  }

  /** All files, and folders with "/" at their ends. */
  listAll() {
    return [...this.#files.keys(), ...Array.from(this.#folders, (path) => `${path}/`)];
  }
}
