// js/wire/gates/comparison.js
// Port of wire/gates/comparison.lua.
import { joinLabel, numbers } from "./gate_helpers.js";

const isEqual = (a, b) => Math.abs(a - b) < 0.001;
const TWO_NUMBERS = numbers("A", "B");
const RANGE = numbers("Min", "Max", "Value");

export const COMPARISON_GATES = {
  "=": {
    name: "Equal",
    inputs: TWO_NUMBERS,
    output: (_gate, a, b) => Number(isEqual(a, b)),
    label: joinLabel(" == ")
  },
  "!=": {
    name: "Not Equal",
    inputs: TWO_NUMBERS,
    output: (_gate, a, b) => Number(!isEqual(a, b)),
    label: joinLabel(" ~= ")
  },
  "<": {
    name: "Less Than",
    inputs: TWO_NUMBERS,
    output: (_gate, a, b) => Number(a < b),
    label: joinLabel(" < ")
  },
  ">": {
    name: "Greater Than",
    inputs: TWO_NUMBERS,
    output: (_gate, a, b) => Number(a > b),
    label: joinLabel(" > ")
  },
  "<=": {
    name: "Less or Equal",
    inputs: TWO_NUMBERS,
    output: (_gate, a, b) => Number(a <= b),
    label: joinLabel(" <= ")
  },
  ">=": {
    name: "Greater or Equal",
    inputs: TWO_NUMBERS,
    output: (_gate, a, b) => Number(a >= b),
    label: joinLabel(" >= ")
  },
  inrangei: {
    name: "Is In Range (Inclusive)",
    inputs: RANGE,
    output: (_gate, min, max, value) => Number(value >= Math.min(min, max) && value <= Math.max(min, max)),
    label: (out, min, max, value) => `${min} <= ${value} <= ${max} = ${out}`
  },
  inrangee: {
    name: "Is In Range (Exclusive)",
    inputs: RANGE,
    output: (_gate, min, max, value) => Number(value > Math.min(min, max) && value < Math.max(min, max)),
    label: (out, min, max, value) => `${min} < ${value} < ${max} = ${out}`
  }
};
