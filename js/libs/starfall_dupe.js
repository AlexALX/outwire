// js/libs/starfall_dupe.js
// Codes of a Starfall chip in a dupe of the game, its table EntityMods.SFDupeInfo.starfall. Only to read: nothing here runs Starfall.

import { decodeByteText, encodeByteText } from "./lua/byte_text.js";
import { decompressLzma } from "./lzma.js";

const MAX_SIZE = 8 * 1024 * 1024;

/** The old way: a table of texts, in which bytes stand for ends of lines and for quotes. */
const readSource = (source) => Object.entries(source)
  .filter(([, code]) => typeof code === "string")
  .map(([name, code]) => [name, code.replaceAll("\x05", "\n").replaceAll("\x04", '"')]);

/** One text for all files, packed by util.Compress(): a version, the number of files, their names and sizes, and then their codes. */
function readPacked(files) {
  const bytes = decompressLzma(encodeByteText(files), MAX_SIZE);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let at = 0;
  const readNumber = () => view.getUint32((at += 4) - 4, true);
  const readText = (length) => {
    if (at + length > bytes.length) throw new RangeError("A part of the files is missing.");
    return decodeByteText(bytes.subarray(at, at += length));
  };
  if (readNumber() !== 0) throw new Error("These files have an unknown version.");
  const list = [];
  for (let count = readNumber(); count > 0; count -= 1) list.push({ name: readText(readNumber()), size: readNumber() });
  return list.map(({ name, size }) => [name, readText(size)]);
}

/**
 * @param {{ source?: object, files?: string }} starfall
 * @returns {[string, string][]|null} names and codes, null if they cannot be read
 */
export function readStarfallFiles({ source, files }) {
  if (source && typeof source === "object") return readSource(source);
  try {
    return typeof files === "string" ? readPacked(files) : null;
  } catch {
    return null;
  }
}
