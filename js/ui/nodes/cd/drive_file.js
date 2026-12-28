// js/ui/nodes/cd/drive_file.js
// All saved drives in one .json file, and the way back from there. The game has no such file: a drive there is a dupe of many entities.

import { WIRE_VALUE_MAX, WIRE_VALUE_TYPES } from "../../../entities/gmod_wire_value.js";
import { ALX_DRIVES } from "../../../libs/alx_pc/drives.js";
import { PART_CLASSES } from "../../../libs/cd/layout.js";
import { getFreeName, isNameOf } from "../../common/dialog.js";
import { describeSaveError } from "../saved_lists.js";

const FILE_TYPE = "e2_js CD drives";
const MAX_FILE = 16 * 1024 * 1024; // a drive has about 3 KB
const MAX_PARTS = 200;
const MAX_TEXT = 3000; // of a constant, as its entity has it
const MAX_NAME = 200;
const MAX_NUMBER = 32768; // the size of a map of the game

const VALUE_CLASS = "gmod_wire_value";
// Settings of the parts beside those that all have. A file can come from anybody, so nothing else is taken from it
const SETTINGS = {
  [PART_CLASSES.prop]: {},
  [PART_CLASSES.lock]: {},
  [PART_CLASSES.ray]: { numbers: ["range", "track"], flags: ["localPosOutput"] },
  [PART_CLASSES.hydraulic]: { vectors: ["lpos1", "lpos2"], numbers: ["speed"], flags: ["fixed", "negate", "homeLengthOutput"] }
};
const FLAGS = ["solid", "entityOutput", "wirelinkOutput"];

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isVector = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const limit = (value) => Math.max(-MAX_NUMBER, Math.min(MAX_NUMBER, value));
const toText = (value, maxLength = MAX_NAME) => (typeof value === "string" || typeof value === "number" ? String(value).slice(0, maxLength) : "");

function readValues(values) {
  if (!Array.isArray(values)) return [];
  return values.filter(isObject).slice(0, WIRE_VALUE_MAX).map(({ name, type, value }) => ({
    name: toText(name),
    type: WIRE_VALUE_TYPES.some(({ id }) => id === type) ? type : "s",
    value: toText(value, MAX_TEXT)
  }));
}

function readConfig(className, config) {
  const { vectors = [], numbers = [], flags = [] } = SETTINGS[className];
  const result = {};
  const take = (keys, isRight, convert = (value) => value) => {
    for (const key of keys) {
      if (config[key] === undefined) continue;
      if (!isRight(config[key])) throw new Error(`the setting "${key}" of a part is wrong`);
      result[key] = convert(config[key]);
    }
  };
  // The window needs all of them. A hydraulic has no place of its own, it is where its ends are
  for (const key of className === PART_CLASSES.hydraulic ? vectors : ["pos", "angles"]) result[key] = [0, 0, 0];
  take(["pos", "angles", ...vectors], isVector, (vector) => vector.map(limit));
  take(numbers, (value) => value === null || (Number.isFinite(value) && value >= 0), (value) => value && limit(value));
  take([...FLAGS, ...flags], (value) => typeof value === "boolean");
  if (config.model !== undefined) result.model = toText(config.model);
  if (className === PART_CLASSES.prop && config.collider) { // a prop of a custom size
    const [min, max] = [config.collider.min, config.collider.max].map((corner) => (isVector(corner) ? corner.map(limit) : []));
    if (!min.length || !max.length || min.some((value, i) => value >= max[i])) throw new Error("the size of a part is wrong");
    result.collider = { type: "box", min, max };
  }
  return result;
}

/**
 * A drive with nothing but what is known, its parts are numbered. It fails if something in it makes no sense.
 * @param {*} drive from a file or from the library
 * @returns {{ name: string, preset: string|null, parts: object[] }}
 */
export function normalizeDrive(drive) {
  if (!isObject(drive) || !Array.isArray(drive.parts)) throw new Error("this is not a drive");
  if (drive.parts.length > MAX_PARTS) throw new Error("it has too many parts");
  const ids = new Map(); // id in the file -> part
  const ends = []; // [part, its settings in the file]
  const parts = [];
  for (const part of drive.parts) {
    const className = part?.className;
    if (!isObject(part?.config) || !(className === VALUE_CLASS || Object.hasOwn(SETTINGS, className))) throw new Error("it has a part that is not known");
    if (className === VALUE_CLASS && parts.some((other) => other.className === VALUE_CLASS)) continue; // a drive has one
    const config = className === VALUE_CLASS ? { values: readValues(part.config.values) } : readConfig(className, part.config);
    const normal = { id: String(parts.length + 1), className, label: toText(part.label) || className, config };
    parts.push(normal);
    ids.set(part.id, normal);
    if (className === PART_CLASSES.hydraulic) ends.push([normal, part.config]);
  }
  const findEnd = (id, wanted) => (ids.get(id)?.className === wanted ? ids.get(id).id : null);
  for (const [{ config }, { ent1, ent2 }] of ends) {
    Object.assign(config, { ent1: findEnd(ent1, PART_CLASSES.ray), ent2: findEnd(ent2, PART_CLASSES.prop) });
  }
  const preset = ALX_DRIVES.some(({ name }) => name === drive.preset) ? drive.preset : null;
  return { name: toText(drive.name).trim() || "CD Drive", preset, parts };
}

/** @param {{ name: string }[]} drives of SavedLibrary @returns {string} */
export const packDrives = (drives) => JSON.stringify({ type: FILE_TYPE, drives: drives.map(normalizeDrive) }, null, 2);

const getContent = ({ preset, parts }) => JSON.stringify([preset, parts]);

/** Is this drive saved already, with its name or with one that it has got here before? */
const isSaved = (library, drive) =>
  library.get("drives").some((saved) => isNameOf(drive.name, saved.name) && getContent(normalizeDrive(saved)) === getContent(drive));

async function readDrives(file) {
  if (file.size > MAX_FILE) throw new Error("It is too big.");
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("This is not a .json file.");
  }
  if (!Array.isArray(data?.drives) || !data.drives.length) throw new Error("There are no CD drives in it.");
  return data.drives;
}

/**
 * Saves all drives of some files in the library. None that is there gets replaced, as in loadDiscFiles().
 * @param {import("./saved_library.js").SavedLibrary} library
 * @param {File[]} files
 * @returns {Promise<{ drives: number, renamed: string[], same: number, problems: string[] }>} for describeLoaded()
 */
export async function loadDriveFiles(library, files) {
  const result = { drives: 0, renamed: [], same: 0, problems: [] };
  for (const file of files) {
    let found;
    try {
      found = await readDrives(file);
    } catch (err) {
      result.problems.push(`${file.name}: ${err.message}`);
      continue;
    }
    for (const entry of found) {
      let drive;
      try {
        drive = normalizeDrive(entry);
      } catch (err) {
        result.problems.push(`"${toText(entry?.name) || file.name}" is not loaded: ${err.message}.`);
        continue;
      }
      if (isSaved(library, drive)) {
        result.same += 1;
        continue;
      }
      const name = getFreeName(drive.name, library.get("drives").map((saved) => saved.name));
      try {
        await library.save("drives", { ...drive, name });
      } catch (err) {
        result.problems.push(describeSaveError(err));
        return result; // the next ones would have no room either
      }
      result.drives += 1;
      if (name !== drive.name) result.renamed.push(name);
    }
  }
  return result;
}
