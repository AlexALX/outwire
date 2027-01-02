// js/ui/editor/compare/compare_modal.js
// Window "Compare with the Original": a file of the site as it is now, and what the user has made of it.

import { openDialog } from "../../common/dialog.js";
import { drawIcon } from "../../common/icons.js";
import { isSameFile } from "../files/code_files.js";
import { createCompareDialog } from "./compare_dialog.js";
import { CompareView } from "./compare_view.js";
import { formatTime } from "../files/file_list.js";

const NOTE = "Red lines are in the original, green ones are in your file.";
const NOTE_NEWER = `The original has changed since you made your file. ${NOTE}`;

const BUTTONS = `
    <button type="button" data-action="back" data-hint="Delete your changes">${drawIcon("back")}Back to the Original</button>
    <button type="button" data-action="keep" data-hint="Your file stays as it is, and this original does not count as a newer one any more">Keep Mine</button>`;

/**
 * @param {object} options
 * @param {import("../files/code_files.js").CodeFiles} options.files
 * @param {object} options.names see highlightE2()
 * @param {(path: string) => string|null} options.getEditedCode the code of this file in the editor, null: there is nothing in it that is not saved
 * @param {(path: string) => void} options.removeFile asks before it does it
 * @returns {{ open: (path: string) => Promise<void> }}
 */
export function createCompareModal({ files, names, getEditedCode, removeFile }) {
  const compare = createCompareDialog("Compare with the Original", { buttons: BUTTONS, theme: files.language.theme });
  const { dialog, find, viewEl } = compare;
  const messageEl = find(".window-message");
  const keepBtn = find("[data-action=keep]"), backBtn = find("[data-action=back]");
  let path = "";
  let versions = null;
  let token = 0;

  function draw() {
    const { original, older } = versions, code = getEditedCode(path) ?? versions.code;
    keepBtn.hidden = older === null;
    backBtn.disabled = false;
    const subtitle = [
      path, `saved ${formatTime(versions.updatedAt)}`, code !== versions.code && "with changes that are not saved"
    ].filter(Boolean).join(" \u00b7 ");
    compare.show(new CompareView(original, code, names, older, files.language.highlight), subtitle, older === null ? NOTE : NOTE_NEWER);
  }

  /** Gets the versions and shows them. A file without any goes back to its original, so the window closes. */
  async function show() {
    const current = ++token;
    messageEl.textContent = "";
    try {
      const found = await files.getVersions(path);
      if (current !== token) return;
      if (!found) return dialog.close("");
      versions = found;
      draw();
    } catch (err) {
      if (current === token) messageEl.textContent = err?.message || String(err);
    }
  }

  backBtn.addEventListener("click", () => removeFile(path));
  keepBtn.addEventListener("click", async () => {
    try {
      await files.acceptOriginal(path, versions.original);
      viewEl.focus({ preventScroll: true }); // the button is gone
    } catch (err) {
      messageEl.textContent = `This is not saved: ${err?.message || err}`;
    }
  });
  files.subscribe((changed) => {
    if (dialog.open && isSameFile(changed, path)) show();
  });

  return {
    async open(file) {
      path = file;
      versions = null;
      compare.clear(path);
      keepBtn.hidden = backBtn.disabled = true;
      const closed = openDialog(dialog);
      viewEl.focus();
      viewEl.scrollTo(0, 0);
      await show();
      await closed;
      token += 1;
    }
  };
}
