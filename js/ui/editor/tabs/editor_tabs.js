// js/ui/editor/tabs/editor_tabs.js
// The codes that are opened in an editor, as the tabs of the editor in the game: one for each file. The browser remembers them, also
// changes that are not saved (tab_store.js). This file knows nothing of the page, tab_view.js shows the tabs.

import { normalizeText } from "../../../libs/text_hash.js";
import { getFileName, isSameFile } from "../files/code_files.js";
import { TabStore } from "./tab_store.js";

/** The same as in the editor of the game. */
export const NEW_CODE = "@name \n@inputs \n@outputs \n@persist \n@trigger none \n@strict\n\n";

const WRITE_DELAY = 1000; // ms after the last key

export class EditorTab {
  /** Of the file, "": the code is from none. */
  path;
  /** Without a file: what the tab is called. */
  title;
  /** The code comes from a chip that has its own version of this file, "": it does not. */
  origin;
  /** Without a file: where the code is from, for example "Imported from chip.txt". */
  note;
  /** It was shown when the browser has remembered the tabs. */
  wasActive;
  /** Its code is that of the file as it was then: another page may have saved the file since. */
  isOld;
  /** The code that is not lost with the tab: that of the file, or what a chip has got. null: there is none, or it is not read yet. */
  saved;
  /** It was only made because there was nothing else to show, and nobody has typed anything. */
  isNew;
  /** Made when the tab is shown for the first time. @type {import("../field/code_editor.js").CodeEditor|null} */
  editor = null;
  #code;
  #includes = null;

  constructor({ path = "", title = "", origin = "", note = "", code = null, saved = null, isNew = false, wasActive = false, isOld = false }) {
    Object.assign(this, { path, title, origin, note, saved, isNew, wasActive, isOld });
    this.#code = code;
  }

  /** null: the file is not read yet */
  get code() {
    return this.editor ? this.editor.code : this.#code;
  }

  /** Another text. The same one changes nothing, so that the cursor and undo stay. */
  setCode(code) {
    if (code === this.code) return;
    if (this.editor) this.editor.setCode(code, this.#includes);
    else this.#code = code;
  }

  /** @param {Map<string, string>} includes codes of the files from #include, for the highlighter */
  setIncludes(includes) {
    this.#includes = includes;
    this.editor?.setIncludes(includes);
  }

  get isDirty() {
    const { code } = this;
    return code !== null && code !== this.saved;
  }

  /** Such a tab gives its place to whatever is opened. */
  get isBlank() {
    return this.isNew && !this.isDirty;
  }
}

/** @param {import("./tab_store.js").SavedTab[]} list @returns {EditorTab[]} */
export function createTabs(list) {
  const getText = (value) => (typeof value === "string" ? value : "");
  return list.map(({ path, title, origin, note, code: text, isDirty, isActive }) => {
    const code = typeof text === "string" ? text : null, isSaved = !isDirty && code !== null;
    return new EditorTab({
      path: getText(path), title: getText(title), origin: getText(origin), note: getText(note), code, saved: isSaved ? code : null,
      wasActive: isActive === true, isOld: getText(path) !== "" && isSaved
    });
  });
}

export class EditorTabs {
  /** Those of the last time are there with `ready`. @type {EditorTab[]} */
  list = [];
  /** The browser does not remember any tabs, not even that all were closed. */
  isFirstTime = true;
  /** What opens a tab waits for it by itself. @type {Promise<void>} */
  ready;
  /** The one that is shown, null: none yet. @type {EditorTab|null} */
  active = null;

  #files;
  #store;
  #isRead = false; // before that nothing is written, or the tabs of the last time would be lost
  #isShownAtOnce;
  #createEditor;
  #onChange;
  #onSaved;
  #onError;
  #isWriteFailed = false;
  #recent = []; // those that were shown, the last one at the end
  #opened = 0; // counts what the user opens: only the last one is shown
  #timer = 0;

  /**
   * @param {object} options
   * @param {import("../files/code_files.js").CodeFiles} options.files
   * @param {string} options.storageKey in localStorage, see TabStore
   * @param {LockManager} [options.locks] of the browser
   * @param {boolean} [options.isShownAtOnce] the code of the shown file is remembered too, for activateLast()
   * @param {(tab: EditorTab) => import("../field/code_editor.js").CodeEditor} options.createEditor
   * @param {(isOther: boolean) => void} options.onChange isOther: another tab is shown
   * @param {(path: string, before: { path: string, note: string }) => void} [options.onSaved] a tab was saved as this file. before: what it was
   * @param {(err: Error) => void} [options.onError] the browser has no room for what is not saved
   */
  constructor({ files, storageKey, locks, isShownAtOnce = false, createEditor, onChange, onSaved = () => {}, onError = () => {} }) {
    this.#files = files;
    this.#store = new TabStore(storageKey, locks);
    this.#isShownAtOnce = isShownAtOnce;
    this.#createEditor = createEditor;
    this.#onChange = onChange;
    this.#onSaved = onSaved;
    this.#onError = onError;
    this.ready = this.#store.open().then(({ tabs, isFirstTime: isFirst }) => {
      this.list = createTabs(tabs);
      this.isFirstTime = isFirst;
      this.#isRead = true;
    });
    files.subscribe((path) => {
      for (const tab of this.list) {
        if (tab.path && tab.code !== null && isSameFile(path, tab.path)) this.#updateFile(tab);
      }
    });
  }

  /** The tab with this file. */
  find(path) {
    return this.list.find((tab) => tab.path !== "" && isSameFile(path, tab.path)) ?? null;
  }

  /**
   * Shows the tab that was shown the last time, before its file is there: the page would be empty until then.
   * @returns {Promise<boolean>} false: there are no tabs, or something else was opened in the meantime
   */
  async activateLast() {
    await this.ready;
    const tab = this.list.find(({ wasActive }) => wasActive) ?? this.list.at(-1);
    return tab ? this.activate(tab) : false;
  }

  /** Shows a tab. It fails if its file cannot be read. @returns {Promise<boolean>} false: something else was opened in the meantime */
  async activate(tab) {
    const token = ++this.#opened;
    if (tab.path && tab.saved === null) {
      const loading = this.#load(tab);
      if (tab.code === null) await loading;
      else loading.then(() => this.#change(false)); // changes of the user are there without the file
    }
    if (token !== this.#opened || !this.list.includes(tab)) return false;
    const isOther = tab !== this.active;
    this.active = tab;
    this.#recent = [...this.#recent.filter((other) => other !== tab), tab];
    tab.editor ??= this.#createEditor(tab);
    this.#change(isOther);
    if (tab.isOld) {
      tab.isOld = false;
      await this.#updateFile(tab);
    }
    return tab === this.active;
  }

  /** Shows a file in its tab, or in a new one. It fails if there is no such file. @returns {Promise<boolean>} see activate() */
  async openFile(path) {
    await this.ready;
    const known = this.find(path);
    if (known) return this.activate(known);
    const token = ++this.#opened, code = await this.#files.read(path);
    if (token !== this.#opened) return false;
    if (code === null) throw new Error(`There is no file "${path}"`);
    return this.activate(this.#addFile(path, code));
  }

  #addFile(path, code) {
    const text = normalizeText(code);
    return this.#add(new EditorTab({ path: this.#files.find(path)?.path ?? path, code: text, saved: text }));
  }

  /** Opens several files and shows the last one. It fails if one of them cannot be read. @param {string[]} paths @returns {Promise<boolean>} see activate() */
  async openFiles(paths) {
    await this.ready;
    const token = ++this.#opened;
    const codes = await Promise.all(paths.map((path) => (this.find(path) ? null : this.#files.read(path))));
    if (token !== this.#opened) return false;
    const missing = paths.find((path, index) => codes[index] === null && !this.find(path));
    if (missing !== undefined) throw new Error(`There is no file "${missing}"`);
    return this.activate(paths.map((path, index) => this.find(path) ?? this.#addFile(path, codes[index])).at(-1));
  }

  /** Shows a file with changes that are from another page. If this one has other changes in it, both stay. @param {{ path: string, code: string }} source */
  async openChanged({ path, code }) {
    await this.ready;
    const text = normalizeText(code), tab = this.find(path);
    if (tab?.isDirty && tab.code !== text) return this.openCode({ title: getFileName(path), note: `Another version of ${path}`, code, isDirty: true });
    if (!await this.openFile(path)) return false;
    this.active.setCode(text);
    this.#change(false);
    return true;
  }

  /** Opens several codes and shows the last one, see openCode(). */
  async openCodes(sources) {
    await this.ready;
    return this.activate(sources.map((source) => this.#getCodeTab(source)).at(-1));
  }

  /**
   * Shows a code that is from no file.
   * @param {object} source see EditorTab. isDirty: it is not saved and lost with the tab. The same code from the same place gets no second tab
   */
  async openCode(source) {
    await this.ready;
    return this.activate(this.#getCodeTab(source));
  }

  #getCodeTab({ title, origin = "", note = "", code, isDirty = false }) {
    const text = normalizeText(code);
    const isSame = (tab) => !tab.path && !tab.isNew && (tab.code === text || tab.saved === text);
    const isSameSource = (tab) => !tab.path && !tab.isNew && tab.code === text && tab.title === title && tab.origin === origin;
    const known = this.list.find(isDirty ? isSameSource : isSame);
    if (known && isDirty) known.saved = null;
    return known ?? this.#add(new EditorTab({ title, origin, note, code: text, saved: isDirty ? null : text }));
  }

  /** A new code, as often as the user wants one. */
  async addNew() {
    await this.ready;
    const tab = new EditorTab({ title: "untitled", code: NEW_CODE, saved: NEW_CODE });
    this.list.push(tab);
    await this.activate(tab);
  }

  /** Shows a new code when there is nothing else to show. */
  async openNew() {
    await this.ready;
    const known = this.list.find((tab) => tab.isBlank);
    return this.activate(known ?? this.#add(new EditorTab({ title: "untitled", code: NEW_CODE, saved: NEW_CODE, isNew: true })));
  }

  #add(tab) {
    if (this.active?.isBlank) {
      const index = this.list.indexOf(this.active);
      this.#remove(this.active);
      this.list.splice(index, 0, tab);
    } else this.list.push(tab);
    return tab;
  }

  /** Closes tabs, whatever is in them. There is always one left. @param {EditorTab[]} tabs */
  async close(tabs) {
    const index = this.list.indexOf(this.active);
    for (const tab of tabs) this.#remove(tab);
    if (this.active) return this.#change(false);
    const next = this.#recent.at(-1) ?? this.list[Math.min(index, this.list.length - 1)];
    try {
      if (next) await this.activate(next);
    } catch {
      // Its file is gone, or the site does not answer
    }
    if (!this.active) await this.openNew();
  }

  #remove(tab) {
    this.list = this.list.filter((other) => other !== tab);
    this.#recent = this.#recent.filter((other) => other !== tab);
    if (this.active === tab) this.active = null;
    tab.editor?.element.remove();
  }

  /** Saves the code of a tab as this file, which is in this tab from then on. It fails if there is no room. */
  async save(tab, path) {
    const { code } = tab, before = { path: tab.path, note: tab.note };
    await this.#files.save(path, code);
    const other = this.list.find((one) => one !== tab && one.path && isSameFile(path, one.path));
    if (other?.isDirty) this.#loseFile(other); // it would be the same file twice
    else if (other) this.#remove(other);
    Object.assign(tab, { path: this.#files.find(path)?.path ?? path, title: "", origin: "", note: "", saved: code, isNew: false });
    this.#change(false);
    this.#onSaved(tab.path, before);
  }

  /** A chip has got the code of a tab without a file. Another version of a file is not saved with that. */
  keep(tab) {
    if (tab.path || tab.origin) return;
    Object.assign(tab, { saved: tab.code, isNew: false });
    this.#change(false);
  }

  /** The user has typed something: it is remembered soon. */
  planWrite() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.write(), WRITE_DELAY);
  }

  /**
   * Remembers the tabs. A file without changes is read again the next time, so only its path is needed.
   * @returns {boolean} false: what is not saved would be lost with the page
   */
  write() {
    clearTimeout(this.#timer);
    if (!this.#isRead) return true;
    const list = this.list.filter((tab) => !tab.isBlank).map((tab) => {
      const { path, title, origin, note, code, isDirty } = tab, isActive = tab === this.active;
      const isPath = path && !isDirty && !(isActive && this.#isShownAtOnce);
      return isPath ? { path, isActive } : { path, title, origin, note, code, isDirty, isActive };
    });
    try {
      this.#store.write(list);
      this.#isWriteFailed = false;
      return true;
    } catch {
      if (!list.some(({ isDirty }) => isDirty)) return true;
      // It works without it, but what is not saved is lost with the page. Once is enough to say so
      if (!this.#isWriteFailed) this.#onError(new Error("The browser has no room to remember changes that are not saved: save them, or they are lost with the page"));
      this.#isWriteFailed = true;
      return false;
    }
  }

  /** Only the tab still has it. */
  #loseFile(tab) {
    Object.assign(tab, { title: getFileName(tab.path), path: "", saved: null });
  }

  /** Reads the file of a tab from the last time. */
  async #load(tab) {
    const { path } = tab;
    let code;
    try {
      code = await this.#files.read(path);
    } catch (err) {
      if (tab.code === null) throw err;
      return; // what the user has changed is there without the site
    }
    if (tab.path !== path || tab.saved !== null) return;
    if (code !== null) {
      tab.saved = normalizeText(code);
      if (tab.code === null) tab.setCode(tab.saved);
    } else if (tab.code !== null) this.#loseFile(tab);
    else {
      this.#remove(tab);
      this.#change(false);
      throw new Error(`There is no file "${path}" any more`);
    }
  }

  /** The file has changed: another page has saved it, or its original is back. Changes in the tab stay. */
  async #updateFile(tab) {
    const { path } = tab;
    let code;
    try {
      code = await this.#files.read(path);
    } catch {
      return; // the site does not answer
    }
    if (tab.path !== path || !this.list.includes(tab)) return;
    if (code === null) this.#loseFile(tab);
    else {
      const text = normalizeText(code), { isDirty } = tab;
      tab.saved = text;
      if (!isDirty) tab.setCode(text);
    }
    this.#change(false);
  }

  #change(isOther) {
    this.write();
    this.#onChange(isOther);
  }
}
