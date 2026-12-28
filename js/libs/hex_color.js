// js/libs/hex_color.js
// Colors as the fields of the page have them: "#rrggbb".

/** @returns {string} the color in small letters, "" for anything else */
export const normalizeHexColor = (value) => (/^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : "");

/** @param {string} color "#rrggbb" @returns {{ r: number, g: number, b: number }} */
export function parseHexColor(color) {
  const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16));
  return { r, g, b };
}
