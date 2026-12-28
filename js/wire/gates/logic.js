// js/wire/gates/logic.js
// Port of wire/gates/logic.lua. A value is true if it is greater than 0.
import { EIGHT_NUMBERS, joinLabel, numbers } from "./gate_helpers.js";

const isTrue = (value) => value > 0;
const isFalse = (value) => value <= 0;
const isOdd = (values) => values.filter(isTrue).length % 2 === 1;

export const LOGIC_GATES = {
  not: {
    name: "Not (Invert)",
    description: "Outputs 0 for inputs greater than 0, otherwise outputs 1.",
    inputs: numbers("A"),
    output: (_gate, a) => Number(!isTrue(a)),
    label: (out, a) => `not ${a} = ${out}`
  },
  and: {
    name: "And (All)",
    description: "Outputs 1 if all inputs are greater than 0.",
    ...EIGHT_NUMBERS,
    output: (_gate, ...values) => Number(!values.some(isFalse)),
    label: joinLabel(" and ")
  },
  or: {
    name: "Or (Any)",
    description: "Outputs 1 if any input is greater than 0.",
    ...EIGHT_NUMBERS,
    output: (_gate, ...values) => Number(values.some(isTrue)),
    label: joinLabel(" or ")
  },
  xor: {
    name: "Exclusive Or (Odd)",
    description: "Outputs 1 if there is an odd amount of inputs greater than 0.",
    ...EIGHT_NUMBERS,
    output: (_gate, ...values) => Number(isOdd(values)),
    label: joinLabel(" xor ")
  },
  nand: {
    name: "Not And (Not All)",
    description: "Outputs 1 if any input is not greater than 0.",
    ...EIGHT_NUMBERS,
    output: (_gate, ...values) => Number(values.some(isFalse)),
    label: joinLabel(" nand ")
  },
  nor: {
    name: "Not Or (None)",
    description: "Outputs 1 if there are no inputs greater than 0.",
    ...EIGHT_NUMBERS,
    output: (_gate, ...values) => Number(!values.some(isTrue)),
    label: joinLabel(" nor ")
  },
  xnor: {
    name: "Exclusive Not Or (Even)",
    description: "Outputs 1 if there is an even amount of inputs greater than 0.",
    ...EIGHT_NUMBERS,
    output: (_gate, ...values) => Number(!isOdd(values)),
    label: joinLabel(" xnor ")
  }
};
