// js/libs/lua/byte_text.js
// Strings of Lua are bytes, and those of JavaScript are texts. Bytes that are not UTF-8 become "\udc80" to "\udcff", which no text has, so that
// encodeByteText() gives the same bytes again.

const strictDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const textEncoder = new TextEncoder();

function decodeUtf8(bytes) {
  try {
    return strictDecoder.decode(bytes);
  } catch {
    return null;
  }
}

/** @param {Uint8Array} bytes */
export function decodeByteText(bytes) {
  const whole = decodeUtf8(bytes);
  if (whole !== null) return whole;
  let text = "";
  for (let at = 0; at < bytes.length; ) {
    const byte = bytes[at];
    const length = byte < 0x80 ? 1 : byte < 0xc2 ? 0 : byte < 0xe0 ? 2 : byte < 0xf0 ? 3 : byte < 0xf5 ? 4 : 0;
    const char = length && at + length <= bytes.length ? decodeUtf8(bytes.subarray(at, at + length)) : null;
    text += char ?? String.fromCharCode(0xdc00 + byte);
    at += char === null ? 1 : length;
  }
  return text;
}

/** @returns {Uint8Array} */
export function encodeByteText(text) {
  // With the flag "u" these are only halves that stand alone, not those of an emoji
  const parts = text.split(/([\udc80-\udcff])/u);
  if (parts.length === 1) return textEncoder.encode(text);
  const chunks = parts.map((part, i) => (i % 2 ? [part.charCodeAt(0) - 0xdc00] : textEncoder.encode(part)));
  const bytes = new Uint8Array(chunks.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

/** One letter for each byte, to search in them. */
export function toLetters(bytes) {
  const parts = [];
  for (let at = 0; at < bytes.length; at += 0x4000) parts.push(String.fromCharCode(...bytes.subarray(at, at + 0x4000)));
  return parts.join("");
}

/** The other way round. */
export const fromLetters = (letters) => Uint8Array.from(letters, (letter) => letter.charCodeAt(0));
