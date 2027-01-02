import { isEntityValue } from "../../world/tostring.js";
import { isVec, isVec2, isVec4, makeVec, makeVec2, makeVec4 } from "../../world/vector.js";
import { Angle, isAngle } from "../../world/angle.js";
import { luaNumberToString, luaToNumber } from "../../libs/lua/tostring.js";
import { createE2Table, isE2Table } from "../../wire/types.js";
import { deserialize, serialize } from "../../wire/von.js";
import { registerFunction } from "./init.js";
import { isQuat, makeQuat } from "./quaternion.js";

/** CheckCyclic(): neither vON nor JSON can write a table that is in itself. */
function checkCyclic(value, parents = new Set()) {
  // An entity is one value, what it refers to is not a part of the list
  if (!value || typeof value !== "object" || isEntityValue(value)) return;
  if (parents.has(value)) throw new Error("Cannot encode a table with cyclic references");
  parents.add(value);
  const parts = isE2Table(value) ? [value.n, value.s].flatMap(Object.values) : Object.values(value);
  for (const part of parts) checkCyclic(part, parents);
  parents.delete(value);
}

// =========================================================================
// vON: values of E2 as tables of Lua (Maps, see von.js) and back
// =========================================================================

const toLuaList = (list) => new Map(list.map((value, i) => [i + 1, value]));

/** Vectors of two and four numbers and quaternions as lists of numbers, as complex numbers and matrices are. */
function toNumberList(value) {
  if (isVec2(value)) return [value.x, value.y];
  if (isVec4(value)) return [value.x, value.y, value.z, value.w];
  if (isQuat(value)) return [value.r, value.i, value.j, value.k];
  return value;
}

function toLuaValue(value) {
  const list = toNumberList(value);
  return Array.isArray(list) ? toLuaList(list) : list;
}

function arrayToLua(array) {
  const table = new Map();
  array.forEach((value, i) => {
    if (value !== undefined) table.set(i, toLuaValue(value));
  });
  return table;
}

function tableToLua({ n, ntypes, s, stypes, size }) {
  const toLua = (value, type) => {
    if (type === "t") return tableToLua(value);
    return type === "r" ? arrayToLua(value) : toLuaValue(value);
  };
  const numbers = Object.keys(n);
  const texts = Object.keys(s);
  return new Map([
    ["ntypes", new Map(numbers.map((key) => [Number(key), ntypes[key]]))],
    ["s", new Map(texts.map((key) => [key, toLua(s[key], stypes[key])]))],
    ["n", new Map(numbers.map((key) => [Number(key), toLua(n[key], ntypes[key])]))],
    ["size", size],
    ["stypes", new Map(texts.map((key) => [key, stypes[key]]))]
  ]);
}

/** Types that are lists of numbers in Lua: how many there are and what they make here. */
const NUMBER_LISTS = Object.freeze({
  c: { count: 2, make: (...numbers) => numbers },
  xv2: { count: 2, make: makeVec2 },
  xv4: { count: 4, make: makeVec4 },
  q: { count: 4, make: makeQuat },
  xm2: { count: 4, make: (...numbers) => numbers },
  m: { count: 9, make: (...numbers) => numbers },
  xm4: { count: 16, make: (...numbers) => numbers }
});

/** Nobody knows the types of the values in an array. In the game two numbers are a vector2 and a complex number. */
const TYPES_BY_COUNT = Object.freeze({ 2: "xv2", 4: "xv4", 9: "m", 16: "xm4" });

const FORBIDDEN_TYPES = new Set(["xgt", "xwl"]);

const isLuaTable = (value) => value instanceof Map;

/** The first numbers of a list, 0 for what is not there. */
const getNumbers = (table, count) =>
  Array.from({ length: count }, (_, i) => (isLuaTable(table) && luaToNumber(table.get(i + 1))) || 0);

function numbersFromLua(table, type) {
  const { count, make } = NUMBER_LISTS[type];
  return make(...getNumbers(table, count));
}

/**
 * sanitizeOutput(): a value of this type made of what Lua has read, undefined if it cannot be one.
 * @param {{ state: object, types: Map<string, object> }} reading types of E2Lib by their ids
 * @param {Map} tables those that are made already: a table can be in the text in several places
 */
function fromLua(reading, value, type, tables = new Map()) {
  reading.state.spendPrf(1);
  if (!type || FORBIDDEN_TYPES.has(type)) return undefined;
  if (NUMBER_LISTS[type]) return numbersFromLua(value, type);
  // Vectors and angles were lists of numbers in older texts
  if (type === "v") return isVec(value) ? value : makeVec(...getNumbers(value, 3));
  if (type === "a") return isAngle(value) ? value : new Angle(...getNumbers(value, 3));
  if (type === "r") return arrayFromLua(value);
  if (type === "t") return tableFromLua(reading, value, tables);
  const known = reading.types.get(type);
  return !known || known.isInvalid(value) ? undefined : value;
}

function arrayFromLua(table) {
  const array = [];
  if (!isLuaTable(table)) return array;
  for (const [key, value] of table) {
    if (!Number.isInteger(key) || key < 0) continue;
    if (!isLuaTable(value)) array[key] = value;
    else if (TYPES_BY_COUNT[value.size]) array[key] = numbersFromLua(value, TYPES_BY_COUNT[value.size]);
  }
  return array;
}

function tableFromLua(reading, table, tables) {
  if (tables.has(table)) return tables.get(table);
  const out = createE2Table();
  if (!isLuaTable(table)) return out;
  tables.set(table, out);
  for (const [name, typesName] of [["s", "stypes"], ["n", "ntypes"]]) {
    const [values, types] = [table.get(name), table.get(typesName)];
    if (!isLuaTable(values) || !isLuaTable(types)) continue;
    for (const [key, value] of values) {
      if (name === "n" && typeof key !== "number") continue;
      const type = types.get(key);
      const clean = fromLua(reading, value, type, tables);
      if (clean === undefined) continue;
      out[name][key] = clean;
      out[typesName][key] = type;
      out.size += 1;
    }
  }
  return out;
}

// =========================================================================
// JSON
// =========================================================================

const joinNumbers = (...numbers) => numbers.map((number) => luaNumberToString(number)).join(" ");

/** Vectors and angles are texts in JSON of the game, "[1 2 3]" and "{1 2 3}". Entities are left out. */
function toJsonValue(value) {
  if (isVec(value)) return `[${joinNumbers(value.x, value.y, value.z)}]`;
  if (isAngle(value)) return `{${joinNumbers(value.p, value.y, value.r)}}`;
  return value === null || isEntityValue(value) ? undefined : toNumberList(value);
}

/** @returns {[any, string]} the vector or the angle that toJsonValue() has written, or the same text, and its type */
function fromJsonText(text) {
  const [, vector, angle] = /^(?:\[(\S+ \S+ \S+)\]|\{(\S+ \S+ \S+)\})$/.exec(text) ?? [];
  const numbers = (vector ?? angle ?? "").split(" ").map((number) => luaToNumber(number));
  if (numbers.includes(null)) return [text, "s"];
  return vector ? [makeVec(...numbers), "v"] : [new Angle(...numbers), "a"];
}

/** An array has no types, so only its numbers and texts are kept, with their indexes. */
function arrayToJson(array) {
  const keys = Object.keys(array).filter((key) => ["number", "string"].includes(typeof array[key]));
  const isList = keys.every((key, i) => Number(key) === i + 1);
  return isList ? keys.map((key) => array[key]) : Object.fromEntries(keys.map((key) => [key, array[key]]));
}

/** jsonEncode_recurse(): an E2 table without its types. */
function tableToJson(state, table, copied = new Map()) {
  if (copied.has(table)) return copied.get(table);
  const out = Object.create(null); // keys can be any texts
  copied.set(table, out);
  for (const [values, types] of [[table.n, table.ntypes], [table.s, table.stypes]]) {
    for (const [key, value] of Object.entries(values)) {
      state.spendPrf(0.3);
      if (types[key] === "t") out[key] = tableToJson(state, value, copied);
      else if (types[key] === "r") out[key] = arrayToJson(value);
      else if (toJsonValue(value) !== undefined) out[key] = toJsonValue(value);
    }
  }

  const keys = Object.keys(out);
  const isList = keys.length > 0 && Object.keys(table.s).length === 0 && keys.every((key, i) => Number(key) === i + 1);
  if (!isList) return out;
  copied.set(table, Object.values(out));
  return copied.get(table);
}

/** jsonDecode_recurse(): an E2 table of numbers, strings, vectors, angles and other tables. */
function tableFromJson(state, json) {
  const out = createE2Table();
  const isList = Array.isArray(json);
  for (const [key, value] of Object.entries(json)) {
    if (value === null) continue; // nil
    const number = isList ? Number(key) + 1 : Number(key);
    const [name, typesName, place] = isList || String(number) === key ? ["n", "ntypes", number] : ["s", "stypes", key];
    if (typeof value === "object") [out[name][place], out[typesName][place]] = [tableFromJson(state, value), "t"];
    else if (typeof value === "string") [out[name][place], out[typesName][place]] = fromJsonText(value);
    else [out[name][place], out[typesName][place]] = [Number(value), "n"];
    out.size += 1;
  }
  state.spendPrf(1.3 * out.size); // also for sanitizeOutput() of every value
  return out;
}

export function registerSerializationCore(registry) {
  const errors = { von: "", json: "" };

  /** Runs fn. If it throws, the function of E2 gives `fallback` and vonError() or jsonError() tells why. */
  const attempt = (format, name, fallback, fn) => {
    try {
      return fn();
    } catch (err) {
      errors[format] = err.message;
      console.warn(`[${name}]`, err.message);
      return fallback;
    }
  };

  const encode = (state, format, name, value, write) => {
    const text = attempt(format, name, "", () => {
      checkCyclic(value);
      return write(value);
    });
    state.spendPrf(text.length / 2);
    return text;
  };

  /** What `read` makes of the text, null for an empty and for a wrong one. */
  const decode = (state, format, name, text, read) => {
    if (!text) return null;
    state.spendPrf(text.length / 2);
    return attempt(format, name, null, () => read(text));
  };

  const readVon = (text) => deserialize(text, (entIndex) => registry.world.entities.getById(entIndex));
  const { types } = registry.__e2.registry;

  registerFunction(registry, "vonEncode(r)", (state, [array]) =>
    encode(state, "von", "vonEncode", array, () => serialize(arrayToLua(array))), 10, "s");
  registerFunction(registry, "vonEncode(t)", (state, [table]) =>
    encode(state, "von", "vonEncode", table, () => serialize(tableToLua(table))), 10, "s");

  registerFunction(registry, "vonDecode(s)", (state, [text]) => {
    const table = decode(state, "von", "vonDecode", text, readVon);
    return table ? fromLua({ state, types }, table, "r") : [];
  }, 10, "r");
  registerFunction(registry, "vonDecodeTable(s)", (state, [text]) => {
    const table = decode(state, "von", "vonDecodeTable", text, readVon);
    return table ? fromLua({ state, types }, table, "t") : createE2Table();
  }, 25, "t");
  registerFunction(registry, "vonError()", () => errors.von, 1, "s");

  const encodeJson = (state, [table, prettyPrint = 0]) =>
    encode(state, "json", "jsonEncode", table, () => JSON.stringify(tableToJson(state, table), (_key, value) => toJsonValue(value), prettyPrint ? 2 : 0));
  registerFunction(registry, "jsonEncode(t)", encodeJson, 50, "s");
  registerFunction(registry, "jsonEncode(t,n)", encodeJson, 50, "s");

  registerFunction(registry, "jsonDecode(s)", (state, [text]) => {
    const json = decode(state, "json", "jsonDecode", text, JSON.parse);
    if (!json || typeof json !== "object") return createE2Table();
    state.spendPrf(1);
    return tableFromJson(state, json);
  }, 50, "t");
  registerFunction(registry, "jsonError()", () => errors.json, 1, "s");
}
