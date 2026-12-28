// js/ui/common/action_menu.js
// A menu with lines that do something: of the right mouse button or of a long press, see context_menu.js.

import { drawIcon } from "./icons.js";
import { Popup } from "./popup.js";

/**
 * @typedef {{ title: string, icon?: string, key?: string, run: () => void, isOff?: boolean, isTitle?: boolean }|null} MenuItem
 *   null: a line, isTitle: only a text
 */

/** Without lines at the ends and beside each other: what is between them may be missing. */
export const cleanItems = (items) => items.filter((item, i) => item || (items.slice(0, i).some(Boolean) && items[i + 1]));

/**
 * @param {HTMLElement|null} [button] that opens it, and closes it again
 * @returns {{ el: HTMLElement, open: (items: MenuItem[], cursor: { x: number, y: number }) => void, close: () => void, isOpen: boolean }}
 */
export function createActionMenu(button = null) {
  const popup = new Popup("node-menu", button);

  const createItem = (item) => {
    if (!item) return document.createElement("hr");
    if (item.isTitle) {
      const el = document.createElement("strong");
      el.textContent = item.title;
      return el;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.disabled = Boolean(item.isOff);
    btn.innerHTML = `${item.icon ? drawIcon(item.icon) : "<i></i>"}<span></span><small>${item.key ?? ""}</small>`;
    btn.querySelector("span").textContent = item.title;
    btn.onclick = () => {
      popup.close();
      item.run();
    };
    return btn;
  };

  return {
    el: popup.el,
    open(items, cursor) {
      popup.el.replaceChildren(...cleanItems(items).map(createItem));
      popup.open(cursor);
    },
    close: () => popup.close(),
    get isOpen() {
      return popup.isOpen;
    }
  };
}
