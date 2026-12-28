// js/ui/editor/files/library_panel.js
// The panel at the left of the code, on the editor page and in the E2 window of the nodes page: a click opens a file in the editor.

import { getFolders, watchFolders } from "../../common/folder_tree.js";
import { escapeHtml } from "../../common/escape_html.js";
import { drawIcon } from "../../common/icons.js";
import { drawFiles } from "./file_list.js";

const NOTHING = { all: "No files", saved: "Nothing is saved yet. Ctrl+S saves the code in this browser." };

const TEMPLATE = `
  <div class="segments" role="group" aria-label="What the list shows">
    <button type="button" data-library-tab="all">All files</button>
    <button type="button" data-library-tab="saved">Saved <small data-saved-count></small></button>
  </div>
  <label class="search-field">
    ${drawIcon("search")}
    <input type="text" placeholder="Search @name or file" aria-label="Search" autocomplete="off" spellcheck="false" />
  </label>
  <button type="button" class="library-updates" data-hint="The site has got new versions of files that you have changed" hidden></button>
  <div class="kept-dupe" hidden>
    ${drawIcon("package")}
    <span></span>
    <button type="button" data-dupe="clear" data-hint="Forget this AdvDupe2 file, your codes stay" aria-label="Forget this AdvDupe2 file">${drawIcon("close")}</button>
    <button type="button" data-dupe="export" data-hint="Save this AdvDupe2 file with the codes that you have changed">${drawIcon("save")}Export with changes</button>
  </div>
  <div class="side-list file-list"></div>`;

/**
 * @param {object} options
 * @param {HTMLElement} options.el an empty element with the class "library"
 * @param {import("../../common/saved_settings.js").SavedSettings} options.settings its "tab" is "all" or "saved"
 * @param {import("./code_files.js").CodeFiles} options.files
 * @param {(path: string) => void} options.openFile
 * @param {(path: string) => void} options.removeFile only for those that nobody but the user has
 * @param {(path: string) => void} options.compareFile only for changed files of the site
 * @param {() => void} options.showUpdates all of them that the site has a newer version of
 * @param {import("./kept_dupe.js").KeptDupe} options.keptDupe the AdvDupe2 file that was imported last, above the list
 * @param {() => void} options.exportDupe
 */
export function createLibraryPanel({ el, settings, files, openFile, removeFile, compareFile, showUpdates, keptDupe, exportDupe }) {
  el.innerHTML = TEMPLATE;
  const input = el.querySelector("input");
  const list = el.querySelector(".side-list");
  const tabs = el.querySelectorAll("[data-library-tab]");
  const count = el.querySelector("[data-saved-count]");
  const updatesBtn = el.querySelector(".library-updates");
  const dupeEl = el.querySelector(".kept-dupe");
  const openFolders = new Set(); // of all files
  const closedFolders = new Set(); // of the saved ones: those are few, so their folders are open at first
  let current = ""; // path of the file in the editor
  let main = ""; // of the one that the chip runs
  let shownHtml = null;

  const isOpen = (folder) => (settings.get("tab") === "saved" ? !closedFolders.has(folder) : openFolders.has(folder));

  const update = () => {
    const tab = settings.get("tab"), query = input.value.trim(), all = files.list(), saved = all.filter(({ state }) => state !== "site");
    for (const btn of tabs) btn.setAttribute("aria-pressed", String(btn.dataset.libraryTab === tab));
    count.textContent = saved.length || "";
    const newer = saved.filter(({ state }) => state === "outdated").length;
    updatesBtn.hidden = newer === 0;
    updatesBtn.innerHTML = `${drawIcon("fileOutdated")}${newer} newer original${newer === 1 ? "" : "s"}`;
    const isLoading = tab === "all" && !files.isListed;
    const html = drawFiles(tab === "saved" ? saved : all, { query, current, main, isOpen })
      || (isLoading ? "" : `<p>${query ? "Nothing found" : NOTHING[tab]}</p>`);
    if (html === shownHtml) return;
    shownHtml = html;
    const { scrollTop } = list;
    list.innerHTML = html;
    list.scrollTop = scrollTop;
  };

  const showDupe = () => {
    const { current: dupe } = keptDupe, nameEl = dupeEl.querySelector("span");
    dupeEl.hidden = !dupe;
    if (!dupe) return;
    nameEl.innerHTML = `<b>${escapeHtml(dupe.name)}</b><small>AdvDupe2 file, ${dupe.chips} chip${dupe.chips === 1 ? "" : "s"}</small>`;
    nameEl.dataset.hint = dupe.name;
  };

  /** Opens the folders of the current file and goes to it. */
  const showCurrent = () => {
    for (const folder of getFolders(current)) {
      openFolders.add(folder);
      closedFolders.delete(folder);
    }
    update();
    list.querySelector(".is-active")?.scrollIntoView({ block: "nearest" });
  };

  for (const btn of tabs) btn.onclick = () => settings.set({ tab: btn.dataset.libraryTab });
  updatesBtn.onclick = showUpdates;
  dupeEl.querySelector("[data-dupe=export]").onclick = exportDupe;
  dupeEl.querySelector("[data-dupe=clear]").onclick = () => keptDupe.clear();
  keptDupe.subscribe(showDupe);
  showDupe();
  input.oninput = update;
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") list.querySelector("button, summary")?.focus();
    else if (e.key === "Enter") list.querySelector(".side-item")?.click();
    else return;
    e.preventDefault();
  });
  settings.watch((changes) => {
    if ("tab" in changes || "library" in changes) update();
  });
  let wasListed = files.isListed;
  files.subscribe(() => {
    if (files.isListed === wasListed) return update();
    wasListed = files.isListed;
    showCurrent();
  });

  watchFolders(list, isOpen, (folder, isNowOpen) => {
    const [folders, isListed] = settings.get("tab") === "saved" ? [closedFolders, !isNowOpen] : [openFolders, isNowOpen];
    if (isListed) folders.add(folder);
    else folders.delete(folder);
    shownHtml = null; // the next one is different
  });
  list.addEventListener("click", (e) => {
    const { file, remove, compare } = e.target.closest("button")?.dataset ?? {};
    if (file) openFile(file);
    if (remove) removeFile(remove);
    if (compare) compareFile(compare);
  });

  return {
    /** @param {string} path of the file that is in the editor now, "": it is none of them */
    setCurrent(path) {
      if (path === current) return;
      current = path;
      showCurrent();
    },
    /** Marks the file that a chip runs. */
    setMain(path) {
      if (path === main) return;
      main = path;
      update();
    }
  };
}
