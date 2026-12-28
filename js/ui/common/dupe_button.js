// js/ui/common/dupe_button.js
// The AdvDupe2 file that a page keeps, in its toolbar, which is always there: other places are in panels that can be closed, and on phones they
// usually are.

import { createActionMenu } from "./action_menu.js";

const GAP = 8; // pixels between the button and its menu

/**
 * @param {object} options
 * @param {HTMLButtonElement} options.button
 * @param {() => { name: string }|null} options.getDupe null: there is none, and no button
 * @param {(fn: () => void) => void} options.watch calls it when there is another one
 * @param {() => void} options.exportDupe
 * @param {() => void} options.forgetDupe
 * @param {() => void} options.onResize the toolbar has less room now, or more
 */
export function attachDupeButton({ button, getDupe, watch, exportDupe, forgetDupe, onResize }) {
  const menu = createActionMenu(button);
  document.body.append(menu.el);
  const update = () => {
    const name = getDupe()?.name ?? "";
    button.hidden = !name;
    button.querySelector("span").textContent = name;
    button.setAttribute("aria-label", `AdvDupe2 file ${name}`);
    onResize();
  };
  button.onclick = () => {
    if (menu.isOpen) return menu.close();
    const { left, bottom } = button.getBoundingClientRect();
    menu.open([
      { title: `AdvDupe2: ${getDupe().name}`, isTitle: true },
      { title: "Export with changes", icon: "save", run: exportDupe },
      { title: "Forget this file", icon: "close", run: forgetDupe }
    ], { x: left, y: bottom + GAP });
  };
  watch(update);
  update();
}
