// js/ui/common/user_files_input.js
// What the user picks or drops into the window "Files and Sounds": files, folders and zip files become files with their paths there.

import { getFileType, isDataFile, isSoundFile } from "../../libs/files.js";
import { readZip } from "../../libs/zip.js";

const MAX_UNPACKED = 300 * 1024 * 1024; // of one zip file, sounds are big

/** The lists of the window. root: their folder in UserFiles, start: what is before the paths in the folders of the game */
export const KINDS = {
  files: { root: "e2files/", start: /^(?:.*?\/)?e2files\//i, isAllowed: isDataFile },
  starfall: { root: "sf_filedata/", start: /^(?:.*?\/)?sf_filedata\//i, isAllowed: isDataFile },
  sounds: { root: "sound/", start: /^(?:.*?\/)?sound\//i, isAllowed: isSoundFile }
};

/** @typedef {{ path: string, size: number, read: () => Promise<Uint8Array> }} PickedFile path: as it was picked, with its folders */

/** A path without empty names, spaces around them and signs that no file has. "" if it leads out of its folder. */
export function cleanPath(path) {
  const names = path.replaceAll("\\", "/").split("/").map((name) => name.replace(/[\x00-\x1f<>:"|?*]/g, "").trim()).filter((name) => name && name !== ".");
  return names.some((name) => name.includes("..")) ? "" : names.join("/");
}

const fromFile = (file, path = file.webkitRelativePath || file.name) => ({
  path, size: file.size, read: async () => new Uint8Array(await file.arrayBuffer())
});

/** @param {File[]} files from a field */
export const fromFiles = (files) => files.map((file) => fromFile(file));

async function readEntry(entry) {
  const path = entry.fullPath.replace(/^\//, "");
  if (entry.isFile) return [fromFile(await new Promise((resolve, reject) => entry.file(resolve, reject)), path)];
  const reader = entry.createReader(), found = [];
  for (;;) {
    const entries = await new Promise((resolve, reject) => reader.readEntries(resolve, reject)); // only some at once
    if (!entries.length) return found;
    for (const child of entries) found.push(...await readEntry(child));
  }
}

/** Call it at once in the event "drop", later the browser does not say any more what it was. @returns {Promise<PickedFile[]>} */
export function fromDrop({ items, files }) {
  const entries = [...items].map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return Promise.resolve(fromFiles([...files]));
  return Promise.all(entries.map(readEntry)).then((lists) => lists.flat());
}

/** Zip files are opened, their files get the folder in which the zip file is. */
async function unpack(picked) {
  const files = [];
  for (const file of picked) {
    if (getFileType(file.path) !== "zip") {
      files.push(file);
      continue;
    }
    const folder = file.path.slice(0, file.path.lastIndexOf("/") + 1);
    for (const entry of readZip(await file.read(), { maxSize: MAX_UNPACKED })) files.push({ ...entry, path: folder + entry.path });
  }
  return files;
}

/**
 * Finds out what can be added, and under which paths.
 * @param {PickedFile[]} picked
 * @param {{ kind: keyof typeof KINDS, folder?: string }} place folder: below the root, with "/" at its end
 * @returns {Promise<{ files: PickedFile[], refused: string[] }>} files: with the paths of UserFiles. refused: of a type that is not allowed
 */
export async function preparePicked(picked, { kind, folder = "" }) {
  const { root, start, isAllowed } = KINDS[kind], files = new Map(), refused = [];
  for (const file of await unpack(picked)) {
    const path = cleanPath(file.path.replaceAll("\\", "/").replace(start, ""));
    if (path && isAllowed(path)) files.set(path.toLowerCase(), { ...file, path: root + folder + path });
    else refused.push(file.path);
  }
  return { files: [...files.values()], refused };
}
