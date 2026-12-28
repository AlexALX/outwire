// js/ui/common/saved_settings.js
// Settings of a page that the browser remembers.

/** Sizes of the text that the pages offer, their styles know them by these ids. */
export const TEXT_SIZES = Object.freeze({ s: "Small", m: "Medium", l: "Large" });

/**
 * @typedef {object} SettingsKind
 * @property {string} storageKey in localStorage
 * @property {Record<string, boolean|string|number>} defaults
 * @property {Record<string, string[]>} [choices] what a text can be
 * @property {Record<string, [number, number]>} [ranges] from where to where a number can be
 */

/** What was saved, with the usual values for everything that is missing or damaged. @param {SettingsKind} kind */
export function readSettings(text, { defaults, choices = {}, ranges = {} }) {
  let saved = null;
  try {
    saved = JSON.parse(text);
  } catch {
    // The defaults will do
  }
  const isValid = (key, value) => {
    if (choices[key]) return choices[key].includes(value);
    if (ranges[key]) return Number.isFinite(value) && value >= ranges[key][0] && value <= ranges[key][1];
    return typeof value === typeof defaults[key];
  };
  return Object.fromEntries(Object.entries(defaults).map(([key, usual]) => {
    const value = saved?.[key];
    return [key, isValid(key, value) ? value : usual];
  }));
}

export class SavedSettings {
  #storageKey;
  #values;
  #listeners = new Set();

  /** @param {SettingsKind} kind */
  constructor(kind) {
    this.#storageKey = kind.storageKey;
    let text = null;
    try {
      text = localStorage.getItem(this.#storageKey);
    } catch {
      // The browser does not allow to keep data
    }
    this.#values = readSettings(text, kind);
  }

  get(key) {
    return this.#values[key];
  }

  /** @param {Record<string, boolean|string|number>} changes */
  set(changes) {
    Object.assign(this.#values, changes);
    try {
      localStorage.setItem(this.#storageKey, JSON.stringify(this.#values));
    } catch {
      // It works without it, only the next time everything is as before
    }
    for (const listener of this.#listeners) listener(changes);
  }

  toggle(key) {
    this.set({ [key]: !this.get(key) });
  }

  matches(values) {
    return Object.entries(values).every(([key, value]) => this.get(key) === value);
  }

  /** Calls the listener with what has changed, and once now with everything. */
  watch(listener) {
    this.#listeners.add(listener);
    listener({ ...this.#values });
  }
}
