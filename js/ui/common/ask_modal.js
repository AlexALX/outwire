// js/ui/common/ask_modal.js
// Small windows with one question, instead of confirm() and prompt() of the browser. They are made for each question.

import { createDialog, drawHeader, openDialog } from "./dialog.js";
import { escapeHtml } from "./escape_html.js";
import { drawIcon } from "./icons.js";

const drawFooter = (apply, className) => `
  <footer class="window-footer">
    <button type="button" data-close="">Cancel</button>
    <button type="button" class="${className}" data-close="apply">${escapeHtml(apply)}</button>
  </footer>`;

async function ask(title, html, getFocus) {
  const dialog = createDialog("window window--narrow", title, html);
  const closed = openDialog(dialog);
  getFocus(dialog).focus();
  const isApplied = (await closed) === "apply";
  dialog.remove();
  return isApplied;
}

/** Only says something, for what there is no other place. @param {{ title: string, text: string, icon?: string }} message */
export function showMessage({ title, text, icon = "help" }) {
  const html = `
    ${drawHeader({ icon, title, tone: "warn" })}
    <div class="window-form"><p class="window-text">${escapeHtml(text)}</p></div>
    <footer class="window-footer"><button type="button" class="primary" data-close="">Close</button></footer>`;
  return ask(title, html, (dialog) => dialog.querySelector(".window-footer button"));
}

/**
 * @param {{ title: string, text: string, apply: string, icon?: string, isDanger?: boolean }} question
 *   apply: what the button does, isDanger: something gets lost
 * @returns {Promise<boolean>}
 */
export function askConfirm({ title, text, apply, icon = "help", isDanger = false }) {
  const html = `
    ${drawHeader({ icon, title, tone: isDanger ? "danger" : "" })}
    <div class="window-form"><p class="window-text">${escapeHtml(text)}</p></div>
    ${drawFooter(apply, isDanger ? "danger" : "primary")}`;
  return ask(title, html, (dialog) => dialog.querySelector("[data-close=apply]"));
}

/** Before a link of somebody else is opened. @param {string} href @returns {Promise<boolean>} */
export function askLeave(href) {
  const title = "Leave This Page?";
  const html = `
    ${drawHeader({ icon: "external", title, note: "The link leads to another site" })}
    <div class="window-form">
      <div class="leave-address">
        ${drawIcon("globe")}
        <strong>${escapeHtml(new URL(href).host)}</strong>
        <small>${escapeHtml(href)}</small>
      </div>
      <p class="leave-warning">This site has nothing to do with this project. You open it at your own risk.</p>
    </div>
    ${drawFooter("Open the Link", "primary")}`;
  return ask(title, html, (dialog) => dialog.querySelector("[data-close=apply]"));
}

/**
 * @param {{ title: string, label: string, value?: string, apply: string, icon?: string }} question
 * @returns {Promise<string|null>} null: cancelled
 */
export async function askText({ title, label, value = "", apply, icon = "edit" }) {
  const html = `
    ${drawHeader({ icon, title })}
    <form class="window-form" novalidate>
      <label class="window-field">${escapeHtml(label)}<input name="text" type="text" autocomplete="off" spellcheck="false" /></label>
    </form>
    ${drawFooter(apply, "primary")}`;
  let field = null;
  const isApplied = await ask(title, html, (dialog) => {
    const form = dialog.querySelector("form");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      dialog.close("apply");
    });
    field = form.elements.text;
    field.value = value;
    field.select();
    return field;
  });
  return isApplied ? field.value : null;
}
