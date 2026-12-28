// js/ui/common/toolbar_overflow.js
// The menu "More" at the end of a toolbar: it has what does not fit there, and the window "About" where a phone
// has no room for the name of the page.

import { drawIcon } from "./icons.js";
import { Popup } from "./popup.js";

/**
 * @param {HTMLElement} toolbar its elements with data-overflow can go into the menu, the one with the smallest number first
 * @returns {() => void} looks again what fits: some of its buttons are hidden now, or not any more
 */
export function attachToolbarOverflow(toolbar) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "toolbar-square toolbar-more";
  button.setAttribute("aria-label", "More");
  button.innerHTML = drawIcon("more");
  const { el, popup } = createMenu(button);
  const nameButton = toolbar.querySelector("[data-about]");
  const aboutButton = document.createElement("button");
  aboutButton.type = "button";
  aboutButton.dataset.about = ""; // see attachAbout()
  aboutButton.innerHTML = `${drawIcon("help")}<span class="toolbar-label">About this page</span>`;
  el.append(aboutButton);
  toolbar.append(button);
  toolbar.after(el);

  const items = [...toolbar.querySelectorAll("[data-overflow]")]; // in the order of the toolbar and of the menu
  const byRank = [...items].sort((a, b) => a.dataset.overflow - b.dataset.overflow);
  const places = new Map(items.map((item) => [item, document.createComment("in the menu")]));

  const update = () => {
    for (const place of places.values()) place.isConnected && place.replaceWith(getItem(place));
    aboutButton.hidden = !nameButton || nameButton.getClientRects().length > 0; // page.css hides the name
    button.hidden = aboutButton.hidden;
    const moved = new Set();
    for (const item of byRank) {
      if (toolbar.scrollWidth <= toolbar.clientWidth) break;
      button.hidden = false;
      item.replaceWith(places.get(item));
      moved.add(item);
    }
    el.prepend(...items.filter((item) => moved.has(item)));
    if (button.hidden) popup.close();
  };
  const getItem = (place) => items.find((item) => places.get(item) === place);

  new ResizeObserver(update).observe(toolbar);
  return update;
}

function createMenu(button) {
  const popup = new Popup("toolbar-menu", button);
  const { el } = popup;
  button.onclick = () => (popup.isOpen ? popup.close() : popup.openAtButton());
  el.addEventListener("click", (e) => {
    if (e.target.closest("button, a")) popup.close(); // not after a slider
  });
  return { el, popup };
}
