import { luaMod } from "../../libs/lua/math.js";
import { luaFormat } from "../../libs/lua/format.js";
import { isVec2, isVec4, makeVec, makeVec2, makeVec4 } from "../../world/vector.js";
import { registerFunction, registerMethod, registerOperator } from "./init.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const toNum = Number;

function clampNum(v, min, max) {
  return Math.min(Math.max(v, min), max);
}

function unwrapArgs(a, b, c, d) {
  if (Array.isArray(a)) {
    return { state: b && typeof b === "object" && !Array.isArray(b) ? b : null, args: a };
  }
  if (Array.isArray(b)) {
    return { state: a, args: b };
  }
  const rest = [a, b, c, d].filter((v) => v !== undefined);
  return { state: null, args: rest };
}

const toVec2 = (v) => (isVec2(v) ? v : makeVec2());
const toVec4 = (v) => (isVec4(v) ? v : makeVec4());

function formatVec2(v) {
  const t = toVec2(v);
  return luaFormat("[%s,%s]", [t.x, t.y]);
}

function formatVec4(v) {
  const t = toVec4(v);
  return luaFormat("[%s,%s,%s,%s]", [t.x, t.y, t.z, t.w]);
}

function registerOp(registry, name, pars, rets, fn, cost = 2) {
  registerOperator(registry, name, pars, rets, fn, cost, { legacy: false });
}

/** Functions that vector2 and vector4 have in common, only their costs differ. */
function registerCommonFunctions(registry, { id, axes, toVec, make, cost }) {
  const regFn = (name, params, price, fn, ret = id) => {
    const getArgs = (args) => args.map((arg, i) => (params[i] === "n" ? toNum(arg) : toVec(arg)));
    const signature = `${name}(${params.map((param) => (param === "n" ? "n" : id)).join(",")})`;
    registerFunction(registry, signature, (_state, args) => fn(...getArgs(args)), price, ret);
  };
  /** Makes a vector of fn(a.x, b.x, ...), fn(a.y, b.y, ...) and so on. */
  const combine = (fn, ...vectors) => make(...axes.map((axis) => fn(...vectors.map((v) => v[axis]))));
  const getLengthSq = (v) => axes.reduce((sum, axis) => sum + v[axis] * v[axis], 0);
  const getLength = (v) => Math.sqrt(getLengthSq(v));

  regFn("positive", ["v"], cost.positive, (v) => combine((x) => (x >= 0 ? x : -x), v));
  regFn("toRad", ["v"], cost.angle, (v) => combine((x) => (x * Math.PI) / 180, v));
  regFn("toDeg", ["v"], cost.angle, (v) => combine((x) => (x * 180) / Math.PI, v));

  for (const [name, fn] of [["round", (x) => Math.floor(x + 0.5)], ["ceil", Math.ceil], ["floor", Math.floor]]) {
    regFn(name, ["v"], cost.round, (v) => combine((x) => fn(x), v));
    regFn(name, ["v", "n"], cost.round, (v, decimals) => {
      const shift = 10 ** decimals;
      return combine((x) => fn(x * shift) / shift, v);
    });
  }

  // The shorter and the longer vector, the second one if they are equal
  regFn("min", ["v", "v"], cost.compare, (a, b) => (getLength(a) < getLength(b) ? a : b));
  regFn("max", ["v", "v"], cost.compare, (a, b) => (getLength(a) > getLength(b) ? a : b));
  regFn("minVec", ["v", "v"], cost.compare, (a, b) => combine((x, y) => (x < y ? x : y), a, b));
  regFn("maxVec", ["v", "v"], cost.compare, (a, b) => combine((x, y) => (x > y ? x : y), a, b));

  const mod = (x, divisor) => luaMod(x, x >= 0 ? divisor : -divisor);
  regFn("mod", ["v", "n"], cost.compare, (v, divisor) => combine((x) => mod(x, divisor), v));
  regFn("mod", ["v", "v"], cost.compare, (v, divisors) => {
    // The original takes the third divisor for the fourth number too
    const used = "w" in divisors ? { ...divisors, w: divisors.z } : divisors;
    return combine(mod, v, used);
  });

  regFn("clamp", ["v", "v", "v"], cost.compare, (v, min, max) =>
    combine((x, low, high) => (x < low ? low : x > high ? high : x), v, min, max)
  );
  regFn("clamp", ["v", "n", "n"], cost.clampLength, (v, min, max) => {
    const lengthSq = getLengthSq(v);
    const low = min < 0 ? 0 : min;
    let length;
    if (lengthSq < low * low) length = low;
    else if (lengthSq > max * max) length = max;
    else return v;
    return combine((x) => x * length * lengthSq ** -0.5, v);
  });
  regFn("mix", ["v", "v", "n"], cost.mix, (a, b, ratio) =>
    combine((x, y) => x * ratio + y * (1 - ratio), a, b)
  );
  const isInRange = (v, min, max) => (axes.some((axis) => v[axis] < min[axis] || v[axis] > max[axis]) ? 0 : 1);
  regFn("inrange", ["v", "v", "v"], cost.inRange, isInRange, "n");
}

export function registerVector2Core(registry) {
  registry.__e2?.registerType("vector2", "xv2", makeVec2(0, 0), (v) => !isVec2(v));
  registry.__e2?.registerType("vector4", "xv4", makeVec4(0, 0, 0, 0), (v) => !isVec4(v));
  registerCommonFunctions(registry, {
    id: "xv2",
    axes: ["x", "y"],
    toVec: toVec2,
    make: makeVec2,
    cost: { positive: 3, angle: 2, round: 4, compare: 4, mix: 4, clampLength: 3, inRange: 2 }
  });
  registerCommonFunctions(registry, {
    id: "xv4",
    axes: ["x", "y", "z", "w"],
    toVec: toVec4,
    make: makeVec4,
    cost: { positive: 14, angle: 5, round: 8, compare: 23, mix: 13, clampLength: 13, inRange: 14 }
  });

  // ---------------- vec2 constructors ----------------
  registerFunction(registry, "vec2()", () => makeVec2(0, 0), 1, "xv2");
  registerFunction(registry, "vec2(n)", (a, b) => {
    const n = toNum(unwrapArgs(a, b).args[0]);
    return makeVec2(n, n);
  }, 2, "xv2");
  registerFunction(registry, "vec2(n,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return makeVec2(args[0], args[1]);
  }, 2, "xv2");
  registerFunction(registry, "vec2(v)", (a, b) => {
    const v = unwrapArgs(a, b).args[0] || {};
    return makeVec2(v.x, v.y);
  }, 2, "xv2");
  registerFunction(registry, "vec2(xv4)", (a, b) => {
    const v = unwrapArgs(a, b).args[0] || {};
    return makeVec2(v.x, v.y);
  }, 2, "xv2");

  // ---------------- vector2 operators ----------------
  registerOp(registry, "is", "xv2", "n", (_state, v) => {
    const t = toVec2(v);
    return t.x !== 0 && t.y !== 0 ? 1 : 0; // both, other than for the vectors of 3 and 4 numbers
  }, 2);

  registerOp(registry, "eq", "xv2xv2", "n", (_state, lhs, rhs) => {
    const a = toVec2(lhs), b = toVec2(rhs);
    return a.x === b.x && a.y === b.y ? 1 : 0;
  }, 2);

  registerOp(registry, "neg", "xv2", "xv2", (_state, v) => {
    const t = toVec2(v);
    return makeVec2(-t.x, -t.y);
  }, 2);

  registerOp(registry, "add", "xv2xv2", "xv2", (_state, lhs, rhs) => {
    const a = toVec2(lhs), b = toVec2(rhs);
    return makeVec2(a.x + b.x, a.y + b.y);
  }, 2);

  registerOp(registry, "sub", "xv2xv2", "xv2", (_state, lhs, rhs) => {
    const a = toVec2(lhs), b = toVec2(rhs);
    return makeVec2(a.x - b.x, a.y - b.y);
  }, 2);

  registerOp(registry, "add", "xv2n", "xv2", (_state, lhs, rhs) => {
    const a = toVec2(lhs), n = toNum(rhs);
    return makeVec2(a.x + n, a.y + n);
  }, 2);

  registerOp(registry, "sub", "xv2n", "xv2", (_state, lhs, rhs) => {
    const a = toVec2(lhs), n = toNum(rhs);
    return makeVec2(a.x - n, a.y - n);
  }, 2);

  registerOp(registry, "mul", "nxv2", "xv2", (_state, lhs, rhs) => {
    const n = toNum(lhs), b = toVec2(rhs);
    return makeVec2(n * b.x, n * b.y);
  }, 2);

  registerOp(registry, "mul", "xv2n", "xv2", (_state, lhs, rhs) => {
    const a = toVec2(lhs), n = toNum(rhs);
    return makeVec2(a.x * n, a.y * n);
  }, 2);

  registerOp(registry, "mul", "xv2xv2", "xv2", (_state, lhs, rhs) => {
    const a = toVec2(lhs), b = toVec2(rhs);
    return makeVec2(a.x * b.x, a.y * b.y);
  }, 2);

  registerOp(registry, "div", "nxv2", "xv2", (_state, lhs, rhs) => {
    const n = toNum(lhs), b = toVec2(rhs);
    return makeVec2(n / b.x, n / b.y);
  }, 2);

  registerOp(registry, "div", "xv2n", "xv2", (_state, lhs, rhs) => {
    const a = toVec2(lhs), n = toNum(rhs);
    return makeVec2(a.x / n, a.y / n);
  }, 2);

  registerOp(registry, "div", "xv2xv2", "xv2", (_state, lhs, rhs) => {
    const a = toVec2(lhs), b = toVec2(rhs);
    return makeVec2(a.x / b.x, a.y / b.y);
  }, 2);

  registerOp(registry, "indexget", "xv2n", "n", (_state, v, index) => {
    const t = toVec2(v);
    const idx = Math.floor(clampNum(toNum(index), 1, 2) + 0.5);
    return idx === 1 ? t.x : t.y;
  }, 3);

  registerOp(registry, "indexset", "xv2nn", "", (_state, v, index, value) => {
    const t = toVec2(v);
    const idx = Math.floor(clampNum(toNum(index), 1, 2) + 0.5);
    if (idx === 1) t.x = toNum(value);
    else t.y = toNum(value);
  }, 3);

  // ---------------- vector2 methods & helpers ----------------
  registerMethod(registry, "vector2", "x()", (a, b) => toVec2(unwrapArgs(a, b).args[0]).x, 1, "n");
  registerMethod(registry, "vector2", "y()", (a, b) => toVec2(unwrapArgs(a, b).args[0]).y, 1, "n");
  registerMethod(registry, "vector2", "setX(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return makeVec2(args[1], toVec2(args[0]).y);
  }, 1, "xv2");
  registerMethod(registry, "vector2", "setY(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return makeVec2(toVec2(args[0]).x, args[1]);
  }, 1, "xv2");

  registerMethod(registry, "vector2", "length()", (a, b) => {
    const t = toVec2(unwrapArgs(a, b).args[0]);
    return Math.hypot(t.x, t.y);
  }, 3, "n");
  registerMethod(registry, "vector2", "length2()", (a, b) => {
    const t = toVec2(unwrapArgs(a, b).args[0]);
    return t.x * t.x + t.y * t.y;
  }, 3, "n");

  registerMethod(registry, "vector2", "distance(xv2)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec2(args[0]), v2 = toVec2(args[1]);
    return Math.hypot(v1.x - v2.x, v1.y - v2.y);
  }, 3, "n");
  registerMethod(registry, "vector2", "distance2(xv2)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec2(args[0]), v2 = toVec2(args[1]);
    const dx = v1.x - v2.x, dy = v1.y - v2.y;
    return dx * dx + dy * dy;
  }, 3, "n");

  registerMethod(registry, "vector2", "normalized()", (a, b) => {
    const t = toVec2(unwrapArgs(a, b).args[0]);
    const len = Math.hypot(t.x, t.y);
    return len > 0 ? makeVec2(t.x / len, t.y / len) : makeVec2(0, 0);
  }, 3, "xv2");

  registerMethod(registry, "vector2", "dot(xv2)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec2(args[0]), v2 = toVec2(args[1]);
    return v1.x * v2.x + v1.y * v2.y;
  }, 3, "n");
  registerMethod(registry, "vector2", "cross(xv2)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec2(args[0]), v2 = toVec2(args[1]);
    return v1.x * v2.y - v1.y * v2.x;
  }, 3, "n");

  registerMethod(registry, "vector2", "outerProduct(xv2)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec2(args[0]), v2 = toVec2(args[1]);
    // The original returns these 4 numbers as a matrix of 3x3
    return [v1.x * v2.x, v1.x * v2.y, v1.y * v2.x, v1.y * v2.y, 0, 0, 0, 0, 0];
  }, 3, "m");

  registerMethod(registry, "vector2", "rotate(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec2(args[0]);
    const rad = toNum(args[1]) * DEG2RAD;
    const c = Math.cos(rad), s = Math.sin(rad);
    return makeVec2(c * t.x - s * t.y, s * t.x + c * t.y);
  }, 3, "xv2");

  registerMethod(registry, "vector2", "toAngle()", (a, b) => {
    const t = toVec2(unwrapArgs(a, b).args[0]);
    return Math.atan2(t.y, t.x) * RAD2DEG;
  }, 2, "n");

  registerMethod(registry, "vector2", "toString()", (a, b) => formatVec2(unwrapArgs(a, b).args[0]), 5, "s");
  registerFunction(registry, "toString(xv2)", (a, b) => formatVec2(unwrapArgs(a, b).args[0]), 5, "s");

  registerFunction(registry, "shift(xv2)", (a, b) => {
    const t = toVec2(unwrapArgs(a, b).args[0]);
    return makeVec2(t.y, t.x);
  }, 2, "xv2");

  registerFunction(registry, "bezier(xv2,xv2,xv2,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v0 = toVec2(args[0]), v1 = toVec2(args[1]), v2 = toVec2(args[2]), t = toNum(args[3]);
    const u = 1 - t;
    return makeVec2(
      u * u * v0.x + 2 * u * t * v1.x + t * t * v2.x,
      u * u * v0.y + 2 * u * t * v1.y + t * t * v2.y
    );
  }, 4, "xv2");

  registerFunction(registry, "randvec2()", () => {
    const ang = Math.random() * Math.PI * 2;
    return makeVec2(Math.cos(ang), Math.sin(ang));
  }, 5, "xv2");
  registerFunction(registry, "randvec2(n,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const lo = toNum(args[0]), hi = toNum(args[1]);
    return makeVec2(lo + Math.random() * (hi - lo), lo + Math.random() * (hi - lo));
  }, 5, "xv2");
  registerFunction(registry, "randvec2(xv2,xv2)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const lo = toVec2(args[0]), hi = toVec2(args[1]);
    return makeVec2(lo.x + Math.random() * (hi.x - lo.x), lo.y + Math.random() * (hi.y - lo.y));
  }, 5, "xv2");

  // ---------------- vec4 constructors ----------------
  registerFunction(registry, "vec4()", () => makeVec4(0, 0, 0, 0), 11, "xv4");
  registerFunction(registry, "vec4(n)", (a, b) => {
    const n = toNum(unwrapArgs(a, b).args[0]);
    return makeVec4(n, n, n, n);
  }, 14, "xv4");
  registerFunction(registry, "vec4(n,n,n,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return makeVec4(args[0], args[1], args[2], args[3]);
  }, 14, "xv4");
  registerFunction(registry, "vec4(v)", (a, b) => {
    const v = unwrapArgs(a, b).args[0] || {};
    return makeVec4(v.x, v.y, v.z, 0);
  }, 14, "xv4");
  registerFunction(registry, "vec4(v,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v = args[0] || {};
    return makeVec4(v.x, v.y, v.z, args[1]);
  }, 14, "xv4");
  registerFunction(registry, "vec4(xv2)", (a, b) => {
    const v = unwrapArgs(a, b).args[0] || {};
    return makeVec4(v.x, v.y, 0, 0);
  }, 14, "xv4");
  registerFunction(registry, "vec4(xv2,n,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v = args[0] || {};
    return makeVec4(v.x, v.y, args[1], args[2]);
  }, 14, "xv4");
  registerFunction(registry, "vec4(xv2,xv2)", (a, b) => {
    const [xy, zw] = unwrapArgs(a, b).args.map(toVec2);
    return makeVec4(xy.x, xy.y, zw.x, zw.y);
  }, 14, "xv4");

  // ---------------- vector4 operators ----------------
  registerOp(registry, "is", "xv4", "n", (_state, v) => {
    const t = toVec4(v);
    return (t.x !== 0 || t.y !== 0 || t.z !== 0 || t.w !== 0) ? 1 : 0;
  }, 2);

  registerOp(registry, "eq", "xv4xv4", "n", (_state, lhs, rhs) => {
    const a = toVec4(lhs), b = toVec4(rhs);
    return (a.x === b.x && a.y === b.y && a.z === b.z && a.w === b.w) ? 1 : 0;
  }, 2);

  registerOp(registry, "neg", "xv4", "xv4", (_state, v) => {
    const t = toVec4(v);
    return makeVec4(-t.x, -t.y, -t.z, -t.w);
  }, 5);

  registerOp(registry, "add", "xv4xv4", "xv4", (_state, lhs, rhs) => {
    const a = toVec4(lhs), b = toVec4(rhs);
    return makeVec4(a.x + b.x, a.y + b.y, a.z + b.z, a.w + b.w);
  }, 5);

  registerOp(registry, "sub", "xv4xv4", "xv4", (_state, lhs, rhs) => {
    const a = toVec4(lhs), b = toVec4(rhs);
    return makeVec4(a.x - b.x, a.y - b.y, a.z - b.z, a.w - b.w);
  }, 5);

  registerOp(registry, "add", "xv4n", "xv4", (_state, lhs, rhs) => {
    const a = toVec4(lhs), n = toNum(rhs);
    return makeVec4(a.x + n, a.y + n, a.z + n, a.w + n);
  }, 5);

  registerOp(registry, "sub", "xv4n", "xv4", (_state, lhs, rhs) => {
    const a = toVec4(lhs), n = toNum(rhs);
    return makeVec4(a.x - n, a.y - n, a.z - n, a.w - n);
  }, 5);

  registerOp(registry, "mul", "nxv4", "xv4", (_state, lhs, rhs) => {
    const n = toNum(lhs), b = toVec4(rhs);
    return makeVec4(n * b.x, n * b.y, n * b.z, n * b.w);
  }, 5);

  registerOp(registry, "mul", "xv4n", "xv4", (_state, lhs, rhs) => {
    const a = toVec4(lhs), n = toNum(rhs);
    return makeVec4(a.x * n, a.y * n, a.z * n, a.w * n);
  }, 5);

  registerOp(registry, "mul", "xv4xv4", "xv4", (_state, lhs, rhs) => {
    const a = toVec4(lhs), b = toVec4(rhs);
    return makeVec4(a.x * b.x, a.y * b.y, a.z * b.z, a.w * b.w);
  }, 5);

  registerOp(registry, "div", "nxv4", "xv4", (_state, lhs, rhs) => {
    const n = toNum(lhs), b = toVec4(rhs);
    return makeVec4(n / b.x, n / b.y, n / b.z, n / b.w);
  }, 5);

  registerOp(registry, "div", "xv4n", "xv4", (_state, lhs, rhs) => {
    const a = toVec4(lhs), n = toNum(rhs);
    return makeVec4(a.x / n, a.y / n, a.z / n, a.w / n);
  }, 5);

  registerOp(registry, "div", "xv4xv4", "xv4", (_state, lhs, rhs) => {
    const a = toVec4(lhs), b = toVec4(rhs);
    return makeVec4(a.x / b.x, a.y / b.y, a.z / b.z, a.w / b.w);
  }, 5);

  registerOp(registry, "indexget", "xv4n", "n", (_state, v, index) => {
    const t = toVec4(v);
    const idx = Math.floor(clampNum(toNum(index), 1, 4) + 0.5);
    return idx === 1 ? t.x : idx === 2 ? t.y : idx === 3 ? t.z : t.w;
  }, 5);

  registerOp(registry, "indexset", "xv4nn", "", (_state, v, index, value) => {
    const t = toVec4(v);
    const idx = Math.floor(clampNum(toNum(index), 1, 4) + 0.5);
    const val = toNum(value);
    if (idx === 1) t.x = val;
    else if (idx === 2) t.y = val;
    else if (idx === 3) t.z = val;
    else t.w = val;
  }, 5);

  // ---------------- vector4 methods & helpers ----------------
  registerMethod(registry, "vector4", "x()", (a, b) => toVec4(unwrapArgs(a, b).args[0]).x, 12, "n");
  registerMethod(registry, "vector4", "y()", (a, b) => toVec4(unwrapArgs(a, b).args[0]).y, 12, "n");
  registerMethod(registry, "vector4", "z()", (a, b) => toVec4(unwrapArgs(a, b).args[0]).z, 12, "n");
  registerMethod(registry, "vector4", "w()", (a, b) => toVec4(unwrapArgs(a, b).args[0]).w, 12, "n");

  registerMethod(registry, "vector4", "setX(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec4(args[0]);
    return makeVec4(args[1], t.y, t.z, t.w);
  }, 13, "xv4");
  registerMethod(registry, "vector4", "setY(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec4(args[0]);
    return makeVec4(t.x, args[1], t.z, t.w);
  }, 13, "xv4");
  registerMethod(registry, "vector4", "setZ(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec4(args[0]);
    return makeVec4(t.x, t.y, args[1], t.w);
  }, 13, "xv4");
  registerMethod(registry, "vector4", "setW(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec4(args[0]);
    return makeVec4(t.x, t.y, t.z, args[1]);
  }, 13, "xv4");

  registerMethod(registry, "vector4", "length()", (a, b) => {
    const t = toVec4(unwrapArgs(a, b).args[0]);
    return Math.hypot(t.x, t.y, t.z, t.w);
  }, 17, "n");
  registerMethod(registry, "vector4", "length2()", (a, b) => {
    const t = toVec4(unwrapArgs(a, b).args[0]);
    return t.x * t.x + t.y * t.y + t.z * t.z + t.w * t.w;
  }, 17, "n");

  registerMethod(registry, "vector4", "distance(xv4)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec4(args[0]), v2 = toVec4(args[1]);
    return Math.hypot(v1.x - v2.x, v1.y - v2.y, v1.z - v2.z, v1.w - v2.w);
  }, 17, "n");
  registerMethod(registry, "vector4", "distance2(xv4)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec4(args[0]), v2 = toVec4(args[1]);
    const dx = v1.x - v2.x, dy = v1.y - v2.y, dz = v1.z - v2.z, dw = v1.w - v2.w;
    return dx * dx + dy * dy + dz * dz + dw * dw;
  }, 17, "n");

  registerMethod(registry, "vector4", "dot(xv4)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec4(args[0]), v2 = toVec4(args[1]);
    return v1.x * v2.x + v1.y * v2.y + v1.z * v2.z + v1.w * v2.w;
  }, 17, "n");

  registerMethod(registry, "vector4", "outerProduct(xv4)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec4(args[0]), v2 = toVec4(args[1]);
    return [
      v1.x * v2.x, v1.x * v2.y, v1.x * v2.z, v1.x * v2.w,
      v1.y * v2.x, v1.y * v2.y, v1.y * v2.z, v1.y * v2.w,
      v1.z * v2.x, v1.z * v2.y, v1.z * v2.z, v1.z * v2.w,
      v1.w * v2.x, v1.w * v2.y, v1.w * v2.z, v1.w * v2.w
    ];
  }, 25, "xm4");

  registerMethod(registry, "vector4", "normalized()", (a, b) => {
    const t = toVec4(unwrapArgs(a, b).args[0]);
    const len = Math.hypot(t.x, t.y, t.z, t.w);
    return len > 0 ? makeVec4(t.x / len, t.y / len, t.z / len, t.w / len) : makeVec4(0, 0, 0, 0);
  }, 17, "xv4");

  registerMethod(registry, "vector4", "dehomogenized()", (a, b) => {
    const t = toVec4(unwrapArgs(a, b).args[0]);
    const w = t.w;
    return w === 0 ? makeVec(t.x, t.y, t.z) : makeVec(t.x / w, t.y / w, t.z / w);
  }, 13, "v");

  registerFunction(registry, "shiftR(xv4)", (_state, args) => {
    const t = toVec4(args[0]);
    return makeVec4(t.w, t.x, t.y, t.z);
  }, 14, "xv4");
  registerFunction(registry, "shiftL(xv4)", (_state, args) => {
    const t = toVec4(args[0]);
    return makeVec4(t.y, t.z, t.w, t.x);
  }, 14, "xv4");

  const randomBetween = (min, max) => min + Math.random() * (max - min);
  registerFunction(registry, "randvec4()", () => {
    const numbers = Array.from({ length: 4 }, () => randomBetween(-1, 1));
    const length = Math.hypot(...numbers);
    return makeVec4(...numbers.map((n) => n / length));
  }, 7, "xv4");
  registerFunction(registry, "randvec4(n,n)", (_state, args) => {
    const [min, max] = args.map((arg) => toNum(arg));
    return makeVec4(...Array.from({ length: 4 }, () => randomBetween(min, max)));
  }, 7, "xv4");
  registerFunction(registry, "randvec4(xv4,xv4)", (_state, args) => {
    const [min, max] = args.map(toVec4);
    // The original takes the second number of the maximum for the third and the fourth one too
    return makeVec4(
      randomBetween(min.x, max.x),
      randomBetween(min.y, max.y),
      randomBetween(min.z, max.y),
      randomBetween(min.w, max.y)
    );
  }, 7, "xv4");

  registerMethod(registry, "vector4", "toString()", (a, b) => formatVec4(unwrapArgs(a, b).args[0]), 7, "s");
  registerFunction(registry, "toString(xv4)", (a, b) => formatVec4(unwrapArgs(a, b).args[0]), 7, "s");
}