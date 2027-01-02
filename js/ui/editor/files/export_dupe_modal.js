// js/ui/editor/files/export_dupe_modal.js
// The window "Export AdvDupe2" of both editors: the file that was imported last, with the codes that the user has changed since then.

import { askConfirm } from "../../common/ask_modal.js";
import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { escapeHtml } from "../../common/escape_html.js";
import { drawIcon } from "../../common/icons.js";
import { pickSaveTarget, saveBlob } from "../../common/save_file.js";
import { createCompareDialog } from "../compare/compare_dialog.js";
import { CompareView } from "../compare/compare_view.js";
import { decodeDupe, encodeDupe } from "../../../libs/advdupe2.js";
import { getFileName } from "./code_files.js";
import { listChanges, readCurrent, updateDupe } from "./dupe_codes.js";

/** @typedef {import("./dupe_codes.js").ChangedCode} ChangedCode */

const TITLE = "Export AdvDupe2";
const TYPES = [{ description: "AdvDupe2 file", accept: { "application/octet-stream": [".txt"] } }];
const STATES = { same: "Same", missing: "Not here", unknown: "Cannot be compared" };
const HINTS = {
  same: "The code here is the same as in the file",
  missing: "It is in no tab and in no file here, so the code in the AdvDupe2 file stays",
  unknown: "The file here cannot be read now, so the code in the AdvDupe2 file stays"
};

const TEMPLATE = `
  ${drawHeader({ icon: "save", title: TITLE })}
  <div class="pick-bar">
    <span class="window-note"></span>
    <button type="button" class="ghost" data-action="all"></button>
  </div>
  <div class="pick-list"></div>
  <label class="window-switch export-dupe-vars">
    <span>Keep variables of changed chips
      <small>Without it they start as after an upload. Old values can break a new code, but settings can be in them too</small></span>
    <input name="keepVars" type="checkbox" />
  </label>
  <footer class="window-footer">
    <button type="button" data-close="">Cancel</button>
    <button type="button" class="primary" data-close="export">${drawIcon("save")}Export</button>
  </footer>`;

/** @param {ChangedCode} file */
function drawFile({ path, label, chips, isMain, state, isChanged, source }, index) {
  const folder = path.split("/").slice(0, -1).join("/"), from = chips.join(", ");
  const name = `${drawIcon(isMain ? "chip" : "file")}<span>${escapeHtml(path ? getFileName(path) : label)}</span>`
    + `<small>${escapeHtml(source && source !== path ? `now ${source}` : path ? `${folder && `${folder} · `}${from}` : "from no file")}</small>`;
  const hint = escapeHtml(`${path || "This code is from no file"}, in the ${chips.length === 1 ? "chip" : "chips"} ${from}`);
  return `
    <div class="pick-file${isMain ? " is-main" : ""}">
      ${state === "different" ? `
        <label data-hint="${hint}"><input type="checkbox" value="${index}" ${isChanged ? "checked" : ""} />${name}</label>
        <button type="button" data-compare="${index}" data-hint="Show the differences">${drawIcon("compare")}Different</button>`
      : `<label class="is-off" data-hint="${hint}">${name}</label><em data-hint="${HINTS[state]}">${STATES[state]}</em>`}
    </div>`;
}

const describeCount = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * @param {object} options
 * @param {import("./kept_dupe.js").KeptDupe} options.kept
 * @param {import("./code_files.js").CodeFiles} options.files
 * @param {import("../tabs/editor_tabs.js").EditorTabs} options.tabs
 * @param {object} options.names see highlightE2()
 * @param {any} options.checker finds mistakes in the codes, see ChangedChip in ../languages/e2_dupes.js
 * @param {(text: string) => void} options.showNote
 * @param {(text: string) => void} options.showError
 */
export function createExportDupeModal({ kept, files, tabs, names, checker, showNote, showError }) {
  const { language } = files;
  let dialog = null, compare = null, listEl = null, allBtn = null;
  /** @type {ChangedCode[]} */
  let codes = [];

  const getBoxes = () => [...listEl.querySelectorAll("input")];
  const update = () => {
    const boxes = getBoxes(), count = boxes.filter(({ checked }) => checked).length;
    allBtn.hidden = boxes.length === 0;
    allBtn.textContent = count === boxes.length ? "Select None" : "Select All";
    dialog.querySelector("[data-close=export]").disabled = count === 0;
  };

  function build() {
    dialog = createDialog("window pick-modal", TITLE, TEMPLATE);
    dialog.dataset.language = language.folder;
    closeOnBackdrop(dialog);
    dialog.querySelector(".export-dupe-vars").hidden = !language.dupes.hasVars;
    compare = createCompareDialog("Compare with the AdvDupe2 File", { theme: language.theme });
    listEl = dialog.querySelector(".pick-list");
    allBtn = dialog.querySelector("[data-action=all]");
    listEl.addEventListener("change", update);
    allBtn.addEventListener("click", () => {
      const isAll = getBoxes().every(({ checked }) => checked);
      for (const box of getBoxes()) box.checked = !isAll;
      update();
    });
    listEl.addEventListener("click", (e) => {
      const file = codes[e.target.closest("[data-compare]")?.dataset.compare];
      if (!file) return;
      compare.show(new CompareView(file.code, file.now, names, null, language.highlight), file.label, "Red lines are in the AdvDupe2 file, green ones are here.");
      openDialog(compare.dialog);
      compare.viewEl.focus();
      compare.viewEl.scrollTo(0, 0);
    });
  }

  function draw(name) {
    const different = codes.filter(({ state }) => state === "different"), others = codes.filter(({ state }) => state !== "different");
    const drawAll = (group) => group.map((file) => drawFile(file, codes.indexOf(file))).join("");
    dialog.querySelector(".window-title small").textContent = name;
    dialog.querySelector(".window-note").textContent = different.length
      ? "Codes that get into the AdvDupe2 file as they are here now, saved or not. Everything else in it stays."
      : "Nothing is different: there are no new codes for the chips in this AdvDupe2 file.";
    listEl.innerHTML = drawAll(different)
      + (others.length ? `<details ${different.length ? "" : "open"}><summary>${drawIcon("down")}These stay <small>${others.length}</small></summary>${drawAll(others)}</details>` : "");
    listEl.scrollTop = 0;
    dialog.querySelector("[name=keepVars]").checked = false;
    update();
  }

  async function save(name, dupe, { chosen, keepVars }) {
    const readFile = (path) => readCurrent(path, { files, tabs });
    const { updated, errors, lostWires } = await updateDupe(dupe, language, { chosen, keepVars, readFile, checker, listFiles: () => files.list().map(({ path }) => path) });
    if (errors.length && !await askConfirm({
      title: "Export with Errors?", text: `Not all chips can be compiled here. ${errors.join(". ")}`, apply: "Export", icon: "save", isDanger: true
    })) return;
    const blob = new Blob([encodeDupe(dupe)], { type: "application/octet-stream" });
    const target = await pickSaveTarget({ fileName: name, id: "e2-dupe", types: TYPES });
    if (target === null) return;
    const savedName = await saveBlob(blob, name, target);
    showNote(`Exported "${savedName}", ${updated} of ${describeCount(language.dupes.listChips(dupe).length, "chip")} with new codes`
      + (lostWires.length ? `. Wires of inputs that are not there any more get lost: ${lostWires.join(", ")}` : ""));
  }

  return {
    /** Asks which codes to export and does it. */
    async open() {
      const { current } = kept;
      if (!current) return;
      try {
        const dupe = decodeDupe(current.bytes);
        await files.loadList().catch(() => {}); // without the site there are only the files of the user
        codes = await listChanges(dupe, current, { files, tabs });
        if (!dialog) build();
        draw(current.name);
        if (await openDialog(dialog) !== "export") return;
        const chosen = getBoxes().filter(({ checked }) => checked).map(({ value }) => codes[value]);
        await save(current.name, dupe, { chosen, keepVars: dialog.querySelector("[name=keepVars]").checked });
      } catch (err) {
        showError(`Nothing is exported: ${err?.message || err}`);
      }
    }
  };
}
