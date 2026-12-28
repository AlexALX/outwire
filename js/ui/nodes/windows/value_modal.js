// js/ui/nodes/windows/value_modal.js
// Window with the whole value of a port or of a field, for texts that are too long for a card or for the inspector.

import { closeOnBackdrop, copyText, createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { drawIcon } from "../../common/icons.js";

const TEMPLATE = `
  ${drawHeader({ icon: "text", content: `<button type="button" data-action="copy">${drawIcon("copy")}<span>Copy</span></button>` })}
  <pre class="value-text" tabindex="0"></pre>
`;

export function createValueModal() {
  let ui = null;

  const build = () => {
    const dialog = createDialog("window value-modal", "Whole value", TEMPLATE);
    const [title, note, text] = [".window-title strong", ".window-title small", "pre"].map((selector) => dialog.querySelector(selector));
    ui = { dialog, title, note, text };
    closeOnBackdrop(dialog);
    dialog.querySelector("[data-action=copy]").addEventListener("click", (e) => copyText(text.textContent, e.currentTarget));
  };

  return {
    /** @param {{ name: string, note: string, value: string }} texts note: a small line below its name */
    open({ name, note, value }) {
      if (!ui) build();
      ui.title.textContent = name;
      ui.note.textContent = note;
      ui.text.textContent = value;
      ui.text.scrollTop = 0;
      openDialog(ui.dialog);
      ui.text.focus(); // the arrow keys scroll it
    }
  };
}
