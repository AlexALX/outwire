// js/ui/nodes/windows/chip_files.js
// The files that a chip has: its code and what it has included, as in a dupe of the game.

import { compareWithFiles } from "../../editor/files/foreign_files.js";

/**
 * @param {{ code: string, main: string, includes: Map<string, string>, webNames?: string[] }} chip main: path of its main file, "": it has none,
 *   webNames: what it includes from the Internet
 * @param {import("../../editor/files/code_files.js").CodeFiles} files
 */
export async function listChipFiles({ code, main, includes, webNames = [] }, files) {
  const list = await compareWithFiles([{ path: main, code, isMain: true }, ...[...includes].map(([path, text]) => ({ path, code: text }))], files);
  return list.map((file) => (file.state === "missing" && webNames.includes(file.path) ? { ...file, state: "web" } : file));
}
