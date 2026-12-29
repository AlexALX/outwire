// js/ui/nodes/windows/e2_modal.js
// The editor of the nodes page, a window with the same list of files as on the editor page. As in the game there is one for all chips, with
// the opened files as tabs, and the chip is only where they go: "Open code" shows its file, not the code that it has. The user can edit
// a file that the one of the chip only includes: the footer says which one is the main file of the chip, see chip_target.js. "Save" does
// not change the chip, and an upload does not save anything.

import { askConfirm } from "../../common/ask_modal.js";
import { attachCopyMenu } from "../../common/copy_menu.js";
import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { drawIcon } from "../../common/icons.js";
import { LOCAL_HINT } from "../../common/local_note.js";
import { Popup } from "../../common/popup.js";
import { getShortcutKey, isHelperKey, isTouchScreen } from "../../common/keyboard_shortcuts.js";
import { passCode } from "../../common/passed_code.js";
import { SavedSettings } from "../../common/saved_settings.js";
import { NARROW } from "../../common/side_pane.js";
import { getFileName, getShortName, isSameFile, sanitizeChipName, suggestPath } from "../../editor/files/code_files.js";
import { createCompareModal } from "../../editor/compare/compare_modal.js";
import { extractHeaderMeta, normalizeIncludeKey } from "../../../expression2/base/preprocessor.js";
import { compileProgram, readProgram } from "../../../expression2/base/program.js";
import { escapeHtml } from "../../common/escape_html.js";
import { findErrorPlace, formatMappedError, listWarnings, shortenError } from "../../editor/expression2/compiler_messages.js";
import { createE2Helper } from "../../editor/assist/e2_helper.js";
import { createExportDupeModal } from "../../editor/files/export_dupe_modal.js";
import { createExportFilesModal } from "../../editor/files/export_files_modal.js";
import { describeState } from "../../editor/files/file_list.js";
import { askForPath, askToSaveIncludes, removeFile, saveForeignFiles } from "../../editor/files/file_questions.js";
import { createFileImport } from "../../editor/files/import_files.js";
import { readIncludeFiles, watchIncludes } from "../../editor/expression2/include_files.js";
import { createLibraryPanel } from "../../editor/files/library_panel.js";
import { createPickFilesModal } from "../../editor/files/pick_files_modal.js";
import { createTabView } from "../../editor/tabs/tab_view.js";
import { createUpdatesModal } from "../../editor/files/updates_modal.js";
import { createWarningLines } from "../../common/warning_lines.js";
import { listChipFiles } from "./chip_files.js";
import { ChipTarget } from "./chip_target.js";
import { TextPopup } from "./text_popup.js";

const TABS_KEY = "e2nodes.codeTabs"; // in localStorage
const DETAILS_GAP = 10; // pixels between the footer and the warnings above it
const CHECK_DELAY = 600; // ms after the last key
const CHECK_SHARE = 5; // a program that takes long to compile is checked less often: it waits this many times longer than that

const DOWNLOAD_HINT = "The files that the chip has: they can be others than those here";

/** What the browser remembers of the window. */
const VIEW = Object.freeze({
  storageKey: "e2nodes.codeWindow",
  defaults: { library: true, tab: "all" }, // is the list shown, and what is in it
  choices: { tab: ["all", "saved"] }
});

const TEMPLATE = `
  ${drawHeader({ icon: "chip", title: "Expression 2", tone: "e2" })}
  <div class="e2-modal-toolbar">
    <button type="button" class="ghost" id="e2ModalLibrary" data-hint="Show or hide the list of files" aria-label="Files">${drawIcon("panel")}<span class="e2-modal-label">Files</span></button>
    <span class="e2-modal-space"></span>
    <button type="button" class="ghost" id="e2ModalSave" data-hint="Save the file in this browser. The chip does not change" data-hint-key="Ctrl+S" aria-label="Save">${drawIcon("disk")}<span class="e2-modal-label">Save</span></button>
    <button type="button" class="ghost" id="e2ModalSaveAs" data-hint="Save under another path" data-hint-key="Ctrl+Shift+S" aria-label="Save as">${drawIcon("saveAs")}<span class="e2-modal-label">Save as</span></button>
    <button type="button" class="ghost" id="e2ModalImportTxt" data-hint="Open a .txt file, or codes from a .zip or an AdvDupe2 file. ${LOCAL_HINT}" aria-label="Import">${drawIcon("open")}<span class="e2-modal-label">Import</span></button>
    <button type="button" class="ghost" id="e2ModalExportTxt" data-hint="Save this file, the opened tabs or all files on your disk" aria-label="Export">${drawIcon("save")}<span class="e2-modal-label">Export</span></button>
    <button type="button" class="ghost" id="e2ModalDownload" data-hint="${DOWNLOAD_HINT}" aria-label="Download from Chip">${drawIcon("save")}<span class="e2-modal-label">Download from Chip</span></button>
    <button type="button" class="ghost" id="e2ModalHelper" data-hint="All functions of E2, with descriptions" data-hint-key="F1" aria-label="Helper">${drawIcon("book")}<span class="e2-modal-label">Helper</span></button>
    <button type="button" class="ghost" id="e2ModalOpenEditor" data-hint="Open the code in the E2 editor" aria-label="Open in Editor">${drawIcon("external")}<span class="e2-modal-label">Open in Editor</span></button>
    <input type="file" id="e2ModalFileInput" accept=".txt,.e2,.zip" hidden />
  </div>
  <div class="e2-modal-body">
    <aside class="library" aria-label="Files"></aside>
    <div class="e2-modal-editor" id="e2ModalEditor"></div>
  </div>
  <footer class="window-footer">
    <span class="window-message" id="e2ModalStatus" role="status"></span>
    <span class="e2-modal-cursor" id="e2ModalCursor">Ln 1, Col 1</span>
    <div class="e2-modal-main" hidden>
      <span></span>
      <button type="button" id="e2ModalMain">${drawIcon("chip")}<span></span>${drawIcon("down")}</button>
    </div>
    <button type="button" class="primary" id="e2ModalUpload" data-hint="Starts the chip with its main file and all that it includes. Files are not changed" data-hint-key="Ctrl+Enter">${drawIcon("open")}Upload to Chip</button>
  </footer>
`;

function normalizeCode(text) {
  return String(text ?? "").replace(/\r\n?/g, "\n");
}

const getChipCode = (entity) => normalizeCode(entity.code ?? entity.config?.code);

/**
 * @param {object} options
 * @param {import("../../editor/files/code_files.js").CodeFiles} options.files
 * @param {import("../../editor/files/kept_dupe.js").KeptDupe} options.keptDupe
 */
export function createE2CodeModal({ registry, files, keptDupe, getIncludeSources, getDisplayName, onApply }) {
  const dialog = createDialog("window e2-modal", "Code of a chip", TEMPLATE);
  closeOnBackdrop(dialog);

  const titleEl = dialog.querySelector(".window-title strong");
  const idEl = dialog.querySelector(".window-title small");
  const statusEl = dialog.querySelector("#e2ModalStatus");
  const cursorEl = dialog.querySelector("#e2ModalCursor");
  const helper = createE2Helper();
  const checkIncludes = watchIncludes(() => tabs.active.code, () => currentEntity && tabs.active && refreshIncludes());
  const tabView = createTabView({
    onSaved: (path, before) => keptDupe.follow(path, before),
    el: dialog.querySelector("#e2ModalEditor"),
    menuParent: dialog,
    files,
    names: registry,
    completion: helper.completion,
    storageKey: TABS_KEY,
    onInput: () => {
      updateTarget();
      planCheck();
      checkIncludes();
    },
    onCursor: (line, column) => {
      cursorEl.textContent = `Ln ${line}, Col ${column}`;
    },
    onOpenInclude: (path) => openFile(normalizeIncludeKey(path)),
    onChange: (isOther) => {
      if (isOther) {
        stopCheck();
        if (!isGoing) showStatus("");
        refreshIncludes();
      }
      updateTarget();
    },
    onError: (err) => showStatus(err?.message || String(err), "error")
  });
  const { tabs } = tabView;

  const fileInputEl = dialog.querySelector("#e2ModalFileInput");

  const btnUpload = dialog.querySelector("#e2ModalUpload");
  const mainEl = dialog.querySelector(".e2-modal-main");
  const btnMain = dialog.querySelector("#e2ModalMain");
  const targetMenu = new Popup("node-menu target-menu", btnMain);
  dialog.append(targetMenu.el); // what is outside of an open dialog cannot be clicked
  const btnLibrary = dialog.querySelector("#e2ModalLibrary");
  const btnSave = dialog.querySelector("#e2ModalSave");
  const btnSaveAs = dialog.querySelector("#e2ModalSaveAs");
  const btnImportTxt = dialog.querySelector("#e2ModalImportTxt");
  const btnExportTxt = dialog.querySelector("#e2ModalExportTxt");
  const btnDownload = dialog.querySelector("#e2ModalDownload");
  const btnOpenEditor = dialog.querySelector("#e2ModalOpenEditor");

  let isGoing = false; // to the place of an error or a warning, which stays in the status then
  let statusText = ""; // the whole one, if only a part is shown
  const copyMenu = attachCopyMenu(statusEl, () => {
    const label = { error: "Copy Error", warn: statusText ? "Copy Warnings" : "Copy" }[statusEl.dataset.tone];
    return label ? { label, text: statusText || statusEl.textContent } : null;
  }, dialog);

  let hasMovedDetails = false;
  const details = new TextPopup({
    parent: dialog,
    className: "e2-details",
    getArea: () => dialog.getBoundingClientRect(),
    onDrag: () => { hasMovedDetails = true; },
    onClose: () => statusEl.querySelector("[aria-expanded]")?.setAttribute("aria-expanded", "false")
  });

  let currentEntity = null;
  let lastEntity = null; // the window was opened for this one the last time
  let previewToken = 0;
  let checkTimer = 0;
  let checkToken = 0;
  let checkTime = 0; // ms
  const target = new ChipTarget(files);

  const settings = new SavedSettings(VIEW);
  const narrow = window.matchMedia(NARROW); // the list lies on the code there
  const compareModal = createCompareModal({
    files,
    names: registry,
    getEditedCode: (path) => getUnsavedCode(path),
    removeFile: removeSaved
  });
  const updatesModal = createUpdatesModal({ files, compareFile: compareModal.open, showNote: (text) => showStatus(text, "ok") });
  const downloadModal = createPickFilesModal({ names: registry, title: "Download from Chip", icon: "save", source: "chip", mainAction: "open" });
  const exportDupeModal = createExportDupeModal({
    kept: keptDupe, files, tabs, registry, showNote: (text) => showStatus(text, "ok"), showError: (text) => showStatus(text, "error")
  });
  const exportModal = createExportFilesModal({
    files, tabs, keptDupe, exportDupe: exportDupeModal.open,
    showNote: (text) => showStatus(text), showError: (text) => showStatus(text, "error")
  });
  const fileImport = createFileImport({
    files, tabs, names: registry, keptDupe, openTab, showNote: (text) => showStatus(text, "ok"), showError: (text) => showStatus(text, "error")
  });
  const library = createLibraryPanel({
    el: dialog.querySelector(".library"), settings, files, openFile, removeFile: removeSaved, compareFile: compareModal.open,
    showUpdates: updatesModal.open, keptDupe, exportDupe: exportDupeModal.open
  });
  settings.watch(() => {
    dialog.dataset.library = String(settings.get("library"));
    btnLibrary.setAttribute("aria-pressed", dialog.dataset.library);
  });
  btnLibrary.addEventListener("click", () => settings.toggle("library"));

  /** The files that the shown code includes, for the highlighter: first those of the chip, then as they are now. */
  async function refreshIncludes(entity = currentEntity) {
    const token = ++previewToken, tab = tabs.active;
    const includes = await readIncludeFiles(tab.code, (path) => files.readInclude(path));
    if (token !== previewToken) return;
    const running = getIncludeSources?.(entity) ?? {};
    tab.setIncludes(new Map([...(running instanceof Map ? running : Object.entries(running)), ...includes]));
  }

  const getRunningIncludes = (entity) => Object.keys(getIncludeSources?.(entity) ?? {});

  /** What the user has changed in a file and not saved, null: nothing. */
  function getUnsavedCode(path) {
    const tab = tabs.find(path);
    return tab?.isDirty ? tab.code : null;
  }

  /** The file that the shown code belongs to, "": none. What a chip has of its own counts as its file. */
  const getOpened = () => tabs.active?.path || tabs.active?.origin || "";

  const getName = (path) => getShortName(path, files.list().map((file) => file.path));

  /** Says which file the chip runs, which one it gets with the next upload, and if the opened one has to be saved. */
  function updateTarget() {
    const { active } = tabs;
    if (!currentEntity || !active) return;
    const { main } = target, chipCode = getChipCode(currentEntity), opened = getOpened();
    const isChipCode = !opened && active.code === chipCode; // it is from no file, or that is not there any more
    const path = isChipCode ? main?.path ?? "" : target.get(opened);
    const isNew = !isChipCode && (main ? !isSameFile(main.path, path) : chipCode.trim() !== "");
    const [labelEl, nameEl] = mainEl.querySelectorAll("span");
    mainEl.hidden = !path && !main;
    mainEl.dataset.isNew = String(isNew);
    labelEl.textContent = isNew ? "New main file" : "Main file";
    nameEl.textContent = path ? getName(path) : "the code in this tab";
    btnMain.setAttribute("aria-label", `${labelEl.textContent}: ${nameEl.textContent}`);
    btnMain.disabled = target.getChoices(opened).length < 2;
    btnMain.dataset.hint = isNew ? `The chip runs ${main?.path ?? "a code that is from no file"} until the next upload` : "The file that the chip runs. The others are only included by it";
    btnSave.dataset.isUnsaved = String(active.isDirty);
    idEl.textContent = [currentEntity.id, main && `runs ${getName(main.path)}${main.isEdited ? " (a version of its own)" : ""}`].filter(Boolean).join(" \u00b7 ");
    const mainFile = files.find(main?.path ?? "")?.path ?? "";
    library.setMain(mainFile);
    tabView.setMain(mainFile);
    library.setCurrent(active.path);
  }

  function openTargetMenu() {
    const opened = getOpened(), path = target.get(opened);
    const items = target.getChoices(opened).map((choice) => {
      const isOpened = choice === opened, folder = choice.split("/").slice(0, -1).join("/");
      return `${isOpened ? "<hr />" : ""}
        <button type="button" role="menuitemradio" aria-checked="${isSameFile(choice, path)}" data-target="${escapeHtml(choice)}">
          ${drawIcon("check")}<span>${escapeHtml(getFileName(choice))}</span><small>${isOpened ? "this file alone" : escapeHtml(folder)}</small>
        </button>`;
    });
    targetMenu.el.innerHTML = `<strong>Main file of the chip</strong>${items.join("")}`;
    const { right, top } = btnMain.getBoundingClientRect();
    targetMenu.open({ x: 0, y: 0 });
    const { offsetWidth, offsetHeight } = targetMenu.el;
    targetMenu.open({ x: Math.max(right - offsetWidth, 8), y: top - offsetHeight - DETAILS_GAP });
  }

  btnMain.addEventListener("click", () => (targetMenu.isOpen ? targetMenu.close() : openTargetMenu()));
  targetMenu.el.addEventListener("click", (e) => {
    const button = e.target.closest("[data-target]");
    if (!button) return;
    target.choose(button.dataset.target);
    targetMenu.close();
    updateTarget();
    btnUpload.focus();
    checkCode();
  });

  /** The code that the chip gets: from its tab, saved or not, or that of the file. */
  async function readTarget(path) {
    if (path === getOpened()) return tabs.active.code;
    const code = tabs.find(path)?.code ?? await files.read(path);
    if (code === null) throw new Error(`There is no file "${path}"`);
    return normalizeCode(code);
  }

  /** Compiles what the chip would get, with all changes that are not saved yet, and only says what is wrong with it. */
  async function checkCode() {
    clearTimeout(checkTimer);
    if (!currentEntity) return;
    const token = ++checkToken, path = target.get(getOpened()), entryFile = path || `${currentEntity.id}.txt`;
    let lineMap = [], start = performance.now();
    try {
      const { includeCache } = files;
      const program = await readProgram(await readTarget(path), registry, {
        entryFile,
        loadInclude: async (key) => {
          const { active } = tabs, isOpened = !active.path && isSameFile(key, active.origin);
          const unsaved = isOpened ? active.code : getUnsavedCode(key);
          if (unsaved !== null) return unsaved;
          if (!includeCache.has(key)) includeCache.set(key, await files.readInclude(key));
          return includeCache.get(key);
        }
      });
      if (token !== checkToken) return;
      ({ lineMap } = program);
      start = performance.now();
      compileProgram(program, registry);
      showDone(path ? `No errors in ${getName(path)}` : "No errors", program, path);
    } catch (err) {
      if (token === checkToken) showError(formatMappedError(err, lineMap), path);
    }
    checkTime = performance.now() - start;
  }

  function planCheck() {
    checkToken += 1; // one that is on its way has an older code
    clearTimeout(checkTimer);
    checkTimer = setTimeout(checkCode, Math.max(CHECK_DELAY, checkTime * CHECK_SHARE));
  }

  function stopCheck() {
    checkToken += 1;
    clearTimeout(checkTimer);
  }

  /** Opens something in a tab, a new one or its own. The chip only gets it with "Upload to Chip". @param {() => Promise<boolean>} open */
  async function openTab(status, open) {
    try {
      if (!await open()) return;
    } catch (err) {
      showStatus(err?.message || String(err), "error");
      return;
    }
    if (narrow.matches) settings.set({ library: false });
    if (status) showStatus(status);
    if (!isTouchScreen()) tabs.active.editor.textarea.focus(); // the button in the list is gone
  }

  function openFile(path) {
    const state = describeState(files.find(path)?.state);
    return openTab(`Opened "${path}"${state && ` (${state.toLowerCase()})`}`, () => tabs.openFile(path));
  }

  async function removeSaved(path) {
    try {
      const done = await removeFile(files, path);
      if (done) showStatus(done);
    } catch (err) {
      showStatus(err?.message || String(err), "error");
    }
  }

  files.subscribe(() => {
    updateTarget(); // what the files include can be different now
    updateOthers(currentEntity);
  });

  /**
   * Shows the file that the chip runs. If the same chip was opened the last time and one of its files is shown, it stays, so that the
   * user goes on where they were.
   */
  async function showChip(entity, isSame) {
    await tabs.ready;
    try {
      await files.loadList(); // once for all chips
    } catch (err) {
      showStatus(err?.message || String(err), "error");
    }
    if (entity !== currentEntity) return;
    const code = getChipCode(entity), path = files.find(target.main?.path ?? "")?.path, { active } = tabs;
    if (isSame && active && (path ? target.isUsedBy(path, getOpened()) : active.code === code)) {
      active.editor.restoreView();
      refreshIncludes();
      updateTarget();
    } else if (path) await tabs.openFile(path);
    else if (code.trim()) await openChipCode(entity);
    else await tabs.openNew();
    if (entity !== currentEntity) return;
    if (!isTouchScreen()) tabs.active.editor.textarea.focus();
    const others = await updateOthers(entity);
    if (entity !== currentEntity) return;
    if (entity.lastError) showError(entity.lastError, path);
    else if (others.length) showOthers(others);
    else showStatus(isTouchScreen() ? "" : "Ctrl+Enter — upload, Esc — close");
    // Of a file that the user is changing here they know that the chip has another code
    if (others.some((file) => !tabs.find(file.path)?.isDirty)) await downloadCode();
  }

  const listFiles = (entity) => listChipFiles({
    code: getChipCode(entity), main: target.main?.path ?? "", includes: entity.includeFiles ?? new Map()
  }, files);

  /**
   * Marks the button "Download from Chip" if files of the chip are others than those here.
   * @returns {Promise<import("../../editor/files/foreign_files.js").ForeignFile[]>} these files
   */
  async function updateOthers(entity) {
    if (!entity) return [];
    const list = await listFiles(entity);
    if (entity !== currentEntity) return [];
    // What the user has uploaded without saving it is no news, and a main file that is not here is opened from the chip
    const others = list.filter(({ path, code, state, isMain }) => state !== "same" && tabs.find(path)?.code !== code && !(isMain && !files.find(path)));
    btnDownload.dataset.isOther = String(others.length > 0);
    btnDownload.dataset.hint = others.length ? `${describeOthers(others)}. Click to see them` : DOWNLOAD_HINT;
    return others;
  }

  function describeOthers(others) {
    const isMain = others.length === 1 && others[0].isMain;
    return isMain ? `The chip has another version of ${getName(others[0].path)}` : `${others.length} file(s) of the chip are not the same as here`;
  }

  function showOthers(others) {
    showStatus(`${describeOthers(others)}. See `, "warn");
    statusEl.append(createStatusButton("<span>Download from Chip</span>", "Show the files of the chip", () => downloadCode()));
  }

  /** A code that the chip has, in a tab of its own: it is from no file until the user saves it. @param {string} origin path, "": it has none */
  const describeChipCode = (entity, origin, code) => ({
    title: `${origin ? getFileName(origin) : getDisplayName(entity) || entity.className} (chip)`, origin, code
  });

  const openChipCode = (entity) => tabs.openCode(describeChipCode(entity, target.main?.path ?? "", getChipCode(entity)));

  async function downloadCode() {
    const entity = currentEntity, main = target.main?.path ?? "";
    if (!entity) return;
    const list = await listFiles(entity);
    if (entity !== currentEntity) return;
    if (list.every(({ state }) => state === "same")) {
      const what = list.length === 1 ? "the same code as the file here" : `the same ${list.length} files as you have here`;
      await openTab(`There is nothing to download: the chip has ${what}`, () => tabs.openFile(main));
      return;
    }
    const isAlone = list.length === 1 && list[0].state !== "different"; // there is nothing to choose
    const { action, chosen } = isAlone ? { action: "open", chosen: list } : await downloadModal.open(titleEl.textContent, list) ?? {};
    if (!action || entity !== currentEntity) return;
    if (action === "save") await saveChipFiles(entity, chosen);
    else {
      // The main file is the last one, as in the game, so it is shown
      const sources = chosen.toReversed().map(({ path, code }) => ({ ...describeChipCode(entity, path, code), isDirty: true }));
      await openTab("These are codes that the chip has. They are from no file until you save them", () => tabs.openCodes(sources));
    }
  }

  /** Saves files that the chip has under their paths, instead of those here. */
  async function saveChipFiles(entity, chosen) {
    const { text, isError } = await saveForeignFiles(files, chosen, {
      suggested: suggestPath(getDisplayName(entity)),
      onSaved: (path, { code, isMain }) => {
        if (isMain) setMainFile(entity, path, code);
      }
    }) ?? {};
    if (text) showStatus(text, isError ? "error" : "ok");
  }

  /** The file has the code of the chip now, so the chip runs this file. */
  function setMainFile(entity, path, code) {
    if (entity !== currentEntity || code !== getChipCode(entity) || (target.main && !isSameFile(target.main.path, path))) return;
    target.main = { path, isEdited: false };
    entity.config.codeFile = target.main;
    updateTarget();
  }

  /** Above the footer, or where the user has moved it. */
  function placeDetails() {
    const { left, top } = dialog.querySelector(".window-footer").getBoundingClientRect();
    details.moveTo(hasMovedDetails ? details.place : { left, top: top - details.size.height - DETAILS_GAP });
  }

  function createStatusButton(html, hint, onClick) {
    const el = document.createElement("button");
    Object.assign(el, { type: "button", className: "e2-status-button", innerHTML: html });
    el.dataset.hint = hint;
    el.addEventListener("click", onClick);
    return el;
  }

  /**
   * @param {string} text
   * @param {string} [tone] "ok", "warn", "error" or "": a usual message
   * @param {{ title: string, text: string, createLines?: () => HTMLElement[], goTo?: () => void }|null} [more] a click on the status
   *   opens it in a small window, where it can be copied, createLines: see `lines` of TextPopup. With goTo() the click does this, and a button beside it opens the window
   */
  function showStatus(text, tone = "", more = null) {
    statusEl.dataset.tone = tone;
    statusText = more?.text ?? "";
    if (!more) {
      statusEl.textContent = text;
      details.close();
      return;
    }

    details.el.dataset.tone = tone;
    const { goTo, createLines, title, text: wholeText } = more, note = getDisplayName(currentEntity) || currentEntity.className;
    const showDetails = () => details.show({ title, note, text: wholeText, lines: createLines?.() });
    const label = `<span>${escapeHtml(text)}</span>`, hint = "See and copy the whole text";
    const button = createStatusButton(goTo ? drawIcon("float") : label, hint, () => {
      if (details.isOpen) return details.close();
      showDetails();
      button.setAttribute("aria-expanded", "true");
      hasMovedDetails = false;
      placeDetails();
    });
    button.setAttribute("aria-expanded", String(details.isOpen));
    if (goTo) button.setAttribute("aria-label", hint);
    statusEl.replaceChildren(...(goTo ? [createStatusButton(label, "Click to go to this line", goTo)] : []), button);
    if (!details.isOpen) return;
    showDetails(); // it is still open for the code before
    placeDetails();
  }

  window.addEventListener("resize", () => {
    if (details.isOpen) placeDetails();
  });

  dialog.addEventListener("cancel", (e) => {
    if (!details.isOpen) return;
    e.preventDefault(); // the first Escape only closes the warnings
    details.close();
  });

  dialog.addEventListener("close", () => {
    stopCheck();
    targetMenu.close();
    copyMenu.close();
    tabView.closeMenu();
    previewToken++;
    details.close();
    currentEntity = null;
  });

  /** @param {string} text @param {string} [main] path of the file that was compiled, "": the code is from none */
  function showError(text, main = "") {
    const place = findErrorPlace(text);
    showStatus(place ? shortenError(text) : text, "error", { title: "Error", text, goTo: place && (() => goToPlace(place, main)) });
  }

  /** A program was compiled. @param {string} text @param {{ warnings: object[] }} program @param {string} [main] see showError() */
  function showDone(text, program, main = "") {
    const warnings = listWarnings(program.warnings), count = `${warnings.length} warning(s)`;
    if (!warnings.length) return showStatus(text, "ok");
    showStatus(`${text}, ${count}`, "warn", {
      title: count,
      text: warnings.map((warning) => warning.text).join("\n"),
      createLines: () => createWarningLines(warnings, (place) => goToPlace(place, main, { isWarning: true }))
    });
  }

  /** Shows the line of an error or a warning, in the tab of its file. @param {string} main path of the file that was compiled */
  async function goToPlace({ file, line, column }, main, options) {
    const entity = currentEntity, isMain = !file || file === `${entity.id}.txt`, path = isMain ? main : file;
    if (path && !isSameFile(path, getOpened())) {
      isGoing = true;
      try {
        if (!await tabs.openFile(path) || entity !== currentEntity) return;
      } catch (err) {
        showStatus(err?.message || String(err), "error");
        return;
      } finally {
        isGoing = false;
      }
    }
    if (narrow.matches) {
      settings.set({ library: false });
      details.close(); // it covers most of the code there
    }
    const { editor } = tabs.active;
    if (!isTouchScreen()) editor.textarea.focus();
    const lineEl = editor.goTo(line, column, options);
    if (details.isOpen) uncover(lineEl);
  }

  /** The list of warnings stays open for the next one, but not above the line that was looked for: codes are mostly at the left. */
  function uncover(lineEl) {
    const line = lineEl.getBoundingClientRect(), { place: { left, top }, size: { width, height } } = details;
    if (line.bottom < top || line.top > top + height || line.right < left || line.left > left + width) return;
    details.moveTo({ left: details.area.right, top });
    hasMovedDetails = true;
  }

  /** A chip reads the files that it includes, so changes in them have to be saved. */
  async function saveIncludes(list) {
    if (!await askToSaveIncludes(list.map(({ path, title }) => path || title), "Upload")) return false;
    for (const tab of list) {
      const path = tab.path || await askForPath(files, tab.origin);
      if (!path || !await saveTab(tab, path)) return false;
    }
    return true;
  }

  const getUnsavedIncludes = (user, path) => (
    tabs.list.filter((tab) => tab.path && tab.isDirty && !isSameFile(tab.path, path) && user.isUsedBy(path, tab.path))
  );

  /** What a chip remembers of its main file. */
  async function describeMain(path, code) {
    const saved = await files.read(path).catch(() => null);
    return { path, isEdited: saved === null || normalizeCode(saved) !== code };
  }

  /** Gives a chip its main file again as it is now, without the window. @returns {Promise<string|null>} what is wrong, "": nothing, null: the user does not want it */
  async function uploadMain(entity) {
    const chip = new ChipTarget(files), { path: known, isEdited } = entity.config.codeFile;
    await files.loadList();
    chip.reset(entity.config.codeFile, getRunningIncludes(entity));
    const path = files.find(known)?.path;
    if (!path) throw new Error(`There is no file "${known}"`);
    if (isEdited && !await askConfirm({
      title: "Replace the Code of the Chip?",
      text: `"${getDisplayName(entity)}" has a version of "${path}" that is not saved in a file. It gets the file instead.`,
      apply: "Upload", icon: "open", isDanger: true
    })) return null;
    const unsaved = getUnsavedIncludes(chip, path);
    if (unsaved.length && !await saveIncludes(unsaved)) return null;
    const code = normalizeCode(tabs.find(path)?.code ?? await files.read(path));
    return onApply(entity, code, await describeMain(path, code));
  }

  async function uploadCode() {
    if (!currentEntity || !tabs.active) return;
    stopCheck();
    const entityRef = currentEntity, tab = tabs.active, path = target.get(getOpened());
    const unsaved = path ? getUnsavedIncludes(target, path) : [];
    if (!tab.path && path !== getOpened()) unsaved.push(tab); // an included file as the chip has it
    if (unsaved.length && !await saveIncludes(unsaved)) return;
    if (currentEntity !== entityRef || tabs.active !== tab) return;
    btnUpload.disabled = true;
    statusEl.dataset.tone = "";
    statusEl.textContent = "Compiling..."; // open warnings stay until there are other ones

    try {
      const code = await readTarget(path);
      const main = path ? await describeMain(path, code) : null;
      if (path === getOpened()) tabs.keep(tab); // the chip has it now, also with an error
      const errMsg = await onApply?.(entityRef, code, main);
      if (currentEntity !== entityRef) return; // the window was closed in the meantime
      target.reset(main, getRunningIncludes(entityRef));
      updateTarget();
      updateOthers(entityRef);
      titleEl.textContent = getDisplayName(entityRef) || entityRef.className;
      if (errMsg) {
        showError(errMsg, path);
      } else {
        showDone(path ? `Uploaded, the chip runs ${getName(path)}` : "Uploaded", entityRef.chip.program, path);
      }
      await refreshIncludes(entityRef);
    } catch (err) {
      if (currentEntity === entityRef) showError(err?.message || String(err), path);
    } finally {
      btnUpload.disabled = false;
    }
  }

  btnUpload.addEventListener("click", uploadCode);

  /** Saves the code of a tab as this file in the browser. @returns {Promise<boolean>} is it done? */
  async function saveTab(tab, path) {
    const { code, isDirty } = tab;
    try {
      await tabs.save(tab, path);
    } catch (err) {
      showStatus(`"${path}" is not saved: ${err?.message || err}`, "error");
      return false;
    }
    if (!currentEntity) return true; // the window was closed in the meantime
    setMainFile(currentEntity, path, code);
    const isWaiting = isDirty && code !== getChipCode(currentEntity) && target.isUsedBy(target.main?.path, path);
    showStatus(`Saved "${path}"${isWaiting ? ". The chip gets it with the next upload" : ""}`, "ok");
    return true;
  }

  /** Saves the code that is shown: a file under its path, anything else where the user wants to have it. */
  async function saveCode({ isNew = false } = {}) {
    const tab = tabs.active;
    if (!currentEntity || !tab) return;
    const path = tab.path && !isNew ? tab.path
      : await askForPath(files, getOpened() || suggestPath(extractHeaderMeta(tab.code).name || getDisplayName(currentEntity)));
    if (path && currentEntity) await saveTab(tab, path);
  }

  btnSave.addEventListener("click", () => saveCode());
  btnSaveAs.addEventListener("click", () => saveCode({ isNew: true }));

  const showHelper = () => helper.open(tabs.active?.editor).catch((err) => showStatus(`The E2 Helper cannot be loaded: ${err?.message || err}`, "error"));
  dialog.querySelector("#e2ModalHelper").addEventListener("click", showHelper);

  // Nothing in the window may have the focus, for example after a click in the list
  document.addEventListener("keydown", (e) => {
    if (!dialog.open || e.defaultPrevented || !(e.ctrlKey || e.metaKey || isHelperKey(e))) return;
    if (document.querySelectorAll("dialog[open]").length > 1) return; // a question above it
    if (isHelperKey(e)) {
      e.preventDefault();
      if (!e.repeat) showHelper();
      return;
    }
    const isSave = getShortcutKey(e) === "s" && !e.altKey;
    if (e.key !== "Enter" && !isSave) return;
    e.preventDefault();
    if (e.repeat) return;
    if (isSave) saveCode({ isNew: e.shiftKey });
    else uploadCode();
  });

  btnImportTxt.addEventListener("click", () => {
    fileInputEl.value = "";
    fileInputEl.click();
  });

  fileInputEl.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file && currentEntity) fileImport.open(file);
  });

  btnDownload.addEventListener("click", () => downloadCode());

  btnExportTxt.addEventListener("click", () => {
    if (currentEntity) exportModal.open();
  });

  btnOpenEditor.addEventListener("click", () => {
    if (!currentEntity || !tabs.active) return;
    const { code, path, isDirty } = tabs.active;
    try {
      passCode({ code, path, isDirty, chipName: sanitizeChipName(extractHeaderMeta(code).name || getDisplayName(currentEntity)) });
    } catch {
      showStatus("The browser has no room to give the code to the editor. Save it and open it there", "error");
      return;
    }
    window.open("./editor.html", "_blank", "noopener");
  });

  function open(entity) {
    if (!entity) return;
    currentEntity = entity;
    titleEl.textContent = getDisplayName(entity) || entity.className;
    target.reset(entity.config?.codeFile ?? null, getRunningIncludes(entity));

    if (narrow.matches) settings.set({ library: false });
    showStatus("");
    btnDownload.dataset.isOther = "false"; // it is not known yet
    openDialog(dialog);
    showChip(entity, entity === lastEntity).catch((err) => showStatus(err?.message || String(err), "error"));
    lastEntity = entity;
  }

  return { open, uploadMain };
}
