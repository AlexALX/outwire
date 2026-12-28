// js/ui/editor/files/export_files.js
// What the window "Export" gives to the user: codes with their paths. This file knows nothing of the page, export_files_modal.js asks.

import { extractHeaderMeta, normalizeIncludeKey } from "../../../expression2/base/preprocessor.js";
import { normalizeText } from "../../../libs/text_hash.js";
import { createZip } from "../../../libs/zip.js";
import { suggestPath } from "./code_files.js";
import { readIncludeFiles } from "../expression2/include_files.js";

/** @typedef {"file"|"includes"|"tabs"|"saved"|"all"} ExportKind "file": the shown tab, "includes": with all that it includes */
/** @typedef {{ path: string, code: string, date?: Date }} ExportedFile date: when the user has saved it */
/** @typedef {{ files: import("./code_files.js").CodeFiles, tabs: import("../tabs/editor_tabs.js").EditorTabs }} ExportSource */

/** The tabs with something in them. */
export const listFilledTabs = (tabs) => tabs.list.filter((tab) => !tab.isBlank);

/** What the user has saved. */
export const listSaved = (files) => files.list().filter(({ state }) => state !== "site");

/** A path for the code of a tab. One without a file is called as its tab and is in no folder. */
export function getTabPath(tab) {
  if (tab.path) return tab.path;
  const name = tab.title === "untitled" ? extractHeaderMeta(tab.code ?? "").name : "";
  return `${suggestPath((name || tab.title).replace(/\.(txt|e2)$/i, ""))}.txt`;
}

async function readFile(path, files) {
  const code = await files.read(path);
  if (code === null) throw new Error(`There is no file "${path}" any more`);
  return normalizeText(code);
}

const readTab = async (tab, files) => ({ path: getTabPath(tab), code: tab.code ?? await readFile(tab.path, files) });

const readListed = (list, files) => Promise.all(list.map(async ({ path, updatedAt }) => ({
  path, code: await readFile(path, files), ...(updatedAt ? { date: new Date(updatedAt) } : {})
})));

/** A file and all that it includes, also through others: from their tabs, or as they are saved. */
async function readWithIncludes(tab, { files, tabs }) {
  const main = await readTab(tab, files), list = new Map([[main.path.toLowerCase(), main]]), missing = new Set();
  let problem = null; // readIncludeFiles() leaves out what cannot be read
  await readIncludeFiles(main.code, async (include) => {
    const key = normalizeIncludeKey(include), path = files.find(key)?.path ?? key;
    const known = list.get(path.toLowerCase());
    if (known) return known.code;
    const code = tabs.find(path)?.code ?? await files.read(path).catch((err) => {
      problem ??= err;
      throw err;
    });
    if (code === null) missing.add(path);
    else list.set(path.toLowerCase(), { path, code: normalizeText(code) });
    return code;
  });
  if (problem) throw problem;
  return { list: [...list.values()], missing: [...missing] };
}

/** Two tabs can have the same name: "chip.txt", "chip_2.txt". Files keep their paths. */
function makePathsUnique(list, isFile) {
  const used = new Set(list.filter(isFile).map(({ path }) => path.toLowerCase()));
  return list.map((file) => {
    if (isFile(file)) return file;
    let { path } = file;
    for (let n = 2; used.has(path.toLowerCase()); n++) path = file.path.replace(/\.txt$/, `_${n}.txt`);
    used.add(path.toLowerCase());
    return { ...file, path };
  });
}

/**
 * Reads what the user wants to export. Codes of tabs are as they are in the editor, saved or not, "saved" and "all" are the files. It
 * fails if one of them cannot be read: nobody would notice that it is not there.
 * @param {ExportKind} kind
 * @param {ExportSource} source
 * @returns {Promise<{ list: ExportedFile[], missing: string[] }>} missing: files that are included, but are not there
 */
export async function collectFiles(kind, { files, tabs }) {
  if (kind === "includes") return readWithIncludes(tabs.active, { files, tabs });
  if (kind === "file") return { list: [await readTab(tabs.active, files)], missing: [] };
  if (kind === "tabs") {
    const opened = listFilledTabs(tabs), list = await Promise.all(opened.map((tab) => readTab(tab, files)));
    const own = new Set(list.filter((_, index) => opened[index].path));
    return { list: makePathsUnique(list, (file) => own.has(file)), missing: [] };
  }
  return { list: await readListed(kind === "saved" ? listSaved(files) : files.list(), files), missing: [] };
}

/** Only one file is a text, several are a zip file with their folders. */
export const getExtension = (kind) => (kind === "file" ? ".txt" : ".zip");

const NAMES = { tabs: "e2_tabs", saved: "e2_saved", all: "e2_all" };

/** What the exported file is called at first, without the extension. */
export function suggestExportName(kind, tab) {
  return NAMES[kind] ?? getTabPath(tab).split("/").pop().replace(/\.(txt|e2)$/i, "");
}

/** The exported file. @param {ExportKind} kind @param {ExportedFile[]} list */
export async function makeExport(kind, list) {
  if (kind === "file") return new Blob([list[0].code], { type: "text/plain;charset=utf-8" });
  const zip = await createZip(list.map(({ path, code, date }) => ({ path, content: code, date })));
  return new Blob([zip], { type: "application/zip" });
}
