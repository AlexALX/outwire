// js/ui/nodes/cd/cd_disc_modal.js
// Window of a CD Disk: pick a blank type or a disc with data on the left, change its
// settings on the right.

import { getAlxDiscSummary } from "../../../libs/alx_pc/disc.js";
import { ALX_DISC_TYPES, ALX_WRITE_ONCE_SKIN, findAlxDiscType } from "../../../libs/alx_pc/drives.js";
import {
  DISC_HOLE,
  DISC_MODELS,
  DISC_SKINS,
  getDiscGeometry,
  getDiscSummary,
  normalizeDiscSettings,
  sectorKey
} from "../../../libs/cd/disc.js";
import { DiscView } from "../../../libs/cd/disc_view.js";
import { askRename, attachPaneTabs, drawGroupButton, drawPaneTabs, focusRenamed } from "./cd_library.js";
import { askConfirm } from "../../common/ask_modal.js";
import {
  createDialog, drawHeader, flashButton, getFreeName, isNameOf, openDialog, parseNumber, pickFiles
} from "../../common/dialog.js";
import { isTouchScreen } from "../../common/keyboard_shortcuts.js";
import { addLocalNote } from "../../common/local_note.js";
import { isArchive, loadDiscFiles } from "./disc_archive.js";
import { BLANK_DISC, drawDiscEntry } from "./disc_entries.js";
import { readDiscs } from "../device_tasks.js";
import { loadDisc, loadDiscList } from "./disc_loader.js";
import { describeLoaded, describeSaveError } from "../saved_lists.js";

// Saved by the user: title of the group -> kind in SavedLibrary
const MY_TEMPLATES = "My templates"; // settings without data
const MY_DISCS = "My discs"; // with data
const MY_KINDS = { [MY_TEMPLATES]: "templates", [MY_DISCS]: "discs" };

const DISC_FILES = ".txt,.json,.img,.zip";

const TEMPLATE = `
  ${drawHeader({ icon: "disc", note: "CD Disk", tone: "memory" })}
  <div class="window-body cd-disc-body">
    <nav class="cd-library" aria-label="Discs">
      <div class="segments cd-disc-tabs" role="group" aria-label="Which discs are listed">
        <button type="button" data-tab="blank">Blank</button>
        <button type="button" data-tab="data">With data</button>
      </div>
      <div class="cd-disc-list"></div>
    </nav>
    <div class="cd-disc-picture"><canvas role="img" aria-label="The disc from above"></canvas></div>
    ${drawPaneTabs("Settings", "Discs")}
    <form class="cd-form" novalidate>
      <label>Name<input name="name" type="text" autocomplete="off" spellcheck="false" /></label>
      <label>Model<select name="model">
        ${DISC_MODELS.map(({ model, label, radius }) => `<option value="${model}">${label}, radius ${radius}</option>`).join("")}
      </select></label>
      <label>Density, inches per block<input name="precision" inputmode="numeric" autocomplete="off" /></label>
      <label>Inner radius<input name="iradius" inputmode="decimal" autocomplete="off" /></label>
      <label>Color<input name="color" type="color" /></label>
      <label>Skin in the game, 0 to ${DISC_SKINS - 1}<input name="skin" inputmode="numeric" autocomplete="off" /></label>
      <h3>Wiremod info</h3>
      <pre class="cd-disc-wiremod"></pre>
      <h3>ALX PC info</h3>
      <pre class="cd-disc-alx"></pre>
      <p class="cd-disc-type"></p>
      <p class="cd-disc-data"></p>
    </form>
  </div>
  <footer class="window-footer">
    <button type="button" class="ghost" data-action="load">Load from File</button>
    <button type="button" class="ghost" data-action="save">Save to File</button>
    <button type="button" class="ghost" data-action="clear">Clear Data</button>
    <span class="window-message" role="status"></span>
    <button type="button" data-close="">Cancel</button>
    <button type="button" data-action="keep">Save as Template</button>
    <button type="button" data-action="keepDisc">Save to My Discs</button>
    <button type="button" class="primary" data-close="apply"></button>
  </footer>
`;

const isSame = (a, b) =>
  JSON.stringify(normalizeDiscSettings(a)) === JSON.stringify(normalizeDiscSettings(b));

/**
 * @param {{ library: import("./saved_library.js").SavedLibrary, saveDisc: (disc: object) => Promise,
 *   saveAll: (kind: "discs"|"templates", onProgress: (number: number, count: number) => void) => Promise<boolean>,
 *   openSector: (disc: object, spot: object) => Promise }} page
 *   saveDisc: saves a disc to a file, saveAll: all discs or templates of the library, false: cancelled, openSector: see createDiscSectorModal()
 */
export function createDiscModal({ library, saveDisc, saveAll, openSector }) {
  let ui = null;
  let isBusy = false; // saved discs or templates are on their way into files or out of them
  let tab = "blank"; // which discs are listed, "blank" or "data"; the next window shows the same ones
  let discList = []; // discs of the site with data, see loadDiscList()
  /**
   * name, ownName: name of an existing disc, typed: the user has written a name,
   * settings, memory, ownMemory: data without any file, loaded: memory is from a file,
   * hadData: there was data on the disc when the window opened,
   * source: entry with data that was picked, loading: its data is on the way, takenNames
   */
  let state = null;

  const build = () => {
    const dialog = createDialog("window cd-disc-modal", "CD Disk", TEMPLATE);
    addLocalNote(dialog.querySelector(".window-header"), "afterend", { isStrip: true });
    const find = (selector) => dialog.querySelector(selector);
    const canvas = find("canvas");
    ui = {
      dialog,
      title: find("header strong"),
      library: find(".cd-library"),
      tabs: find(".cd-disc-tabs"),
      list: find(".cd-disc-list"),
      form: find("form"),
      wiremod: find(".cd-disc-wiremod"),
      alx: find(".cd-disc-alx"),
      type: find(".cd-disc-type"),
      data: find(".cd-disc-data"),
      message: find(".window-message"),
      load: find('[data-action="load"]'),
      save: find('[data-action="save"]'),
      clear: find('[data-action="clear"]'),
      keepDisc: find('[data-action="keepDisc"]'),
      apply: find('[data-close="apply"]'),
      view: new DiscView(canvas, {
        lens: true,
        onPick: showSector
      })
    };
    ui.showPane = attachPaneTabs(dialog);
    new ResizeObserver(drawPicture).observe(canvas);
    ui.form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!state.loading) dialog.close("apply");
    });
    ui.form.addEventListener("input", (e) => readField(e.target));
    ui.form.addEventListener("change", () => refresh({ fields: true }));
    ui.library.addEventListener("click", onLibraryClick);
    library.subscribe(() => {
      if (dialog.open) refresh();
    });
    find('[data-action="keep"]').addEventListener("click", ({ currentTarget: button }) => {
      const entry = { name: getName(), settings: normalizeDiscSettings(state.settings) };
      const saved = state.memory.size ? "Template saved, without data" : "Template saved";
      keep(button, saved, "blank", () => library.save("templates", entry));
    });
    ui.keepDisc.addEventListener("click", keepDisc);
    ui.load.addEventListener("click", loadFile);
    ui.save.addEventListener("click", () =>
      saveDisc({ name: getName(), settings: state.settings, memory: state.memory })
    );
    ui.clear.addEventListener("click", clearData);
  };

  /** Shows the blank discs or those with data. @param {"blank"|"data"} wanted */
  function showTab(wanted) {
    if (wanted === tab) return;
    tab = wanted;
    renderLibrary();
    ui.library.scrollTop = 0;
  }

  /** Saves something in the library, shows it there and says on the button that it is done. @param {"blank"|"data"} where its tab */
  async function keep(button, saved, where, save) {
    try {
      await save();
    } catch (err) {
      showMessage(describeSaveError(err), { isError: true });
      return;
    }
    showMessage("");
    showTab(where);
    if (!state.ownName) state.typed = false; // the name belongs to what is saved now, the next disc gets its own
    flashButton(button, saved);
  }

  async function keepDisc() {
    const disc = { name: getName(), settings: state.settings, memory: state.memory };
    if (library.has("discs", disc.name) && !(await askConfirm({
      title: "Replace the Disc?",
      text: `"${disc.name}" is in your discs already. The data saved there will be replaced with the data of this disc.`,
      apply: "Replace",
      isDanger: true
    }))) return;
    await keep(ui.keepDisc, "Disc saved", "data", () => library.saveDisc(disc));
  }

  /** @param {string} group title of MY_KINDS */
  async function removeSaved(group, { name }) {
    if (group === MY_DISCS && !(await askConfirm({
      title: "Delete the Disc?",
      text: `"${name}" will be deleted from your discs with all its data. Discs on the canvas stay as they are.`,
      apply: "Delete",
      isDanger: true
    }))) return;
    try {
      await library.remove(MY_KINDS[group], name);
    } catch (err) {
      showMessage(`Not deleted: ${err?.message || err}`, { isError: true });
      return;
    }
    ui.list.querySelector("button")?.focus();
  }

  /** @param {string} group title of MY_KINDS */
  async function renameSaved(group, { name, key }) {
    const target = state;
    let newName;
    try {
      newName = await askRename(library, MY_KINDS[group], name);
    } catch (err) {
      showMessage(`Not renamed: ${err?.message || err}`, { isError: true });
      return;
    }
    if (!newName || state !== target) return;
    showMessage("");
    if (key && target.source?.key === key) target.source = { ...target.source, name: newName, key: `my:${newName}` };
    if (!target.ownName && !target.typed && target.name === name) target.name = newName;
    refresh({ fields: true });
    focusRenamed(ui.list, newName);
  }

  function setBusy(value) {
    isBusy = value;
    ui.load.disabled = value;
    renderLibrary();
  }

  /** @param {"discs"|"templates"} kind */
  async function downloadAll(kind) {
    setBusy(true);
    try {
      const isSaved = await saveAll(kind, (number, count) => showMessage(`Packing disc ${number} of ${count}...`));
      showMessage(isSaved ? `All of your ${kind} are in the file.` : "");
    } catch (err) {
      showMessage(`Not downloaded: ${err?.message || err}`, { isError: true });
    }
    setBusy(false);
  }

  /** All discs of these files go into My discs, and empty ones into My templates. @param {File[]} files */
  async function loadIntoLibrary(files) {
    if (!files.length) return;
    setBusy(true);
    ui.showPane("library");
    const result = await loadDiscFiles(library, files, {
      readDiscs,
      blanks: [...ALX_DISC_TYPES, ...library.get("templates")],
      onProgress: (number, count) => showMessage(`Loading file ${number} of ${count}...`)
    });
    if (result.discs) showTab("data");
    else if (result.templates) showTab("blank");
    showMessage(describeLoaded(result), { isError: result.problems.length > 0 });
    setBusy(false);
  }

  /** The window of a sector. What is edited there goes on the disc only with this window. */
  async function showSector(spot) {
    const target = state;
    const disc = {
      name: getName(),
      geometry: target.geometry,
      get memory() {
        return target.memory;
      },
      writeSector(sector, track, stack, block) {
        const memory = new Map(target.memory).set(sectorKey(sector, track, stack), block);
        if (!target.loaded) target.ownMemory = memory;
        target.memory = memory;
      }
    };
    await openSector(disc, spot);
    if (state === target && ui.dialog.open) refresh();
  }

  /** The own data goes too, or a click on a blank type would bring it back. */
  function clearData() {
    Object.assign(state, { memory: new Map(), ownMemory: new Map(), loaded: false, source: null });
    showMessage("");
    refresh();
  }

  const getName = () => state.name.trim() || "Disc";
  const getTitle = (entry) => (entry === BLANK_DISC ? "CD Disk" : entry.name);

  /** Title, entries and tab of all groups. Entries with data have a `key` that tells where it is from. */
  const getGroups = () => [
    ["Wiremod", [BLANK_DISC], "blank"],
    ["ALX PC", ALX_DISC_TYPES, "blank"],
    [MY_TEMPLATES, library.get("templates"), "blank"],
    ...(discList.length ? [["ALX PC", discList, "data"]] : []),
    [MY_DISCS, library.get("discs").map((disc) => ({ ...disc, key: `my:${disc.name}` })), "data"]
  ];

  function readField(input) {
    const { name, value } = input;
    if (name === "name") {
      state.name = value;
      state.typed = Boolean(value.trim());
    } else if (name === "precision" || name === "iradius" || name === "skin") {
      const number = parseNumber(value);
      if (number === null) return;
      state.settings = normalizeDiscSettings({ ...state.settings, [name]: number });
    } else {
      state.settings = normalizeDiscSettings({ ...state.settings, [name]: value });
    }
    refresh();
  }

  /** Name after a click on an entry of the list, unless the user has typed one. */
  function getNameFor(entry) {
    const { ownName, ownMemory, takenNames } = state;
    const title = getTitle(entry);
    if (ownName && !entry.key) {
      // An existing disc keeps a name given by the user, and the one of its data: that stays too
      const isListed = getGroups()
        .flatMap(([, entries]) => entries)
        .some((other) => !(other.key && ownMemory.size) && isNameOf(getTitle(other), ownName));
      if (!isListed || isNameOf(title, ownName)) return ownName;
    }
    return getFreeName(title, takenNames);
  }

  function onLibraryClick(e) {
    const button = e.target.closest("button");
    if (!button) return;
    if (button.dataset.tab) {
      showTab(button.dataset.tab);
      return;
    }
    if (button.dataset.action === "downloadAll") {
      downloadAll(button.dataset.kind);
      return;
    }
    if (button.dataset.action === "loadAll") {
      pickFiles(DISC_FILES).then(loadIntoLibrary);
      return;
    }
    const [group, index] = button.dataset.item.split(":").map(Number);
    const [title, entries] = getGroups()[group];
    const entry = entries[index];
    if (button.dataset.rename !== undefined) {
      renameSaved(title, entry);
      return;
    }
    if (button.dataset.remove !== undefined) {
      removeSaved(title, entry);
      return;
    }
    const source = entry.key ? entry : null;
    if (!state.typed) state.name = getNameFor(entry);
    // A blank type takes away the data of a file, but not the own data of the disc
    Object.assign(state, {
      settings: normalizeDiscSettings(entry.settings),
      memory: state.ownMemory,
      loaded: false,
      source,
      loading: Boolean(source)
    });
    showMessage("");
    refresh({ fields: true });
    ui.library.querySelector(`[data-item="${button.dataset.item}"]`)?.focus();
    if (source) loadData(source);
  }

  async function loadData(source) {
    const target = state;
    const isWanted = () => state === target && target.source === source;
    try {
      const memory = source.file ? (await loadDisc(source.file)).memory : await library.loadDiscData(source.name);
      if (!isWanted()) return;
      Object.assign(target, { memory, loaded: true });
    } catch (err) {
      if (!isWanted()) return;
      target.source = null;
      showMessage(err?.message || String(err), { isError: true });
    }
    target.loading = false;
    refresh();
  }

  async function updateDiscList() {
    try {
      discList = (await loadDiscList()).map((disc) => ({ ...disc, key: `site:${disc.file}` }));
    } catch (err) {
      console.warn("No list of discs with data:", err);
      return;
    }
    if (ui.dialog.open) refresh();
  }

  /** Discs that an image can go on. The one in the window keeps its colour and skin, if it fits. */
  function getImageDiscs() {
    const { settings, geometry, source, loaded } = state;
    const isOwn = !source && !loaded && !isSame(settings, BLANK_DISC.settings);
    const type = findAlxDiscType(geometry, getDiscGeometry);
    return [
      ...(isOwn ? [{ name: type?.name ?? "this one", settings }] : []),
      ...ALX_DISC_TYPES,
      ...library.get("templates")
    ];
  }

  /** One disc goes into this window, several ones into the list. */
  async function loadFile() {
    showMessage("");
    const files = await pickFiles(DISC_FILES);
    if (!files.length) return;
    const [file] = files;
    if (files.length > 1 || isArchive(file.name)) {
      loadIntoLibrary(files);
      return;
    }
    const target = state;
    const blanks = getImageDiscs();
    target.loading = true;
    refresh();
    let error = "";
    let info = "";
    let isSeveral = false;
    try {
      const discs = await readDiscs(new Uint8Array(await file.arrayBuffer()), file.name, blanks);
      const [{ note = "", ...disc }] = discs;
      isSeveral = discs.length > 1;
      if (!isSeveral) Object.assign(target, { ...disc, loaded: true, typed: false, source: null });
      info = note;
    } catch (err) {
      error = err?.message || String(err);
    }
    target.loading = false;
    if (state !== target) return;
    showMessage(error || info, { isError: Boolean(error) });
    refresh({ fields: true });
    if (isSeveral) loadIntoLibrary(files);
  }

  function showMessage(text, { isError = false } = {}) {
    ui.message.textContent = text;
    ui.message.classList.toggle("is-info", !isError);
  }

  function drawPicture() {
    if (!ui.dialog.open || !state) return;
    ui.view.draw({
      geometry: state.geometry,
      memory: state.memory,
      color: state.settings.color
    });
  }

  /** @param {{ fields?: boolean }} [what] fields: also write the settings into the form */
  function refresh({ fields = false } = {}) {
    const { settings } = state;
    if (!state.geometry || !isSame(settings, state.drawn)) {
      state.geometry = getDiscGeometry(settings);
      state.drawn = settings;
    }
    ui.title.textContent = getName();
    const type = findAlxDiscType(state.geometry, getDiscGeometry);
    ui.wiremod.textContent = getDiscSummary(state.geometry);
    ui.alx.textContent = getAlxDiscSummary(state.geometry, type, state.memory.size);
    ui.type.textContent = describeType(type);
    ui.data.textContent = describeData();
    ui.save.disabled = state.loading;
    ui.clear.disabled = state.loading || !state.memory.size;
    ui.keepDisc.disabled = state.loading || !state.memory.size;
    ui.apply.disabled = state.loading;
    if (fields) {
      ui.form.elements.name.value = state.name;
      for (const key of ["model", "precision", "iradius", "color", "skin"]) {
        ui.form.elements[key].value = settings[key];
      }
    }
    renderLibrary();
    drawPicture();
  }

  function describeType(type) {
    if (!type) {
      const { firstTrack, firstUsable } = state.geometry;
      const lost = firstUsable - Math.max(1, firstTrack);
      return (
        "This type does not work with the ALX PC firmware unless you modify it. It may work with " +
        "other firmware. The size is an estimate by the layout, less may be available in the game." +
        (lost ? ` Tracks inside of the hole (radius ${DISC_HOLE}) are not counted: there is nothing to read.` : "")
      );
    }
    return state.settings.skin === ALX_WRITE_ONCE_SKIN
      ? "Because of its skin this disc is write-once for the ALX PC firmware."
      : "";
  }

  function describeData() {
    const { memory, ownMemory, hadData, loaded, loading } = state;
    if (loading) return "Loading the data...";
    if (!memory.size) return hadData ? "The data on the disc will be deleted." : "";
    return loaded && ownMemory.size
      ? "This data will replace the data on the disc."
      : "The data keeps its sector numbers when the settings change.";
  }

  function renderLibrary() {
    for (const button of ui.tabs.children) button.setAttribute("aria-pressed", String(button.dataset.tab === tab));
    const html = getGroups().map(([title, entries, where], group) => {
      if (where !== tab) return "";
      const items = entries.map((entry, index) => {
        const active = state.source || entry.key
          ? entry.key === state.source?.key
          : isSame(entry.settings, state.settings);
        return drawDiscEntry(entry, { item: `${group}:${index}`, active, group: title in MY_KINDS ? title : "" });
      }).join("");
      const kind = MY_KINDS[title];
      const load = { action: "loadAll", kind, icon: "open", hint: "Load from files or a .zip", isDisabled: isBusy };
      const download = { action: "downloadAll", kind, icon: "save", hint: "Download all as .zip", isDisabled: isBusy };
      const buttons = kind ? `<span>${drawGroupButton(load)}${items ? drawGroupButton(download) : ""}</span>` : "";
      return `<h3>${title}${buttons}</h3>${items || "<p>Nothing is saved yet.</p>"}`;
    }).join("");
    if (html === ui.libraryHtml) return;
    ui.libraryHtml = html;
    ui.list.innerHTML = html;
  }

  /**
   * @param {{ name?: string, settings?: object, memory?: Map, isNew?: boolean, takenNames?: string[] }} disc
   * @returns {Promise<{ name: string, settings: object, memory: Map|null }|null>}
   *   null: cancelled; memory is null when the data is the same
   */
  async function open({ name, settings, memory = new Map(), isNew = false, takenNames = [] } = {}) {
    if (!ui) build();
    const before = memory;
    state = {
      name: isNew ? getFreeName("CD Disk", takenNames) : String(name ?? ""),
      ownName: isNew ? "" : String(name ?? ""),
      typed: false,
      settings: normalizeDiscSettings(settings),
      memory,
      ownMemory: memory,
      hadData: memory.size > 0,
      loaded: false,
      source: null,
      loading: false,
      takenNames
    };
    showMessage("");
    ui.apply.textContent = isNew ? "Create" : "Save";
    ui.showPane(isNew ? "library" : "settings");
    const closed = openDialog(ui.dialog);
    refresh({ fields: true });
    updateDiscList();
    if (!isTouchScreen()) ui.form.elements.name.select();
    if ((await closed) !== "apply") return null;
    return {
      name: getName(),
      settings: state.settings,
      memory: state.memory === before ? null : state.memory
    };
  }

  return { open };
}
