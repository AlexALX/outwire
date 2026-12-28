// js/ui/nodes/cd/saved_library.js
// What the user has saved in the windows of discs and drives: drives, blank types of discs and discs with their data. A saved disc is a
// copy: what happens to a disc on the canvas does not change it.

import { normalizeDiscSettings } from "../../../libs/cd/disc.js";
import { SavedLists } from "../saved_lists.js";

// Where drives and blank types were before, in localStorage
const OLD_KEYS = { drives: "e2nodes.cdDrives", templates: "e2nodes.cdDiscs" };

/** @typedef {"drives"|"templates"|"discs"} Kind */
/** @typedef {{ name: string, settings: object, sectors: number, updatedAt: number }} SavedDisc sectors: how many are written */

/**
 * @typedef {object} CdStore where all of it is kept, js/platform/cd_store.js. Its methods can fail
 * @property {(kind: Kind) => Promise<{ name: string }[]>} getAll discs are without their data
 * @property {(kind: Kind, entry: { name: string }) => Promise<void>} put
 * @property {(kind: Kind, name: string) => Promise<void>} remove
 * @property {(kind: Kind, name: string, newName: string) => Promise<void>} rename a disc with its data
 * @property {(name: string) => Promise<Map<string, number[]>|null>} getDiscData
 * @property {(entry: SavedDisc, memory: Map<string, number[]>) => Promise<void>} putDisc
 * @property {(name: string) => Promise<void>} removeDisc
 * @property {(listener: (kind: Kind|null) => void) => void} watch the listener hears what other pages change, null: maybe everything
 */

function readOldList(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(list) ? list.filter((entry) => entry && typeof entry.name === "string") : [];
  } catch {
    return [];
  }
}

export class SavedLibrary extends SavedLists {
  /** @param {CdStore} store */
  constructor(store) {
    super(store, ["drives", "templates", "discs"]);
  }

  async load() {
    await super.load();
    try {
      await this.#takeOldLists();
    } catch (err) {
      console.error("Cannot move the saved drives and disc types into the database:", err); // they stay where they are
    }
  }

  /** Adds an entry or replaces the one with the same name. It fails if there is no room. @param {"drives"|"templates"} kind */
  async save(kind, entry) {
    await this.store.put(kind, entry);
    await this.update([kind]);
  }

  /** The same for a disc with its data. @param {{ name: string, settings: object, memory: Map<string, number[]> }} disc */
  async saveDisc({ name, settings, memory }) {
    const entry = { name, settings: normalizeDiscSettings(settings), sectors: memory.size, updatedAt: Date.now() };
    // Chips can write on the disc before the database is open
    await this.store.putDisc(entry, structuredClone(memory));
    await this.update(["discs"]);
  }

  /** The data of a saved disc, a new copy each time. */
  async loadDiscData(name) {
    const memory = await this.store.getDiscData(name);
    if (!memory) throw new Error(`"${name}" is not saved any more.`);
    return memory;
  }

  /** @param {Kind} kind */
  async remove(kind, name) {
    if (kind !== "discs") {
      await super.remove(kind, name);
      return;
    }
    await this.store.removeDisc(name);
    await this.update([kind]);
  }

  /** An entry that is in the database already is newer. */
  async #takeOldLists() {
    for (const [kind, key] of Object.entries(OLD_KEYS)) {
      const entries = readOldList(key);
      if (!entries.length) continue;
      for (const entry of entries) if (!this.has(kind, entry.name)) await this.store.put(kind, entry);
      localStorage.removeItem(key);
      await this.update([kind]);
    }
  }
}
