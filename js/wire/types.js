// js/wire/types.js
// Types of values by their names and ids. Ports of entities have the same types and values as E2.

import { Angle } from "../world/angle.js";
import { makeVec, makeVec2, makeVec4 } from "../world/vector.js";

export const TYPE_ID_MAP = Object.freeze({
  __proto__: null, // scripts can ask for any name
  number: "n", n: "n",
  string: "s", s: "s",
  vector: "v", v: "v",
  angle: "a", a: "a",
  entity: "e", e: "e",
  array: "r", r: "r",
  table: "t", t: "t",
  void: "", "": "",
  normal: "n",
  bone: "b",
  matrix: "m",
  matrix2: "xm2",
  matrix4: "xm4",
  quaternion: "q", q: "q",
  complex: "c",
  ranger: "xrd",
  wirelink: "xwl",
  gtable: "xgt",
  function: "f",
  vector2: "xv2",
  vector4: "xv4",
  usercmd: "xuc",
  movedata: "xmv",
  damage: "xdm",
  collision: "xcd",
  egpobject: "xeo"
});

export function normalizeTypeId(typeOrId) {
  if (!typeOrId) return "";
  const key = String(typeOrId).trim().toLowerCase();
  if (TYPE_ID_MAP[key] !== undefined) return TYPE_ID_MAP[key];
  return key;
}

/** Name of a type for the user: "vector" of "v". */
export function getTypeName(typeOrId) {
  const id = normalizeTypeId(typeOrId);
  return Object.keys(TYPE_ID_MAP).find((name) => TYPE_ID_MAP[name] === id) ?? id;
}

/** What the ports of the game call it, "NORMAL" for numbers. */
export const toGameType = (type) => (type === "n" ? "NORMAL" : getTypeName(type).toUpperCase());

/** May an output of a type be wired to an input of another one? A port without a type or with "any" takes all. */
export function canWireTypes(outputType, inputType) {
  const [output, input] = [normalizeTypeId(outputType), normalizeTypeId(inputType)];
  return !output || !input || output === input || output === "any" || input === "any";
}

/** An object that inherits nothing, as Object.create(null), but it takes half the time to make one. */
function Part() {}
Part.prototype = Object.create(null);

/**
 * newE2Table(): a table of E2 has keys of two kinds, numbers and strings, and the type id of every value. Its parts inherit nothing: a key can be
 * any text of a script, also "constructor" or "__proto__".
 */
export function createE2Table() {
  return { n: new Part(), ntypes: new Part(), s: new Part(), stypes: new Part(), size: 0 };
}

export function isE2Table(value) {
  return Boolean(value?.n && value.ntypes && value.s && value.stypes);
}

/**
 * WireLib.GetDefaultForType(): a new value for a port that nothing is wired to. It is null for entities,
 * wirelinks and the types that only E2 knows, as matrices: a chip makes a value of its own of it.
 */
export function createDefaultValue(type) {
  switch (normalizeTypeId(type)) {
    case "":
    case "n":
    case "any":
      return 0;
    case "s":
      return "";
    case "v":
      return makeVec();
    case "xv2":
      return makeVec2();
    case "xv4":
      return makeVec4();
    case "a":
      return new Angle();
    case "r":
      return [];
    case "t":
      return createE2Table();
    default:
      return null;
  }
}
