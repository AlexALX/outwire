// js/libs/starfall_dupe.js
// Codes of a Starfall chip in a dupe of the game, its table EntityMods.SFDupeInfo.starfall: SF.CompressFiles() and ENT:PostEntityPaste() of StarfallEx.
// Nothing here runs Starfall.

import { decodeByteText, encodeByteText } from "./lua/byte_text.js";
import { compressLzma, decompressLzma } from "./lzma.js";

const MAX_SIZE = 8 * 1024 * 1024;
const VERSION = 4.3;
export const STARFALL_CHIP = "starfall_processor";
/** What the editor of the game calls the code of a chip that is from no file. */
export const STARFALL_UNNAMED = "main";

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

/**
 * @typedef {object} DupedStarfallChip
 * @property {string} mainFile
 * @property {Record<string, string>} files codes by their paths
 * @property {string} userdata what the chip has saved with setUserdata(), "": nothing
 */

/** All chips of a dupe whose codes can be read. @param {object} dupe see decodeDupe() @returns {object[]} its entities */
export const listStarfallChips = (dupe) => Object.values(dupe?.Entities ?? {}).filter((entity) => entity?.Class === STARFALL_CHIP && readStarfallChip(entity));

/** @param {object} entity of a dupe @returns {DupedStarfallChip|null} null: it has no code, or nobody can read it */
export function readStarfallChip({ EntityMods: mods }) {
  const { starfall, starfalluserdata: oldUserdata } = mods?.SFDupeInfo ?? {}, files = starfall && readStarfallFiles(starfall);
  const mainFile = String(starfall?.mainfile ?? "");
  if (!files?.some(([path]) => path === mainFile)) return null;
  return { mainFile, files: Object.fromEntries(files), userdata: String((starfall.ver === undefined ? oldUserdata : starfall.udata) ?? "") };
}

/** @param {DupedStarfallChip} chip @returns {object} the table EntityMods.SFDupeInfo.starfall as the game writes it now */
export function writeStarfallChip({ mainFile, files, userdata }) {
  const codes = Object.entries(files).map((file) => file.map(encodeByteText));
  const head = new DataView(new ArrayBuffer(8)), toNumber = (value) => new Uint8Array(new Uint32Array([value]).buffer);
  head.setUint32(4, codes.length, true); // before it is a 0 for the version
  const parts = [new Uint8Array(head.buffer), ...codes.flatMap(([path, code]) => [toNumber(path.length), path, toNumber(code.length)]), ...codes.map(([, code]) => code)];
  const bytes = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return { mainfile: mainFile, files: decodeByteText(compressLzma(bytes)), ...(userdata ? { udata: userdata } : {}), ver: VERSION };
}
