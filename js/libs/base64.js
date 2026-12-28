// js/libs/base64.js
// Bytes as text for JSON. Not all browsers have Uint8Array.fromBase64() yet.

const PART = 0x8000; // arguments of one call

/** @param {Uint8Array} bytes */
export function encodeBase64(bytes) {
  let letters = "";
  for (let at = 0; at < bytes.length; at += PART) letters += String.fromCharCode(...bytes.subarray(at, at + PART));
  return btoa(letters);
}

/** It fails if the text is something else. @returns {Uint8Array} */
export function decodeBase64(text) {
  const letters = atob(text), bytes = new Uint8Array(letters.length);
  for (let i = 0; i < letters.length; i++) bytes[i] = letters.charCodeAt(i);
  return bytes;
}
