// js/ui/editor/tabs/tab_store.js
// Where the browser keeps the opened tabs: every window of a page has a list of its own, or the last one that writes would take the
// codes of the others that are not saved. A window that is opened gets what the closed ones have left. Which ones are closed is known
// from the locks of the browser, which it gives back by itself, also after a crash.

import { getFileName, isSameFile } from "../files/code_files.js";

const RELOAD_WAIT = 500; // ms until the page before a reload has given its lock back at the latest

/** @typedef {{ path?: string, title?: string, origin?: string, note?: string, code?: string, isDirty?: boolean, isActive?: boolean }} SavedTab */

/** The text of one window. Older ones are only a list. @returns {{ time: number, tabs: SavedTab[] }} without what is damaged */
export function readTabSet(text) {
  let saved = null;
  try {
    saved = JSON.parse(text);
  } catch {
    // It has no tabs
  }
  const tabs = Array.isArray(saved) ? saved : saved?.tabs, isText = (value) => typeof value === "string";
  return {
    time: Number.isFinite(saved?.time) ? saved.time : 0,
    tabs: (Array.isArray(tabs) ? tabs : []).filter((tab) => (isText(tab?.path) && tab.path !== "") || isText(tab?.code))
  };
}

/** The tabs of all these windows, those of the one that was used last at first. The same one is there once. @param {ReturnType<typeof readTabSet>[]} sets @returns {SavedTab[]} */
export function mergeTabSets(sets) {
  const result = [], lists = sets.filter(({ tabs }) => tabs.length).sort((a, b) => b.time - a.time).map(({ tabs }) => tabs);
  for (const tab of lists.flatMap((tabs, i) => tabs.map((tab) => ({ ...tab, isActive: i === 0 && tab.isActive === true })))) {
    const { path, code } = tab, hasCopy = result.some((other) => !other.path && other.code === code);
    const known = path && result.find((other) => other.path && isSameFile(path, other.path));
    if (!path) {
      if (!hasCopy) result.push(tab);
    } else if (!known) result.push(tab);
    else if (tab.isDirty && !known.isDirty) Object.assign(known, { code, isDirty: true });
    else if (tab.isDirty && known.code !== code && !hasCopy) { // a file has one tab
      result.push({ title: getFileName(path), note: `Another version of ${path}`, code, isDirty: true });
    }
  }
  return result;
}

/** Sites can be forbidden to keep data. */
function tryTo(action) {
  try {
    return action();
  } catch {
    return null;
  }
}

export class TabStore {
  #key;
  #locks;
  #textKey; // where the tabs of this window are
  #time = Date.now();
  #written = "";

  /** @param {string} key in localStorage, for all windows of a page @param {LockManager} [locks] without them (http in a local network) all windows share one list */
  constructor(key, locks = globalThis.navigator?.locks) {
    this.#key = key;
    this.#textKey = key;
    this.#locks = locks;
  }

  /** What this window shows at first. It never fails. @returns {Promise<{ tabs: SavedTab[], isFirstTime: boolean }>} isFirstTime: nobody has had any tabs, closed ones too */
  async open() {
    try {
      if (this.#locks) return await this.#openOwn();
    } catch {
      // The browser does not allow it
    }
    this.#textKey = this.#key;
    const text = tryTo(() => localStorage.getItem(this.#key));
    return { tabs: readTabSet(text).tabs, isFirstTime: text === null };
  }

  /** Fails if there is no room. @param {SavedTab[]} tabs */
  write(tabs) {
    const text = JSON.stringify(tabs);
    if (text !== this.#written) this.#time = Date.now(); // not when the page is only closed
    localStorage.setItem(this.#textKey, JSON.stringify({ time: this.#time, tabs }));
    this.#written = text;
  }

  async #openOwn() {
    const known = tryTo(() => sessionStorage.getItem(this.#key)); // is still there after a reload
    const isOwn = known !== null && known.startsWith(`${this.#key}.`) && await this.#claim(known, RELOAD_WAIT);
    const set = isOwn ? readTabSet(localStorage.getItem(known)) : null;
    if (set?.tabs.length) { // an empty one looks for those of closed windows, as a new one
      this.#textKey = known;
      this.#time = set.time;
      this.#written = JSON.stringify(set.tabs);
      return { tabs: set.tabs, isFirstTime: false };
    }
    const copied = known !== null && !isOwn ? localStorage.getItem(known) : null; // the browser has duplicated a window
    return this.#locks.request(`${this.#key} opens`, async () => { // one window after another
      const id = isOwn ? known : `${this.#key}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      if (!isOwn) await this.#claim(id);
      this.#textKey = id;
      tryTo(() => sessionStorage.setItem(this.#key, id));

      const { held, pending } = await this.#locks.query(), used = new Set([...held, ...pending].map(({ name }) => name));
      const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((key) => key === this.#key || key.startsWith(`${this.#key}.`));
      const left = copied === null ? keys.filter((key) => !used.has(key)) : [];
      const tabs = copied === null ? mergeTabSets(left.map((key) => readTabSet(localStorage.getItem(key)))) : readTabSet(copied).tabs;
      const texts = left.map((key) => [key, localStorage.getItem(key)]);
      for (const key of left) localStorage.removeItem(key); // there may be no room for both
      try {
        this.write(tabs);
      } catch {
        for (const [key, text] of texts) tryTo(() => localStorage.setItem(key, text));
      }
      return { tabs, isFirstTime: keys.length === 0 };
    });
  }

  /** The window has this name until it is closed. @returns {Promise<boolean>} false: another one has it */
  #claim(name, wait = 0) {
    return new Promise((resolve) => {
      const options = wait ? { signal: AbortSignal.timeout(wait) } : {};
      this.#locks.request(name, options, () => {
        resolve(true);
        return new Promise(() => {});
      }).catch(() => resolve(false));
    });
  }
}
