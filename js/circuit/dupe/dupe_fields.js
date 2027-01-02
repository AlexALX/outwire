// js/circuit/dupe/dupe_fields.js
// What a dupe says of an entity, to read and not to work with: its place in the game, and everything that is saved with it as lines of text.

import { listEntries } from "../../libs/advdupe2.js";
import { encodeByteText } from "../../libs/lua/byte_text.js";
import { readStarfallFiles, STARFALL_CHIP } from "../../libs/starfall_dupe.js";

const MAX_FIELDS = 200;
const MAX_TEXTS = 1024 * 1024; // letters of all fields of an entity: they are saved with the circuit
const MAX_BYTES = 64; // of a text that is none, more of them say nothing
const NO_TEXT = /[\0-\x08\x0b\x0c\x0e-\x1f\x7f]|[\udc80-\udcff]/gu; // see decodeByteText()
const TRIPLE = /^[[{](\S+) (\S+) (\S+)[\]}]$/; // of decodeDupe(): a vector is "[x y z]", an angle is "{pitch yaw roll}"

/** What the card shows already: its class, its model, its wires, and where it stands. */
const KNOWN = new Set(["Class", "Model", "PhysicsObjects", "EntityMods.WireDupeInfo.Wires", "EntityMods.SFDupeInfo.Wires", "arglist"]); // the last one only repeats the others
const STARFALL = "EntityMods.SFDupeInfo.starfall";
/** Tables of the entity that only say what kind of settings are in them. */
const PREFIX = /^EntityMods\.(?:WireDupeInfo\.|SFDupeInfo\.)?/;

const round = (value) => Math.round(value * 1000) / 1000 || 0;

/** @returns {number[]|null} */
function readTriple(text) {
  const numbers = TRIPLE.exec(text)?.slice(1).map(Number);
  return numbers?.every(Number.isFinite) ? numbers.map(round) : null;
}

/** Where an entity has its wires: Starfall chips have a table of their own. @param {{ Class: string }} entity @returns {string} with dots between the tables */
export const getInfoPath = ({ Class: className }) => `EntityMods.${className === STARFALL_CHIP ? "SFDupeInfo" : "WireDupeInfo"}`;

/** What WireLib.BuildDupeInfo() has written. @returns {object|undefined} */
export const getWireInfo = (entity) => entity?.EntityMods?.[getInfoPath(entity).split(".")[1]];

/** @returns {[string, object][]} names of the inputs of an entity and their wires */
export const listDupedWires = (entity) => listEntries(getWireInfo(entity)?.Wires);

/**
 * Where an entity stands, from the one that the player has aimed at when the dupe was made.
 * @returns {{ pos: number[], angles: number[] }|null}
 */
export function readGamePlace({ PhysicsObjects: objects }) {
  const { Pos, Angle } = objects?.[0] ?? {};
  const pos = readTriple(Pos);
  return pos && { pos, angles: readTriple(Angle) ?? [0, 0, 0] };
}

function getText(value) {
  const text = readTriple(value)?.join(", ") ?? String(value);
  if (text.search(NO_TEXT) < 0) return text;
  const { length } = encodeByteText(text);
  if (length > MAX_BYTES) return `Binary data, ${length} bytes`;
  return text.replace(NO_TEXT, (letter) => `\\x${(letter.charCodeAt(0) & 0xff).toString(16).padStart(2, "0")}`);
}

/** Codes of Starfall as texts. */
function openStarfall(starfall) {
  const files = readStarfallFiles(starfall);
  if (!files) return starfall;
  const { source, files: packed, ...rest } = starfall;
  return { ...rest, files: Object.fromEntries(files) };
}

/** @returns {[string, string][]} names and values, names of what is in a table have dots in them */
export function listFields(entity) {
  const fields = [];
  let room = MAX_TEXTS;
  const push = (name, text) => {
    fields.push([name, text.length > room ? `Text with ${text.length} letters, too long to keep it here` : text]);
    if (text.length <= room) room -= text.length;
  };
  const add = (table, path) => {
    for (const [key, value] of listEntries(table)) {
      if (fields.length === MAX_FIELDS) return;
      const name = `${path}${key}`;
      if (KNOWN.has(name)) continue;
      if (value !== null && typeof value === "object") add(name === STARFALL ? openStarfall(value) : value, `${name}.`);
      else if (value !== "") push(name.replace(PREFIX, ""), getText(value));
    }
  };
  add(entity, "");
  return fields.sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }));
}
