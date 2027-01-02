// js/wire/gates/unitconv.js
// Port of wire/gates/unitconv.lua.
import { convertUnit, fromUnit, toUnit } from "../units.js";

export const UNIT_GATES = {
  unit_tounit: {
    name: "To Unit",
    description: "Converts a value from Source units (inches) to the specified unit. "
      + "Supports speed (m/s, km/h, mph...), length (m, cm, ft...) and weight (kg, lb, oz...).",
    inputs: { Value: "n", Unit: "s" },
    output: (_gate, value, unit) => toUnit(unit, value) ?? 0,
    label: (out, value, unit) => `toUnit(${value}, ${unit}) = ${out}`
  },
  unit_fromunit: {
    name: "From Unit",
    description: "Converts a value from the specified unit back to Source units (inches). "
      + "Supports speed, length and weight.",
    inputs: { Value: "n", Unit: "s" },
    output: (_gate, value, unit) => fromUnit(unit, value) ?? 0,
    label: (out, value, unit) => `fromUnit(${value}, ${unit}) = ${out}`
  },
  unit_convertunit: {
    name: "Convert Unit",
    description: "Returns the conversion factor between two units. "
      + "Both units must be of the same type (speed, length or weight).",
    inputs: { From: "s", To: "s" },
    output: (_gate, from, to) => convertUnit(from, to) ?? 0,
    label: (out, from, to) => `convertUnit(${from} -> ${to}) = ${out}`
  }
};
