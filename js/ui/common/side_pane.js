// js/ui/common/side_pane.js
// The part of a page that stands beside or below the main one, and its edge that the mouse can pull. Its styles are in page.css.

import { followPointer } from "./follow_pointer.js";

/** From where to where the size of such a part can go, in percent of the page. For the settings of the pages. */
export const SIDE_RANGE = Object.freeze([15, 80]);

/** The page is too narrow for everything at once, the same as in page.css: the panel at the left lies on the rest. */
export const NARROW = "(max-width: 960px)";

/**
 * The size of the part in percent of the page after the mouse has moved its edge.
 * @param {number} pixels its size
 * @param {number} whole that of the page
 */
export const getShare = (pixels, whole, [low, high] = SIDE_RANGE) => Math.max(low, Math.min(high, Math.round((pixels / whole) * 1000) / 10));

/**
 * @param {object} options
 * @param {HTMLElement} options.el with a .pane-grip
 * @param {import("./saved_settings.js").SavedSettings} options.settings
 * @param {string} options.width the setting with its size while it is beside the main part
 * @param {string} options.height and while it is below it
 */
export function attachSidePane({ el, settings, width, height }) {
  const grip = el.querySelector(".pane-grip"), page = el.parentElement;

  settings.watch(() => {
    page.style.setProperty("--side-width", `${settings.get(width)}%`);
    page.style.setProperty("--side-height", `${settings.get(height)}%`);
  });

  grip.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); // or it would select text
    const box = el.getBoundingClientRect(), whole = page.getBoundingClientRect();
    const isBelow = box.top > whole.top + 1; // also when there is no room beside the main part
    grip.classList.add("is-held");
    followPointer(e, (dx, dy) => {
      settings.set(isBelow ? { [height]: getShare(box.height - dy, whole.height) } : { [width]: getShare(box.width - dx, whole.width) });
    }, () => grip.classList.remove("is-held"));
  });
}
