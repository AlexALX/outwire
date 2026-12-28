// js/ui/nodes/memory/memory_edit.js
// What typed or pasted text means for the cells of a memory.

import { BYTES_PER_CELL, getCellBytes, getCellNumber } from "../../../libs/alx_pc/cells.js";

/** A number typed by the user, also as 0x...; with a dot or a comma. Null: not a number. */
export function parseCellValue(text) {
  const clean = text.trim();
  const [, minus, hex] = /^(-?)0x([0-9a-f]+)$/i.exec(clean) ?? [];
  const value = hex ? Number.parseInt(hex, 16) * (minus ? -1 : 1) : Number(clean.replace(",", "."));
  return clean && Number.isFinite(value) ? value : null;
}

/** Numbers separated by commas, semicolons, spaces or lines. Null: something else. */
export function parseCellValues(text) {
  const values = text.split(/[\s,;]+/).filter(Boolean).map(parseCellValue);
  return values.length && !values.includes(null) ? values : null;
}

/** Bytes written as HEX, with or without spaces. Null: something else. */
export function parseBytes(text) {
  const digits = text.replace(/0x|[\s,;]/gi, "");
  if (!digits || digits.length % 2 || /[^0-9a-f]/i.test(digits)) return null;
  return digits.match(/../g).map((byte) => Number.parseInt(byte, 16));
}

/**
 * New numbers of the cells when some of their bytes are replaced.
 * @param {{ read: (cell: number) => number, isSigned?: boolean }} source
 *   isSigned: the numbers have a sign; otherwise only cells that were below zero keep it
 * @param {number} first index of the first byte
 * @param {number[]} bytes
 * @returns {Map<number, number>} cell -> number
 */
export function replaceBytes({ read, isSigned = false }, first, bytes) {
  const cells = new Map(); // cell -> its bytes
  bytes.forEach((byte, i) => {
    const cell = Math.floor((first + i) / BYTES_PER_CELL);
    if (!cells.has(cell)) cells.set(cell, getCellBytes(read(cell)));
    cells.get(cell)[(first + i) % BYTES_PER_CELL] = byte;
  });
  return new Map(
    Array.from(cells, ([cell, parts]) => [cell, getCellNumber(parts, isSigned || read(cell) < 0)])
  );
}
