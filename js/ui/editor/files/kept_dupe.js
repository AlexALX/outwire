// js/ui/editor/files/kept_dupe.js
// The AdvDupe2 file that was imported last. It stays until the user puts it away or imports another one, also after a reload, so that it can
// be exported with the codes that they have changed since then.

import { isSameFile } from "./code_files.js";
import { getNotedLabel } from "./dupe_codes.js";

/**
 * @typedef {object} ImportedDupe
 * @property {string} name of the file
 * @property {Uint8Array} bytes the file as it was
 * @property {number} chips how many chips with a code are in it
 * @property {Record<string, string>} paths files that the user has saved its codes as: label -> path. Only for those that were in a tab without a
 *   file, or that have no path in the dupe
 * @property {Record<string, string|null>} known what was here after the import, by the paths in small letters. null: there was no such file
 */

export class KeptDupe {
  /** null: there is none. @type {ImportedDupe|null} */
  current = null;
  /** It is known if there is one. @type {Promise<void>} */
  ready;
  #store;
  #listeners = new Set();
  #changes = 0;

  /**
   * @param {{ get: () => Promise<ImportedDupe|null>, put: (dupe: ImportedDupe) => Promise<void>, remove: () => Promise<void>,
   *   watch: (listener: () => void) => void }} store
   */
  constructor(store) {
    this.#store = store;
    this.ready = this.#read();
    store.watch(() => this.#read());
  }

  /** @param {() => void} listener is called when there is another one or none any more */
  subscribe(listener) {
    this.#listeners.add(listener);
  }

  /** Without room in the browser it is only there until the page closes. @param {ImportedDupe} dupe */
  async keep(dupe) {
    this.#set(dupe);
    await this.#store.put(dupe).catch(() => {});
  }

  /**
   * A tab was saved as a file. If a code of the AdvDupe2 file was in it, it is in this file from now on, whatever that is called.
   * @param {string} path @param {{ path: string, note: string }} before what the tab was
   */
  async follow(path, before) {
    const { current } = this;
    if (!current) return;
    const others = Object.entries(current.paths).filter(([, known]) => !isSameFile(known, path)); // it was written over
    const label = before.path
      ? Object.keys(current.paths).find((key) => isSameFile(current.paths[key], before.path)) : getNotedLabel(before.note, current.name);
    if (!label || (current.paths[label] && isSameFile(current.paths[label], path))) return;
    await this.keep({ ...current, paths: { ...Object.fromEntries(others), [label]: path } });
  }

  async clear() {
    this.#set(null);
    await this.#store.remove().catch(() => {});
  }

  async #read() {
    const count = this.#changes;
    let dupe;
    try {
      dupe = await this.#store.get();
    } catch {
      return; // the browser keeps nothing
    }
    if (count === this.#changes) this.#set(dupe);
  }

  #set(dupe) {
    this.#changes++;
    this.current = dupe;
    for (const listener of this.#listeners) listener();
  }
}
