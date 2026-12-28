// js/libs/alx_pc/disc_layout.js
// What is where on a disc of ALX PC: the file system WCD (alx_pc/cd/wcd_fs). Its files are one
// right after another with no zeros between them, so only the folders tell where one starts.

import { BYTES_PER_CELL, getCellText } from "./cells.js";

const SIGNATURE = 0x55cd;
const HEADER_CELLS = 14; // WCD_Rsv
const ENTRY_CELLS = 8; // of a file or a folder; all folders are right after the header
const FOLDER = 0x10; // attribute

/**
 * @param {{ length: number, read: (cell: number) => number }} area sectors as ALX PC numbers them
 * @returns {{ parts: { group: string, name: string, cell: number }[], describe: (cell: number) =>
 *   string, files: { starts: number[], end: number } }|null} parts: places to go to; files: the
 *   cells where folders and files start, in their order, and the one after the last file. It is a
 *   start too if something is there: a drive writes whole sectors, so the last one is filled up with
 *   what was in its buffer, the same cells of the sector before.
 *   Null: there is no WCD.
 */
export function readDiscLayout(area) {
  const read = (cell) => area.read(cell);
  if (read(HEADER_CELLS - 1) >>> 16 !== SIGNATURE) return null;
  const foldersEnd = Math.min(area.length, read(12) & 0xffff);

  const pieces = []; // { path, isFolder, start, end }
  const add = (path, isFolder, entry) => {
    const size = Math.ceil((read(entry + 6) >>> 0) / BYTES_PER_CELL);
    const start = read(entry + 7);
    // An empty file has no place, a damaged entry can name any
    if (!size || start < HEADER_CELLS || start + size > area.length) return;
    pieces.push({ path, isFolder, start, end: start + size });
  };
  // The first entry is the root folder itself. Others that are found on the way are added to the same list
  add("/", true, HEADER_CELLS);
  const seen = new Set(); // entries; damaged folders can have the same ones
  for (const { path, isFolder, start, end } of pieces) {
    if (!isFolder) continue;
    for (let entry = start; entry + ENTRY_CELLS <= Math.min(end, foldersEnd); entry += ENTRY_CELLS) {
      if (seen.has(entry)) continue;
      seen.add(entry);
      const name = getCellText([read(entry), read(entry + 1), read(entry + 2) & 0xffff]);
      if (name === "." || name === "..") continue;
      const extension = getCellText([read(entry + 3) & 0xffffff]);
      const isSubfolder = Boolean((read(entry + 3) >>> 24) & FOLDER);
      const fullName = `${path}${name}${extension ? `.${extension}` : ""}`;
      add(isSubfolder ? `${fullName}/` : fullName, isSubfolder, entry);
    }
  }

  const filesEnd = pieces.reduce((last, { end }) => Math.max(last, end), foldersEnd);
  const starts = new Set(pieces.map(({ start }) => start));
  if (read(filesEnd)) starts.add(filesEnd);

  const label = getCellText([8, 9, 10, 11].map(read)).trim();
  const title = `WCD${label ? ` "${label}"` : ""}`;
  const getName = (path) => (path === "/" ? "/ (root folder)" : path);
  const parts = [{ group: title, name: "Header", cell: 0 }];
  pieces.sort((a, b) => (a.path < b.path ? -1 : 1));
  for (const { path, start } of pieces) parts.push({ group: title, name: getName(path), cell: start });
  if (read(filesEnd)) parts.push({ group: title, name: "After the last file", cell: filesEnd });

  const describe = (cell) => {
    if (cell < HEADER_CELLS) return "header";
    if (cell >= filesEnd) return "after the last file";
    const piece = pieces.find(({ start, end }) => cell >= start && cell < end);
    return piece ? getName(piece.path) : "not in any file";
  };
  return {
    parts,
    describe: (cell) => `${title}: ${describe(cell)}`,
    files: { starts: [...starts].sort((a, b) => a - b), end: filesEnd }
  };
}
