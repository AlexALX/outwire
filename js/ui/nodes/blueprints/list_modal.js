// js/ui/nodes/blueprints/list_modal.js
// Window "Blueprints": the circuits and parts that the user has saved, those that come with the site, and files. One of them is opened
// instead of the circuit on the canvas, or put into it.

import { askConfirm } from "../../common/ask_modal.js";
import { closeOnBackdrop, createDialog, drawHeader, formatSize, openDialog, pickFiles } from "../../common/dialog.js";
import { escapeHtml } from "../../common/escape_html.js";
import { cleanFolderPath, drawFolderTree, getFolders, getPathEnd, watchFolders } from "../../common/folder_tree.js";
import { drawIcon } from "../../common/icons.js";
import { addLocalNote } from "../../common/local_note.js";
import { askRename, drawGroupButton } from "../cd/cd_library.js";
import { COMPONENT_GROUPS, describeSitePart, getComponentKind, SITE_PART_PREFIX } from "../component_kinds.js";
import { describeLoaded } from "../saved_lists.js";
import { listBlueprints, loadBlueprints, readBlueprintFile } from "./blueprint_archive.js";
import { createDupeModal } from "./dupe_modal.js";
import { BLUEPRINT_KINDS } from "./saved_blueprints.js";

const FILES = ".json,.zip,.txt,application/json,application/zip"; // .txt: AdvDupe2
const ICONS = { circuits: "chip", parts: "board" };
const TITLES = { circuits: "My circuits", parts: "My parts" };
const NOTHING = {
  circuits: "Nothing is saved yet. \u201cSave\u201d in the toolbar keeps the circuit here.",
  parts: "Nothing is saved yet. Select some nodes or a board and choose \u201cSave as part\u201d in the menu of the right mouse button."
};

const TEMPLATE = `
  ${drawHeader({ icon: "open", title: "Blueprints" })}
  <div class="window-body blueprints-body">
    <div class="segments" role="group" aria-label="What is listed">
      ${Object.entries(BLUEPRINT_KINDS).map(([kind, title]) => `<button type="button" data-kind="${kind}">${title}</button>`).join("")}
    </div>
    <div class="blueprints-list"></div>
  </div>
  <footer class="window-footer">
    <button type="button" class="blueprints-file" data-action="file" data-hint="A blueprint, or any AdvDupe2 file of the game">${drawIcon("open")}From File</button>
    <span class="window-message is-info" role="status"></span>
    <button type="button" data-close="">Cancel</button>
    <button type="button" data-close="insert" data-hint="Adds it to the circuit on the canvas">Insert</button>
    <button type="button" data-close="open" data-hint="Instead of the circuit on the canvas">Open</button>
  </footer>
`;

const drawButton = (action, icon, hint, name) =>
  `<button type="button" data-action="${action}" data-hint="${hint}" aria-label="${escapeHtml(`${hint}: ${name}`)}">${drawIcon(icon)}</button>`;

const drawItem = ({ item, icon, name, note, isActive, buttons = "", color = "" }) => `
  <div class="blueprints-item${isActive ? " is-active" : ""}" data-item="${escapeHtml(item)}"${color && ` data-kind="${color}"`}>
    <button type="button" aria-pressed="${isActive}">${drawIcon(icon)}<span>${escapeHtml(name)}<small>${escapeHtml(note)}</small></span></button>
    ${buttons}
  </div>`;

const describe = ({ nodes, links, size, updatedAt }) => [
  `${nodes} ${nodes === 1 ? "node" : "nodes"}`,
  formatSize(size),
  ...(links ? ["code by links"] : []),
  new Date(updatedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })
].join(" · ");

/**
 * What comes with the site can only be opened and inserted.
 * @param {import("./site_parts.js").SitePart[]} parts
 * @param {{ isOpen: (folder: string) => boolean, pickedFile?: string }} options
 * @returns {string} HTML, for each folder of samples/parts/ a title and its tree
 */
export function drawSiteBlueprints(parts, { isOpen, pickedFile }) {
  const items = parts.map((part) => ({ ...getComponentKind(`${SITE_PART_PREFIX}${part.file}`), ...describeSitePart(part), file: part.file }));
  return [...Map.groupBy(items, ({ group }) => group)].map(([group, found]) => `<h3>${escapeHtml(COMPONENT_GROUPS[group] ?? group)}</h3>${drawFolderTree(found, {
    drawItem: ({ id, icon, color, title, note, file }) => drawItem({ item: id, icon, color, name: title, note, isActive: file === pickedFile }),
    isOpen,
    prefix: `${SITE_PART_PREFIX}${group}/`
  })}`).join("");
}

/** @typedef {{ kind: import("./saved_blueprints.js").Kind, name: string }|{ site: string }|{ fileName: string, name: string, blueprint: object }} Source */

/**
 * @param {object} options
 * @param {import("./saved_blueprints.js").SavedBlueprints} options.library
 * @param {import("./site_parts.js").SiteParts} options.siteParts
 * @param {Map<string, Function>} options.entityClasses
 * @param {(kind: string, name: string) => Promise<boolean>} options.download saves one of them to a file, false: cancelled
 * @param {(kind: string, folder: string) => Promise<boolean>} options.downloadFolder folder: with "/" at its end, "": everything of a kind
 * @param {(kind: string, name: string, newName: string) => void} options.onRename
 */
export function createBlueprintsModal({ library, siteParts, entityClasses, download, downloadFolder, onRename }) {
  let ui = null;
  let kind = "circuits"; // what is listed, the next window shows the same
  let picked = null; // Source
  let file = null; // the Source that is from a file and not saved here
  let isBusy = false;
  const dupeModal = createDupeModal(entityClasses);
  const closedFolders = new Set(); // kind and folder, all others are open
  const openSiteFolders = new Set(); // all others are closed: there are many parts
  const isSite = (folder) => folder.startsWith(SITE_PART_PREFIX);
  const isOpen = (folder) => (isSite(folder) ? openSiteFolders.has(folder) : !closedFolders.has(`${kind}/${folder}`));

  const showMessage = (text, { isError = false } = {}) => {
    ui.message.textContent = text;
    ui.message.classList.toggle("is-info", !isError);
  };

  const isPicked = (name) => picked !== null && picked !== file && picked.kind === kind && picked.name === name;

  function refresh() {
    if (picked?.kind && !library.has(picked.kind, picked.name)) picked = null;
    for (const button of ui.kinds) button.setAttribute("aria-pressed", String(button.dataset.kind === kind));
    const entries = library.get(kind);
    const drawEntry = ({ entry }) => drawItem({
      item: `saved:${entry.name}`, icon: ICONS[kind], name: getPathEnd(entry.name), note: describe(entry), isActive: isPicked(entry.name),
      buttons: drawButton("rename", "edit", "Rename", entry.name) + drawButton("download", "save", "Save to file", entry.name)
        + drawButton("remove", "trash", "Delete", entry.name)
    });
    const saved = drawFolderTree(entries.map((entry) => ({ path: entry.name, entry })), {
      drawItem: drawEntry,
      isOpen,
      drawButtons: (folder) => drawButton("downloadFolder", "save", "Download the folder as .zip", folder.slice(0, -1))
    });
    const load = { action: "loadAll", icon: "open", hint: "Load from files or a .zip", isDisabled: isBusy };
    const all = { action: "downloadAll", icon: "save", hint: "Download all as .zip", isDisabled: isBusy };
    const fromFile = file && `<h3>From a file</h3>${drawItem({
      item: "file", icon: "file", name: file.name, note: `${file.fileName}, not saved here`, isActive: picked === file,
      buttons: drawButton("keep", "save", `Save to ${TITLES[kind]}`, file.name)
    })}`;
    const html = `${fromFile ?? ""}<h3>${TITLES[kind]}<span>${drawGroupButton(load)}${entries.length ? drawGroupButton(all) : ""}</span></h3>
      ${saved || `<p>${NOTHING[kind]}</p>`}${drawSiteBlueprints(siteParts.get(kind), { isOpen, pickedFile: picked?.site })}`;
    if (html !== ui.html) ui.list.innerHTML = ui.html = html;
    ui.file.disabled = isBusy;
    for (const button of [ui.insert, ui.open]) {
      button.disabled = isBusy || !picked;
      button.classList.toggle("primary", button === (kind === "parts" ? ui.insert : ui.open));
    }
  }

  /** Chooses a saved one, the folders around it are open then. */
  function pick(name) {
    picked = { kind, name };
    for (const folder of getFolders(name)) closedFolders.delete(`${kind}/${folder}`);
  }

  /**
   * Does something that takes a while, and says how it went.
   * @param {() => Promise<string|{ text: string, isError: boolean }>} work returns the text for the user
   */
  async function run(work, describeError = (err) => err?.message || String(err)) {
    isBusy = true;
    showMessage("");
    refresh();
    try {
      const result = await work();
      showMessage(result.text ?? result, { isError: result.isError });
    } catch (err) {
      showMessage(describeError(err), { isError: true });
    }
    isBusy = false;
    refresh();
  }

  /** One blueprint can be opened from there, several ones go into the lists. @param {File[]} files @param {boolean} areSaved also a single one */
  async function takeFiles(files, areSaved) {
    if (!files.length) return;
    let dupe = null, dupeFile = null;
    await run(async () => {
      const found = [], problems = [];
      for (const chosen of files) {
        try {
          found.push(...await listBlueprints(chosen));
        } catch (err) {
          problems.push(`${chosen.name}: ${err?.message || err}`);
        }
      }
      if (!areSaved && found.length === 1 && files.length === 1) {
        try {
          ({ dupe, dupeFile, ...file } = { fileName: files[0].name, ...await readBlueprintFile(found[0], entityClasses) });
        } catch (err) {
          throw new Error(`${files[0].name}: ${err?.message || err}`, { cause: err });
        }
        picked = file;
        return "";
      }
      const result = await loadBlueprints(library, found, {
        kind, entityClasses, onProgress: (number, count) => showMessage(`Loading ${number} of ${count}...`)
      });
      result.problems.unshift(...problems);
      if (!result[kind] && (result.circuits || result.parts)) kind = result.circuits ? "circuits" : "parts";
      return { text: describeLoaded(result), isError: result.problems.length > 0 };
    });
    if (dupe) await takeDupe(dupe, dupeFile);
  }

  /** Says what of a dupe works here, and what to do with it is chosen there too. */
  async function takeDupe(dupe, dupeFile) {
    const choice = await dupeModal.open(dupe, dupeFile, file.name);
    if (choice) picked = file = { name: file.name, blueprint: choice.blueprint }; // it is saved as another kind of file
    else picked = file = null;
    refresh();
    if (choice) ui.dialog.close(choice.action);
  }

  async function keepFile() {
    const { name, fileName, blueprint } = file;
    const text = JSON.stringify(blueprint);
    await run(async () => {
      const source = { fileName, kind: null, size: 0, readText: async () => text };
      const result = await loadBlueprints(library, [source], { kind, entityClasses });
      if (!result.problems.length) {
        file = null;
        pick(result.renamed[0] ?? name);
      }
      return { text: describeLoaded(result), isError: result.problems.length > 0 };
    });
  }

  async function rename(name) {
    let newName = null;
    const target = kind;
    try {
      newName = await askRename(library, target, name, cleanFolderPath);
    } catch (err) {
      showMessage(`Not renamed: ${err?.message || err}`, { isError: true });
      return;
    }
    if (!newName) return;
    onRename(target, name, newName);
    showMessage("");
    pick(newName);
    refresh();
    ui.list.querySelector(".is-active button")?.focus();
  }

  async function remove(name) {
    if (!(await askConfirm({
      title: `Delete the ${kind === "parts" ? "Part" : "Circuit"}?`,
      text: `"${name}" will be deleted from this browser. What is on the canvas stays as it is.`,
      apply: "Delete",
      isDanger: true
    }))) return;
    await run(async () => {
      await library.remove(kind, name);
      return "";
    }, (err) => `Not deleted: ${err?.message || err}`);
  }

  const describeDownload = (err) => `Not downloaded: ${err?.message || err}`;
  const actions = {
    rename,
    remove,
    download: (name) => run(async () => (await download(kind, name) ? `"${name}" is in the file.` : ""), describeDownload),
    downloadFolder: (_name, folder) => run(async () => (await downloadFolder(kind, folder) ? `The folder "${folder.slice(0, -1)}" is in the file.` : ""),
      describeDownload),
    downloadAll: () => run(async () => (await downloadFolder(kind, "") ? `All of your ${kind} are in the file.` : ""), describeDownload),
    loadAll: async () => takeFiles(await pickFiles(FILES), true),
    file: async () => takeFiles(await pickFiles(FILES), false),
    keep: keepFile
  };

  function build() {
    const dialog = createDialog("window blueprints-modal", "Blueprints", TEMPLATE);
    addLocalNote(dialog.querySelector(".blueprints-body"), "afterbegin");
    closeOnBackdrop(dialog);
    const find = (selector) => dialog.querySelector(selector);
    ui = {
      dialog,
      kinds: dialog.querySelectorAll(".segments button"),
      list: find(".blueprints-list"),
      message: find(".window-message"),
      file: find('[data-action="file"]'),
      insert: find('[data-close="insert"]'),
      open: find('[data-close="open"]')
    };
    dialog.addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (!button || isBusy) return;
      const item = button.closest("[data-item]")?.dataset.item;
      const name = item?.startsWith("saved:") ? item.slice("saved:".length) : null;
      if (button.dataset.action) {
        actions[button.dataset.action](name, button.closest("details")?.dataset.folder);
      } else if (button.closest(".segments")) {
        kind = button.dataset.kind;
        if (picked !== file) picked = null;
        showMessage("");
        refresh();
        ui.list.scrollTop = 0;
      } else if (item) {
        if (isSite(item)) picked = { site: item.slice(SITE_PART_PREFIX.length) };
        else picked = name === null ? file : { kind, name };
        refresh();
        ui.list.querySelector(".is-active button")?.focus();
        if (e.detail === 2) dialog.close(kind === "parts" ? "insert" : "open"); // a double click
      }
    });
    watchFolders(ui.list, isOpen, (folder, isNowOpen) => {
      if (isSite(folder)) openSiteFolders[isNowOpen ? "add" : "delete"](folder);
      else if (isNowOpen) closedFolders.delete(`${kind}/${folder}`);
      else closedFolders.add(`${kind}/${folder}`);
    });
    library.subscribe(() => {
      if (dialog.open) refresh();
    });
  }

  /** @returns {Promise<{ action: "open"|"insert", source: Source }|null>} null: cancelled */
  async function open() {
    if (!ui) build();
    picked = null;
    file = null;
    showMessage("");
    const closed = openDialog(ui.dialog);
    refresh();
    siteParts.loadList().then(() => ui.dialog.open && refresh());
    const action = await closed;
    return action && picked ? { action, source: picked } : null;
  }

  return { open };
}
