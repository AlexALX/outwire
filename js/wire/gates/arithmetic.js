// js/wire/gates/arithmetic.js
// Port of wire/gates/arithmetic.lua.
import { luaRound } from "../../libs/lua/math.js";
import { clamp, EIGHT_NUMBERS, isRising, joinLabel, numbers } from "./gate_helpers.js";

const NEARLY_ZERO = 0.0001;

/** How far the value is from the one of the last time. */
function takeDelta(gate, value) {
  const delta = value - (gate.prevValue ?? 0);
  gate.prevValue = value;
  return delta;
}

export const ARITHMETIC_GATES = {
  increment: {
    name: "Increment",
    description: "Increases its value by a number on every clk.",
    inputs: numbers("A", "Clk", "Reset"),
    output(gate, a, clk, reset) {
      gate.memory ??= 0;
      if (isRising(gate, "prevClk", clk)) gate.memory += a;
      if (isRising(gate, "prevReset", reset)) gate.memory = 0;
      return gate.memory;
    },
    label: (out, a) => `LastNum += ${a} = ${out}`
  },
  identity: {
    name: "Identity (No change)",
    inputs: numbers("A"),
    output: (_gate, a) => a,
    label: (out, a) => `${a} = ${out}`
  },
  negate: {
    name: "Negate",
    inputs: numbers("A"),
    output: (_gate, a) => -a,
    label: (out, a) => `-${a} = ${out}`
  },
  inverse: {
    name: "Inverse",
    inputs: numbers("A"),
    output: (_gate, a) => (Math.abs(a) >= NEARLY_ZERO ? 1 / a : 0),
    label: (out, a) => `1/${a} = ${out}`
  },
  sqrt: {
    name: "Square Root",
    inputs: numbers("A"),
    output: (_gate, a) => Math.sqrt(Math.abs(a)),
    label: (out, a) => `sqrt(${a}) = ${out}`
  },
  log: {
    name: "Log",
    inputs: numbers("A"),
    output: (_gate, a) => Math.log(a),
    label: (out, a) => `log(${a}) = ${out}`
  },
  log10: {
    name: "Log 10",
    inputs: numbers("A"),
    output: (_gate, a) => Math.log10(a),
    label: (out, a) => `log10(${a}) = ${out}`
  },
  abs: {
    name: "Absolute",
    inputs: numbers("A"),
    output: (_gate, a) => Math.abs(a),
    label: (out, a) => `abs(${a}) = ${out}`
  },
  sgn: {
    name: "Sign (-1,0,1)",
    inputs: numbers("A"),
    output: (_gate, a) => (a > 0 ? 1 : a < 0 ? -1 : 0),
    label: (out, a) => `sgn(${a}) = ${out}`
  },
  floor: {
    name: "Floor (Round down)",
    inputs: numbers("A"),
    output: (_gate, a) => Math.floor(a),
    label: (out, a) => `floor(${a}) = ${out}`
  },
  round: {
    name: "Round",
    description: "Rounds A to B decimals.",
    inputs: numbers("A", "B"),
    output(_gate, a, b) {
      const factor = 10 ** clamp(b, -50, 50);
      return luaRound(a * factor) / factor;
    },
    label: (out, a, b) => `round(${a},${b}) = ${out}`
  },
  ceil: {
    name: "Ceiling (Round up)",
    inputs: numbers("A"),
    output: (_gate, a) => Math.ceil(a),
    label: (out, a) => `ceil(${a}) = ${out}`
  },
  "+": {
    name: "Add",
    ...EIGHT_NUMBERS,
    output: (_gate, ...values) => values.reduce((sum, value) => sum + value, 0),
    label: joinLabel(" + ")
  },
  "-": {
    name: "Subtract",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => a - b,
    label: joinLabel(" - ")
  },
  "*": {
    name: "Multiply",
    ...EIGHT_NUMBERS,
    output: (_gate, ...values) => values.reduce((product, value) => product * value, 1),
    label: joinLabel(" * ")
  },
  "/": {
    name: "Divide",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => (Math.abs(b) < NEARLY_ZERO ? 0 : a / b),
    label: joinLabel(" / ")
  },
  "%": {
    name: "Modulo",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => (b === 0 ? 0 : a % b), // math.fmod()
    label: joinLabel(" % ")
  },
  rand: {
    name: "Random",
    inputs: numbers("A", "B"),
    timed: true,
    output: (_gate, a, b) => Math.random() * (b - a) + a,
    label: (out, a, b) => `random(${a} - ${b}) = ${out}`
  },
  PI: {
    name: "PI",
    inputs: {},
    output: () => Math.PI,
    label: (out) => `PI = ${out}`
  },
  exp: {
    name: "Exp",
    description: "Outputs e to the power of A.",
    inputs: numbers("A"),
    output: (_gate, a) => Math.exp(a),
    label: (out, a) => `exp(${a}) = ${out}`
  },
  pow: {
    name: "Exponential Powers",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => a ** b,
    label: (out, a, b) => `pow(${a}, ${b}) = ${out}`
  },
  "and/add": {
    name: "And/Add",
    description: "Outputs A + B if both are greater than 0, otherwise 0.",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => (a <= 0 || b <= 0 ? 0 : a + b),
    label: joinLabel(" and/and ")
  },
  Percent: {
    name: "Percent",
    inputs: numbers("Value", "Max"),
    compactInputs: 2,
    output: (_gate, value, max) => (Math.abs(max) < NEARLY_ZERO ? 0 : (value / max) * 100),
    label: (out, value, max) => `${value} / ${max} * 100 = ${out}%`
  },
  Delta: {
    name: "Delta",
    description: "Gets the rate of change of the number.",
    inputs: numbers("A"),
    output: takeDelta,
    label: (out, a) => `Delta(${a}) = ${out}`
  },
  Delta360: {
    name: "Delta (Rectified)",
    description: "Gets the rate of change of an angle, from -180 to 180.",
    inputs: numbers("A"),
    output: (gate, a) => (((takeDelta(gate, a) % 360) + 540) % 360) - 180,
    label: (out, a) => `Delta(${a}) = ${out}`
  },
  Average: {
    name: "Average",
    ...EIGHT_NUMBERS,
    output: (_gate, ...values) => values.reduce((sum, value) => sum + value, 0) / values.length,
    label: (out, ...inputs) => `(${inputs.join(" + ")}) / ${inputs.length} = ${out}`
  },
  "increment/decrement": {
    name: "Increment/Decrement",
    description: "Increases and decreases its value by a number.",
    inputs: numbers("A", "Increment", "Decrement", "Reset"),
    output(gate, a, increment, decrement, reset) {
      gate.memory ??= 0;
      // The original has one variable for both, so a new A counts again while one of them is on
      if (isRising(gate, "prevValue", increment)) gate.memory += a;
      if (isRising(gate, "prevValue", decrement)) gate.memory -= a;
      if (isRising(gate, "prevReset", reset)) gate.memory = 0;
      return gate.memory;
    },
    label: (out, a) => `(${a} +/- LastNum) = ${out}`
  },
  clamp: {
    name: "Clamp",
    inputs: numbers("A", "Min", "Max"),
    output: (_gate, a, min, max) => clamp(a, min, max),
    label: (out, a, min, max) => `Clamp(${a},${min},${max}) = ${out}`
  }
};
