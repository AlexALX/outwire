// js/ui/nodes/page/selection_button.js
// The buttons at the lower right corner of a narrow page: what is selected, and it opens its settings, which have no room beside the
// canvas there, and one for the menu of it.

import { drawIcon } from "../../common/icons.js";

const CHANGES = new Set(["entity:removed", "entity:renamed", "board:removed", "board:changed"]);

/**
 * @param {object} options
 * @param {HTMLElement} options.el with both buttons
 * @param {object} options.view ReteWorldView
 * @param {import("./view_settings.js").ViewSettings} options.settings
 * @param {(place: { x: number, y: number }) => void} options.openMenu
 */
export function createSelectionButton({ el, view, settings, openMenu }) {
  const [button, menuButton] = el.children;
  button.innerHTML = `${drawIcon("view")}<span></span>`;

  const update = () => {
    const items = view.getSelected();
    const isOpen = settings.get("inspector");
    el.hidden = !settings.isNarrow || isOpen || !items.length;
    if (el.hidden) return;
    const [item] = items;
    const name = items.length > 1 ? `${items.length} selected` : item.displayName ?? view.world.getDisplayName(item);
    button.lastElementChild.textContent = name;
    button.setAttribute("aria-label", `Settings: ${name}`);
  };
  button.onclick = () => settings.set({ inspector: true });
  menuButton.onclick = () => {
    const { right, top } = el.getBoundingClientRect();
    openMenu({ x: right, y: top }); // it goes where it has room, above the buttons
  };
  settings.watch(update);
  view.world.subscribe(({ type }) => {
    if (CHANGES.has(type)) update();
  });

  return {
    /** Something else is selected. */
    update: () => {
      if (settings.isNarrow && !view.selectedIds.size) settings.set({ inspector: false }); // there is nothing to set
      update();
    }
  };
}
