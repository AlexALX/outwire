// js/expression2/core/complex.js
// Complex numbers, a port of lua/entities/gmod_wire_expression2/core/complex.lua.
// A complex number is [real, imaginary], the literal 2i of the compiler is [0, 2].

import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { luaRound } from "../../libs/lua/math.js";
import { luaNumberToString } from "../../libs/lua/tostring.js";

const { acos, atan2, cos, cosh, exp, log, sin, sinh, sqrt } = Math;

export function isComplex(v) {
  return Array.isArray(v) && v.length === 2;
}

function format([re, im]) {
  const text = (x) => luaNumberToString(luaRound(x * 1000) / 1000);
  if (re === 0) return im === 0 ? "0" : `${text(im)}i`;
  if (im === 0) return text(re);
  return `${text(re)}${im > 0 ? "+" : ""}${text(im)}i`;
}

const cexp = ([x, y]) => [exp(x) * cos(y), exp(x) * sin(y)];

function clog([x, y]) {
  const length = sqrt(x * x + y * y);
  const angle = acos(x / length);
  return [log(length), y < 0 ? -angle : angle];
}

function cdiv(a, b) {
  const l = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / l, (a[1] * b[0] - a[0] * b[1]) / l];
}

const cscale = (z, k) => [z[0] * k, z[1] * k];
const cpow = (z, power) => cexp(cscale(clog(z), power));

const csin = ([x, y]) => [sin(x) * cosh(y), sinh(y) * cos(x)];
const ccos = ([x, y]) => [cos(x) * cosh(y), -sin(x) * sinh(y)];
const csinh = ([x, y]) => [sinh(x) * cos(y), sin(y) * cosh(x)];
const ccosh = ([x, y]) => [cosh(x) * cos(y), sinh(x) * sin(y)];

// The formulas of the three functions below are those of the original: asin() is only right for
// numbers with one part there, and atan() is not the usual branch of the function
function casin([x, y]) {
  const root = cpow([1 - x * x + y * y, 2 * x * y], 0.5);
  const l = clog([root[0] - y, x + root[1]]);
  return [l[1], -l[0]];
}

function cacos([x, y]) {
  const root = cpow([x * x - y * y - 1, 2 * x * y], 0.5);
  const l = clog([x + root[0], y + root[1]]);
  return [l[1], -l[0]];
}

function catan([x, y]) {
  const l = clog(cpow(cdiv([-x, 1 - y], [x, 1 + y]), 0.5));
  return [l[1], -l[0]];
}

function registerOperators(registry) {
  const op = (name, args, ret, fn) => registerOperator(registry, name, args, ret, (_state, a, b) => fn(a, b), 2);

  op("is", "c", "n", (z) => (z[0] !== 0 || z[1] !== 0 ? 1 : 0));
  op("eq", "c,c", "n", (a, b) => (a[0] === b[0] && a[1] === b[1] ? 1 : 0));
  op("eq", "c,n", "n", (a, b) => (a[0] === b && a[1] === 0 ? 1 : 0));
  op("eq", "n,c", "n", (a, b) => (a === b[0] && b[1] === 0 ? 1 : 0));

  op("neg", "c", "c", (z) => [-z[0], -z[1]]);
  op("add", "c,c", "c", (a, b) => [a[0] + b[0], a[1] + b[1]]);
  op("add", "n,c", "c", (a, b) => [a + b[0], b[1]]);
  op("add", "c,n", "c", (a, b) => [a[0] + b, a[1]]);
  op("sub", "c,c", "c", (a, b) => [a[0] - b[0], a[1] - b[1]]);
  op("sub", "n,c", "c", (a, b) => [a - b[0], -b[1]]);
  op("sub", "c,n", "c", (a, b) => [a[0] - b, a[1]]);
  op("mul", "c,c", "c", (a, b) => [a[0] * b[0] - a[1] * b[1], a[1] * b[0] + a[0] * b[1]]);
  op("mul", "n,c", "c", (a, b) => cscale(b, a));
  op("mul", "c,n", "c", cscale);
  op("div", "c,c", "c", cdiv);
  op("div", "n,c", "c", (a, b) => cdiv([a, 0], b));
  op("div", "c,n", "c", (a, b) => [a[0] / b, a[1] / b]);
  op("exp", "c,c", "c", (a, b) => {
    const l = clog(a);
    return cexp([b[0] * l[0] - b[1] * l[1], b[0] * l[1] + b[1] * l[0]]);
  });
  op("exp", "c,n", "c", cpow);
}

export function registerComplexCore(registry) {
  registry.__e2?.registerType?.("complex", "c", [0, 0], (v) => !isComplex(v));
  registerOperators(registry);

  const fn = (sig, cost, action, ret = "c") => registerFunction(registry, sig, (_state, args) => action(...args), cost, ret);

  // Constructors and parts
  fn("comp()", 2, () => [0, 0]);
  fn("comp(n)", 2, (a) => [a, 0]);
  fn("comp(n,n)", 2, (a, b) => [a, b]);
  fn("i()", 2, () => [0, 1]);
  fn("i(n)", 2, (b) => [0, b]);
  fn("abs(c)", 2, ([x, y]) => sqrt(x * x + y * y), "n");
  fn("arg(c)", 2, (z) => (z[0] === 0 && z[1] === 0 ? 0 : clog(z)[1]), "n");
  fn("atan2(c)", 2, ([x, y]) => atan2(y, x), "n");
  fn("conj(c)", 2, ([x, y]) => [x, -y]);
  fn("real(c)", 2, ([x]) => x, "n");
  fn("imag(c)", 2, ([, y]) => y, "n");

  // Powers and logarithms. log() with a base, log2() and log10() always fail with a Lua error in the
  // original (it gives the number to its own function in a wrong way), here they work.
  fn("exp(c)", 2, cexp);
  fn("log(c)", 2, clog);
  fn("log(c,c)", 2, (base, z) => cdiv(clog(z), clog(base)));
  fn("log(n,c)", 2, (base, z) => cscale(clog(z), 1 / log(base)));
  fn("log2(c)", 2, (z) => cscale(clog(z), 1 / log(2)));
  fn("log10(c)", 2, (z) => cscale(clog(z), 1 / log(10)));
  fn("sqrt(c)", 2, (z) => cpow(z, 0.5));
  fn("csqrt(n)", 2, (n) => (n < 0 ? [0, sqrt(-n)] : [sqrt(n), 0]));

  // Trigonometric and hyperbolic functions
  fn("sin(c)", 3, csin);
  fn("cos(c)", 3, ccos);
  fn("tan(c)", 3, (z) => cdiv(csin(z), ccos(z)));
  fn("cot(c)", 3, (z) => cdiv(ccos(z), csin(z)));
  fn("sec(c)", 3, (z) => cdiv([1, 0], ccos(z)));
  fn("csc(c)", 3, (z) => cdiv([1, 0], csin(z)));
  fn("asin(c)", 5, casin);
  fn("acos(c)", 5, cacos);
  fn("atan(c)", 5, catan);
  fn("sinh(c)", 3, csinh);
  fn("cosh(c)", 3, ccosh);
  fn("tanh(c)", 4, (z) => cdiv(csinh(z), ccosh(z)));
  fn("coth(c)", 4, (z) => cdiv(ccosh(z), csinh(z)));
  fn("sech(c)", 3, (z) => cdiv([1, 0], ccosh(z)));
  fn("csch(c)", 3, (z) => cdiv([1, 0], csinh(z)));

  fn("toString(c)", 15, format, "s");
  registerMethod(registry, "complex", "toString()", (_state, [z]) => format(z), 15, "s");
}
