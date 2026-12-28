// js/ui/editor/files/code_files.js
// The E2 files that the pages know, one tree of paths as the folder expression2/ of the game: those of the site, which nobody can
// change, and above them those of the user. Of two files with the same path the one of the user counts, for the editor and for
// #include. So a changed file of the site is a file of the user under the same path, and without it the original is back.

import { normalizeIncludeKey } from "../../../expression2/base/preprocessor.js";
import { getTextSize, hashText, normalizeText } from "../../../libs/text_hash.js";
import { getIncludes } from "../expression2/include_files.js";

const SITE_FOLDER = "./samples/expression2/";
const NAME = /^[ \t]*@name[ \t]+(.+?)[ \t]*$/m; // as in scripts/manifests.mjs

/**
 * @typedef {object} CodeFile
 * @property {string} path with the extension, relative to the folder of all files
 * @property {string} name "@name" of the code, "" without one
 * @property {"site"|"own"|"changed"|"outdated"} state "site": as it came with the site, "own": only the user has it, "changed":
 *   the user has changed a file of the site, "outdated": the same, but the site has got another version since then
 * @property {number} [updatedAt] when the user has saved it
 * @property {number} [size] in bytes, a list of the site that is older does not have it
 */

/** @typedef {{ path: string, code: string, original: string|null, updatedAt: number }} SavedFile original: the code of the site that
 * the user has changed, null: there is none or it is not known */

/**
 * @typedef {object} CodeStore where files of the user are kept, js/platform/code_store.js. Its methods can fail
 * @property {() => Promise<SavedFile[]>} getAll
 * @property {(path: string) => Promise<SavedFile|undefined>} get
 * @property {(file: SavedFile) => Promise<void>} put
 * @property {(path: string) => Promise<void>} remove
 * @property {(listener: (path: string|null) => void) => void} watch the listener hears what other pages change, null: maybe everything
 */

async function loadSiteFile(path) {
  const res = await fetch(`${SITE_FOLDER}${path.split("/").map(encodeURIComponent).join("/")}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load "${path}" (HTTP ${res.status})`);
  return res.text();
}

async function loadSiteList() {
  const res = await fetch(`${SITE_FOLDER}manifest.json`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to load the list of files (HTTP ${res.status})`);
  return res.json();
}

/** The game does not care about upper and lower case, but the server of the site does. */
const getKey = (path) => path.toLowerCase();
const getIncludeKeys = (paths) => [...new Set(paths.map((path) => getKey(normalizeIncludeKey(path))))].filter(Boolean);

/**
 * A path that the user has typed: "/" divides folders, and characters that files of the game cannot have are left out, as in its
 * editor. "": there is no name in it.
 */
export function cleanPath(text) {
  const path = normalizeIncludeKey(String(text ?? "").replace(/[*?<>|":]/g, "").trim().replace(/\s+/g, "_"));
  return /(^|\/)\.(txt|e2)$/i.test(path) ? "" : path;
}

/** A path for a code that has none yet, without the extension. @param {string} name of the chip, its "/" makes no folder */
export const suggestPath = (name) => cleanPath(String(name || "untitled").replace(/[\\/]+/g, " ")).replace(/\.txt$/i, "") || "untitled";

/** Text for the name of a file on the disk. */
export function sanitizeChipName(name) {
  const cleaned = String(name || "untitled").trim().replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, " ");
  return cleaned || "untitled";
}

export const getFileName = (path) => path.split("/").pop();
/** The end of a path that no other one has: many folders of ALX PC have an "alxos.txt". @param {string[]} paths */
export function getShortName(path, paths) {
  const parts = path.split("/");
  for (let count = 1; count < parts.length; count++) {
    const end = parts.slice(-count).join("/");
    if (!paths.some((other) => other !== path && (other === end || other.endsWith(`/${end}`)))) return end;
  }
  return path;
}

/** What a file is called if its code has no name. */
export const getFileTitle = (path) => getFileName(path).replace(/\.(txt|e2)$/i, "");

export class CodeFiles {
  /** Codes of files that #include has brought, for readProgram(). Files that change leave it. */
  includeCache = new Map();
  /** Is the list of the site there? */
  isListed = false;

  #store;
  #site;
  #siteFiles = new Map(); // key -> { path, name, hash, size, includes }
  #originals = new Map(); // key -> code of a file of the site, as this page has read it last
  #saved = new Map(); // key -> SavedFile, name, size, originalHash, includes
  #listeners = new Set();
  #loading;
  #listing = null;

  /**
   * @param {object} options
   * @param {CodeStore} options.store
   * @param {{ loadFile: (path: string) => Promise<string|null>, loadList: () => Promise<object[]> }} [options.site] null: no such file
   */
  constructor({ store, site = { loadFile: loadSiteFile, loadList: loadSiteList } }) {
    this.#store = store;
    this.#site = site;
    this.#loading = this.#loadSaved();
    store.watch((path) => this.#reload(path));
  }

  /** Files that the user has saved are known from then on. It never fails: without them there are those of the site. */
  get ready() {
    return this.#loading;
  }

  async #loadSaved() {
    try {
      const files = await this.#store.getAll();
      this.#saved = new Map(files.map((file) => [getKey(file.path), this.#describe(file)]));
    } catch (err) {
      console.warn("Saved files are not available:", err);
    }
  }

  #describe(file) {
    return {
      ...file,
      name: file.code.match(NAME)?.[1] ?? "",
      size: getTextSize(file.code),
      originalHash: file.original === null ? "" : hashText(file.original),
      includes: getIncludeKeys(getIncludes(file.code))
    };
  }

  /** Gets the list of the site, once. After an error the next call tries it again. */
  loadList() {
    this.#listing ??= (async () => {
      const [list] = await Promise.all([this.#site.loadList(), this.#loading]);
      // A label that only repeats the path is no name
      this.#siteFiles = new Map(list.map(({ file, label, hash = "", size, includes = [] }) => [
        getKey(file), { path: file, name: label === file ? "" : label ?? "", hash, size, includes: getIncludeKeys(includes) }
      ]));
      this.isListed = true;
      await this.#removeCopies();
      this.#notify(null);
    })();
    this.#listing.catch(() => { this.#listing = null; });
    return this.#listing;
  }

  /** The site has got the changes of the user: a copy would only hide what it gets later. */
  async #removeCopies() {
    for (const [key, { path, code }] of this.#saved) {
      if (!this.#isOriginal(key, code)) continue;
      try {
        await this.#store.remove(path);
        this.#saved.delete(key);
      } catch {
        return; // the next time
      }
    }
  }

  #isOriginal(key, code) {
    const hash = this.#siteFiles.get(key)?.hash;
    return Boolean(hash) && hash === hashText(code);
  }

  #getState(key) {
    const saved = this.#saved.get(key), site = this.#siteFiles.get(key);
    if (!saved) return "site";
    if (!site) return "own";
    return saved.originalHash && site.hash && saved.originalHash !== site.hash ? "outdated" : "changed";
  }

  #list(key) {
    const { path, name, size, updatedAt } = this.#saved.get(key) ?? this.#siteFiles.get(key);
    return { path, name, state: this.#getState(key), size, updatedAt };
  }

  /** All files: those of the site in the order of its list, and then those that only the user has. @returns {CodeFile[]} */
  list() {
    return [...new Set([...this.#siteFiles.keys(), ...this.#saved.keys()])].map((key) => this.#list(key));
  }

  /** @returns {CodeFile|null} null: there is no such file, or the list has not come yet */
  find(path) {
    const key = getKey(normalizeIncludeKey(path));
    return this.#saved.has(key) || this.#siteFiles.has(key) ? this.#list(key) : null;
  }

  #get(key) {
    return this.#saved.get(key) ?? this.#siteFiles.get(key);
  }

  /** Is this the code of the file? It is known without reading it. @returns {boolean|null} null: there is no such file, or its hash is missing */
  hasCode(path, code) {
    const file = this.#get(getKey(normalizeIncludeKey(path)));
    if (!file) return null;
    if (file.code !== undefined) return file.code === normalizeText(code);
    return file.hash ? file.hash === hashText(code) : null;
  }

  /** Is a file included by another one, also through others? */
  isIncluded(path, main) {
    const key = getKey(path), found = new Set(), waiting = [getKey(main)];
    while (waiting.length) {
      for (const include of this.#get(waiting.pop())?.includes ?? []) {
        if (include === key) return true;
        if (!found.has(include)) waiting.push(include);
        found.add(include);
      }
    }
    return false;
  }

  /** The files that chips run to use this one: they include it, also through others, and no other file includes them. @returns {string[]} */
  findMains(path) {
    const users = new Map(); // key -> those that include it
    for (const key of new Set([...this.#siteFiles.keys(), ...this.#saved.keys()])) {
      for (const include of this.#get(key).includes) users.set(include, [...users.get(include) ?? [], key]);
    }
    const found = new Set(), waiting = [getKey(path)];
    while (waiting.length) {
      for (const user of users.get(waiting.pop()) ?? []) {
        if (!found.has(user)) waiting.push(user);
        found.add(user);
      }
    }
    const getDepth = (file) => file.split("/").length;
    return [...found].filter((key) => !users.has(key)).map((key) => this.#get(key).path)
      .sort((a, b) => getDepth(a) - getDepth(b) || a.localeCompare(b));
  }

  /** The code of a file, null: there is none. */
  async read(path) {
    await this.#loading;
    const cleaned = normalizeIncludeKey(path);
    if (!cleaned) return null;
    const saved = this.#saved.get(getKey(cleaned));
    return saved ? saved.code : this.#readOriginal(cleaned);
  }

  /** The same for #include. */
  async readInclude(path) {
    const code = await this.read(path);
    if (code === null) throw new Error(`Could not find include '${path}'`);
    return code;
  }

  async #readOriginal(path) {
    const key = getKey(path);
    const text = await this.#site.loadFile(this.#siteFiles.get(key)?.path ?? path);
    const code = text === null ? null : normalizeText(text);
    this.#originals.set(key, code);
    return code;
  }

  /** Saves a file of the user. If it is the same as the one of the site, that one counts again. It fails if there is no room. */
  async save(path, code) {
    await this.#loading;
    const key = getKey(path), saved = this.#saved.get(key), text = normalizeText(code);
    if (this.#isOriginal(key, text)) {
      if (saved) await this.remove(path);
      return;
    }
    // What the user has changed is what the page has read, the site may have got another version since then. If it cannot be read
    // now it is not known, which is no reason not to save
    const original = saved ? saved.original : this.#originals.get(key) ?? await this.#readOriginal(path).catch(() => null);
    const file = { path: saved?.path ?? this.#siteFiles.get(key)?.path ?? path, code: text, original, updatedAt: Date.now() };
    await this.#store.put(file);
    this.#saved.set(key, this.#describe(file));
    this.#notify(file.path);
  }

  /** Removes a file of the user. If the site has one with this path, it is back. */
  async remove(path) {
    await this.#loading;
    const saved = this.#saved.get(getKey(path));
    if (!saved) return;
    await this.#store.remove(saved.path);
    this.#saved.delete(getKey(path));
    this.#notify(saved.path);
  }

  /**
   * What there is to compare of a file of the site that the user has changed.
   * @returns {Promise<{ code: string, original: string, older: string|null, updatedAt: number }|null>} original: what the site has
   *   now, older: another version of it that the user has changed, null: it is the same one, or it is not known.
   *   null: the user has not changed such a file. It fails if the site does not answer
   */
  async getVersions(path) {
    await this.#loading;
    const key = getKey(path), saved = this.#saved.get(key), state = this.#getState(key);
    if (!saved || state === "own") return null;
    const { code, original, updatedAt } = saved;
    if (state === "changed" && original !== null) return { code, original, older: null, updatedAt };
    const current = await this.#readOriginal(saved.path);
    if (current === null) throw new Error(`The site does not have "${saved.path}" any more`);
    return { code, original: current, older: original, updatedAt };
  }

  /** The user has seen a newer original and keeps the own file. It is a changed version of that one from now on. */
  async acceptOriginal(path, original) {
    await this.#loading;
    const key = getKey(path), saved = this.#saved.get(key);
    if (!saved) return;
    const file = { path: saved.path, code: saved.code, original, updatedAt: saved.updatedAt };
    await this.#store.put(file);
    this.#saved.set(key, this.#describe(file));
    const site = this.#siteFiles.get(key);
    if (site) site.hash = hashText(original); // the list can be older than the file
    this.#notify(file.path);
  }

  /** Another page has changed something. */
  async #reload(path) {
    await this.#loading;
    if (path === null) await this.#loadSaved();
    else {
      let file;
      try {
        file = await this.#store.get(path);
      } catch {
        return;
      }
      if (file) this.#saved.set(getKey(path), this.#describe(file));
      else this.#saved.delete(getKey(path));
    }
    this.#notify(path);
  }

  #notify(path) {
    for (const cached of [...this.includeCache.keys()]) {
      if (path === null || getKey(cached) === getKey(path)) this.includeCache.delete(cached);
    }
    for (const listener of this.#listeners) listener(path);
  }

  /** @param {(path: string|null) => void} listener gets the path of a file that was saved or removed, null: maybe all have changed */
  subscribe(listener) {
    this.#listeners.add(listener);
  }
}

/** Is it this file that has changed? @param {string|null} changed as listeners get it */
export const isSameFile = (changed, path) => changed === null || getKey(changed) === getKey(path);
