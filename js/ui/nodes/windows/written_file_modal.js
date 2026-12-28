// js/ui/nodes/windows/written_file_modal.js
// Window "Save File": offers to save a file that a chip has written, see written_files.js.

import { toFileNamePart } from "../../../circuit/blueprint_file.js";
import { createDialog, drawHeader, formatSize, openDialog } from "../../common/dialog.js";
import { addFileType, findDanger, isOsDownload, suggestFileName } from "./written_files.js";

const TEMPLATE = `
  ${drawHeader({ icon: "save", title: "Save File" })}
  <form class="window-form" novalidate>
    <p class="window-text"></p>
    <label class="window-field">File name<input name="fileName" type="text" autocomplete="off" spellcheck="false" /></label>
    <label class="window-switch">
      <span>Do not ask about files of this chip again <small>Until the page is reloaded</small></span>
      <input name="mute" type="checkbox" />
    </label>
    <p class="window-note">Your browser puts the file into its downloads folder, or asks for a folder if "Always ask you where to save files" is on in its settings.</p>
  </form>
  <footer class="window-footer">
    <span class="window-message" role="status"></span>
    <button type="button" data-close="">Do Not Save</button>
    <button type="button" class="primary" data-close="apply">Save</button>
  </footer>
`;

const readBytes = async (file) => await file.read() ?? new Uint8Array();

/**
 * @param {object} page
 * @param {(chipId: string) => string} page.getChipName
 * @param {(file: { fileName: string, getBytes: () => Promise<Uint8Array> }) => Promise<boolean>} page.saveFile
 *   false: the user has closed the dialog of the browser
 * @param {boolean} page.asksForPlace whether the browser itself always asks for the folder
 */
export function createWrittenFileModal({ getChipName, saveFile, asksForPlace }) {
  let ui = null;
  let current = null; // the file in the window
  const queue = []; // files to offer after it
  const mutedChips = new Set();

  const build = () => {
    const dialog = createDialog("window window--narrow", "Save File", TEMPLATE);
    const form = dialog.querySelector("form");
    ui = {
      dialog,
      fields: form.elements,
      source: dialog.querySelector(".window-text"),
      message: dialog.querySelector(".window-message"),
      apply: dialog.querySelector("[data-close=apply]")
    };
    dialog.querySelector(".window-note").hidden = asksForPlace;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      dialog.close("apply");
    });
  };

  const updateSource = async () => {
    const file = current, bytes = await readBytes(file);
    if (file !== current) return;
    ui.source.textContent = `${getChipName(file.chipId)} has written ${file.name}, ${formatSize(bytes.length)}.`;
    const danger = findDanger([suggestFileName(file.name)], bytes);
    ui.apply.disabled = danger !== "";
    ui.message.textContent = danger;
  };

  const ask = async () => {
    if (!ui) build();
    const { fileName, mute } = ui.fields;
    const { name, chipId } = current;
    fileName.value = suggestFileName(name);
    mute.checked = false;
    ui.message.textContent = "";
    await updateSource();

    for (;;) {
      const closed = openDialog(ui.dialog);
      // The name without the extension is ready to be replaced
      const dot = fileName.value.lastIndexOf(".");
      fileName.focus();
      fileName.setSelectionRange(0, dot > 0 ? dot : fileName.value.length);
      if ((await closed) !== "apply") break;

      const own = suggestFileName(name);
      fileName.value = addFileType(toFileNamePart(fileName.value)) || own;
      ui.message.textContent = findDanger([own, fileName.value], await readBytes(current));
      if (ui.message.textContent) continue;
      try {
        const file = current;
        if (await saveFile({ fileName: fileName.value, getBytes: () => readBytes(file) })) break;
      } catch (err) {
        ui.message.textContent = `The file is not saved: ${err.message}`;
      }
    }
    if (mute.checked) mutedChips.add(chipId);
  };

  return {
    /** Shows the window, or puts the file into the queue while another one is shown. */
    async offer(file) {
      if (current?.path === file.path) {
        // The chip goes on writing the file in the window
        current = file;
        updateSource();
        return;
      }
      const index = queue.findIndex(({ path }) => path === file.path);
      if (index === -1) queue.push(file);
      else queue[index] = file;
      if (current) return;

      while (queue.length > 0) {
        current = queue.shift();
        if (!mutedChips.has(current.chipId)) await ask();
        // Saved or not, nobody needs the copy in the browser, which has little place for them
        if (isOsDownload(current.name)) current.remove();
        current = null;
      }
    }
  };
}
