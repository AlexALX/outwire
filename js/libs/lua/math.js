// js/libs/lua/math.js
// Arithmetic that differs from the one of JavaScript.

/** Lua's % operator (the result has the sign of the divisor). */
export function luaMod(a, b) {
  return a - Math.floor(a / b) * b;
}

/** math.Round(x): halves go up, also those of negative numbers. */
export function luaRound(x) {
  return Math.floor(Number(x) + 0.5);
}

/** bit.tobit(): an integer of 32 bits with its sign. Lua rounds here, a half goes to the even number. */
export function toBit(x) {
  const n = Number(x);
  const down = Math.floor(n);
  const half = n - down;
  return half > 0.5 || (half === 0.5 && down % 2 !== 0) ? (down + 1) | 0 : down | 0;
}
