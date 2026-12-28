// js/wire/gates/bitwise.js
// Port of wire/gates/bitwise.lua. As in Lua the results are integers with a sign, of 32 bits.
import { toBit } from "../../libs/lua/math.js";
import { joinLabel, numbers } from "./gate_helpers.js";

export const BITWISE_GATES = {
  bnot: {
    name: "Not",
    inputs: numbers("A"),
    output: (_gate, a) => ~toBit(a),
    label: (out, a) => `not ${a} = ${out}`
  },
  bor: {
    name: "Or",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => toBit(a) | toBit(b),
    label: joinLabel(" or ")
  },
  band: {
    name: "And",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => toBit(a) & toBit(b),
    label: joinLabel(" and ")
  },
  bxor: {
    name: "Xor",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => toBit(a) ^ toBit(b),
    label: joinLabel(" xor ")
  },
  bshr: {
    name: "Bit shift right",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => (toBit(a) >>> toBit(b)) | 0,
    label: joinLabel(" >> ")
  },
  bshl: {
    name: "Bit shift left",
    inputs: numbers("A", "B"),
    output: (_gate, a, b) => toBit(a) << toBit(b),
    label: joinLabel(" << ")
  }
};
