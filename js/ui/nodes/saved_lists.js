// js/ui/nodes/saved_lists.js
// What the lists of things that the user has saved in the browser have in common: drives and discs (cd/saved_library.js), circuits and
// parts (blueprints/saved_blueprints.js). Here are also the names and texts for files with several of these things.

/**
 * @typedef {object} ListStore where all of it is kept, see js/platform/. Its methods can fail
 * @property {(kind: string) => Promise<{ name: string }[]>} getAll without big data
 * @property {(kind: string, name: string) => Promise<void>} remove
 * @property {(kind: string, name: string, newName: string) => Promise<void>} rename
 * @property {(listener: (kind: string|null) => void) => void} watch the listener hears what other pages change, null: maybe everything
 */

/** What to tell the user if something was not saved. */
export const describeSaveError = (err) =>
  err?.name === "QuotaExceededError"
    ? "Not saved: the browser has no more room for this site."
    : `Not saved: ${err?.message || err}`;

export class SavedLists {
  #lists;
  #listeners = new Set();

  /** @param {ListStore} store @param {string[]} kinds one list for each */
  constructor(store, kinds) {
    this.store = store;
    this.kinds = kinds;
    this.#lists = Object.fromEntries(kinds.map((kind) => [kind, []]));
    store.watch((kind) => this.update(kind ? [kind] : kinds));
  }

  /** Reads the lists. Before that they are empty. */
  async load() {
    await this.update(this.kinds);
  }

  /** @param {string} kind @returns {{ name: string }[]} sorted by name, do not change them */
  get(kind) {
    return this.#lists[kind];
  }

  has(kind, name) {
    return this.#lists[kind].some((entry) => entry.name === name);
  }

  async remove(kind, name) {
    await this.store.remove(kind, name);
    await this.update([kind]);
  }

  /** It fails if the new name is taken. */
  async rename(kind, name, newName) {
    if (this.has(kind, newName)) throw new Error(`there is another "${newName}".`);
    await this.store.rename(kind, name, newName);
    await this.update([kind]);
  }

  /** @param {() => void} listener called after every change of a list, also by another page */
  subscribe(listener) {
    this.#listeners.add(listener);
  }

  /** Reads some lists again, after a change of the store. */
  async update(kinds) {
    try {
      const lists = await Promise.all(kinds.map((kind) => this.store.getAll(kind)));
      kinds.forEach((kind, i) => {
        this.#lists[kind] = lists[i].sort((a, b) => a.name.localeCompare(b.name));
      });
    } catch (err) {
      console.error(`Cannot read what is saved (${kinds.join(", ")}):`, err);
      return;
    }
    for (const listener of this.#listeners) listener();
  }
}

/** Different names can give the same file name, also because Windows does not care about upper and lower case. */
export function getFreePath(base, extension, taken) {
  let path = `${base}.${extension}`;
  for (let n = 2; taken.has(path.toLowerCase()); n += 1) path = `${base}_${n}.${extension}`;
  taken.add(path.toLowerCase());
  return path;
}

/** The name of a file with all of the user's things of a kind. @param {string} kind @param {Date} date */
export function getArchiveName(kind, date, extension = "zip") {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
  return `my_${kind}_${day}.${extension}`;
}

const count = (number, word) => (number ? `${number} ${word}${number === 1 ? "" : "s"}` : "");

const MAX_LISTED = 3;
export const listSome = (texts, divider = ", ") =>
  texts.slice(0, MAX_LISTED).join(divider) + (texts.length > MAX_LISTED ? ` and ${texts.length - MAX_LISTED} more` : "");

/**
 * What to tell the user after files were loaded into the lists.
 * @param {{ renamed: string[], same: number, problems: string[] }} result also with the numbers of new things: "discs", "parts"...
 */
export function describeLoaded({ renamed, same, problems, ...numbers }) {
  const loaded = Object.entries(numbers).map(([kind, number]) => count(number, kind.replace(/s$/, ""))).filter(Boolean);
  return [
    `${loaded.join(" and ") || "Nothing"} loaded.`,
    renamed.length ? `Their names were taken, so they have new ones: ${listSome(renamed)}.` : "",
    same ? `Here already: ${same}.` : "",
    listSome(problems, " ")
  ].filter(Boolean).join(" ");
}
