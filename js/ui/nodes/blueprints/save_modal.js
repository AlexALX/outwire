// js/ui/nodes/blueprints/save_modal.js
// Window that saves a circuit or a part of it, in the browser or in a file: its name, author and version, what goes into it, and how
// big it gets. It stays open until that has worked.

import { blueprintFileName, withBlueprintExtension } from "../../../circuit/blueprint_file.js";
import { closeOnBackdrop, createDialog, drawHeader, formatSize, openDialog } from "../../common/dialog.js";
import { cleanFolderPath } from "../../common/folder_tree.js";
import { isTouchScreen } from "../../common/keyboard_shortcuts.js";
import { BLUEPRINT_KINDS } from "./saved_blueprints.js";

/** @typedef {import("./saved_blueprints.js").Kind|"file"} Place */
/**
 * @typedef {object} SaveChoice
 * @property {Place} place
 * @property {{ name: string, author: string, version: string }} info the name in the lists has its folders in it: "Power/Boost"
 * @property {boolean} saveE2Vars
 * @property {boolean} linkCodes chips only say which files they run
 * @property {boolean} withDupe the AdvDupe2 file that the circuit was made of goes along
 * @property {boolean} compress only for files
 * @property {string} fileName with its extension
 */

const PLACES = { ...BLUEPRINT_KINDS, file: "File" };

const TEMPLATE = `
  ${drawHeader({ icon: "save" })}
  <form class="window-form" id="saveBlueprintForm" novalidate>
    <div class="segments" role="group" aria-label="Where it is saved">
      ${Object.entries(PLACES).map(([place, title]) => `<button type="button" data-place="${place}">${title}</button>`).join("")}
      <button type="button" data-action="exportDupe" data-hint="A file for the game">AdvDupe2</button>
    </div>
    <p class="window-note" data-place-note></p>
    <fieldset>
      <label class="window-field">Name<input name="name" type="text" maxlength="120" autocomplete="off" spellcheck="false" /></label>
      <div class="save-blueprint-row">
        <label class="window-field">Author<input name="author" type="text" maxlength="80" autocomplete="off" spellcheck="false" placeholder="optional" /></label>
        <label class="window-field">Version<input name="version" type="text" maxlength="40" autocomplete="off" spellcheck="false" placeholder="1.0" /></label>
      </div>
    </fieldset>
    <fieldset>
      <legend>Options</legend>
      <label class="window-switch">
        <span>Only links to the code <small data-link-note></small></span>
        <input name="linkCodes" type="checkbox" />
      </label>
      <label class="window-switch">
        <span>Save E2 variables <small>Outputs and @persist values, otherwise chips start from defaults</small></span>
        <input name="saveE2Vars" type="checkbox" />
      </label>
      <label class="window-switch" data-only-dupe>
        <span>Keep the AdvDupe2 file <small></small></span>
        <input name="withDupe" type="checkbox" />
      </label>
      <label class="window-switch" data-only-file>
        <span>Compress (zip) <small>A much smaller .zip file with the .json file in it</small></span>
        <input name="compress" type="checkbox" />
      </label>
    </fieldset>
    <label class="window-field" data-only-file>File name<input name="fileName" type="text" autocomplete="off" spellcheck="false" /></label>
  </form>
  <footer class="window-footer">
    <span class="window-message" role="status"></span>
    <button type="button" data-close="">Cancel</button>
    <button type="submit" class="primary" form="saveBlueprintForm">Save</button>
  </footer>
`;

const FOLDER_NOTE = "A \u201c/\u201d in the name makes a folder: \u201cPower/Boost\u201d.";
const PLACE_NOTES = {
  circuits: `Stays in this browser. Clearing its data deletes it, so download what is important. ${FOLDER_NOTE}`,
  parts: `Stays in this browser. It is in the library then, under \u201cMy parts\u201d, and can be added like a component. ${FOLDER_NOTE}`,
  file: "For a backup, or for somebody else."
};

const getLinkNote = (place) => (place === "file"
  ? "Chips get the newest code of the site and start from defaults. Those with files or changes of your own keep their code"
  : "Chips get the newest code of their files and start from defaults. Those without a file, or with changes, keep their code");

const drawSize = (bytes) => formatSize(bytes).replace(" ", "\u00a0"); // no new line before the unit

export function createSaveModal() {
  let modal = null;
  /** What open() has got, place: the chosen one */
  let state = null;
  // While the file name was not edited by hand it follows name, version and compress
  let fileNameEdited = false;
  let sizes = new Map(); // options that change the size -> promise with it, or null. It is new each time the window opens

  /** @returns {SaveChoice} */
  const read = () => ({
    place: state.place,
    info: {
      name: state.place === "file" ? modal.name.value.trim() : cleanFolderPath(modal.name.value),
      author: modal.author.value.trim(),
      version: modal.version.value.trim()
    },
    saveE2Vars: modal.saveE2Vars.checked,
    linkCodes: modal.linkCodes.checked,
    withDupe: modal.withDupe.checked,
    compress: modal.compress.checked,
    fileName: withBlueprintExtension(modal.fileName.value, { compress: modal.compress.checked })
  });

  const showMessage = (text, { isError = false } = {}) => {
    modal.message.textContent = text;
    modal.message.classList.toggle("is-info", !isError);
  };

  /** The circuit goes on while the window is open, so it can get a bit bigger or smaller than that. */
  async function showSize() {
    const known = sizes, choice = read();
    const getKey = ({ place, saveE2Vars, linkCodes, withDupe }) => `${withDupe} ${saveE2Vars} ${linkCodes && place === "file"} ${linkCodes}`;
    const key = getKey(choice);
    if (!known.has(key)) known.set(key, state.measure(choice).catch(() => null));
    const size = await known.get(key);
    if (known !== sizes || state.isSaving || getKey(read()) !== key) return;
    if (!size) {
      showMessage("");
      return;
    }
    const { json, zip, chips, links } = size, { place, compress, linkCodes } = read();
    const isPacked = place !== "file" || compress;
    const parts = [`Size: ${drawSize(isPacked ? zip : json)}${place === "file" && compress ? `, unpacked ${drawSize(json)}` : ""}`];
    if (linkCodes && chips) parts.push(`${links} of ${chips} ${chips === 1 ? "chip" : "chips"} as links`);
    showMessage(parts.join(" · "));
  }

  function updateFileName() {
    const compress = modal.compress.checked;
    modal.fileName.value = fileNameEdited
      ? withBlueprintExtension(modal.fileName.value, { compress })
      : blueprintFileName({ name: modal.name.value, version: modal.version.value }, { compress, fallback: state.fileName });
  }

  function showPlace(place) {
    state.place = place;
    for (const button of modal.places) button.setAttribute("aria-pressed", String(button.dataset.place === place));
    for (const el of modal.onlyFile) el.hidden = place !== "file";
    modal.placeNote.textContent = [PLACE_NOTES[place], state.note].filter(Boolean).join(" ");
    modal.linkNote.textContent = getLinkNote(place);
    showSize();
  }

  async function submit() {
    if (state.isSaving) return;
    const target = state, choice = read();
    if (choice.place !== "file" && !choice.info.name) {
      showMessage("It needs a name.", { isError: true });
      modal.name.focus();
      return;
    }
    target.isSaving = true;
    modal.apply.disabled = true;
    let isDone = false, error = "";
    try {
      isDone = await target.save(choice);
    } catch (err) {
      error = err?.message || String(err);
    }
    target.isSaving = false;
    if (state !== target) return;
    modal.apply.disabled = false;
    if (isDone) modal.dialog.close("saved");
    else if (error) showMessage(error, { isError: true });
    else showSize();
  }

  const build = () => {
    const dialog = createDialog("window save-blueprint-modal", "Save", TEMPLATE);
    closeOnBackdrop(dialog);
    const find = (selector) => dialog.querySelector(selector);
    const form = find("form");
    const fields = Object.fromEntries(["name", "author", "version", "saveE2Vars", "linkCodes", "withDupe", "compress", "fileName"]
      .map((name) => [name, form.elements.namedItem(name)]));
    modal = {
      dialog,
      ...fields,
      title: find(".window-title strong"),
      places: dialog.querySelectorAll("[data-place]"),
      onlyFile: dialog.querySelectorAll("[data-only-file]"),
      onlyDupe: find("[data-only-dupe]"),
      exportDupe: find("[data-action=exportDupe]"),
      placeNote: find("[data-place-note]"),
      linkNote: find("[data-link-note]"),
      message: find(".window-message"),
      apply: find(".primary")
    };
    for (const button of modal.places) button.onclick = () => showPlace(button.dataset.place);
    modal.exportDupe.onclick = () => dialog.close("dupe");
    modal.name.addEventListener("input", updateFileName);
    modal.version.addEventListener("input", updateFileName);
    modal.compress.addEventListener("change", updateFileName);
    for (const option of [modal.compress, modal.saveE2Vars, modal.linkCodes, modal.withDupe]) option.addEventListener("change", showSize);
    modal.fileName.addEventListener("input", () => {
      fileNameEdited = modal.fileName.value.trim() !== "";
    });
    modal.fileName.addEventListener("change", () => {
      if (fileNameEdited) updateFileName();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submit();
    });
  };

  /**
   * fileName is the name of the file that was opened or saved last: it is offered as it is, because the name of a blueprint and that
   * of its file are separate things. It only follows name and version if it is exactly the name that those give.
   * @param {object} options
   * @param {string} options.title of the window
   * @param {string} [options.note] what else the user should know
   * @param {Place} options.place the chosen one at first
   * @param {{ name?: string, author?: string, version?: string }} options.info
   * @param {string} [options.fileName]
   * @param {boolean} options.saveE2Vars
   * @param {boolean} options.linkCodes
   * @param {boolean} options.compress
   * @param {import("../../../circuit/dupe/dupe_file.js").DupeFile|null} [options.dupeFile] that can go along
   * @param {() => void} [options.exportDupe] opens the window that saves a file for the game instead
   * @param {(choice: SaveChoice) => Promise<{ json: number, zip: number, chips: number, links: number }>} options.measure how big the
   *   file gets in bytes, without and with compression, and how many of its chips are links
   * @param {(choice: SaveChoice) => Promise<boolean>} options.save false: the user does not want it. The window shows why it fails
   * @returns {Promise<boolean>} is it saved?
   */
  async function open({ title, note = "", place, info, fileName = "", saveE2Vars, linkCodes, compress, dupeFile = null, exportDupe = null, measure, save }) {
    if (!modal) build();
    state = { place, note, fileName: fileName.trim(), measure, save, isSaving: false };
    sizes = new Map();
    modal.title.textContent = title;
    modal.dialog.setAttribute("aria-label", title);
    modal.name.value = info.name ?? "";
    modal.author.value = info.author ?? "";
    modal.version.value = info.version ?? "";
    Object.assign(modal.saveE2Vars, { checked: saveE2Vars });
    Object.assign(modal.linkCodes, { checked: linkCodes });
    Object.assign(modal.compress, { checked: compress });
    Object.assign(modal.withDupe, { checked: Boolean(dupeFile) });
    modal.onlyDupe.hidden = !dupeFile;
    modal.onlyDupe.querySelector("small").textContent = dupeFile ? `"${dupeFile.name}": without it you cannot export the changes for the game` : "";
    modal.exportDupe.hidden = !exportDupe;
    modal.apply.disabled = false;
    fileNameEdited = false;
    updateFileName();
    if (state.fileName) {
      const known = withBlueprintExtension(state.fileName, { compress });
      fileNameEdited = known !== modal.fileName.value;
      modal.fileName.value = known;
    }
    showMessage("");
    const closed = openDialog(modal.dialog);
    showPlace(place);
    if (!isTouchScreen()) modal.name.select();
    const result = await closed;
    if (result === "dupe") exportDupe();
    return result === "saved";
  }

  return { open };
}
