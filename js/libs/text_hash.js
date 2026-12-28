// js/libs/text_hash.js
// Tells without the text of a file whether it is still the same: lists of files have the hashes, see scripts/manifests.mjs.

/** A text as an editor keeps it: with "\n" at the end of each line and without the mark that some programs put at the start. */
export function normalizeText(text) {
  return String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

/** How big a text is in a file, in bytes. */
export const getTextSize = (text) => new TextEncoder().encode(text).length;

/** Short and the same for the same text, no matter how its lines end. Not for secrets: it is easy to make another text with it (cyrb53). */
export const hashText = (text) => hashNumbers(Array.from(normalizeText(text), (char) => char.codePointAt(0)));

/** The same for the contents of a file that is no text. @param {Uint8Array} bytes */
export const hashBytes = (bytes) => hashNumbers(bytes);

function hashNumbers(codes) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const code of codes) {
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
