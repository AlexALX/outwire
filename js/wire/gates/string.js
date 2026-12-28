// js/wire/gates/string.js
// Port of wire/gates/string.lua.
import { luaExplode, luaGsub, luaSub } from "../../libs/lua/string.js";
import { luaNumberToString, luaToNumber } from "../../libs/lua/tostring.js";
import { toE2Array } from "../wirelib.js";
import { clamp, eight } from "./gate_helpers.js";

const MAX_LEN = 64 * 1024;

/** Longer texts are not made, the output is empty then. */
const isTooLong = (...texts) => texts.reduce((sum, { length }) => sum + length, 0) > MAX_LEN;

/** string.find(text, part, start, true) */
function findText(text, part, start) {
  const from = start < 0 ? text.length + start : start - 1;
  return text.indexOf(part, Math.max(0, Math.trunc(from))) + 1;
}

/**
 * A text that somebody reads cell by cell: cell 0 is 1 if there is a new one, and the reader writes 0
 * there when it has got it, cell 1 is the length and the characters begin in cell 2.
 */
const STRING_TO_MEMORY = {
  name: "String => Memory",
  description: "Gives the characters of a string through the memory: cell 0 is the clock, cell 1 the length.",
  inputs: { A: "s" },
  outputs: { Memory: "n" },
  reset(gate) {
    Object.assign(gate, { current: "", latest: "", isChanged: false, isQueued: false });
  },
  output(gate, a) {
    gate.latest = a;
    if (a !== gate.current) {
      if (gate.isChanged) {
        gate.isQueued = true;
      } else {
        gate.isChanged = true;
        gate.current = a;
      }
    }
    return [0];
  },
  readCell(gate, address) {
    if (address === 0) return Number(gate.isChanged);
    if (address === 1) return gate.current.length;
    return gate.current.charCodeAt(address - 2) || 0;
  },
  writeCell(gate, address, value) {
    if (address !== 0 || value !== 0) return false;
    gate.isChanged = gate.isQueued;
    if (gate.isQueued) gate.current = gate.latest;
    gate.isQueued = false;
    return true;
  }
};

/** The other way round: the writer sets the length in cell 1, the characters from cell 2 on, and then cell 0 to 1. */
const MEMORY_TO_STRING = {
  name: "Memory => String",
  description: "Makes a string of characters that are written into the memory: cell 0 is the clock, cell 1 the length.",
  inputs: {},
  outputs: { Out: "s", Memory: "n" },
  reset(gate) {
    Object.assign(gate, { current: "", length: 0, characters: new Map() });
  },
  output: (gate) => [gate.current, 0],
  readCell(gate, address) {
    if (address === 0) return 0;
    return address === 1 ? gate.length : gate.characters.get(address - 2) ?? 0;
  },
  writeCell(gate, address, value) {
    if (!(value >= 0) || address < 0 || (address === 0 && value !== 1)) return false;
    if (address === 0) {
      gate.current = "";
      // Up to the first character that nobody has written
      for (let i = 0; i < gate.length && gate.characters.has(i); i++) {
        gate.current += String.fromCharCode(gate.characters.get(i));
      }
      gate.entity.calcOutput();
    } else if (address === 1) {
      gate.length = Math.floor(value);
    } else {
      gate.characters.set(address - 2, Math.floor(value));
    }
    return true;
  }
};

export const STRING_GATES = {
  string_ceq: {
    name: "Equal",
    inputs: { A: "s", B: "s" },
    output: (_gate, a, b) => Number(a === b),
    label: (out, a, b) => `(${a} == ${b}) = ${out}`
  },
  string_cineq: {
    name: "Inequal",
    inputs: { A: "s", B: "s" },
    output: (_gate, a, b) => Number(a !== b),
    label: (out, a, b) => `(${a} != ${b}) = ${out}`
  },
  string_index: {
    name: "Index",
    description: "Gets the character at the index.",
    inputs: { A: "s", Index: "n" },
    out: "s",
    output: (_gate, a, index) => luaSub(a, index, index),
    label: (out, a, index) => `index(${a} , ${index}) = "${out}"`
  },
  string_length: {
    name: "Length",
    inputs: { A: "s" },
    output: (_gate, a) => a.length,
    label: (out, a) => `length(${a}) = ${out}`
  },
  string_upper: {
    name: "Uppercase",
    inputs: { A: "s" },
    out: "s",
    output: (_gate, a) => a.toUpperCase(),
    label: (out, a) => `upper(${a}) = "${out}"`
  },
  string_lower: {
    name: "Lowercase",
    inputs: { A: "s" },
    out: "s",
    output: (_gate, a) => a.toLowerCase(),
    label: (out, a) => `lower(${a}) = "${out}"`
  },
  string_sub: {
    name: "Substring",
    description: "Gets a part of the string between the start and end indices (inclusive).",
    inputs: { A: "s", Start: "n", End: "n" },
    out: "s",
    output: (_gate, a, start, end) => luaSub(a, start, end),
    label: (out, a, start, end) => `${a}:sub(${start} , ${end}) = "${out}"`
  },
  string_explode: {
    name: "Explode",
    description: "Splits a string into an array by the separator.",
    inputs: { A: "s", Separator: "s" },
    out: "r",
    output: (_gate, a, separator) => (isTooLong(a, separator) ? null : toE2Array(luaExplode(separator, a))),
    label: (_out, a, separator) => `explode(${a} , ${separator})`
  },
  string_find: {
    name: "Find",
    description: "Finds a substring within the string and outputs the position it begins.",
    inputs: { A: "s", B: "s", StartIndex: "n" },
    output: (_gate, a, b, startIndex) => findText(a, b, startIndex),
    label: (out, a, b) => `find(${a} , ${b}) = ${out}`
  },
  string_concat: {
    name: "Concatenate",
    description: "Combines multiple strings together into one string.",
    inputs: eight("s"),
    compactInputs: 2,
    out: "s",
    output: (_gate, ...texts) => (isTooLong(...texts) ? null : texts.join("")),
    label: (out) => `concat = "${out}"`
  },
  string_trim: {
    name: "Trim",
    description: "Removes trailing and leading whitespace from the string.",
    inputs: { A: "s" },
    out: "s",
    output: (_gate, a) => a.replace(/^[\t-\r ]+|[\t-\r ]+$/g, ""),
    label: (out, a) => `trim(${a}) = "${out}"`
  },
  string_replace: {
    name: "Replace",
    description: "Replaces each occurrence of the ToBeReplaced pattern with the Replacer pattern.",
    inputs: { String: "s", ToBeReplaced: "s", Replacer: "s" },
    out: "s",
    output(_gate, text, pattern, replacer) {
      if (isTooLong(text, pattern, replacer)) return null;
      try {
        return luaGsub(text, pattern, replacer);
      } catch {
        return null; // not a pattern
      }
    },
    label: (out, text, pattern, replacer) => `${text}:replace(${pattern} , ${replacer}) = "${out}"`
  },
  string_reverse: {
    name: "Reverse",
    inputs: { A: "s" },
    out: "s",
    output: (_gate, a) => [...a].reverse().join(""),
    label: (out, a) => `reverse(${a}) = "${out}"`
  },
  string_tonum: {
    name: "To Number",
    description: "Tries to convert the string to a number.",
    inputs: { A: "s" },
    output: (_gate, a) => luaToNumber(a),
    label: (out, a) => `tonumber(${a}) = ${out}`
  },
  string_tostr: {
    name: "Number to String",
    description: "Converts the number to a string.",
    inputs: { A: "n" },
    out: "s",
    output: (_gate, a) => luaNumberToString(a),
    label: (out, a) => `tostring(${a}) = "${out}"`
  },
  string_tobyte: {
    name: "To Byte",
    description: "Converts a character to a number representation.",
    inputs: { A: "s" },
    output: (_gate, a) => a.charCodeAt(0) || 0,
    label: (out, a) => `tobyte(${a}) = ${out}`
  },
  string_tochar: {
    name: "To Character",
    description: "Tries to convert a number to a character.",
    inputs: { A: "n" },
    out: "s",
    output: (_gate, a) => String.fromCharCode(a >= 0 && a <= 255 ? a : 0),
    label: (out, a) => `tochar(${a}) = "${out}"`
  },
  string_repeat: {
    name: "Repeat",
    description: "Repeats a string by Num times.",
    inputs: { A: "s", Num: "n" },
    out: "s",
    output: (_gate, a, num) => (a.length * num > MAX_LEN ? null : a.repeat(a ? Math.max(0, num) : 0)),
    label: (out, a) => `repeat(${a}) = "${out}"`
  },
  string_ident: {
    name: "Identity",
    inputs: { A: "s" },
    out: "s",
    output: (_gate, a) => a,
    label: (out, a) => `${a} = ${out}`
  },
  string_select: {
    name: "Select",
    description: "Outputs the input with the number Choice, 1 is A.",
    inputs: { Choice: "n", ...eight("s") },
    out: "s",
    output: (_gate, choice, ...texts) => texts[clamp(choice, 1, 8) - 1],
    label: (out, choice) => `select(${choice}) = ${out}`
  },
  string_to_memory: STRING_TO_MEMORY,
  string_from_memory: MEMORY_TO_STRING
};
