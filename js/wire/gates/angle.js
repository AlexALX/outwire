// js/wire/gates/angle.js
// Port of wire/gates/angle.lua.
import { luaRound } from "../../libs/lua/math.js";
import { luaNumberToString } from "../../libs/lua/tostring.js";
import { Angle } from "../../world/angle.js";
import { makeVec } from "../../world/vector.js";
import { clamp, eight, joinLabel, numbers, takeDeltaTime } from "./gate_helpers.js";

const PARTS = ["p", "y", "r"];
const TWO_ANGLES = Object.freeze({ A: "a", B: "a" });

/** An angle of what the function makes of every part of the others. */
const combine = (fn, ...angles) => new Angle(...PARTS.map((part) => fn(...angles.map((angle) => angle[part]))));
const multiply = (angle, factor) => combine((x) => x * factor, angle);
const isEqual = (a, b) => PARTS.every((part) => a[part] === b[part]);

export const ANGLE_GATES = {
  angle_add: {
    name: "Addition",
    inputs: eight("a"),
    compactInputs: 2,
    out: "a",
    output: (_gate, ...angles) => angles.reduce((a, b) => combine((x, y) => x + y, a, b)),
    label: joinLabel(" + ")
  },
  angle_sub: {
    name: "Subtraction",
    inputs: TWO_ANGLES,
    out: "a",
    output: (_gate, a, b) => combine((x, y) => x - y, a, b),
    label: joinLabel(" - ")
  },
  angle_neg: {
    name: "Negate",
    inputs: { A: "a" },
    out: "a",
    output: (_gate, a) => multiply(a, -1),
    label: (out, a) => `-${a} = ${out}`
  },
  angle_mul: {
    name: "Multiplication",
    description: "Multiplies every component of A by the same one of B.",
    inputs: TWO_ANGLES,
    out: "a",
    output: (_gate, a, b) => combine((x, y) => x * y, a, b),
    label: joinLabel(" * ")
  },
  angle_derive: {
    name: "Delta",
    description: "Outputs the rate of change of the angle.",
    inputs: { A: "a" },
    out: "a",
    timed: true,
    output(gate, a) {
      const time = takeDeltaTime(gate);
      const last = gate.last ?? new Angle();
      gate.last = a;
      return time === 0 ? new Angle() : combine((x, y) => (x - y) / time, a, last);
    },
    label: (out, a) => `diff(${a}) = ${out}`
  },
  angle_divide: {
    name: "Division",
    description: "Divides every component of A by the same one of B.",
    inputs: TWO_ANGLES,
    out: "a",
    output: (_gate, a, b) => (b.isZero() ? new Angle() : combine((x, y) => x / y, a, b)),
    label: joinLabel(" / ")
  },
  angle_convto: {
    name: "Compose",
    description: "Combines three numbers into an angle.",
    inputs: numbers("Pitch", "Yaw", "Roll"),
    out: "a",
    output: (_gate, pitch, yaw, roll) => new Angle(pitch, yaw, roll),
    label: (out, pitch, yaw, roll) => `angle(${pitch},${yaw},${roll}) = ${out}`
  },
  angle_convfrom: {
    name: "Decompose",
    description: "Splits an angle into three numbers.",
    inputs: { A: "a" },
    outputs: numbers("Pitch", "Yaw", "Roll"),
    output: (_gate, a) => a.unpack(),
    label: (out, a) => `${a} -> Pitch:${out.Pitch} Yaw:${out.Yaw} Roll:${out.Roll}`
  },
  angle_ident: {
    name: "Identity",
    inputs: { A: "a" },
    out: "a",
    output: (_gate, a) => a,
    label: (out, a) => `${a} = ${out}`
  },
  angle_shiftl: {
    name: "Shift Components Left",
    inputs: { A: "a" },
    out: "a",
    output: (_gate, a) => new Angle(a.y, a.r, a.p),
    label: (out, a) => `shiftL(${a}) = ${out}`
  },
  angle_shiftr: {
    name: "Shift Components Right",
    inputs: { A: "a" },
    out: "a",
    output: (_gate, a) => new Angle(a.r, a.p, a.y),
    label: (out, a) => `shiftR(${a}) = ${out}`
  },
  angle_fruvecs: {
    name: "Direction - (forward, up, right)",
    inputs: { A: "a" },
    outputs: { Forward: "v", Up: "v", Right: "v" },
    timed: true,
    output: (_gate, a) => [a.forward(), a.up(), a.right()].map((axis) => makeVec(...axis)),
    label: (out) => `Forward = ${out.Forward}\nUp = ${out.Up}\nRight = ${out.Right}`
  },
  angle_norm: {
    name: "Normalize",
    description: "Makes the angle fit within +/-180 degrees.",
    inputs: { A: "a" },
    out: "a",
    output: (_gate, a) => a.clone().normalize(),
    label: (out, a) => `normalize(${a}) = ${out}`
  },
  angle_tostr: {
    name: "To String",
    inputs: { A: "a" },
    out: "s",
    output: (_gate, a) => `[${a.unpack().map((x) => luaNumberToString(x)).join(",")}]`,
    label: (out, a) => `toString(${a}) = "${out}"`
  },
  angle_compeq: {
    name: "Equal",
    inputs: TWO_ANGLES,
    output: (_gate, a, b) => Number(isEqual(a, b)),
    label: (out, a, b) => `(${a} == ${b}) = ${out}`
  },
  angle_compineq: {
    name: "Not Equal",
    inputs: TWO_ANGLES,
    output: (_gate, a, b) => Number(!isEqual(a, b)),
    label: (out, a, b) => `(${a} != ${b}) = ${out}`
  },
  angle_round: {
    name: "Round",
    inputs: { A: "a" },
    out: "a",
    output: (_gate, a) => combine(luaRound, a),
    label: (out, a) => `round(${a}) = ${out}`
  },
  angle_select: {
    name: "Select",
    description: "Outputs the input with the number Choice, 1 is A.",
    inputs: { Choice: "n", ...eight("a") },
    out: "a",
    output: (_gate, choice, ...angles) => angles[clamp(choice, 1, 8) - 1],
    label: (out, choice) => `select(${choice}) = ${out}`
  },
  angle_mulcomp: {
    name: "Multiplication (component)",
    description: "Multiplies an angle by a number.",
    inputs: { A: "a", B: "n" },
    out: "a",
    output: (_gate, a, b) => multiply(a, b),
    label: joinLabel(" * ")
  },
  angle_clampn: {
    name: "Clamp (numbers)",
    description: "Clamps the angle's components between numbers Min and Max.",
    inputs: { A: "a", Min: "n", Max: "n" },
    out: "a",
    output: (_gate, a, min, max) => combine((x) => clamp(x, Math.min(min, max), Math.max(min, max)), a),
    label: (out, a, min, max) => `Clamp(${a},${min},${max}) = ${out}`
  },
  angle_clampa: {
    name: "Clamp (angles)",
    description: "Clamps the angle between angles Min and Max.",
    inputs: { A: "a", Min: "a", Max: "a" },
    out: "a",
    output: (_gate, a, min, max) =>
      combine((x, low, high) => clamp(x, Math.min(low, high), Math.max(low, high)), a, min, max),
    label: (out, a, min, max) => `Clamp(${a},${min},${max}) = ${out}`
  }
};
