// js/circuit/disc_files.js
// Files with CD Disks: dupes of AdvDupe2, the same dupes as JSON, and images with nothing but
// the data. Reading and writing a full disc takes up to a second, so the page does it through
// device_tasks.js.

import { createAlxImage, getAlxByteSize, readAlxImage } from "../libs/alx_pc/disc.js";
import { findAlxDiscType } from "../libs/alx_pc/drives.js";
import { encodeDupe, readDupeFile } from "../libs/advdupe2.js";
import { DISC_DEFAULTS, getDiscGeometry, normalizeDiscSettings } from "../libs/cd/disc.js";
import { createDiscDupe, readDupeDiscs } from "../libs/cd/disc_dupe.js";

/** Colour of a disc that was not painted in the game: the one of its type. */
function getDefaultColor(settings) {
  const type = findAlxDiscType(getDiscGeometry(settings), getDiscGeometry);
  return type?.settings.color ?? DISC_DEFAULTS.color;
}

/** The color of a disc in a dupe. The game would lay it over the skin, so null: only a color of the user is saved. */
export const getPaint = (settings) => ([getDefaultColor(settings), DISC_DEFAULTS.color].includes(settings.color) ? null : settings.color);

const formatKb = (bytes) => `${Math.ceil((bytes / 1024) * 10) / 10} KB`;

/** An image says nothing about its disc, so it goes on the smallest one that has the room. */
function readImage(bytes, blanks) {
  if (!bytes.length) throw new Error("This image is empty.");
  let best = null;
  let largest = null;
  for (const { name, settings } of blanks) {
    const geometry = getDiscGeometry(settings);
    const type = findAlxDiscType(geometry, getDiscGeometry);
    const size = getAlxByteSize(geometry, type);
    const disc = { name, settings, geometry, type, size };
    if (size > (largest?.size ?? 0)) largest = disc;
    if (size >= bytes.length && size < (best?.size ?? Infinity)) best = disc;
  }
  if (!best) {
    const limit = largest ? ` The largest disc is ${largest.name}, ${formatKb(largest.size)}.` : "";
    throw new Error(`An image of ${formatKb(bytes.length)} is not supported.${limit}`);
  }
  const { name, settings, geometry, type, size } = best;
  const note =
    size > bytes.length
      ? `The image has ${formatKb(bytes.length)}, the nearest disc is ${name}, ${formatKb(size)}.`
      : "";
  return { settings: normalizeDiscSettings(settings), memory: readAlxImage(geometry, type, bytes), note };
}

/**
 * All discs of a file, at least one.
 * @param {Uint8Array} bytes
 * @param {string} fileName gives the name to discs that have none; .img is an image, see writeDisc()
 * @param {{ name: string, settings: object }[]} [blanks] discs for an image; of equal ones
 *   the first is taken
 * @returns {{ name: string, settings: object, memory: Map<string, number[]>, note?: string }[]}
 *   note: what the user should know about the disc of an image
 */
export function readDiscs(bytes, fileName, blanks = []) {
  const fileTitle = fileName.replace(/\.\w+$/, "").replaceAll("_", " ").trim() || "Disc";
  if (/\.img$/i.test(fileName)) return [{ name: fileTitle, ...readImage(bytes, blanks) }];
  const discs = readDupeDiscs(readDupeFile(bytes));
  if (!discs.length) throw new Error("There are no CD Disks in this file.");
  return discs.map(({ name, settings, color, memory }, i) => ({
    name: name || (i ? `${fileTitle} ${i + 1}` : fileTitle),
    settings: normalizeDiscSettings({ ...settings, color: color ?? getDefaultColor(settings) }),
    memory
  }));
}

/**
 * @param {{ name: string, settings: object, memory: Map<string, number[]> }} disc
 * @param {"txt"|"json"|"img"} format
 * @returns {Uint8Array}
 */
export function writeDisc({ name, settings, memory }, format) {
  if (format === "img") {
    const geometry = getDiscGeometry(settings);
    return createAlxImage(geometry, findAlxDiscType(geometry, getDiscGeometry), memory);
  }
  const dupe = createDiscDupe({ name, settings, color: getPaint(settings), memory });
  if (format === "txt") return encodeDupe(dupe);
  if (format === "json") return new TextEncoder().encode(JSON.stringify(dupe));
  throw new Error(`Unknown format of a disc: ${format}`);
}
