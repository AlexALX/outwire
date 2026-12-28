import { luaMod } from "../../libs/lua/math.js";
import { luaNumberToString } from "../../libs/lua/tostring.js";
import { makeVec2 } from "../../world/vector.js";
import { registerFunction, registerMethod, registerOperator } from "./init.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const LOG2 = Math.log(2);
const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const toNum = Number;

function regOp(registry, name, pars, rets, fn, cost = 1) {
  registerOperator(registry, name, pars, rets, fn, cost);
}

function frexpJS(value) {
  const x = Number(value);
  if (x === 0 || !Number.isFinite(x) || Number.isNaN(x)) {
    return makeVec2(x, 0);
  }
  const absX = Math.abs(x);
  let exp = Math.floor(Math.log2(absX)) + 1;
  let mantissa = x / 2 ** exp;
  if (Math.abs(mantissa) >= 1) {
    mantissa /= 2;
    exp += 1;
  } else if (Math.abs(mantissa) < 0.5 && mantissa !== 0) {
    mantissa *= 2;
    exp -= 1;
  }
  return makeVec2(mantissa, exp);
}

function toBaseE2(number, base, state) {
  const n = Number(number);
  if (n < 0) return "-" + toBaseE2(-n, base, state);

  const b = Math.floor(Number(base));
  if (b === 10) return luaNumberToString(n);
  if (Number.isNaN(b) || b < 2 || b > 36) return "0";

  const intVal = Math.floor(n);
  if (Number.isNaN(intVal) || intVal === 0) return "0";

  const loops = Math.floor(Math.log(intVal) / Math.log(b)) + 1;
  if (!Number.isFinite(loops)) return "inf";

  let cur = intVal;
  const out = new Array(loops);
  for (let i = loops - 1; i >= 0; i--) {
    out[i] = CHARS[cur % b];
    cur = Math.floor(cur / b);
  }

  if (state && typeof state === "object") {
    state.prf = (state.prf || 0) + loops * 4;
  }

  return out.join("");
}

function unwrapArgs(a, b) {
  if (Array.isArray(a)) return { state: b, args: a };
  if (Array.isArray(b)) return { state: a, args: b };
  return { state: null, args: [] };
}

export function registerNumberCore(registry) {
  const { registerConstant } = registry.__e2;
  registerConstant("PI", Math.PI, "n", "Pi");
  registerConstant("INF", Infinity, "n", "Infinity");
  registerConstant("E", Math.E, "n", "Euler's number");
  registerConstant("PHI", (1 + Math.sqrt(5)) / 2, "n", "Golden ratio");
  registerConstant("TAU", Math.PI * 2, "n", "Tau (2 * PI)");

  registry.__e2?.registerType("normal", "n", 0, (v) => typeof v !== "number");

  // Operators (from number.lua)
  regOp(registry, "neg", "n", "n", (_state, a) => -Number(a), 0.5);

  regOp(registry, "add", "n,n", "n", (_state, a, b) => Number(a) + Number(b), 1);
  regOp(registry, "sub", "n,n", "n", (_state, a, b) => Number(a) - Number(b), 1);
  regOp(registry, "mul", "n,n", "n", (_state, a, b) => Number(a) * Number(b), 1);
  regOp(registry, "div", "n,n", "n", (_state, a, b) => Number(a) / Number(b), 1);
  regOp(registry, "mod", "n,n", "n", (_state, a, b) => luaMod(Number(a), Number(b)), 1);
  regOp(registry, "exp", "n,n", "n", (_state, a, b) => Number(a) ** Number(b), 1);

  regOp(registry, "eq", "n,n", "n", (_state, a, b) => (Number(a) === Number(b) ? 1 : 0), 1);
  regOp(registry, "gth", "n,n", "n", (_state, a, b) => (Number(a) > Number(b) ? 1 : 0), 1.5);
  regOp(registry, "lth", "n,n", "n", (_state, a, b) => (Number(a) < Number(b) ? 1 : 0), 1.5);
  regOp(registry, "geq", "n,n", "n", (_state, a, b) => (Number(a) >= Number(b) ? 1 : 0), 1.5);
  regOp(registry, "leq", "n,n", "n", (_state, a, b) => (Number(a) <= Number(b) ? 1 : 0), 1.5);

  // min / max (2..4 args, matching number.lua)
  registerFunction(registry, "min(n,n)", (_state, args) => Math.min(toNum(args[0]), toNum(args[1])), 1, "n");
  registerFunction(registry, "min(n,n,n)", (_state, args) => Math.min(toNum(args[0]), toNum(args[1]), toNum(args[2])), 1, "n");
  registerFunction(registry, "min(n,n,n,n)", (_state, args) => Math.min(toNum(args[0]), toNum(args[1]), toNum(args[2]), toNum(args[3])), 1, "n");

  registerFunction(registry, "max(n,n)", (_state, args) => Math.max(toNum(args[0]), toNum(args[1])), 1, "n");
  registerFunction(registry, "max(n,n,n)", (_state, args) => Math.max(toNum(args[0]), toNum(args[1]), toNum(args[2])), 1, "n");
  registerFunction(registry, "max(n,n,n,n)", (_state, args) => Math.max(toNum(args[0]), toNum(args[1]), toNum(args[2]), toNum(args[3])), 1, "n");

  // Checks
  registerFunction(registry, "isfinite(n)", (_state, args) => (Number.isFinite(Number(args[0])) ? 1 : 0), 2, "n");
  registerFunction(registry, "isinf(n)", (_state, args) => {
    const v = Number(args[0]);
    if (v === Infinity) return 1;
    if (v === -Infinity) return -1;
    return 0;
  }, 2, "n");
  registerFunction(registry, "isnan(n)", (_state, args) => (Number.isNaN(Number(args[0])) ? 1 : 0), 2, "n");

  // Remap & rounding & modular helpers
  registerFunction(registry, "remap(n,n,n,n,n)", (_state, args) => {
    const value = toNum(args[0]);
    const inMin = toNum(args[1]);
    const inMax = toNum(args[2]);
    const outMin = toNum(args[3]);
    const outMax = toNum(args[4]);
    return ((value - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
  }, 2, "n");

  registerFunction(registry, "abs(n)", (_state, args) => Math.abs(toNum(args[0])), 2, "n");

  registerFunction(registry, "ceil(n)", (_state, args) => Math.ceil(toNum(args[0])), 2, "n");
  registerFunction(registry, "ceil(n,n)", (_state, args) => {
    const shf = 10 ** Math.floor(toNum(args[1]) + 0.5);
    return Math.ceil(toNum(args[0]) * shf) / shf;
  }, 2, "n");

  registerFunction(registry, "floor(n)", (_state, args) => Math.floor(toNum(args[0])), 2, "n");
  registerFunction(registry, "floor(n,n)", (_state, args) => {
    const shf = 10 ** Math.floor(toNum(args[1]) + 0.5);
    return Math.floor(toNum(args[0]) * shf) / shf;
  }, 2, "n");

  registerFunction(registry, "round(n)", (_state, args) => Math.floor(toNum(args[0]) + 0.5), 2, "n");
  registerFunction(registry, "round(n,n)", (_state, args) => {
    const shf = 10 ** Math.floor(toNum(args[1]) + 0.5);
    return Math.floor(toNum(args[0]) * shf + 0.5) / shf;
  }, 2, "n");

  registerFunction(registry, "int(n)", (_state, args) => {
    const n = toNum(args[0]);
    return n >= 0 ? Math.floor(n) : Math.ceil(n);
  }, 2, "n");

  registerFunction(registry, "frac(n)", (_state, args) => {
    const n = toNum(args[0]);
    return luaMod(n, n >= 0 ? 1 : -1);
  }, 2, "n");

  registerFunction(registry, "mod(n,n)", (_state, args) => {
    const lhs = toNum(args[0]);
    const rhs = toNum(args[1]);
    return luaMod(lhs, lhs >= 0 ? rhs : -rhs);
  }, 2, "n");

  registerFunction(registry, "wrap(n,n)", (_state, args) => {
    const lhs = toNum(args[0]);
    const rhs = toNum(args[1]);
    return luaMod(lhs + rhs, rhs * 2) - rhs;
  }, 2, "n");

  registerFunction(registry, "clamp(n,n,n)", (_state, args) =>
    Math.min(Math.max(toNum(args[0]), toNum(args[1])), toNum(args[2])),
    2,
    "n"
  );

  registerFunction(registry, "inrange(n,n,n)", (_state, args) => {
    const value = toNum(args[0]);
    const minV = toNum(args[1]);
    const maxV = toNum(args[2]);
    return minV <= value && value <= maxV ? 1 : 0;
  }, 2, "n");

  registerFunction(registry, "lerp(n,n,n)", (_state, args) => {
    const from = toNum(args[0]);
    const to = toNum(args[1]);
    const fraction = Math.min(Math.max(toNum(args[2]), 0), 1); // Lerp() of the game clamps it
    return from + (to - from) * fraction;
  }, 2, "n");

  registerFunction(registry, "sign(n)", (_state, args) => {
    const n = toNum(args[0]);
    return n > 0 ? 1 : n < 0 ? -1 : 0;
  }, 2, "n");

  // Random
  registerFunction(registry, "random()", () => Math.random(), 2, "n");
  registerFunction(registry, "random(n)", (_state, args) => Math.random() * toNum(args[0]), 2, "n");
  registerFunction(registry, "random(n,n)", (_state, args) => {
    const low = toNum(args[0]);
    const high = toNum(args[1]);
    return low + Math.random() * (high - low);
  }, 2, "n");

  // Same formulas as math.random(n) and math.random(a, b) of LuaJIT: integers, both bounds included
  registerFunction(registry, "randint(n)", (_state, args) => Math.floor(Math.random() * toNum(args[0])) + 1, 2, "n");
  registerFunction(registry, "randint(n,n)", (_state, args) => {
    const a = toNum(args[0]);
    const b = toNum(args[1]);
    const low = Math.min(a, b);
    const high = Math.max(a, b);
    return Math.floor(Math.random() * (high - low + 1)) + low;
  }, 2, "n");

  // Factorial, roots, exponents, logs
  registerFunction(registry, "factorial(n)", (_state, args) => {
    const n = toNum(args[0]);
    if (n < 0) return NaN;
    if (n > 170) return Infinity;
    let res = 1;
    for (let i = 2; i <= n; i++) res *= i;
    return res;
  }, 10, "n");

  registerFunction(registry, "sqrt(n)", (_state, args) => Math.sqrt(toNum(args[0])), 2, "n");
  registerFunction(registry, "cbrt(n)", (_state, args) => toNum(args[0]) ** (1 / 3), 2, "n");
  registerFunction(registry, "root(n,n)", (_state, args) => toNum(args[0]) ** (1 / toNum(args[1])), 2, "n");

  registerFunction(registry, "e()", () => Math.E, 2, "n");
  registerFunction(registry, "exp(n)", (_state, args) => Math.exp(toNum(args[0])), 2, "n");
  registerFunction(registry, "frexp(n)", (_state, args) => frexpJS(args[0]), 2, "xv2");
  registerFunction(registry, "ln(n)", (_state, args) => Math.log(toNum(args[0])), 2, "n");
  registerFunction(registry, "log2(n)", (_state, args) => Math.log(toNum(args[0])) / LOG2, 2, "n");
  registerFunction(registry, "log10(n)", (_state, args) => Math.log10(toNum(args[0])), 2, "n");
  registerFunction(registry, "log(n,n)", (_state, args) => Math.log(toNum(args[0])) / Math.log(toNum(args[1])), 2, "n");

  registerFunction(registry, "inf()", () => Infinity, 1, "n");
  registerFunction(registry, "pi()", () => Math.PI, 1, "n");
  registerFunction(registry, "toRad(n)", (_state, args) => toNum(args[0]) * DEG2RAD, 1, "n");
  registerFunction(registry, "toDeg(n)", (_state, args) => toNum(args[0]) * RAD2DEG, 1, "n");

  // Trig (degrees)
  registerFunction(registry, "acos(n)", (_state, args) => Math.acos(toNum(args[0])) * RAD2DEG, 2, "n");
  registerFunction(registry, "asin(n)", (_state, args) => Math.asin(toNum(args[0])) * RAD2DEG, 2, "n");
  registerFunction(registry, "atan(n)", (_state, args) => Math.atan(toNum(args[0])) * RAD2DEG, 2, "n");
  registerFunction(registry, "atan(n,n)", (_state, args) => Math.atan2(toNum(args[0]), toNum(args[1])) * RAD2DEG, 2, "n");
  registerFunction(registry, "atan2(n,n)", (_state, args) => Math.atan2(toNum(args[0]), toNum(args[1])), 2, "n");
  registerFunction(registry, "cos(n)", (_state, args) => Math.cos(toNum(args[0]) * DEG2RAD), 2, "n");
  registerFunction(registry, "sec(n)", (_state, args) => 1 / Math.cos(toNum(args[0]) * DEG2RAD), 2, "n");
  registerFunction(registry, "sin(n)", (_state, args) => Math.sin(toNum(args[0]) * DEG2RAD), 2, "n");
  registerFunction(registry, "csc(n)", (_state, args) => 1 / Math.sin(toNum(args[0]) * DEG2RAD), 2, "n");
  registerFunction(registry, "tan(n)", (_state, args) => Math.tan(toNum(args[0]) * DEG2RAD), 2, "n");
  registerFunction(registry, "cot(n)", (_state, args) => 1 / Math.tan(toNum(args[0]) * DEG2RAD), 2, "n");

  // Hyperbolic (degrees)
  registerFunction(registry, "cosh(n)", (_state, args) => Math.cosh(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "sech(n)", (_state, args) => 1 / Math.cosh(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "sinh(n)", (_state, args) => Math.sinh(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "csch(n)", (_state, args) => 1 / Math.sinh(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "tanh(n)", (_state, args) => Math.tanh(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "coth(n)", (_state, args) => 1 / Math.tanh(toNum(args[0])), 1.5, "n");

  // Trig (radians)
  registerFunction(registry, "acosr(n)", (_state, args) => Math.acos(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "asinr(n)", (_state, args) => Math.asin(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "atanr(n)", (_state, args) => Math.atan(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "cosr(n)", (_state, args) => Math.cos(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "secr(n)", (_state, args) => 1 / Math.cos(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "sinr(n)", (_state, args) => Math.sin(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "cscr(n)", (_state, args) => 1 / Math.sin(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "tanr(n)", (_state, args) => Math.tan(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "cotr(n)", (_state, args) => 1 / Math.tan(toNum(args[0])), 1.5, "n");

  // Hyperbolic (radians)
  registerFunction(registry, "coshr(n)", (_state, args) => Math.cosh(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "sechr(n)", (_state, args) => 1 / Math.cosh(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "sinhr(n)", (_state, args) => Math.sinh(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "cschr(n)", (_state, args) => 1 / Math.sinh(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "tanhr(n)", (_state, args) => Math.tanh(toNum(args[0])), 1.5, "n");
  registerFunction(registry, "cothr(n)", (_state, args) => 1 / Math.tanh(toNum(args[0])), 1.5, "n");

  // String conversions & methods
  registerFunction(registry, "toString(n)", (_state, args) => luaNumberToString(args[0]), 5, "s");
  registerFunction(registry, "toString(n,n)", (a, b) => {
    const { state, args } = unwrapArgs(a, b);
    return args[1] === undefined ? luaNumberToString(args[0]) : toBaseE2(args[0], args[1], state);
  }, 10, "s");

  registerMethod(registry, "number", "toString()", (_state, args) => luaNumberToString(args[0]), 5, "s");
  registerMethod(registry, "number", "toString(n)", (a, b) => {
    const { state, args } = unwrapArgs(a, b);
    return toBaseE2(args[0], args[1] ?? 10, state);
  }, 10, "s");
}