// js/ui/nodes/cd/disc_archive.js
// All saved discs or templates in one .zip file, each as a file that "Load from File" takes after unpacking, and the way back from such files.

import { toFileNamePart } from "../../../circuit/blueprint_file.js";
import { writeDisc } from "../../../circuit/disc_files.js";
import { hasDiscData, normalizeDiscSettings, packSectors } from "../../../libs/cd/disc.js";
import { createZip, readZip } from "../../../libs/zip.js";
import { getFreeName, isNameOf } from "../../common/dialog.js";
import { describeSaveError, getFreePath } from "../saved_lists.js";

const MB = 1024 * 1024;
// Unpacked. The largest disc that beams can fill (model Huge, density 1, inner radius 0) has 66 MB as an image and 272 MB as JSON with
// whole numbers, 429 MB with long fractions. A full disc of ALX PC has 7 MB as JSON.
const MAX_FILE = 512 * MB;
const MAX_UNPACKED = 2048 * MB; // of all files in a .zip, they are read one after another

/** What a saved entry has on it: templates are empty discs. */
const loadData = async (library, kind, name) => (kind === "discs" ? library.loadDiscData(name) : new Map());

/**
 * @param {import("./saved_library.js").SavedLibrary} library
 * @param {"discs"|"templates"} kind
 * @param {{ write: (disc: object, format: string) => Promise<Uint8Array>|Uint8Array, format: "txt"|"json"|"img", onProgress?: (number: number, count: number) => void }} options
 *   onProgress: called before each disc, a full one takes up to a second
 * @returns {Promise<Uint8Array>} it fails if one of them cannot be read
 */
export async function packSaved(library, kind, { write, format, onProgress = () => {} }) {
  const discs = [...library.get(kind)], taken = new Set(), files = [];
  for (const [i, { name, settings, updatedAt = Date.now() }] of discs.entries()) {
    onProgress(i + 1, discs.length);
    const memory = await loadData(library, kind, name);
    let content;
    try {
      content = await write({ name, settings, memory }, format);
    } catch (err) {
      throw new Error(`"${name}": ${err?.message || err}`, { cause: err });
    }
    files.push({ path: getFreePath(toFileNamePart(name) || "disc", format, taken), content, date: new Date(updatedAt) });
  }
  return createZip(files);
}

/** What is on a disc, for comparing: sectors with nothing but zeros are the same as none. */
const getContent = (memory) =>
  JSON.stringify(Object.entries(packSectors(memory)).filter(([, block]) => block.length).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Dupes do not keep every color, so that does not make another disc. */
function isSameShape(a, b) {
  const [one, other] = [normalizeDiscSettings(a), normalizeDiscSettings(b)];
  return ["model", "precision", "iradius", "skin"].every((key) => one[key] === other[key]);
}

const isSameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);

/**
 * Is this disc saved already, with its name or with one that it has got here before?
 * @param {Uint8Array|null} image the file, if it is an image: it does not have all of its disc, so the saved one has to give the same image
 */
async function isSaved(library, kind, { name, settings, memory }, image) {
  const content = image ? "" : getContent(memory);
  for (const saved of [...library.get(kind)]) {
    if (!isNameOf(name, saved.name) || !(image || isSameShape(saved.settings, settings))) continue;
    const disc = { ...saved, memory: await loadData(library, kind, saved.name) };
    if (image ? isSameBytes(writeDisc(disc, "img"), image) : getContent(disc.memory) === content) return true;
  }
  return false;
}

/** @typedef {{ path: string, size: number, read: () => Promise<Uint8Array> }} DiscFile */

/** The files with discs in a .zip. @param {Uint8Array} bytes @returns {DiscFile[]} */
function listZipped(bytes) {
  const files = readZip(bytes, { maxSize: MAX_UNPACKED })
    .filter(({ path }) => /[^/]\.(txt|json|img)$/i.test(path) && !path.startsWith("__MACOSX/")); // macOS adds copies
  if (!files.length) throw new Error("There are no discs in it.");
  return files;
}

export const isArchive = (fileName) => /\.zip$/i.test(fileName);

/**
 * Saves all discs of some files in the library, empty ones as templates. None that is there gets replaced: another disc with the same name gets a new one, and
 * the same disc is left out.
 * @param {import("./saved_library.js").SavedLibrary} library
 * @param {File[]} chosen dupes, images and .zip files with them
 * @param {{ readDiscs: (bytes: Uint8Array, fileName: string, blanks: object[]) => Promise<object[]>|object[], blanks: object[],
 *   onProgress?: (number: number, count: number) => void }} options readDiscs, blanks: see disc_files.js
 * @returns {Promise<{ discs: number, templates: number, renamed: string[], same: number, problems: string[] }>} discs, templates: how many are new, renamed: their new names,
 *   problems: files that cannot be read, or that there was no more room
 */
export async function loadDiscFiles(library, chosen, { readDiscs, blanks, onProgress = () => {} }) {
  const result = { discs: 0, templates: 0, renamed: [], same: 0, problems: [] };
  const addProblem = (fileName, err) => result.problems.push(`${fileName}: ${err?.message || err}`);
  const files = [];
  for (const file of chosen) {
    const read = async () => new Uint8Array(await file.arrayBuffer());
    try {
      if (isArchive(file.name)) files.push(...listZipped(await read()));
      else files.push({ path: file.name, size: file.size, read });
    } catch (err) {
      addProblem(file.name, err);
    }
  }

  for (const [i, { path, size, read }] of files.entries()) {
    onProgress(i + 1, files.length);
    const fileName = path.split("/").pop();
    let bytes, discs;
    try {
      if (size > MAX_FILE) throw new Error("It is too big.");
      bytes = await read();
      discs = await readDiscs(bytes, fileName, blanks);
    } catch (err) {
      addProblem(fileName, err);
      continue;
    }
    for (const disc of discs) {
      const kind = hasDiscData(disc.memory) ? "discs" : "templates";
      try {
        if (await isSaved(library, kind, disc, /\.img$/i.test(fileName) ? bytes : null)) {
          result.same += 1;
          continue;
        }
        const name = getFreeName(disc.name, library.get(kind).map((saved) => saved.name));
        if (kind === "discs") await library.saveDisc({ ...disc, name });
        else await library.save("templates", { name, settings: disc.settings });
        result[kind] += 1;
        if (name !== disc.name) result.renamed.push(name);
      } catch (err) {
        result.problems.push(describeSaveError(err));
        return result; // the next ones would have no room either
      }
    }
  }
  return result;
}
