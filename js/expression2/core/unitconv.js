// js/expression2/core/unitconv.js
// Port of unitconv.lua: speed, length and weight.
import { convertUnit, fromUnit, toUnit } from "../../wire/units.js";
import { registerFunction } from "./init.js";

export function registerUnitConversion(registry) {
  registerFunction(registry, "toUnit(s,n)", (_state, [unit, value]) => toUnit(unit, value) ?? -1, 2, "n");
  registerFunction(registry, "fromUnit(s,n)", (_state, [unit, value]) => fromUnit(unit, value) ?? -1, 2, "n");
  registerFunction(registry, "convertUnit(s,s,n)", (_state, [from, to, value]) => {
    const factor = convertUnit(from, to);
    return factor === null ? -1 : value * factor;
  }, 2, "n");
}
