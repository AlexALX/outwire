// js/ui/nodes/windows/motd_windows.js
// The message of the day, see js/contraptions/motd.js: the window that shows it when a circuit is opened, and the one to write it.

import { MAX_MOTD_TEXT, MAX_MOTD_TITLE, normalizeMessage } from "../../../contraptions/motd.js";
import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { showMarkup } from "../../common/markup_view.js";
import { isMessageHidden, setMessageHidden } from "./hidden_messages.js";
import { createMarkupButtons } from "./markup_buttons.js";

/** @typedef {import("../../../contraptions/motd.js").Message} Message */

const VIEW_TEMPLATE = `
  ${drawHeader({ icon: "message", note: "From the author of this circuit" })}
  <div class="motd-body markup" tabindex="0"></div>
  <footer class="window-footer motd-footer">
    <label class="window-switch"><input type="checkbox" name="hide" /><span>Don't show this again</span></label>
    <button type="button" class="primary" data-close="">Close</button>
  </footer>`;

const EDIT_TEMPLATE = `
  ${drawHeader({ icon: "message", title: "Message of the Day", note: "Shown to everybody who opens the circuit" })}
  <div class="motd-editor-body">
    <form class="window-form" novalidate>
      <label class="window-field">Title
        <input name="title" type="text" maxlength="${MAX_MOTD_TITLE}" placeholder="Message of the Day" autocomplete="off" />
      </label>
      <label class="window-field motd-editor-text">Text
        <textarea name="text" maxlength="${MAX_MOTD_TEXT}" spellcheck="false" placeholder="# Welcome&#10;Press the **power button** to start."></textarea>
      </label>
    </form>
    <section class="motd-editor-preview" aria-label="Preview">
      <small>Preview</small>
      <div class="markup"></div>
    </section>
  </div>
  <footer class="window-footer">
    <button type="button" data-close="">Cancel</button>
    <button type="button" class="primary" data-close="apply">Apply</button>
  </footer>`;

/** The header and the main button look as the header of the card. @param {string} color of the node, "": the usual one */
const showColor = (dialog, color) => dialog.style.setProperty("--kind", color || "var(--kind-other)");

export function createMotdWindows() {
  let viewer = null, editor = null;

  const buildViewer = () => {
    const dialog = createDialog("window motd-window", "Message of the Day", VIEW_TEMPLATE);
    closeOnBackdrop(dialog);
    const [titleEl, textEl, hideInput] = [".window-title strong", ".motd-body", "[name=hide]"].map((selector) => dialog.querySelector(selector));
    return { dialog, titleEl, textEl, hideInput };
  };

  const buildEditor = () => {
    const dialog = createDialog("window motd-editor", "Edit the Message of the Day", EDIT_TEMPLATE);
    const form = dialog.querySelector("form"), previewEl = dialog.querySelector(".motd-editor-preview .markup");
    form.addEventListener("submit", (e) => {
      e.preventDefault(); // Enter in the title
      dialog.close("apply");
    });
    const { title, text } = form.elements;
    form.append(createMarkupButtons(text));
    const update = () => showMarkup(previewEl, text.value);
    text.addEventListener("input", update);
    return { dialog, title, text, update };
  };

  /** Resolves when it is closed. @param {Message} message @param {string} color see showColor() */
  async function show(message, color) {
    viewer ??= buildViewer();
    const { dialog, titleEl, textEl, hideInput } = viewer;
    if (dialog.open) return;
    const wasHidden = isMessageHidden(message);
    showColor(dialog, color);
    titleEl.textContent = message.title;
    showMarkup(textEl, message.text);
    hideInput.checked = wasHidden;
    const closed = openDialog(dialog);
    textEl.scrollTop = 0;
    textEl.focus(); // the arrow keys scroll it
    await closed;
    if (hideInput.checked !== wasHidden) setMessageHidden(message, hideInput.checked);
  }

  return {
    show,

    /** A circuit was opened. @param {Message} message @param {string} color */
    async showNew(message, color) {
      if (message.text.trim() && !isMessageHidden(message)) await show(message, color);
    },

    /** @param {Partial<Message>} [message] @param {string} [color] @returns {Promise<Message|null>} the new one, null: cancelled */
    async edit(message = {}, color = "") {
      editor ??= buildEditor();
      const { dialog, title, text, update } = editor;
      const { title: oldTitle, text: oldText } = normalizeMessage(message);
      showColor(dialog, color);
      title.value = oldTitle;
      text.value = oldText;
      update();
      const closed = openDialog(dialog);
      return (await closed) === "apply" ? normalizeMessage({ title: title.value, text: text.value }) : null;
    }
  };
}
