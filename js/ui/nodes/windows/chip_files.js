// js/ui/nodes/windows/chip_files.js
// The files that a chip has: its code and what it has included, as in a dupe of the game.

import { compareWithFiles } from "../../editor/files/foreign_files.js";

/**
 * @param {{ code: string, main: string, includes: Map<string, string> }} chip main: path of its main file, "": it has none
 * @param {import("../../editor/files/code_files.js").CodeFiles} files
 */
export const listChipFiles = ({ code, main, includes }, files) => compareWithFiles([
  { path: main, code, isMain: true }, ...[...includes].map(([path, text]) => ({ path, code: text }))
], files);
