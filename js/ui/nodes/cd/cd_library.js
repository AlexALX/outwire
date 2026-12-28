// js/ui/nodes/cd/cd_library.js
// The list on the left of the windows of discs and drives, with the ready-made ones and those of the user (saved_library.js).

import { askText } from "../../common/ask_modal.js";
import { drawIcon } from "../../common/icons.js";
import { escapeHtml } from "../../common/escape_html.js";

/**
 * On a small screen there is only room for the picture and one of both lists: these buttons choose which one, see windows.css.
 * @param {string} settings, library what they say
 */
export const drawPaneTabs = (settings, library) => `
  <div class="segments cd-tabs" role="group" aria-label="What is shown">
    <button type="button" data-pane="settings">${settings}</button>
    <button type="button" data-pane="library">${library}</button>
  </div>`;

/** @returns {(pane: "settings"|"library") => void} shows one of both lists */
export function attachPaneTabs(dialog) {
  const body = dialog.querySelector(".window-body");
  const tabs = dialog.querySelector(".cd-tabs");
  const show = (pane) => {
    body.dataset.pane = pane;
    for (const button of tabs.children) button.setAttribute("aria-pressed", String(button.dataset.pane === pane));
  };
  tabs.addEventListener("click", (e) => {
    const { pane } = e.target.closest("button")?.dataset ?? {};
    if (pane) show(pane);
  });
  return show;
}

/** A button beside the title of a group. @param {{ action: string, icon: string, hint: string, kind?: string, isDisabled?: boolean }} button */
export const drawGroupButton = ({ action, icon, hint, kind = "", isDisabled = false }) =>
  `<button type="button" data-action="${action}" data-kind="${kind}" data-hint="${hint}" aria-label="${hint}"${isDisabled ? " disabled" : ""}>${drawIcon(icon)}</button>`;

/**
 * An entry of the list.
 * @param {{ item: string, name: string, note?: string, icon?: string, active: boolean,
 *   group?: string, isDisabled?: boolean }} entry item: for data-item of its buttons; icon: HTML; group: where the user has
 *   saved it, then it also has buttons with data-rename and data-remove
 */
export function renderLibraryItem({ item, name, note = "", icon = "", active, group = "", isDisabled = false }) {
  const data = `data-item="${escapeHtml(item)}"`;
  const label = escapeHtml(name);
  const buttons = group
    ? `<button type="button" class="cd-library-rename" ${data} data-rename data-hint="Rename" aria-label="Rename ${label}">${drawIcon("edit")}</button>
       <button type="button" class="cd-library-remove" ${data} data-remove data-hint="Delete" aria-label="Delete ${label} from ${group}">${drawIcon("close")}</button>`
    : "";
  return `
    <div class="cd-library-item${active ? " is-active" : ""}">
      <button type="button" ${data} aria-pressed="${active}"${isDisabled ? " disabled" : ""}>
        ${icon}<span>${escapeHtml(name)}</span><small>${escapeHtml(note)}</small>
      </button>${buttons}
    </div>`;
}

/**
 * Asks for another name of a saved entry. It fails if that one is taken.
 * @param {import("./saved_library.js").SavedLibrary} library
 * @param {import("./saved_library.js").Kind} kind
 * @param {(text: string) => string} [clean] what the name is that the user has typed
 * @returns {Promise<string|null>} null: it has kept its name
 */
export async function askRename(library, kind, name, clean = (text) => text.trim()) {
  const newName = clean(await askText({ title: "Rename", label: "New name", value: name, apply: "Rename" }) ?? "");
  if (!newName || newName === name) return null;
  await library.rename(kind, name, newName);
  return newName;
}

/** The list is drawn again after another name, and what had the focus is gone. @param {HTMLElement} list */
export function focusRenamed(list, name) {
  [...list.querySelectorAll("[data-rename]")].find((button) => button.getAttribute("aria-label") === `Rename ${name}`)?.focus();
}
