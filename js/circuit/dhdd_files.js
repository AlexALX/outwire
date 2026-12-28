// js/circuit/dhdd_files.js
// Files with the memory of DHDDs: dupes of AdvDupe2, the same dupes as JSON, and images with nothing but the bytes. A full hard drive
// takes some seconds, so the page does it through device_tasks.js.

import { fillHddDupe, readHddBanks } from "../libs/alx_pc/hdd_dupe.js";
import { createCellImage } from "../libs/alx_pc/cells.js";
import { decodeDupe, encodeDupe, readDupeFile } from "../libs/advdupe2.js";
import { createDhddDupe } from "../libs/dhdd_dupe.js";

/** All banks one after another. */
function createImage(banks) {
  const parts = banks.map(({ cells }) => createCellImage((cell) => cells[cell], cells.length));
  const image = new Uint8Array(parts.reduce((size, { length }) => size + length, 0));
  let at = 0;
  for (const part of parts) {
    image.set(part, at);
    at += part.length;
  }
  return image;
}

/**
 * @param {{ banks: import("../libs/dhdd_dupe.js").DhddData[], name?: string, device?: { template: Uint8Array, codes: object, name?: string }|null }} memory
 *   name: of the only bank, device: the dupe of ALX PC that gets the banks, see fillHddDupe()
 * @param {"txt"|"json"|"img"} format
 * @returns {Uint8Array}
 */
export function writeDhdds({ banks, name = "", device = null }, format) {
  if (format === "img") return createImage(banks);
  const dupe = device ? fillHddDupe(decodeDupe(device.template), banks, device) : createDhddDupe(banks[0], name);
  if (format === "txt") return encodeDupe(dupe);
  if (format === "json") return new TextEncoder().encode(JSON.stringify(dupe));
  throw new Error(`Unknown format of a DHDD: ${format}`);
}

/** Memories of the DHDDs in a dupe, at least one. @param {Uint8Array} bytes @returns {import("../libs/dhdd_dupe.js").DhddData[]} */
export function readDhdds(bytes) {
  const banks = readHddBanks(readDupeFile(bytes));
  if (!banks.length) throw new Error("There are no DHDDs in this file.");
  return banks;
}

