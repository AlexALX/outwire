// js/ui/nodes/blueprints/blueprint_archive.js
// Files with blueprints on their way into the lists of the user, and all saved ones as one .zip file. In there each kind has a folder,
// so that parts come back as parts, and in it are the folders of the user.

import { readBlueprint } from "../../../circuit/blueprint.js";
import { stringifyBlueprint, stripBlueprintExtension, toFileNamePart } from "../../../circuit/blueprint_file.js";
import { isDupe } from "../../../circuit/dupe/dupe_circuit.js";
import { readFileCircuit } from "../../../circuit/dupe/dupe_file.js";
import { decodeDupe, isDupeFile } from "../../../libs/advdupe2.js";
import { createZip, isZip, readZip } from "../../../libs/zip.js";
import { getFreeName, isNameOf } from "../../common/dialog.js";
import { cleanFolderPath } from "../../common/folder_tree.js";
import { describeSaveError, getFreePath } from "../saved_lists.js";
import { BLUEPRINT_KINDS } from "./saved_blueprints.js";

const MB = 1024 * 1024;
const MAX_FILE = 512 * MB; // unpacked. A computer has 7 MB, the largest disc that beams can fill up to 429 MB
const MAX_UNPACKED = 2048 * MB; // of all files in a .zip, they are read one after another

/**
 * @param {import("./saved_blueprints.js").SavedBlueprints} library
 * @param {import("./saved_blueprints.js").Kind} kind
 * @param {string} [folder] with "/" at its end, "": all of them
 * @returns {Promise<Uint8Array>} a .zip with what is in the folder, which is in there too, so it comes back into the same one. It fails if one of them cannot be read
 */
export async function packBlueprints(library, kind, folder = "") {
  const taken = new Set(), files = [];
  for (const { name, updatedAt } of library.get(kind).filter((saved) => saved.name.startsWith(folder))) {
    const names = (cleanFolderPath(name) || "blueprint").split("/").map((part) => toFileNamePart(part) || "blueprint");
    const path = getFreePath([kind, ...names].join("/"), "json", taken);
    files.push({ path, content: stringifyBlueprint(await library.open(kind, name)), date: new Date(updatedAt) });
  }
  return createZip(files);
}

/**
 * @typedef {{ fileName: string, kind: string|null, size: number, readText?: () => Promise<string>, dupeBytes?: Uint8Array }} BlueprintFile
 *   kind: what its folders say. dupeBytes instead of readText: it is an AdvDupe2 file of the game
 */

/**
 * The blueprints in what the user has picked, nothing is read of those in a .zip yet.
 * @param {File} file .json or .zip, or .txt of AdvDupe2
 * @returns {Promise<BlueprintFile[]>} at least one
 */
export async function listBlueprints(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const decode = (data) => new TextDecoder().decode(data);
  if (isDupeFile(bytes)) return [{ fileName: file.name, kind: null, size: bytes.length, dupeBytes: bytes }];
  if (!isZip(bytes)) return [{ fileName: file.name, kind: null, size: bytes.length, readText: async () => decode(bytes) }];
  const found = readZip(bytes, { maxSize: MAX_UNPACKED })
    .filter(({ path }) => /[^/]\.json$/i.test(path) && !path.startsWith("__MACOSX/")); // macOS adds copies
  if (!found.length) throw new Error("There are no blueprints in it.");
  return found.map(({ path, size, read }) => {
    const folders = path.split("/"), fileName = folders.pop();
    // With one blueprint in it the file is that one, whatever it is called inside
    return {
      fileName: found.length === 1 ? file.name : fileName,
      kind: folders.find((folder) => Object.hasOwn(BLUEPRINT_KINDS, folder)) ?? null,
      size,
      readText: async () => decode(await read())
    };
  });
}

/** @returns {object|null} null: it is something else */
function parseDupe(text) {
  if (!text.includes('"Entities"')) return null;
  try {
    const data = JSON.parse(text);
    return isDupe(data) ? data : null;
  } catch {
    return null; // whoever reads it as a blueprint says what is wrong
  }
}

/**
 * @param {BlueprintFile} file
 * @param {Map<string, Function>} entityClasses
 * @returns {Promise<{ name: string, blueprint: object, dupe?: object, dupeFile?: { name: string, bytes: Uint8Array } }>} name: for the lists, with
 *   its folders. dupe: the blueprint was made of this one, and that is in dupeFile. It fails if this is no blueprint
 */
export async function readBlueprintFile({ fileName, size, readText, dupeBytes }, entityClasses) {
  if (size > MAX_FILE) throw new Error("It is too big.");
  const text = dupeBytes ? "" : await readText();
  const data = dupeBytes ? decodeDupe(dupeBytes) : parseDupe(text); // the game can write a dupe as JSON too
  if (data) {
    const name = cleanFolderPath(stripBlueprintExtension(fileName).replace(/\.txt$/i, "")) || "AdvDupe2";
    const dupeFile = { name: fileName, bytes: dupeBytes ?? new TextEncoder().encode(text) };
    return { name, blueprint: readFileCircuit(data, dupeFile, entityClasses, name).blueprint, dupe: data, dupeFile };
  }
  const { info } = readBlueprint(text);
  return { name: cleanFolderPath(info.name || stripBlueprintExtension(fileName)) || "Blueprint", blueprint: JSON.parse(text) };
}

/** What makes it another blueprint, its name does not. */
const getContent = ({ info, ...blueprint }) => JSON.stringify([{ ...info, name: "" }, blueprint]);

/** Is it saved already, with its name or with one that it has got here before? */
async function isSaved(library, kind, name, blueprint) {
  const content = getContent(blueprint);
  for (const saved of [...library.get(kind)]) {
    if (isNameOf(name, saved.name) && getContent(await library.open(kind, saved.name)) === content) return true;
  }
  return false;
}

/**
 * Saves blueprints of files in the lists. None that is there gets replaced: another one with the same name gets a new name, and the
 * same one is left out.
 * @param {import("./saved_blueprints.js").SavedBlueprints} library
 * @param {BlueprintFile[]} files
 * @param {{ kind: import("./saved_blueprints.js").Kind, entityClasses: Map<string, Function>, onProgress?: (number: number, count: number) => void }} options
 *   kind: of those that are in no folder of a kind
 * @returns {Promise<{ circuits: number, parts: number, renamed: string[], same: number, problems: string[] }>} for describeLoaded()
 */
export async function loadBlueprints(library, files, { kind: usualKind, entityClasses, onProgress = () => {} }) {
  const result = { circuits: 0, parts: 0, renamed: [], same: 0, problems: [] };
  for (const [i, file] of files.entries()) {
    onProgress(i + 1, files.length);
    const kind = file.kind ?? usualKind;
    let found;
    try {
      found = await readBlueprintFile(file, entityClasses);
    } catch (err) {
      result.problems.push(`${file.fileName}: ${err?.message || err}`);
      continue;
    }
    try {
      if (await isSaved(library, kind, found.name, found.blueprint)) {
        result.same += 1;
        continue;
      }
      const name = getFreeName(found.name, library.get(kind).map((saved) => saved.name));
      await library.save(kind, name, found.blueprint);
      result[kind] += 1;
      if (name !== found.name) result.renamed.push(name);
    } catch (err) {
      result.problems.push(describeSaveError(err));
      return result; // the next ones would have no room either
    }
  }
  return result;
}
