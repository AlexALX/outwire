// js/ui/common/dialog.js
// Small helpers for windows made of <dialog> elements. Their styles are in css/window.css and css/dialogs.css. A window has a header, see
// drawHeader(), its contents and a footer with its buttons, the main one at the end.

import { drawIcon } from "./icons.js";
import { isTouchScreen } from "./keyboard_shortcuts.js";

/** Creates a closed dialog. Buttons with data-close close it with that value. */
export function createDialog(className, label, html) {
  const dialog = document.createElement("dialog");
  dialog.className = className;
  dialog.setAttribute("aria-label", label);
  dialog.innerHTML = html;
  dialog.addEventListener("click", (e) => {
    const button = e.target.closest("[data-close]");
    if (button) dialog.close(button.dataset.close);
  });
  document.body.appendChild(dialog);
  return dialog;
}

/**
 * HTML of the top of a window: a picture of what it is about, its title and a cross.
 * @param {{ icon: string, title?: string, note?: string, tone?: string, content?: string, close?: string }} options
 *   icon: see icons.js, title, note: HTML, a small line below the title, tone: color of the picture, a group of
 *   component_kinds.js, "warn" or "danger", content: HTML before the cross, close: attribute of the cross
 */
export const drawHeader = ({ icon, title = "", note = "", tone = "", content = "", close = 'data-close=""' }) => `
  <header class="window-header" data-kind="${tone}">
    <span class="window-icon">${drawIcon(icon)}</span>
    <div class="window-title"><strong>${title}</strong><small>${note}</small></div>
    ${content}
    <button type="button" class="window-close" ${close} data-hint="Close" data-hint-key="Esc" aria-label="Close">${drawIcon("close")}</button>
  </header>`;

/** Lets a click beside the window close it, but not a selection of a text that ends there. */
export function closeOnBackdrop(dialog) {
  const isBeside = ({ target, clientX: x, clientY: y }) => {
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return target === dialog && (x < left || x > right || y < top || y > bottom);
  };
  let hasStarted = false;
  dialog.addEventListener("pointerdown", (e) => { hasStarted = isBeside(e); });
  dialog.addEventListener("click", (e) => {
    if (hasStarted && isBeside(e)) dialog.close("");
  });
}

/** Opens a dialog and resolves with its return value; Escape gives "". */
export function openDialog(dialog) {
  dialog.returnValue = "";
  dialog.showModal();
  // The first field gets the focus, which would bring the keyboard of a phone over half of the window
  if (isTouchScreen() && document.activeElement?.matches("input, textarea")) {
    dialog.querySelector(".window-footer button:last-child")?.focus();
  }
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true });
  });
}

/** Lets the user pick files, or a folder with all that is in it. @returns {Promise<File[]>} none: cancelled */
export function pickFiles(accept, { multiple = true, isFolder = false } = {}) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.multiple = multiple;
  input.webkitdirectory = isFolder;
  return new Promise((resolve) => {
    input.addEventListener("change", () => resolve([...input.files ?? []]), { once: true });
    input.addEventListener("cancel", () => resolve([]), { once: true });
    input.click();
  });
}

/** Lets the user pick one file. @returns {Promise<File|null>} */
export const pickFile = async (accept) => (await pickFiles(accept, { multiple: false }))[0] ?? null;

/** A number typed by the user, with a dot or a comma. Null: not a number yet. */
export function parseNumber(text) {
  const value = Number.parseFloat(String(text).replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

/** A size for the user, e.g. "90.3 KB". */
export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(1)} MB`;
}

/**
 * Shows a short text on a button for a moment, e.g. "Saved". One with an icon has its text in a <span>, and one with nothing but
 * an icon only gets the text as data-flash for its styles.
 */
export function flashButton(button, text) {
  const textEl = button.querySelector("span") ?? button;
  const label = (button.dataset.label ??= textEl.textContent.trim());
  if (label) textEl.textContent = text;
  button.dataset.flash = text;
  clearTimeout(Number(button.dataset.timer));
  button.dataset.timer = String(setTimeout(() => {
    if (label) textEl.textContent = label;
    delete button.dataset.flash;
  }, 1800));
}

/** Copies a text, and says on the button that was pressed whether it is done. */
export async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    flashButton(button, "Copied");
  } catch {
    flashButton(button, "Not allowed");
  }
}

/** A free name: "Disc", "Disc 2", ... */
export function getFreeName(name, taken) {
  const used = new Set(taken);
  if (!used.has(name)) return name;
  let n = 2;
  while (used.has(`${name} ${n}`)) n += 1;
  return `${name} ${n}`;
}

/** Whether getFreeName() could have made this name out of the title. */
export function isNameOf(title, name) {
  return name === title || (name.startsWith(`${title} `) && /^\d+$/.test(name.slice(title.length + 1)));
}
