// js/libs/advdupe1.js
// Files of the old Advanced Duplicator, which AdvDupe2 opens too: deserializeAD1() in advdupe2/sh_codec_legacy.lua, and AdvDupe2.LoadDupe(),
// which makes the same of them as of its own files. They are text: a header, tables that know each other by numbers, and a list of all strings.

import { decodeByteText, fromLetters, toLetters } from "./lua/byte_text.js";

const SIGNATURE = "[Info]";
const SECTIONS = ["[Info]\n", "\n[More Information]\n", "\n[Save]\n", "\n[Dict]\n"];
const SEMICOLON = /\xbb/g; // it stands for ";", which ends a value
const CUT = "This file of the Advanced Duplicator is damaged: a part of it is missing.";

export const isOldDupeFile = (bytes) => [...SIGNATURE].every((letter, i) => bytes[i] === letter.charCodeAt(0));

/** @param {string} letters see toLetters() */
const toText = (letters) => (/^[\0-\x7f]*$/.test(letters) ? letters : decodeByteText(fromLetters(letters)));

function toNumber(text) {
  const number = Number(text);
  if (!Number.isNaN(number)) return number;
  return /^-?(?:1\.#)?inf/i.test(text) ? (text.startsWith("-") ? -Infinity : Infinity) : 0; // as Windows writes it
}

const toTriple = (text) => {
  const numbers = text.split(",").map(toNumber);
  return [0, 1, 2].map((i) => numbers[i] ?? 0);
};
const writeVector = (triple) => `[${triple.join(" ")}]`;
const readTriple = (text) => String(text).slice(1, -1).split(" ").map(Number);

/** Lines "name:value". */
const readLines = (section) => Object.fromEntries([...section.matchAll(/^([^:\n]+):(.+)$/gm)].map(([, name, value]) => [name, value]));

function splitSections(letters) {
  const starts = [];
  for (const title of SECTIONS) {
    const at = letters.indexOf(title, starts.at(-1) ?? 0);
    if (at < 0) throw new Error(CUT);
    starts.push(at + title.length);
  }
  return starts.map((start, i) => letters.slice(start, i + 1 < starts.length ? starts[i + 1] - SECTIONS[i + 1].length : undefined));
}

/** All strings by their numbers. A string can have line ends in it. */
function readStrings(section) {
  const strings = new Map(), next = /\w+:"|Saved:|$/y;
  for (let at = 0; ;) {
    const start = section.indexOf(':"', at);
    if (start < 0) return strings;
    let end = section.indexOf('"\n', start + 2);
    for (; end >= 0; end = section.indexOf('"\n', end + 1)) {
      next.lastIndex = end + 2;
      if (next.test(section)) break;
    }
    const stop = end < 0 ? section.length : end;
    strings.set(section.slice(at, start), toText(section.slice(start + 2, stop)));
    if (end < 0) return strings;
    at = end + 2;
  }
}

/** The tables of one line of the section "Save": "id{key=value;...}", the main one has an "H" before its id. */
function readTables(line, strings) {
  const chunks = new Map();
  let main = null;
  for (const [, letter, id, content] of line.matchAll(/(H?)([A-Za-z0-9]+)\{([^}]*)\}/g)) {
    chunks.set(id, content);
    if (letter) main = id;
  }
  if (main === null) throw new Error(CUT);

  const built = new Map(); // null: it is being built. Some entities have themselves in a list of theirs, which says nothing new
  const readValue = (chunk) => {
    const kind = chunk[0], text = chunk.slice(2);
    if (kind === "Y") return strings.get(text);
    if (kind === "N") return toNumber(text);
    if (kind === "S") return toText(text.slice(1, -1).replace(SEMICOLON, ";"));
    if (kind === "B") return text === "t";
    if (kind === "V") return writeVector(toTriple(text));
    if (kind === "A") return `{${toTriple(text).join(" ")}}`;
    if (kind === "T") return build(text);
    if (kind === "P") return 1; // a player
    throw new Error(`Cannot read the file of the Advanced Duplicator: there is an unknown value "${chunk.slice(0, 40)}"`);
  };
  const build = (id) => {
    if (built.has(id)) return built.get(id) ?? undefined;
    if (!chunks.has(id)) throw new Error(CUT);
    built.set(id, null);
    const table = {};
    let count = 0;
    for (const item of chunks.get(id).split(";")) {
      if (!item) continue;
      const [, keyPart, valuePart] = (/^S:"[^"]*"$/.test(item) ? null : /^(S:"[^"]*"|[^=]+)=([^]+)$/.exec(item)) ?? [];
      const value = readValue(valuePart ?? item), key = keyPart === undefined ? count += 1 : readValue(keyPart);
      if (value !== undefined && key !== undefined && typeof key !== "object") {
        Object.defineProperty(table, key, { value, enumerable: true, configurable: true, writable: true }); // "__proto__" is a name too
      }
    }
    const keys = Object.keys(table);
    // As those of AdvDupe2: a list is an array
    const result = keys.length && keys.every((key, i) => key === String(i + 1)) ? Object.values(table) : table;
    built.set(id, result);
    return result;
  };
  return build(main);
}

/** Places as AdvDupe2 has them. @param {object} entity it is changed @param {number} height of the first entity above the ground */
function convertPlaces(entity, height) {
  const isParented = Boolean(entity.SavedParentIdx);
  if (isParented) entity.BuildDupeInfo = { ...entity.BuildDupeInfo, DupeParentID: entity.SavedParentIdx };
  const objects = entity.PhysicsObjects && typeof entity.PhysicsObjects === "object" ? entity.PhysicsObjects : {};
  entity.PhysicsObjects = Object.fromEntries(Object.entries(objects[0] ? objects : { ...objects, 0: {} }).map(([number, object]) => {
    const { LocalPos, LocalAngle, ...rest } = object;
    const isOwn = isParented || LocalPos === undefined;
    const [x, y, z] = readTriple((isOwn ? entity.LocalPos : LocalPos) ?? "[0 0 0]");
    // The old one saves the opposite of what this means
    return [number, { ...rest, Pos: writeVector([x, y, z - height]), Angle: (isOwn ? entity.LocalAngle : LocalAngle) ?? "{0 0 0}", Frozen: !rest.Frozen }];
  }));
  delete entity.LocalPos;
  delete entity.LocalAngle;
}

/**
 * @param {Uint8Array} bytes
 * @returns {object} the same as decodeDupe() of AdvDupe2 gives
 */
export function decodeOldDupe(bytes) {
  const [info, more, save, dict] = splitSections(toLetters(bytes).replaceAll("\r\n", "\n"));
  const { Description = "" } = readLines(info), { Head, StartPos = "", HoldPos = "" } = readLines(more);
  const strings = readStrings(dict), lines = readLines(save);
  if (!lines.Entities || !lines.Constraints) throw new Error(CUT);
  const Entities = readTables(lines.Entities, strings), Constraints = readTables(lines.Constraints, strings);
  const height = -toTriple(HoldPos)[2] || 0, [x, y, z] = toTriple(StartPos);
  for (const entity of new Set(Object.values(Entities))) if (entity && typeof entity === "object") convertPlaces(entity, height);
  return {
    Description: toText(Description).replace(/^"([^]*)"$/, "$1"),
    Entities,
    Constraints,
    HeadEnt: { Index: Number(Head) || Number(Object.keys(Entities)[0]) + (Array.isArray(Entities) ? 1 : 0), Pos: writeVector([x, y, z + height]), Z: height }
  };
}
