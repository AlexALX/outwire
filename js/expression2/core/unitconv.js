// js/expression2/core/unitconv.js
// Port of unitconv.lua: speed, length and weight.
import { findUnitTable } from "../../wire/units.js";
import { registerFunction } from "./init.js";

export function registerUnitConversion(registry) {
  registerFunction(registry, "toUnit(s,n)", (_state, [unit, value]) => {
    const table = findUnitTable(unit);
    return table ? value * table[unit] : -1;
  }, 2, "n");
  registerFunction(registry, "fromUnit(s,n)", (_state, [unit, value]) => {
    const table = findUnitTable(unit);
    return table ? value / table[unit] : -1;
  }, 2, "n");
  registerFunction(registry, "convertUnit(s,s,n)", (_state, [from, to, value]) => {
    const table = findUnitTable(from, to);
    return table ? value * (table[to] / table[from]) : -1;
  }, 2, "n");
}
