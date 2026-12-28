// js/wire/gates/trig.js
// Port of wire/gates/trig.lua.
import { luaMod } from "../../libs/lua/math.js";
import { numbers } from "./gate_helpers.js";

const DEG = 180 / Math.PI;

/** math.AngleDifference(), from -180 up to 180 */
const angleDifference = (a, b) => luaMod(a - b + 180, 360) - 180;

/** A gate with a function of a number, e.g. "sin(A) = 1". Units: what the label writes behind the number and the result. */
const makeGate = (name, functionName, compute, [inputUnit, outputUnit]) => ({
  name,
  inputs: numbers("A"),
  output: (_gate, a) => compute(a),
  label: (out, a) => `${functionName}(${a}${inputUnit}) = ${out}${outputUnit}`
});

export const TRIG_GATES = {
  quadratic: {
    name: "Quadratic Formula",
    description: "Solves for X in the quadratic equation.",
    inputs: numbers("A", "B", "C"),
    outputs: numbers("Pos", "Neg"),
    output(_gate, a, b, c) {
      const root = Math.sqrt(b ** 2 - 4 * a * c);
      return [(-b + root) / (2 * a), (-b - root) / (2 * a)];
    },
    label: (out, a, b, c) =>
      `AX^2 + BX + C\n(-${b} +/- sqrt(${b}^2 - 4*${a}*${c})) / (2*${a}) = ${out.Pos},${out.Neg}`
  },
  sin: makeGate("Sin(Rad)", "sin", Math.sin, ["rad", ""]),
  cos: makeGate("Cos(Rad)", "cos", Math.cos, ["rad", ""]),
  tan: makeGate("Tan(Rad)", "tan", Math.tan, ["rad", ""]),
  asin: makeGate("Asin(Rad)", "asin", Math.asin, ["", "rad"]),
  acos: makeGate("Acos(Rad)", "acos", Math.acos, ["", "rad"]),
  atan: makeGate("Atan(Rad)", "atan", Math.atan, ["", "rad"]),
  sin_d: makeGate("Sin(Deg)", "sin", (a) => Math.sin(a / DEG), ["deg", ""]),
  cos_d: makeGate("Cos(Deg)", "cos", (a) => Math.cos(a / DEG), ["deg", ""]),
  tan_d: makeGate("Tan(Deg)", "tan", (a) => Math.tan(a / DEG), ["deg", ""]),
  asin_d: makeGate("Asin(Deg)", "asin", (a) => Math.asin(a) * DEG, ["", "deg"]),
  acos_d: makeGate("Acos(Deg)", "acos", (a) => Math.acos(a) * DEG, ["", "deg"]),
  atan_d: makeGate("Atan(Deg)", "atan", (a) => Math.atan(a) * DEG, ["", "deg"]),
  rad2deg: {
    name: "Radians to Degrees",
    inputs: numbers("A"),
    output: (_gate, a) => a * DEG,
    label: (out, a) => `${a}rad = ${out}deg`
  },
  deg2rad: {
    name: "Degrees to Radians",
    inputs: numbers("A"),
    output: (_gate, a) => a / DEG,
    label: (out, a) => `${a}deg = ${out}rad`
  },
  angdiff: {
    name: "Difference(rad)",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => angleDifference(a * DEG, b * DEG) / DEG,
    label: (out, a, b) => `${a}rad - ${b}rad = ${out}rad`
  },
  angdiff_d: {
    name: "Difference(deg)",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => angleDifference(a, b),
    label: (out, a, b) => `${a}deg - ${b}deg = ${out}deg`
  },
  atan2: {
    name: "Atan2",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => Math.atan2(a, b),
    label: (out, a, b) => `atan2(${a},${b}) = ${out}`
  }
};
