// js/libs/alx_pc/disc.js
// How ALX PC uses a disc (alx_pc/cd/wcd_fs): the sectors are numbered through all stacks.

import { BYTES_PER_BLOCK, getReachableSectors, sectorKey, sectorsOnTrack } from "../cd/disc.js";
import { BYTES_PER_CELL, fitsCell } from "./cells.js";

export const CELLS_PER_SECTOR = BYTES_PER_BLOCK;

export const getAlxSize = (sectors) => `${(sectors * CELLS_PER_SECTOR * BYTES_PER_CELL) / 1024} KB`;

/**
 * Stacks in use and the sectors in each of them.
 * @param {object} geometry see getDiscGeometry()
 * @param {object|null} type see findAlxDiscType(); without it the size is the limit of the layout
 */
function getAlxLayout(geometry, type) {
  const { sectors, stacks } = getReachableSectors(geometry);
  return { stacks, perStack: type ? type.sectors / stacks.length : sectors };
}

/**
 * How much really fits on a disc.
 * @param {number} written sectors with data
 */
export function getAlxDiscSummary(geometry, type, written = 0) {
  const { stacks, perStack } = getAlxLayout(geometry, type);
  const sectors = perStack * stacks.length;
  const lines = [
    `Type: ${type?.name ?? "unknown"}`,
    `Real size: ${type ? "" : "up to "}${getAlxSize(sectors)}`,
    `Sectors: ${sectors}${stacks.length > 1 ? ` (${perStack} per stack)` : ""}, ${getAlxSize(1)} each`
  ];
  if (written) lines.push(`Written: ${getAlxSize(written)} (${written} sectors)`);
  return lines.join("\n");
}

/** Number of a sector, or null if ALX PC does not use it. Its first cell is 512 times that. */
export function getAlxSectorNumber(geometry, type, { sector, track, stack }) {
  const { stacks, perStack } = getAlxLayout(geometry, type);
  const level = stacks.indexOf(stack);
  if (track < geometry.firstUsable || sector >= sectorsOnTrack(track)) return null;
  let number = sector;
  for (let before = geometry.firstUsable; before < track; before += 1) number += sectorsOnTrack(before);
  return level < 0 || number >= perStack ? null : level * perStack + number;
}

/** @returns {{ sector: number, track: number, stack: number }|null} null: there is no such number */
export function getAlxSectorPlace(geometry, type, number) {
  const { stacks, perStack } = getAlxLayout(geometry, type);
  if (number < 0 || number >= perStack * stacks.length) return null;
  let sector = number % perStack;
  let track = geometry.firstUsable;
  while (sector >= sectorsOnTrack(track)) {
    sector -= sectorsOnTrack(track);
    track += 1;
  }
  return { sector, track, stack: stacks[Math.floor(number / perStack)] };
}

/** All sectors that ALX PC uses, in the order of their numbers. */
export function getAlxSectorPlaces(geometry, type) {
  const { stacks, perStack } = getAlxLayout(geometry, type);
  const spots = [];
  for (let track = geometry.firstUsable; spots.length < perStack; track += 1) {
    const count = Math.min(sectorsOnTrack(track), perStack - spots.length);
    for (let sector = 0; sector < count; sector += 1) spots.push({ sector, track });
  }
  return { places: stacks.flatMap((stack) => spots.map((spot) => ({ ...spot, stack }))), stacks };
}

const SECTOR_BYTES = CELLS_PER_SECTOR * BYTES_PER_CELL;

/** How many bytes fit on a disc: the size of its image. */
export function getAlxByteSize(geometry, type) {
  const { stacks, perStack } = getAlxLayout(geometry, type);
  return perStack * stacks.length * SECTOR_BYTES;
}

/** The bytes of all sectors one after another, as ALX PC numbers them. Empty ones are zeros. */
export function createAlxImage(geometry, type, memory) {
  const image = new Uint8Array(getAlxByteSize(geometry, type));
  const view = new DataView(image.buffer);
  for (const [key, block] of memory) {
    const [sector, track, stack] = key.split(".").map(Number);
    const number = getAlxSectorNumber(geometry, type, { sector, track, stack });
    if (number === null) continue;
    block.forEach((value, i) => view.setUint32(number * SECTOR_BYTES + i * BYTES_PER_CELL, value, true));
  }
  return image;
}

/**
 * The sectors of an image that is not larger than the disc. Zeros are not written, and the
 * sign of a number is not known: the bytes are the same without it.
 * @param {Uint8Array} image
 * @returns {Map<string, number[]>}
 */
export function readAlxImage(geometry, type, image) {
  const memory = new Map();
  for (let start = 0; start < image.length; start += SECTOR_BYTES) {
    const bytes = new Uint8Array(SECTOR_BYTES);
    bytes.set(image.subarray(start, start + SECTOR_BYTES));
    const view = new DataView(bytes.buffer);
    const block = Array.from({ length: CELLS_PER_SECTOR }, (_, i) => view.getUint32(i * BYTES_PER_CELL, true));
    const length = block.findLastIndex(Boolean) + 1;
    if (!length) continue;
    const { sector, track, stack } = getAlxSectorPlace(geometry, type, start / SECTOR_BYTES);
    memory.set(sectorKey(sector, track, stack), block.slice(0, length));
  }
  return memory;
}

/** What createAlxImage() leaves out: written sectors that ALX PC does not use, and longer numbers. */
export function getImageLosses(geometry, type, memory) {
  const losses = { sectors: 0, numbers: 0 };
  for (const [key, block] of memory) {
    const [sector, track, stack] = key.split(".").map(Number);
    if (getAlxSectorNumber(geometry, type, { sector, track, stack }) === null) losses.sectors += 1;
    else losses.numbers += block.filter((value) => !fitsCell(value)).length;
  }
  return losses;
}
