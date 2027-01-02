// js/ui/editor/files/export_files_modal.js
// The window "Export" of both editors: only the shown file, or several of them as a zip file. For the AdvDupe2 file that was imported last it
// only opens another window, export_dupe_modal.js.

import { closeOnBackdrop, createDialog, drawHeader, formatSize, openDialog } from "../../common/dialog.js";
import { isTouchScreen } from "../../common/keyboard_shortcuts.js";
import { pickSaveTarget, saveBlob } from "../../common/save_file.js";
import { getTextSize } from "../../../libs/text_hash.js";
import { sanitizeChipName } from "./code_files.js";
import { collectFiles, getExtension, listFilledTabs, listSaved, makeExport, suggestExportName } from "./export_files.js";

const TITLES = {
  dupe: "AdvDupe2 file", // only there after an import of one
  file: "This file",
  includes: "This file with its includes",
  tabs: "Opened tabs",
  saved: "Saved files",
  all: "All files"
};

const TYPES = {
  ".txt": { description: "Code", accept: { "text/plain": [".txt"] } },
  ".zip": { description: "Zip file", accept: { "application/zip": [".zip"] } }
};

const drawChoice = ([kind, title]) => `
  <label class="window-choice" data-kind="${kind}">
    <input type="radio" name="kind" value="${kind}" />
    <span>${title}<small></small></span>
    <output></output>
  </label>`;

const createTemplate = ({ folder }) => `
  ${drawHeader({ icon: "save", title: "Export" })}
  <form class="window-form" id="exportFilesForm" novalidate>
    <fieldset>
      <legend>What to export</legend>
      ${Object.entries(TITLES).map(drawChoice).join("")}
    </fieldset>
    <label class="window-field">File name
      <span class="export-files-name"><input name="fileName" type="text" autocomplete="off" spellcheck="false" /><span></span></span>
    </label>
    <p class="window-note">The zip file keeps the folders: it can be unpacked into data/${folder} of the game.</p>
  </form>
  <footer class="window-footer">
    <button type="button" data-close="">Cancel</button>
    <button type="submit" class="primary" form="exportFilesForm">Export</button>
  </footer>
`;

const describeCount = (count) => `${count} ${count === 1 ? "file" : "files"}`;

/**
 * @param {object} options
 * @param {import("./code_files.js").CodeFiles} options.files
 * @param {import("../tabs/editor_tabs.js").EditorTabs} options.tabs
 * @param {(text: string) => void} options.showNote what is going on, and what is done
 * @param {(text: string) => void} options.showError
 * @param {import("./kept_dupe.js").KeptDupe} options.keptDupe
 * @param {() => void} options.exportDupe
 */
export function createExportFilesModal({ files, tabs, showNote, showError, keptDupe, exportDupe }) {
  let dialog = null, form = null;
  let isNameEdited = false; // until then it follows the choice
  let opened = 0; // counts how often: sizes can come after the window was closed

  const getKind = () => form.elements.namedItem("kind").value;
  const getNameEl = () => form.elements.namedItem("fileName");

  function updateName() {
    const kind = getKind(), isDupe = kind === "dupe";
    dialog.querySelector(".window-field").hidden = isDupe;
    dialog.querySelector("[type=submit]").textContent = isDupe ? "Choose Codes" : "Export";
    if (isDupe) {
      dialog.querySelector(".window-note").hidden = true;
      return;
    }
    if (!isNameEdited) getNameEl().value = suggestExportName(kind, tabs.active, files.language);
    dialog.querySelector(".export-files-name > span").textContent = getExtension(kind);
    dialog.querySelector(".window-note").hidden = kind === "file";
  }

  function build() {
    dialog = createDialog("window export-files-modal", "Export", createTemplate(files.language));
    closeOnBackdrop(dialog);
    form = dialog.querySelector("form");
    form.addEventListener("change", updateName);
    getNameEl().addEventListener("input", () => { isNameEdited = getNameEl().value.trim() !== ""; });
    getNameEl().addEventListener("change", () => { getNameEl().value = getNameEl().value.replace(/\.(txt|zip)$/i, ""); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      dialog.close("export");
    });
  }

  function showChoice(kind, { note, size = "", isOff = false }) {
    const el = dialog.querySelector(`[data-kind="${kind}"]`);
    el.querySelector("small").textContent = note;
    el.querySelector("output").textContent = size;
    el.querySelector("input").disabled = isOff;
  }

  /** The sizes of what has to be read first come a little later. */
  async function showSize(kind, token) {
    let found;
    try {
      found = await collectFiles(kind, { files, tabs });
    } catch {
      return; // the export itself says why
    }
    if (token !== opened) return;
    const { list, missing } = found, size = formatSize(list.reduce((sum, { code }) => sum + getTextSize(code), 0));
    const el = dialog.querySelector(`[data-kind="${kind}"]`);
    el.querySelector("output").textContent = kind === "file" ? size : `${describeCount(list.length)}, ${size}`;
    if (missing.length) el.querySelector("small").textContent = `Without what is not here: ${missing.join(", ")}`;
  }

  function showChoices(token) {
    const { active } = tabs, filled = listFilledTabs(tabs), unsaved = filled.filter(({ isDirty }) => isDirty).length;
    const saved = listSaved(files), all = files.list(), hasIncludes = files.language.getIncludes(active.code).length > 0;
    showChoice("file", { note: "Only the code of the current tab" });
    showChoice("includes", { note: hasIncludes ? "Everything that the chip needs to run" : "It includes no other files", isOff: !hasIncludes });
    showChoice("tabs", {
      note: `As they are in the editor${unsaved ? `, ${unsaved} of them not saved` : ""}`, size: describeCount(filled.length), isOff: !filled.length
    });
    showChoice("saved", {
      note: saved.length ? 'Everything in the list "Saved"' : "Nothing is saved yet", size: saved.length ? describeCount(saved.length) : "", isOff: !saved.length
    });
    const size = all.reduce((sum, file) => sum + file.size, 0); // not a number if the list of the site does not have it
    showChoice("all", {
      note: files.isListed ? "Your saved files and those of the site" : "The list of the site is not here yet",
      size: files.isListed ? `${describeCount(all.length)}${size ? `, ${formatSize(size)}` : ""}` : "",
      isOff: !files.isListed
    });
    dialog.querySelector('[data-kind="dupe"]').hidden = !keptDupe.current;
    if (keptDupe.current) showChoice("dupe", { note: `${keptDupe.current.name} with the codes that you have changed` });
    for (const kind of ["file", hasIncludes && "includes", filled.length && "tabs", saved.length && "saved"]) {
      if (kind) showSize(kind, token);
    }
  }

  async function save(kind, name) {
    const extension = getExtension(kind), fileName = `${name}${extension}`;
    // Asked first, while the click on "Export" still counts as one of the user
    const target = await pickSaveTarget({ fileName, id: "e2-code", types: [TYPES[extension]] });
    if (target === null) return;
    if (kind === "all") showNote("Exporting..."); // the site has to send all its files first
    const { list, missing } = await collectFiles(kind, { files, tabs });
    const savedName = await saveBlob(await makeExport(kind, list), fileName, target);
    const what = kind === "file" ? "" : ` with ${describeCount(list.length)}`;
    showNote(`Exported "${savedName}"${what}${missing.length ? `, without ${missing.join(", ")}` : ""}`);
  }

  /** Asks what to export and does it. */
  async function open() {
    if (!tabs.active) return;
    if (!dialog) build();
    const token = ++opened;
    dialog.querySelector(".window-title small").textContent = tabs.active.path || tabs.active.title;
    form.elements.namedItem("kind").value = "file";
    isNameEdited = false;
    showChoices(token);
    updateName();
    const closed = openDialog(dialog);
    if (!isTouchScreen()) form.querySelector("input:checked").focus(); // arrows choose another one
    if (await closed !== "export") return;
    if (getKind() === "dupe") return exportDupe();
    const kind = getKind(), name = getNameEl().value.replace(/\.(txt|zip)$/i, "").trim();
    try {
      await save(kind, sanitizeChipName(name || suggestExportName(kind, tabs.active, files.language)));
    } catch (err) {
      showError(`Nothing is exported: ${err?.message || err}`);
    }
  }

  return { open };
}
