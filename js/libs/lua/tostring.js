// js/libs/lua/tostring.js
// tostring() and tonumber() of LuaJIT for the values that Lua itself has.

const LUA_NUMBER_PRECISION = 14;

const stripTrailingZeros = (str) => (str.includes(".") ? str.replace(/\.?0+$/, "") : str);

// Lua tostring(number): C printf "%.14g", plus inf/nan spelling. Other precisions are for "%g".
export function luaNumberToString(value, precision = LUA_NUMBER_PRECISION) {
  const n = Number(value);
  if (Number.isNaN(n)) return "nan";
  if (n === Infinity) return "inf";
  if (n === -Infinity) return "-inf";
  if (n === 0) return Object.is(n, -0) ? "-0" : "0";
  if (Number.isInteger(n) && Math.abs(n) < 10 ** precision) return String(n);

  // The exponent after rounding to the precision decides the notation.
  const [mantissa, expPart] = n.toExponential(precision - 1).split("e");
  const exp = Number(expPart);
  if (exp < -4 || exp >= precision) {
    // printf writes at least two exponent digits: 1e+20, 1e-05.
    const sign = exp < 0 ? "-" : "+";
    return `${stripTrailingZeros(mantissa)}e${sign}${String(Math.abs(exp)).padStart(2, "0")}`;
  }
  return stripTrailingZeros(n.toFixed(precision - 1 - exp));
}

/** Lua tonumber(text) of LuaJIT, which knows "inf" and "nan" too; null when it is not a number. */
export function luaToNumber(text) {
  const str = String(text).trim();
  const [, sign, word] = /^([-+]?)(inf|infinity|nan)$/i.exec(str) ?? [];
  if (word) return /nan/i.test(word) ? NaN : sign === "-" ? -Infinity : Infinity;
  if (!str || /^[-+]?0[bo]/i.test(str)) return null;
  const n = Number(str);
  return Number.isNaN(n) ? null : n;
}

// Lua tostring(table): "table: 0x..." with a stable fake address per object.
const tableAddresses = new WeakMap();
let nextTableAddress = 0x10000000;

export function luaTableAddress(obj) {
  if (!obj || (typeof obj !== "object" && typeof obj !== "function")) return "table: 0x00000000";
  let addr = tableAddresses.get(obj);
  if (addr === undefined) {
    nextTableAddress += 0x28;
    addr = nextTableAddress;
    tableAddresses.set(obj, addr);
  }
  return `table: 0x${addr.toString(16).padStart(8, "0")}`;
}
