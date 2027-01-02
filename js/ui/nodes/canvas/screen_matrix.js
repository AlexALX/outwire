// js/ui/nodes/canvas/screen_matrix.js
// Where an SVG on the scaled canvas is on the screen.

let isRight = null; // what this browser says, null: nobody has asked yet

/** Older versions of Safari leave out how the elements around an SVG are scaled. */
function checkBrowser(doc) {
  const el = doc.createElement("div");
  el.style.cssText = "position: fixed; top: 0; left: 0; visibility: hidden; transform: scale(2)";
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  el.append(svg);
  doc.body.append(el);
  const matrix = svg.getScreenCTM();
  el.remove();
  return Boolean(matrix) && Math.abs(matrix.a - 2) < 0.01;
}

/** From the screen to places in the SVG, null: this browser does not know it or the SVG is not shown. @param {SVGSVGElement} svg @returns {DOMMatrix|null} */
export function getScreenMatrix(svg) {
  isRight ??= checkBrowser(svg.ownerDocument);
  return isRight ? svg.getScreenCTM()?.inverse() ?? null : null;
}
