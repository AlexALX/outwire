// js/ui/nodes/canvas/whole_pixels.js
// Shows the canvas at whole pixels of the screen.

/**
 * The nearest length with a whole number of pixels of the screen.
 * @param {number} length pixels of the page
 * @param {number} ratio pixels of the screen for each of them, e.g. 1.25 if Windows or the page is zoomed to 125 %
 */
export const toWholePixels = (length, ratio) => Math.round(length * ratio) / ratio;

/**
 * Firefox moves every card and every layer of wires to whole pixels by itself, each of them to its own nearest one. So while the
 * canvas moved by parts of a pixel, wires and cards jumped by a pixel against each other. If all of it moves by whole pixels, they
 * stay together.
 *
 * `area.transform` keeps the exact place: the mouse moves the canvas from there, and small steps must not get lost.
 * @param {object} area Area of Rete, all that moves or zooms the canvas calls its update()
 */
export function showAtWholePixels(area) {
  const { holder } = area.content;
  area.update = () => {
    const { x, y, k } = area.transform;
    const ratio = globalThis.devicePixelRatio || 1;
    holder.style.transform = `translate(${toWholePixels(x, ratio)}px, ${toWholePixels(y, ratio)}px) scale(${k})`;
  };
  area.update();
}
