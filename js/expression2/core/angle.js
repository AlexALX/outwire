import { luaMod } from "../../libs/lua/math.js";
import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { Angle, isAngle, toAngle } from "../../world/angle.js";

function regOp(registry, name, pars, rets, fn, cost = 2) {
  registerOperator(registry, name, pars, rets, fn, cost);
}

function roundTo(val, decimals) {
  const n = Number(val);
  if (decimals === undefined) return Math.floor(n + 0.5);
  const shf = 10 ** Number(decimals);
  return Math.floor(n * shf + 0.5) / shf;
}

function floorTo(val, decimals) {
  const n = Number(val);
  if (decimals === undefined) return Math.floor(n);
  const shf = 10 ** Number(decimals);
  return Math.floor(n * shf) / shf;
}

function ceilTo(val, decimals) {
  const n = Number(val);
  if (decimals === undefined) return Math.ceil(n);
  const shf = 10 ** Number(decimals);
  return Math.ceil(n * shf) / shf;
}

function e2Mod(a, b) {
  const n = Number(a);
  const d = Number(b);
  return luaMod(n, n >= 0 ? d : -d);
}

// The lower limit goes first, as in the original: it wins if the limits are swapped
function clampTo(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function registerAngleCore(registry) {
  const e2 = registry?.__e2;
  if (e2?.registerType) {
    e2.registerType("angle", "a", new Angle(0, 0, 0), (v) => !isAngle(v));
  }

  // Constructors
  registerFunction(registry, "ang()", () => new Angle(0, 0, 0), 1, "a");
  registerFunction(registry, "ang(n)", (_state, args) => {
    const v = Number(args[0] ?? 0);
    return new Angle(v, v, v);
  }, 2, "a");
  registerFunction(registry, "ang(n,n,n)", (_state, args) => {
    return new Angle(Number(args[0] ?? 0), Number(args[1] ?? 0), Number(args[2] ?? 0));
  }, 2, "a");
  registerFunction(registry, "ang(v)", (_state, args) => {
    const vec = args[0];
    if (Array.isArray(vec)) return new Angle(vec[0] ?? 0, vec[1] ?? 0, vec[2] ?? 0);
    return new Angle(vec?.x ?? 0, vec?.y ?? 0, vec?.z ?? 0);
  }, 2, "a");

  // Operators
  regOp(registry, "is", "a", "n", (_state, v) => {
    const a = toAngle(v);
    return a.isZero() ? 0 : 1;
  }, 2);

  regOp(registry, "neg", "a", "a", (_state, v) => {
    const a = toAngle(v);
    return new Angle(-a.p, -a.y, -a.r);
  }, 2);

  regOp(registry, "eq", "a,a", "n", (_state, l, r) => {
    const a = toAngle(l), b = toAngle(r);
    return a.p === b.p && a.y === b.y && a.r === b.r ? 1 : 0;
  }, 1);

  regOp(registry, "geq", "a,a", "n", (_state, l, r) => {
    const a = toAngle(l), b = toAngle(r);
    return a.p >= b.p && a.y >= b.y && a.r >= b.r ? 1 : 0;
  }, 1);
  regOp(registry, "leq", "a,a", "n", (_state, l, r) => {
    const a = toAngle(l), b = toAngle(r);
    return a.p <= b.p && a.y <= b.y && a.r <= b.r ? 1 : 0;
  }, 1);
  regOp(registry, "gth", "a,a", "n", (_state, l, r) => {
    const a = toAngle(l), b = toAngle(r);
    return a.p > b.p && a.y > b.y && a.r > b.r ? 1 : 0;
  }, 1);
  regOp(registry, "lth", "a,a", "n", (_state, l, r) => {
    const a = toAngle(l), b = toAngle(r);
    return a.p < b.p && a.y < b.y && a.r < b.r ? 1 : 0;
  }, 1);

  regOp(registry, "add", "a,a", "a", (_state, l, r) => {
    const a = toAngle(l), b = toAngle(r);
    return new Angle(a.p + b.p, a.y + b.y, a.r + b.r);
  }, 2);
  regOp(registry, "add", "n,a", "a", (_state, n, r) => {
    const v = Number(n), a = toAngle(r);
    return new Angle(v + a.p, v + a.y, v + a.r);
  }, 2);
  regOp(registry, "add", "a,n", "a", (_state, l, n) => {
    const a = toAngle(l), v = Number(n);
    return new Angle(a.p + v, a.y + v, a.r + v);
  }, 2);

  regOp(registry, "sub", "a,a", "a", (_state, l, r) => {
    const a = toAngle(l), b = toAngle(r);
    return new Angle(a.p - b.p, a.y - b.y, a.r - b.r);
  }, 2);
  regOp(registry, "sub", "n,a", "a", (_state, n, r) => {
    const v = Number(n), a = toAngle(r);
    return new Angle(v - a.p, v - a.y, v - a.r);
  }, 2);
  regOp(registry, "sub", "a,n", "a", (_state, l, n) => {
    const a = toAngle(l), v = Number(n);
    return new Angle(a.p - v, a.y - v, a.r - v);
  }, 2);

  regOp(registry, "mul", "a,a", "a", (_state, l, r) => {
    const a = toAngle(l), b = toAngle(r);
    return new Angle(a.p * b.p, a.y * b.y, a.r * b.r);
  }, 2);
  regOp(registry, "mul", "n,a", "a", (_state, n, r) => {
    const v = Number(n), a = toAngle(r);
    return new Angle(v * a.p, v * a.y, v * a.r);
  }, 2);
  regOp(registry, "mul", "a,n", "a", (_state, l, n) => {
    const a = toAngle(l), v = Number(n);
    return new Angle(a.p * v, a.y * v, a.r * v);
  }, 2);

  regOp(registry, "div", "a,a", "a", (_state, l, r) => {
    const a = toAngle(l), b = toAngle(r);
    return new Angle(a.p / b.p, a.y / b.y, a.r / b.r);
  }, 2);
  regOp(registry, "div", "n,a", "a", (_state, n, r) => {
    const v = Number(n), a = toAngle(r);
    return new Angle(v / a.p, v / a.y, v / a.r);
  }, 2);
  regOp(registry, "div", "a,n", "a", (_state, l, n) => {
    const a = toAngle(l), v = Number(n);
    return new Angle(a.p / v, a.y / v, a.r / v);
  }, 2);

  regOp(registry, "add", "s,a", "s", (state, lhs, rhs) => {
    const s = String(lhs ?? "");
    if (state) state.prf = (state.prf || 0) + s.length * 0.01;
    return s + toAngle(rhs).toString();
  }, 2);
  regOp(registry, "add", "a,s", "s", (state, lhs, rhs) => {
    const s = String(rhs ?? "");
    if (state) state.prf = (state.prf || 0) + s.length * 0.01;
    return toAngle(lhs).toString() + s;
  }, 2);

  // Indexing a[1..3]
  regOp(registry, "indexget", "a,n", "n", (_state, thisAng, index) => {
    const a = toAngle(thisAng);
    const idx = Math.floor(Math.min(Math.max(Number(index) || 1, 1), 3) + 0.5);
    return idx === 1 ? a.p : idx === 2 ? a.y : a.r;
  }, 3);

  regOp(registry, "indexset", "a,n,n", "", (_state, thisAng, index, value) => {
    const a = toAngle(thisAng);
    const idx = Math.floor(Math.min(Math.max(Number(index) || 1, 1), 3) + 0.5);
    const v = Number(value);
    if (idx === 1) a.p = v;
    else if (idx === 2) a.y = v;
    else a.r = v;
  }, 3);

  // Functions
  registerFunction(registry, "angnorm(a)", (_state, args) => toAngle(args[0]).clone().normalize(), 5, "a");
  registerFunction(registry, "angnorm(n)", (_state, args) => {
    const v = Number(args[0] ?? 0);
    return ((((v + 180) % 360) + 360) % 360) - 180;
  }, 5, "n");

  registerFunction(registry, "round(a)", (_state, args) => {
    const a = toAngle(args[0]);
    return new Angle(roundTo(a.p), roundTo(a.y), roundTo(a.r));
  }, 5, "a");
  registerFunction(registry, "round(a,n)", (_state, args) => {
    const a = toAngle(args[0]), d = args[1];
    return new Angle(roundTo(a.p, d), roundTo(a.y, d), roundTo(a.r, d));
  }, 5, "a");

  registerFunction(registry, "floor(a)", (_state, args) => {
    const a = toAngle(args[0]);
    return new Angle(floorTo(a.p), floorTo(a.y), floorTo(a.r));
  }, 5, "a");
  registerFunction(registry, "floor(a,n)", (_state, args) => {
    const a = toAngle(args[0]), d = args[1];
    return new Angle(floorTo(a.p, d), floorTo(a.y, d), floorTo(a.r, d));
  }, 5, "a");

  registerFunction(registry, "ceil(a)", (_state, args) => {
    const a = toAngle(args[0]);
    return new Angle(ceilTo(a.p), ceilTo(a.y), ceilTo(a.r));
  }, 5, "a");
  registerFunction(registry, "ceil(a,n)", (_state, args) => {
    const a = toAngle(args[0]), d = args[1];
    return new Angle(ceilTo(a.p, d), ceilTo(a.y, d), ceilTo(a.r, d));
  }, 5, "a");

  registerFunction(registry, "mod(a,n)", (_state, args) => {
    const a = toAngle(args[0]), d = args[1];
    return new Angle(e2Mod(a.p, d), e2Mod(a.y, d), e2Mod(a.r, d));
  }, 5, "a");
  registerFunction(registry, "mod(a,a)", (_state, args) => {
    const a = toAngle(args[0]), b = toAngle(args[1]);
    return new Angle(e2Mod(a.p, b.p), e2Mod(a.y, b.y), e2Mod(a.r, b.r));
  }, 5, "a");

  registerFunction(registry, "clamp(a,n,n)", (_state, args) => {
    const a = toAngle(args[0]), lo = Number(args[1] ?? 0), hi = Number(args[2] ?? 0);
    return new Angle(clampTo(a.p, lo, hi), clampTo(a.y, lo, hi), clampTo(a.r, lo, hi));
  }, 5, "a");
  registerFunction(registry, "clamp(a,a,a)", (_state, args) => {
    const a = toAngle(args[0]), lo = toAngle(args[1]), hi = toAngle(args[2]);
    return new Angle(
      clampTo(a.p, lo.p, hi.p),
      clampTo(a.y, lo.y, hi.y),
      clampTo(a.r, lo.r, hi.r)
    );
  }, 5, "a");

  registerFunction(registry, "mix(a,a,n)", (_state, args) => {
    const a = toAngle(args[0]), b = toAngle(args[1]), t = Number(args[2] ?? 0);
    const inv = 1 - t;
    return new Angle(a.p * t + b.p * inv, a.y * t + b.y * inv, a.r * t + b.r * inv);
  }, 5, "a");

  registerFunction(registry, "shiftR(a)", (_state, args) => {
    const a = toAngle(args[0]);
    return new Angle(a.r, a.p, a.y);
  }, 2, "a");
  registerFunction(registry, "shiftL(a)", (_state, args) => {
    const a = toAngle(args[0]);
    return new Angle(a.y, a.r, a.p);
  }, 2, "a");

  registerFunction(registry, "inrange(a,a,a)", (_state, args) => {
    const v = toAngle(args[0]), lo = toAngle(args[1]), hi = toAngle(args[2]);
    if (v.p < lo.p || v.y < lo.y || v.r < lo.r) return 0;
    if (v.p > hi.p || v.y > hi.y || v.r > hi.r) return 0;
    return 1;
  }, 5, "n");

  registerFunction(registry, "toRad(a)", (_state, args) => {
    const a = toAngle(args[0]), k = Math.PI / 180;
    return new Angle(a.p * k, a.y * k, a.r * k);
  }, 5, "a");
  registerFunction(registry, "toDeg(a)", (_state, args) => {
    const a = toAngle(args[0]), k = 180 / Math.PI;
    return new Angle(a.p * k, a.y * k, a.r * k);
  }, 5, "a");

  registerFunction(registry, "toString(a)", (_state, args) => toAngle(args[0]).toString(), 5, "s");

  // Methods
  registerMethod(registry, "angle", "pitch()", (_state, args) => toAngle(args[0]).p, 1, "n");
  registerMethod(registry, "angle", "yaw()", (_state, args) => toAngle(args[0]).y, 1, "n");
  registerMethod(registry, "angle", "roll()", (_state, args) => toAngle(args[0]).r, 1, "n");

  registerMethod(registry, "angle", "setPitch(n)", (_state, args) => {
    const next = toAngle(args[0]).clone();
    next.p = Number(args[1] ?? 0);
    return next;
  }, 2, "a");
  registerMethod(registry, "angle", "setYaw(n)", (_state, args) => {
    const next = toAngle(args[0]).clone();
    next.y = Number(args[1] ?? 0);
    return next;
  }, 2, "a");
  registerMethod(registry, "angle", "setRoll(n)", (_state, args) => {
    const next = toAngle(args[0]).clone();
    next.r = Number(args[1] ?? 0);
    return next;
  }, 2, "a");

  registerMethod(registry, "angle", "rotateAroundAxis(v,n)", (_state, args) => {
    return toAngle(args[0]).rotateAroundAxis(args[1], args[2]);
  }, 5, "a");

  registerMethod(registry, "angle", "forward()", (_state, args) => toAngle(args[0]).forward(), 5, "v");
  registerMethod(registry, "angle", "right()", (_state, args) => toAngle(args[0]).right(), 5, "v");
  registerMethod(registry, "angle", "up()", (_state, args) => toAngle(args[0]).up(), 5, "v");
  registerMethod(registry, "angle", "toString()", (_state, args) => toAngle(args[0]).toString(), 5, "s");
}
