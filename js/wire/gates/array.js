// js/wire/gates/array.js
// Port of wire/gates/array.lua.
import { isAngle } from "../../world/angle.js";
import { Entity } from "../../world/entities.js";
import { isVec } from "../../world/vector.js";

const MAX_SEARCH = 10000;
const isSameVector = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z;
const isSameAngle = (a, b) => a.p === b.p && a.y === b.y && a.r === b.r;

/** What an array can have for these gates. typeName: what type() of Lua calls it. */
const TYPES = Object.freeze([
  { name: "NUMBER", id: "n", typeName: "number", is: (value) => typeof value === "number" },
  { name: "ANGLE", id: "a", typeName: "Angle", is: isAngle, isSame: isSameAngle },
  { name: "VECTOR", id: "v", typeName: "Vector", is: isVec, isSame: isSameVector },
  { name: "STRING", id: "s", typeName: "string", is: (value) => typeof value === "string" },
  { name: "ENTITY", id: "e", typeName: "Entity", is: (value) => value === null || value instanceof Entity }
]);

/** The first element of an E2 array is number 1. */
const getCount = (array) => Math.max(0, array.length - 1);
const getElement = (array, index) => (index >= 1 ? array[Math.floor(index)] : undefined);

const makeReadGate = ({ name, id, is }) => ({
  name: `Array Read (${name})`,
  description: `Attempts to get a ${name.toLowerCase()} from the array at the index.`,
  inputs: { R: "r", Index: "n" },
  out: id,
  output(_gate, array, index) {
    const value = getElement(array, index);
    return is(value) ? value : null;
  },
  label: (out, array, index) => `${array}[${index}] = ${out}`
});

const makeFindGate = ({ name, id, is, isSame = (a, b) => a === b }) => ({
  name: `Array Find (${name})`,
  description: `Outputs the index of the specified ${name.toLowerCase()} if it exists in the array.`,
  inputs: { R: "r", Value: id },
  output(_gate, array, value) {
    const last = Math.min(getCount(array), MAX_SEARCH);
    for (let i = 1; i <= last; i++) {
      if (is(array[i]) && isSame(array[i], value)) return i;
    }
    return 0;
  },
  label: (out, array, value) => `find(${array},${value}) = ${out}`
});

export const ARRAY_GATES = {
  ...Object.fromEntries(TYPES.flatMap((type) => [
    [`array_read_${type.name}`, makeReadGate(type)],
    [`array_find_${type.name}`, makeFindGate(type)]
  ])),
  array_gettype: {
    name: "Array Get Type",
    description: "Gets the type of the element at the index as a string.",
    inputs: { R: "r", Index: "n" },
    out: "s",
    output(_gate, array, index) {
      const value = getElement(array, index);
      if (value === undefined) return "NIL";
      if (value?.isPlayer) return "ENTITY";
      return TYPES.find(({ is }) => is(value))?.typeName ?? "TYPE NOT SUPPORTED";
    },
    label: (out, array, index) => `type(${array}[${index}]) = ${out}`
  },
  array_count: {
    name: "Array Count",
    inputs: { R: "r" },
    output: (_gate, array) => getCount(array),
    label: (out, array) => `#${array} = ${out}`
  }
};
