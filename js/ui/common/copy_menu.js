// js/ui/common/copy_menu.js
// A menu with "Copy" for texts that cannot be selected, such as an error in a status line that is a button.

import { attachContextMenu } from "./context_menu.js";
import { copyText } from "./dialog.js";
import { drawIcon } from "./icons.js";
import { Popup } from "./popup.js";
import { escapeHtml } from "./escape_html.js";

const CLOSE_DELAY = 700; // ms, the button first says that it is done

/**
 * @param {HTMLElement} el
 * @param {(target: Element) => { label: string, text: string }|null} getItem what can be copied there, null: nothing
 * @param {HTMLElement} [parent] a dialog has to hold its menus, outside of it nothing can be clicked
 * @returns {Popup}
 */
export function attachCopyMenu(el, getItem, parent = document.body) {
  const menu = new Popup("node-menu");
  let text = "", timer = 0;
  menu.el.setAttribute("role", "menu");
  parent.append(menu.el);
  attachContextMenu(el, (target, place) => {
    const item = getItem(target);
    if (!item) return false;
    clearTimeout(timer);
    ({ text } = item);
    menu.el.innerHTML = `<button type="button" role="menuitem">${drawIcon("copy")}<span>${escapeHtml(item.label)}</span></button>`;
    menu.open(place);
    return true;
  });
  menu.el.addEventListener("click", async (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    await copyText(text, button);
    clearTimeout(timer);
    timer = setTimeout(() => menu.close(), CLOSE_DELAY);
  });
  return menu;
}
