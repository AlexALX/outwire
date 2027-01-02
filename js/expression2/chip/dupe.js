// JSON codec for E2 variables saved with a blueprint, like the "_vars" field
// Wiremod's duplicator stores for gmod_wire_expression2 (ENT._vars = GlobalScope).
// Plain values (numbers, strings, vectors, matrices, arrays) are stored as is;
// values JSON cannot tell apart are tagged with a "$e2" key. Values that cannot
// survive a dupe (entities, wirelinks, functions, rangers, ...) are dropped, as
// in GMod, where chips re-resolve them in duped()/dupefinished().

import { Angle } from "../../world/angle.js";
import { E2Quat } from "../core/quaternion.js";
import { createE2Table, isE2Table } from "../../wire/types.js";

const TAG = "$e2";

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// Key of the type marker vectors carry ({ __type: "vector", x, y, z }).
const TYPE_KEY = "__type";

// Vectors, vector2/4, ...: plain objects of numbers (plus their type marker).
function isNumericRecord(value) {
  if (!isPlainObject(value) || TAG in value) return false;
  const keys = Object.keys(value).filter((k) => k !== TYPE_KEY);
  if (TYPE_KEY in value && typeof value[TYPE_KEY] !== "string") return false;
  return keys.length > 0 && keys.every((k) => typeof value[k] === "number");
}

function encodeNumber(num) {
  if (Number.isFinite(num)) return num;
  return { [TAG]: "num", v: String(num) };
}

function encodeEntries(src, types, seen) {
  const values = Object.create(null); // keys can be any texts of a code
  const outTypes = Object.create(null);
  for (const key of Object.keys(src ?? {})) {
    const encoded = encodeValue(src[key], seen);
    if (encoded === undefined) continue;
    values[key] = encoded;
    if (types?.[key] !== undefined) outTypes[key] = types[key];
  }
  return [values, outTypes];
}

/** E2 value -> JSON-safe value, or undefined when it cannot be saved. */
export function encodeValue(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return null;
  switch (typeof value) {
    case "number":
      return encodeNumber(value);
    case "string":
    case "boolean":
      return value;
    case "object":
      break;
    default:
      return undefined;
  }

  if (value instanceof Angle) return { [TAG]: "a", v: [value.p, value.y, value.r].map(encodeNumber) };
  if (value instanceof E2Quat) return { [TAG]: "q", v: [value.r, value.i, value.j, value.k].map(encodeNumber) };
  if (seen.has(value)) return undefined;

  if (Array.isArray(value)) {
    seen.add(value);
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const encoded = encodeValue(value[i], seen);
      out.push(encoded === undefined ? null : encoded);
    }
    seen.delete(value);
    return out;
  }

  if (isE2Table(value)) {
    seen.add(value);
    const [n, ntypes] = encodeEntries(value.n, value.ntypes, seen);
    const [s, stypes] = encodeEntries(value.s, value.stypes, seen);
    seen.delete(value);
    return { [TAG]: "t", n, ntypes, s, stypes };
  }

  if (isNumericRecord(value)) {
    const out = {};
    for (const key of Object.keys(value)) {
      out[key] = key === TYPE_KEY ? value[key] : encodeNumber(value[key]);
    }
    return out;
  }

  return undefined;
}

function decodeNumber(raw) {
  if (typeof raw === "number") return raw;
  if (raw && raw[TAG] === "num") return Number(raw.v);
  return Number(raw) || 0;
}

function decodeEntries(src, types, target, targetTypes) {
  let count = 0;
  for (const key of Object.keys(src ?? {})) {
    target[key] = decodeValue(src[key]);
    if (types?.[key] !== undefined) targetTypes[key] = types[key];
    count += 1;
  }
  return count;
}

/** Inverse of encodeValue(). */
export function decodeValue(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object") return raw;
  if (Array.isArray(raw)) {
    // null marks a hole (E2 arrays are 1-based; nil in Lua), so keep it a hole.
    const out = new Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) {
      if (raw[i] !== null) out[i] = decodeValue(raw[i]);
    }
    return out;
  }

  switch (raw[TAG]) {
    case "num":
      return decodeNumber(raw);
    case "a": {
      const [p, y, r] = (raw.v ?? []).map(decodeNumber);
      return new Angle(p, y, r);
    }
    case "q": {
      const [r, i, j, k] = (raw.v ?? []).map(decodeNumber);
      return new E2Quat(r, i, j, k);
    }
    case "t": {
      const table = createE2Table();
      table.size =
        decodeEntries(raw.n, raw.ntypes, table.n, table.ntypes) +
        decodeEntries(raw.s, raw.stypes, table.s, table.stypes);
      return table;
    }
    default: {
      const out = {};
      for (const key of Object.keys(raw)) {
        out[key] = key === TYPE_KEY ? String(raw[key]) : decodeNumber(raw[key]);
      }
      return out;
    }
  }
}

/** { name: value } -> { name: encoded }, skipping values that cannot be saved. */
export function encodeDupeVars(vars) {
  const out = {};
  for (const [name, value] of Object.entries(vars ?? {})) {
    const encoded = encodeValue(value);
    if (encoded !== undefined) out[name] = encoded;
  }
  return out;
}

/**
 * What a blueprint saves of the variables of a chip (ENT._vars): outputs and persist variables, with
 * their delta ($) values. Inputs are not among them, they come from the wires.
 * @param {import("./chip.js").Chip} chip
 */
export function getDupeVars({ program, vars }) {
  const names = [...program.outputs, ...program.persist].flatMap(({ name }) => [name, `$${name}`]);
  return Object.fromEntries(names.filter((name) => name in vars).map((name) => [name, vars[name]]));
}

export function decodeDupeVars(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [name, value] of Object.entries(raw)) out[name] = decodeValue(value);
  return out;
}
