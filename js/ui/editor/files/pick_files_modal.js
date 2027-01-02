// js/ui/editor/files/pick_files_modal.js
// Which files of a chip, a zip file or an AdvDupe2 file the user wants to have, as "Select files to download" of the game. It also says which ones are not
// the same as the files here, and shows the differences.

import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { drawIcon } from "../../common/icons.js";
import { getFileName, isSameFile } from "./code_files.js";
import { isOther } from "./foreign_files.js";
import { createCompareDialog } from "../compare/compare_dialog.js";
import { CompareView } from "../compare/compare_view.js";
import { escapeHtml } from "../../common/escape_html.js";

/** @typedef {import("./foreign_files.js").ForeignFile} ForeignFile */

const SOURCE_TITLES = { chip: "Chip", "zip file": "Zip File", "AdvDupe2 file": "AdvDupe2 File" };
const STATES = { same: "Same", different: "Different", missing: "Not here", unknown: "Cannot be compared", web: "From the Internet" };
const HINTS = {
  same: "It has the same code as the file here",
  different: "It has another code than the file here",
  missing: "There is no file with this path here",
  unknown: "The file here cannot be read now",
  web: "The chip includes it by its address, it needs no file here"
};

const BUTTONS = {
  save: { hint: "Save them under their paths in this browser, instead of the files here", html: `${drawIcon("disk")}Save as Files` },
  open: { hint: "Only look at them: they are from no file until you save them", html: "Open in Tabs" }
};

const drawButton = (action, isMain, note = "") => `
    <button type="button" class="${isMain ? "primary" : ""}" data-close="${action}" data-hint="${BUTTONS[action].hint}${note && `. ${note}`}">${BUTTONS[action].html}</button>`;

const createTemplate = ({ title, icon, mainAction, saveNote }) => `
  ${drawHeader({ icon, title })}
  <div class="pick-bar">
    <span class="window-note"></span>
    <button type="button" class="ghost" data-action="all"></button>
  </div>
  <div class="pick-list"></div>
  <footer class="window-footer">
    <button type="button" data-close="">Cancel</button>
    ${[mainAction === "save" ? "open" : "save", mainAction].map((action) => drawButton(action, action === mainAction, action === "save" ? saveNote : "")).join("")}
  </footer>`;

/** The codes that have the same path: chips of one AdvDupe2 file can have different versions of a file. */
const getVersions = (files, { path }) => files.filter((file) => path !== "" && isSameFile(file.path, path));

/** The chips are what an AdvDupe2 file is imported for, so they can be seen even if they are the same as here. */
const isDupedChip = ({ isMain, chips }) => Boolean(isMain && chips);

/** Chips of an AdvDupe2 file and all that is not the same as here are chosen at first, but only one version of a file: the one that is here already. */
function isChosenAtFirst(files, file) {
  if (!file.path || !isOther(file)) return !file.path || isDupedChip(file);
  const versions = getVersions(files, file);
  return versions[0] === file && versions.every(({ state }) => state !== "same");
}

function drawFile(files, file) {
  const { path, isMain, state, chips = [], label } = file, index = files.indexOf(file), isVersion = getVersions(files, file).length > 1;
  const name = path ? getFileName(path) : label ?? "Main code", from = chips.join(", ");
  const folder = path ? path.split("/").slice(0, -1).join("/") : "from no file";
  return `
    <div class="pick-file${isMain ? " is-main" : ""}">
      <label data-hint="${escapeHtml(`${path || "This code is from no file"}${from && `, from the ${chips.length === 1 ? "chip" : "chips"} ${from}`}`)}">
        <input type="checkbox" value="${index}" ${isChosenAtFirst(files, file) ? "checked" : ""} />
        ${drawIcon(isMain ? "chip" : "file")}<span>${escapeHtml(name)}</span><small>${escapeHtml(isVersion ? `${folder && `${folder} · `}${from}` : folder)}</small>
      </label>
      ${state === "different" ? `<button type="button" data-compare="${index}" data-hint="Show the differences">${drawIcon("compare")}${STATES[state]}</button>`
        : `<em data-hint="${path ? HINTS[state] : "It gets a path when you save it"}">${STATES[state]}</em>`}
    </div>`;
}

/**
 * @param {object} options
 * @param {object} options.names see highlightE2()
 * @param {import("../languages/e2_language.js").CodeLanguage} options.language
 * @param {string} options.title @param {string} options.icon
 * @param {"chip"|"zip file"|"AdvDupe2 file"} options.source where the files are from
 * @param {"open"|"save"} options.mainAction the button at the end
 * @param {string} [options.saveNote] what "Save as Files" does too, for its hint
 */
export function createPickFilesModal({ names, language, title, icon, source, mainAction, saveNote }) {
  const dialog = createDialog("window pick-modal", title, createTemplate({ title, icon, mainAction, saveNote }));
  dialog.dataset.language = language.folder;
  closeOnBackdrop(dialog);
  const listEl = dialog.querySelector(".pick-list"), allBtn = dialog.querySelector("[data-action=all]");
  const compare = createCompareDialog(`Compare with the ${SOURCE_TITLES[source]}`, { theme: language.theme });
  let files = [];

  const getBoxes = () => [...listEl.querySelectorAll("input")];
  /** Is there something chosen of every file? More than one version of it cannot be. */
  const isAllChosen = () => {
    const chosen = getBoxes().filter((box) => box.checked).map((box) => files[box.value]);
    return files.every((file) => chosen.includes(file) || getVersions(files, file).some((version) => chosen.includes(version)));
  };
  const update = () => {
    const count = getBoxes().filter((box) => box.checked).length;
    allBtn.textContent = isAllChosen() ? "Select None" : "Select All";
    for (const btn of dialog.querySelectorAll("[data-close=save], [data-close=open]")) btn.disabled = count === 0;
  };

  listEl.addEventListener("change", ({ target }) => {
    const versions = target.checked ? getVersions(files, files[target.value]) : [];
    for (const box of getBoxes()) if (box !== target && versions.includes(files[box.value])) box.checked = false;
    update();
  });
  allBtn.addEventListener("click", () => {
    const isAll = isAllChosen(), chosen = new Set(getBoxes().filter((box) => box.checked).map((box) => files[box.value]));
    for (const box of getBoxes()) {
      const file = files[box.value], versions = getVersions(files, file);
      box.checked = !isAll && (versions.length < 2 || file === (versions.find((version) => chosen.has(version)) ?? versions[0]));
    }
    for (const group of listEl.querySelectorAll("details")) group.open = !isAll;
    update();
  });
  listEl.addEventListener("click", (e) => {
    const file = files[e.target.closest("[data-compare]")?.dataset.compare];
    if (!file) return;
    compare.show(new CompareView(file.local, file.code, names, null, language.highlight), file.path, `Red lines are in the file here, green ones are in the ${source}.`);
    openDialog(compare.dialog);
    compare.viewEl.focus();
    compare.viewEl.scrollTo(0, 0);
  });

  return {
    /**
     * @param {string} name of the chip, the zip file or the AdvDupe2 file
     * @param {ForeignFile[]} list
     * @returns {Promise<{ action: "open"|"save", chosen: ForeignFile[] }|null>} null: nothing
     */
    async open(name, list) {
      files = list;
      const others = files.filter(isOther);
      const shown = files.filter((file) => file.state !== "same" || isDupedChip(file)), same = files.filter((file) => !shown.includes(file));
      const draw = (group) => group.map((file) => drawFile(files, file)).join("");
      const hasVersions = files.some((file) => getVersions(files, file).length > 1);
      dialog.querySelector(".window-title small").textContent = name;
      dialog.querySelector(".window-note").textContent = `${others.length} of ${files.length} files of the ${source} are not the same as here.`
        + (hasVersions ? " Chips have different versions of some, only one of each can be chosen." : "");
      listEl.innerHTML = draw(shown)
        + (same.length ? `<details><summary>${drawIcon("down")}The same as here <small>${same.length}</small></summary>${draw(same)}</details>` : "");
      listEl.scrollTop = 0;
      update();
      const action = await openDialog(dialog);
      return action ? { action, chosen: getBoxes().filter((box) => box.checked).map((box) => files[box.value]) } : null;
    }
  };
}
