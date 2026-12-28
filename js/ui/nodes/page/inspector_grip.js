// js/ui/nodes/page/inspector_grip.js
// The left edge of the inspector: the mouse pulls it to make the inspector wider or narrower.

import { followPointer } from "../../common/follow_pointer.js";

/**
 * @param {object} options
 * @param {HTMLElement} options.el the inspector
 * @param {HTMLElement} options.grip beside it and not in it, as everything in the inspector scrolls and is made again
 * @param {import("./view_settings.js").ViewSettings} options.settings
 */
export function attachInspectorGrip({ el, grip, settings }) {
  // How narrow and wide it can be is in nodes.css. The variable is only for the inspector: one of the whole page would make the
  // browser go through all cards with every move
  const show = (width) => {
    if (width) el.style.setProperty("--inspector-width", `${width}px`);
    else el.style.removeProperty("--inspector-width");
  };
  settings.watch(({ inspectorWidth }) => {
    if (inspectorWidth !== undefined) show(inspectorWidth);
  });

  grip.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); // or it would select text
    const start = el.offsetWidth;
    let hasMoved = false;
    grip.classList.add("is-held");
    followPointer(e, (dx) => {
      hasMoved = true;
      show(Math.max(1, start - dx));
    }, () => {
      grip.classList.remove("is-held");
      if (hasMoved) settings.set({ inspectorWidth: el.offsetWidth });
    });
  });
  grip.addEventListener("dblclick", () => settings.set({ inspectorWidth: 0 }));
}
