// js/platform/user_files.js
// Files and sounds that the browser keeps for chips: what the user has added and what chips have written. They have the paths of the game:
// "e2files/..." is what fileLoad() reads, "sound/..." what soundPlay() plays. As on Windows it does not matter whether letters are big.

import { toLetters } from "../libs/lua/byte_text.js";
import { toFileBytes } from "../libs/files.js";

const QUIET_MS = 500; // a chip writes a big file in many parts, so it is saved after a pause
const MAX_WAIT_MS = 5000; // or at the latest then
const BATCH_SIZE = 8 * 1024 * 1024; // how much is saved at once

/** @typedef {{ path: string, size: number, updatedAt: number, isUnsaved?: boolean }} UserFile isUnsaved: only there until the page is closed */

/**
 * @typedef {object} FileStore where all of it is kept, js/platform/file_store.js. Its methods can fail
 * @property {() => Promise<(UserFile & { key: string })[]>} getAll without what is in them
 * @property {(key: string) => Promise<string|Uint8Array|null>} getData
 * @property {(files: (UserFile & { key: string, data: string|Uint8Array })[]) => Promise<void>} put all of them or none
 * @property {(keys: string[]) => Promise<void>} remove
 * @property {(key: string, entry: UserFile & { key: string }) => Promise<void>} rename
 * @property {(listener: () => void) => void} watch the listener hears that another page has changed something
 */

const toKey = (path) => path.toLowerCase();
const toText = (data) => (typeof data === "string" ? data : toLetters(data));

export class UserFiles {
  #store;
  /** What the store has. @type {Map<string, UserFile & { key: string }>} */
  #files = new Map();
  /** What chips have written and is not saved yet. isPart: it belongs behind what the store has. */
  #written = new Map();
  #listeners = new Set();
  #queue = Promise.resolve(); // changes of the store, one after another
  #loadCount = 0;
  #timer = null;
  #waitsSince = 0;

  /** @param {FileStore} store */
  constructor(store) {
    this.#store = store;
    this.isReady = false;
    /** Resolves when the list is read, also if that has failed: then there are only files in memory. */
    this.ready = this.#load().then(() => { this.isReady = true; });
    store.watch(() => this.#load());
  }

  /** @param {() => void} listener called after every change of what is saved, also by another page */
  subscribe(listener) {
    this.#listeners.add(listener);
  }

  /** @param {string} [folder] with "/" at its end @returns {UserFile[]} */
  list(folder = "") {
    const files = new Map(this.#files);
    for (const [key, { path, text, updatedAt, hasFailed }] of this.#written) {
      files.set(key, { path, size: text.length, updatedAt, isUnsaved: hasFailed });
    }
    const start = toKey(folder);
    return [...files].filter(([key]) => key.startsWith(start)).map(([, file]) => file);
  }

  /** @returns {UserFile|null} */
  find(path) {
    const key = toKey(path), written = this.#written.get(key);
    return written ? { path: written.path, size: written.text.length, updatedAt: written.updatedAt } : this.#files.get(key) ?? null;
  }

  /** @returns {Promise<string|Uint8Array|null>} the text that a chip has written, or the bytes of a file of the user */
  async read(path) {
    await this.ready;
    const key = toKey(path), written = this.#written.get(key);
    if (written) {
      await this.#complete(key, written);
      return written.text;
    }
    return this.#files.has(key) ? this.#store.getData(key) : null;
  }

  /** @returns {Promise<Uint8Array|null>} */
  async readBytes(path) {
    const data = await this.read(path);
    return typeof data === "string" ? toFileBytes(data) : data;
  }

  /** What a chip writes can be read at once, it is saved a bit later. */
  write(path, text, append = false) {
    const key = toKey(path);
    let file = this.#written.get(key);
    if (!file || !append) {
      file = { path: this.#files.get(key)?.path ?? path, text: "", isPart: append, version: 0, updatedAt: 0, hasFailed: false };
      this.#written.set(key, file);
    }
    file.text += text;
    file.version += 1;
    file.updatedAt = Date.now();
    this.#saveLater();
  }

  /**
   * Files of the user, they replace those with the same paths.
   * @param {{ path: string, size: number, read: () => Promise<Uint8Array> }[]} files
   * @param {(done: number) => void} [onProgress]
   */
  async add(files, onProgress = () => {}) {
    let batch = [], size = 0;
    const save = () => {
      const saved = batch;
      batch = [];
      size = 0;
      return this.#change(async () => {
        await this.#store.put(saved);
        for (const { key } of saved) this.#written.delete(key);
      });
    };
    for (const [index, { path, read }] of files.entries()) {
      const data = await read();
      batch.push({ key: toKey(path), path, size: data.length, updatedAt: Date.now(), data });
      size += data.length;
      if (size >= BATCH_SIZE || index === files.length - 1) {
        await save();
        onProgress(index + 1);
      }
    }
  }

  /** @param {string[]} paths */
  remove(paths) {
    const keys = paths.map(toKey);
    for (const key of keys) this.#written.delete(key);
    return this.#change(() => this.#store.remove(keys));
  }

  /** It fails if there is another file with that path. */
  async rename(path, newPath) {
    await this.save();
    const key = toKey(path), newKey = toKey(newPath), { key: _key, ...file } = this.#files.get(key) ?? {};
    if (!file.path) throw new Error(`"${path}" is not there any more`);
    if (newKey !== key && this.find(newPath)) throw new Error(`There is another "${newPath}"`);
    await this.#change(() => this.#store.rename(key, { ...file, key: newKey, path: newPath }));
  }

  /** Saves now what chips have written. What has no room stays in memory. */
  async save() {
    clearTimeout(this.#timer);
    this.#timer = null;
    this.#waitsSince = 0;
    await this.ready;
    if (this.#written.size === 0) return;
    await this.#change(async () => {
      for (const [key, file] of [...this.#written]) {
        if (this.#written.get(key) === file) await this.#saveWritten(key, file); // or it was removed meanwhile
      }
    });
    if ([...this.#written.values()].some(({ hasFailed }) => !hasFailed)) this.#saveLater();
  }

  async #saveWritten(key, file) {
    try {
      await this.#complete(key, file);
      const { path, text, version, updatedAt } = file;
      const size = toFileBytes(text).length;
      await this.#store.put([{ key, path, size, updatedAt, data: text }]);
      this.#files.set(key, { key, path, size, updatedAt });
      if (this.#written.get(key) === file && file.version === version) this.#written.delete(key);
      else file.hasFailed = false;
    } catch (err) {
      if (!file.hasFailed) console.warn(`"${file.path}" is only kept until the page is closed:`, err);
      file.hasFailed = true;
    }
  }

  /** Puts what the store has before what was written since. */
  async #complete(key, file) {
    if (!file.isPart) return;
    await this.ready;
    const start = this.#files.has(key) ? await this.#store.getData(key) : null;
    if (!file.isPart) return; // done by another call meanwhile
    file.text = toText(start ?? "") + file.text;
    file.isPart = false;
  }

  #saveLater() {
    const now = Date.now();
    this.#waitsSince ||= now;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.save(), Math.max(0, Math.min(QUIET_MS, this.#waitsSince + MAX_WAIT_MS - now)));
  }

  #change(action) {
    const done = this.#queue.then(action).finally(() => this.#load());
    this.#queue = done.catch(() => {});
    return done;
  }

  async #load() {
    const count = ++this.#loadCount;
    try {
      const files = await this.#store.getAll();
      if (count !== this.#loadCount) return; // a newer list is on its way
      this.#files = new Map(files.map((file) => [file.key, file]));
    } catch (err) {
      console.error("Cannot read the files that are saved for chips:", err);
    }
    for (const listener of this.#listeners) listener();
  }
}
