// js/libs/alx_pc/cells.js
// How ALX PC keeps bytes in the cells of discs and hard drives (alx_pc/shared/_main_, str2byte
// and byte2str): four in each cell, the lowest one first. Wiremod counts a cell as one byte.

export const BYTES_PER_CELL = 4;

/** The four bytes of a cell. */
export function getCellBytes(value) {
  return [0, 8, 16, 24].map((shift) => (value >>> shift) & 0xff);
}

/** The text in cells, as names are kept: without the zeros after it. */
export function getCellText(numbers) {
  const bytes = numbers.flatMap(getCellBytes).filter(Boolean);
  return new TextDecoder().decode(Uint8Array.from(bytes));
}

/** The number of four bytes. The same bytes are a number below zero if it has a sign. */
export function getCellNumber([a, b, c, d], isSigned = false) {
  const value = a | (b << 8) | (c << 16) | (d << 24);
  return isSigned ? value : value >>> 0;
}

/** Does a number survive in 4 bytes? Wiremod keeps any number, and bit operations give negative ones. */
export const fitsCell = (value) => value === value >>> 0 || value === (value | 0);

/**
 * All bytes of a memory one after another.
 * @param {(cell: number) => number} read
 */
export function createCellImage(read, length) {
  const image = new DataView(new ArrayBuffer(length * BYTES_PER_CELL));
  for (let cell = 0; cell < length; cell += 1) image.setUint32(cell * BYTES_PER_CELL, read(cell), true);
  return new Uint8Array(image.buffer);
}

/**
 * The numbers of an image, without zeros.
 * @param {Uint8Array} image
 * @param {boolean} [isSigned] see getCellNumber()
 * @returns {Map<number, number>} cell -> number
 */
export function readCellImage(image, isSigned = false) {
  const cells = new Map();
  for (let start = 0; start < image.length; start += BYTES_PER_CELL) {
    const value = getCellNumber(image.subarray(start, start + BYTES_PER_CELL), isSigned);
    if (value) cells.set(start / BYTES_PER_CELL, value);
  }
  return cells;
}
