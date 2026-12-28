// js/wire/gates/vector.js
// Port of wire/gates/vector.lua.
import { luaRound } from "../../libs/lua/math.js";
import { luaNumberToString } from "../../libs/lua/tostring.js";
import { angleMatrix, localToWorld, toTriple } from "../../libs/transform.js";
import { isInWorld } from "../../world/entities.js";
import { makeVec } from "../../world/vector.js";
import { clamp, eight, isRising, joinLabel, numbers, takeDeltaTime } from "./gate_helpers.js";

const AXES = ["x", "y", "z"];
const RAD = Math.PI / 180;
const MAX_INTEGRAL = 100000;
const TWO_VECTORS = Object.freeze({ A: "v", B: "v" });

/** A vector of what the function makes of every coordinate of the others. */
const combine = (fn, ...vectors) => makeVec(...AXES.map((axis) => fn(...vectors.map((v) => v[axis]))));
const add = (a, b) => combine((x, y) => x + y, a, b);
const sub = (a, b) => combine((x, y) => x - y, a, b);
const multiply = (v, factor) => combine((x) => x * factor, v);
const getLength = ({ x, y, z }) => Math.hypot(x, y, z);
const normalize = (v) => multiply(v, 1 / (getLength(v) || 1));
const isEqual = (a, b) => AXES.every((axis) => a[axis] === b[axis]);

/** Vector:Angle(): [yaw, pitch] in degrees from 0 to 360, a vector without a direction looks down. */
function getAngles({ x, y, z }) {
  if (x === 0 && y === 0) return [0, z > 0 ? 270 : 90];
  const [yaw, pitch] = [Math.atan2(y, x), Math.atan2(-z, Math.hypot(x, y))];
  return [yaw, pitch].map((angle) => (angle < 0 ? angle / RAD + 360 : angle / RAD));
}

/** Compares how long two vectors are. */
const makeLengthGate = (name, sign, compare) => ({
  name,
  description: "Compares the lengths of the vectors.",
  inputs: TWO_VECTORS,
  output: (_gate, a, b) => Number(compare(getLength(a), getLength(b))),
  label: (out, a, b) => `(|${a}| ${sign} |${b}|) = ${out}`
});

export const VECTOR_GATES = {
  vector_add: {
    name: "Addition",
    inputs: eight("v"),
    compactInputs: 2,
    out: "v",
    output: (_gate, ...vectors) => vectors.reduce(add),
    label: joinLabel(" + ")
  },
  vector_sub: {
    name: "Subtraction",
    inputs: TWO_VECTORS,
    out: "v",
    output: (_gate, a, b) => sub(a, b),
    label: joinLabel(" - ")
  },
  vector_neg: {
    name: "Negate",
    inputs: { A: "v" },
    out: "v",
    output: (_gate, a) => multiply(a, -1),
    label: (out, a) => `-${a} = ${out}`
  },
  vector_mul: {
    name: "Multiplication",
    description: "Multiplies every component of A by the same one of B.",
    inputs: TWO_VECTORS,
    out: "v",
    output: (_gate, a, b) => combine((x, y) => x * y, a, b),
    label: joinLabel(" * ")
  },
  vector_divide: {
    name: "Division",
    description: "Divides a vector by a number.",
    inputs: { A: "v", B: "n" },
    out: "v",
    output: (_gate, a, b) => combine((x) => x / b, a),
    label: joinLabel(" / ")
  },
  vector_dot: {
    name: "Dot Product",
    inputs: TWO_VECTORS,
    output: (_gate, a, b) => a.x * b.x + a.y * b.y + a.z * b.z,
    label: (out, a, b) => `dot(${a}, ${b}) = ${out}`
  },
  vector_cross: {
    name: "Cross Product",
    inputs: TWO_VECTORS,
    out: "v",
    output: (_gate, a, b) => makeVec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x),
    label: (out, a, b) => `cross(${a}, ${b}) = ${out}`
  },
  vector_ang: {
    name: "Angles (Degree)",
    description: "Outputs the angles of the direction that the vector points to.",
    inputs: { A: "v" },
    outputs: numbers("Yaw", "Pitch"),
    output: (_gate, a) => getAngles(a),
    label: (out, a) => `ang(${a}) = ${out.Yaw}, ${out.Pitch}`
  },
  vector_angrad: {
    name: "Angles (Radian)",
    description: "Outputs the angles of the direction that the vector points to.",
    inputs: { A: "v" },
    outputs: numbers("Yaw", "Pitch"),
    output: (_gate, a) => getAngles(a).map((angle) => angle * RAD),
    label: (out, a) => `angr(${a}) = ${out.Yaw}, ${out.Pitch}`
  },
  vector_mag: {
    name: "Magnitude",
    description: "Outputs the length of the vector.",
    inputs: { A: "v" },
    output: (_gate, a) => getLength(a),
    label: (out, a) => `|${a}| = ${out}`
  },
  vector_convto: {
    name: "Compose",
    description: "Combines three numbers into a vector.",
    inputs: numbers("X", "Y", "Z"),
    out: "v",
    output: (_gate, x, y, z) => makeVec(x, y, z),
    label: (out, x, y, z) => `vector(${x},${y},${z}) = ${out}`
  },
  vector_convfrom: {
    name: "Decompose",
    description: "Splits a vector into three numbers.",
    inputs: { A: "v" },
    outputs: numbers("X", "Y", "Z"),
    output: (_gate, a) => [a.x, a.y, a.z],
    label: (out, a) => `${a} -> X:${out.X} Y:${out.Y} Z:${out.Z}`
  },
  vector_norm: {
    name: "Normalise",
    description: "Outputs the vector adjusted to have a magnitude of 1.",
    inputs: { A: "v" },
    out: "v",
    output: (_gate, a) => normalize(a),
    label: (out, a) => `norm(${a}) = ${out}`
  },
  vector_ident: {
    name: "Identity",
    inputs: { A: "v" },
    out: "v",
    output: (_gate, a) => a,
    label: (out, a) => `${a} = ${out}`
  },
  vector_rand: {
    name: "Random",
    description: "Outputs a random vector with a magnitude of 1, all of its components are positive.",
    inputs: {},
    out: "v",
    timed: true,
    output: () => normalize(makeVec(Math.random(), Math.random(), Math.random())),
    label: () => "Random Vector"
  },
  vector_derive: {
    name: "Delta",
    description: "Outputs the rate of change of the vector.",
    inputs: { A: "v" },
    out: "v",
    timed: true,
    output(gate, a) {
      const time = takeDeltaTime(gate);
      const change = sub(a, gate.last ?? makeVec());
      gate.last = a;
      return time === 0 ? makeVec() : multiply(change, 1 / time);
    },
    label: (out, a) => `diff(${a}) = ${out}`
  },
  vector_cint: {
    name: "Component Integral",
    description: "Integrates the vector.",
    inputs: { A: "v" },
    out: "v",
    timed: true,
    output(gate, a) {
      gate.sum = add(gate.sum ?? makeVec(), multiply(a, takeDeltaTime(gate)));
      if (getLength(gate.sum) > MAX_INTEGRAL) gate.sum = multiply(normalize(gate.sum), MAX_INTEGRAL);
      return gate.sum;
    },
    label: (out, a) => `int(${a}) = ${out}`
  },
  vector_mux: {
    name: "Multiplexer",
    description: "Selects between 8 different vectors based on a number.",
    inputs: { Sel: "n", ...eight("v") },
    compactInputs: 3,
    out: "v",
    // Only those with a wire count. Without a wire at Sel there is a vector in its place
    output: (_gate, sel, ...vectors) => (typeof sel === "number" ? vectors[Math.floor(sel) - 1] : null),
    label: (out, sel) => `Select: ${sel}  Out: ${out}`
  },
  vector_dmx: {
    name: "Demultiplexer",
    description: "Outputs a vector to one of 8 outputs based on a number.",
    inputs: { Sel: "n", In: "v" },
    outputs: eight("v"),
    output: (_gate, sel, value) => Array.from("ABCDEFGH", (_, i) => (i === Math.floor(sel) - 1 ? value : makeVec())),
    label: (_out, sel, value) => `Select: ${sel}, In: ${value}`
  },
  vector_latch: {
    name: "Latch",
    description: "Stores a vector when Clk changes and is greater than 0.",
    inputs: { In: "v", Clk: "n" },
    out: "v",
    output(gate, value, clk) {
      if (isRising(gate, "prevClk", clk)) gate.value = value;
      return gate.value;
    },
    label: (out, value, clk) => `Latch Data: ${value}  Clock: ${clk}  Out: ${out}`
  },
  vector_dlatch: {
    name: "D-Latch",
    description: "Stores a vector while Clk is greater than 0.",
    inputs: { In: "v", Clk: "n" },
    out: "v",
    output(gate, value, clk) {
      if (clk > 0) gate.value = value;
      return gate.value;
    },
    label: (out, value, clk) => `Latch Data: ${value}  Clock: ${clk}  Out: ${out}`
  },
  vector_compeq: {
    name: "Equal",
    inputs: TWO_VECTORS,
    output: (_gate, a, b) => Number(isEqual(a, b)),
    label: (out, a, b) => `(${a} == ${b}) = ${out}`
  },
  vector_compineq: {
    name: "Not Equal",
    inputs: TWO_VECTORS,
    output: (_gate, a, b) => Number(!isEqual(a, b)),
    label: (out, a, b) => `(${a} != ${b}) = ${out}`
  },
  vector_complt: makeLengthGate("Less Than", "<", (a, b) => a < b),
  vector_complteq: makeLengthGate("Less Than or Equal To", "<=", (a, b) => a <= b),
  vector_compgt: makeLengthGate("Greater Than", ">", (a, b) => a > b),
  vector_compgteq: makeLengthGate("Greater Than or Equal To", ">=", (a, b) => a >= b),
  vector_positive: {
    name: "Positive",
    description: "Outputs a vector with its components converted to positive numbers.",
    inputs: { A: "v" },
    out: "v",
    output: (_gate, a) => combine(Math.abs, a),
    label: (out, a) => `abs(${a}) = ${out}`
  },
  vector_round: {
    name: "Round",
    inputs: { A: "v" },
    out: "v",
    output: (_gate, a) => combine(luaRound, a),
    label: (out, a) => `round(${a}) = ${out}`
  },
  vector_max: {
    name: "Largest",
    description: "Outputs the longer one of two vectors.",
    inputs: TWO_VECTORS,
    out: "v",
    output: (_gate, a, b) => (getLength(a) > getLength(b) ? a : b),
    label: (out, a, b) => `max(${a} , ${b}) = ${out}`
  },
  vector_min: {
    name: "Smallest",
    description: "Outputs the shorter one of two vectors.",
    inputs: TWO_VECTORS,
    out: "v",
    output: (_gate, a, b) => (getLength(a) < getLength(b) ? a : b),
    label: (out, a, b) => `min(${a} , ${b}) = ${out}`
  },
  vector_shiftl: {
    name: "Shift Components Left",
    inputs: { A: "v" },
    out: "v",
    output: (_gate, a) => makeVec(a.y, a.z, a.x),
    label: (out, a) => `shiftL(${a}) = ${out}`
  },
  vector_shiftr: {
    name: "Shift Components Right",
    inputs: { A: "v" },
    out: "v",
    output: (_gate, a) => makeVec(a.z, a.x, a.y),
    label: (out, a) => `shiftR(${a}) = ${out}`
  },
  vector_isinworld: {
    name: "Is In World",
    description: "Outputs 1 if a vector is within the world bounds.",
    inputs: { A: "v" },
    output: (_gate, a) => Number(isInWorld(toTriple(a))),
    label: (out, a) => `isInWorld(${a}) = ${out}`
  },
  vector_tostr: {
    name: "To String",
    inputs: { A: "v" },
    out: "s",
    output: (_gate, a) => `[${AXES.map((axis) => luaNumberToString(a[axis])).join(",")}]`,
    label: (out, a) => `toString(${a}) = "${out}"`
  },
  vector_select: {
    name: "Select",
    description: "Outputs the input with the number Choice, 1 is A.",
    inputs: { Choice: "n", ...eight("v") },
    out: "v",
    output: (_gate, choice, ...vectors) => vectors[clamp(choice, 1, 8) - 1],
    label: (out, choice) => `select(${choice}) = ${out}`
  },
  vector_rotate: {
    name: "Rotate",
    description: "Rotates a vector by the given angle.",
    inputs: { A: "v", B: "a" },
    out: "v",
    output: (_gate, a, b) => makeVec(...localToWorld([0, 0, 0], angleMatrix(toTriple(b)), toTriple(a))),
    label: (out, a, b) => `rotate(${a}, ${b}) = ${out}`
  },
  vector_mulcomp: {
    name: "Multiplication (component)",
    description: "Multiplies a vector by a number.",
    inputs: { A: "v", B: "n" },
    out: "v",
    output: (_gate, a, b) => multiply(a, b),
    label: joinLabel(" * ")
  },
  vector_clampn: {
    name: "Clamp (numbers)",
    description: "Clamps the vector's components between numbers Min and Max.",
    inputs: { A: "v", Min: "n", Max: "n" },
    out: "v",
    output: (_gate, a, min, max) => combine((x) => clamp(x, Math.min(min, max), Math.max(min, max)), a),
    label: (out, a, min, max) => `Clamp(${a},${min},${max}) = ${out}`
  },
  vector_clampv: {
    name: "Clamp (vectors)",
    description: "Clamps the vector between vectors Min and Max.",
    inputs: { A: "v", Min: "v", Max: "v" },
    out: "v",
    output: (_gate, a, min, max) =>
      combine((x, low, high) => clamp(x, Math.min(low, high), Math.max(low, high)), a, min, max),
    label: (out, a, min, max) => `Clamp(${a},${min},${max}) = ${out}`
  }
};
