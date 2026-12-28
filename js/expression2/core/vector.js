import { luaMod } from "../../libs/lua/math.js";
import { luaFormat } from "../../libs/lua/format.js";
import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { isInWorld } from "../../world/entities.js";
import { Angle, toAngle } from "../../world/angle.js";
import { isVec, isVec2, isVec4, makeVec, makeVec2 } from "../../world/vector.js";
import {
  angleMatrix,
  cross,
  localToWorld,
  matrixAngles,
  rotateAround,
  toTriple,
  worldToLocal
} from "../../libs/transform.js";
import { toE2Array } from "../../wire/wirelib.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const toNum = Number;

function normalize(v) {
  const len = Math.hypot(...v);
  return len === 0 ? [0, 0, 0] : v.map((x) => x / len);
}

function unwrapArgs(a, b, c) {
  if (Array.isArray(a)) {
    return { state: b && typeof b === "object" && !Array.isArray(b) ? b : null, args: a };
  }
  if (Array.isArray(b)) {
    return { state: a, args: b };
  }
  const rest = [a, b, c].filter((v) => v !== undefined);
  return { state: null, args: rest };
}

function toVec(v) {
  if (isVec(v)) return v;
  return isVec2(v) || isVec4(v) ? makeVec(v.x, v.y, v.z) : makeVec();
}

function vecLenSq(v) {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

function formatVec(v) {
  const t = toVec(v);
  return luaFormat("vec(%g,%g,%g)", [t.x, t.y, t.z]);
}

function regVecOp(registry, name, pars, rets, fn, cost = 2) {
  registerOperator(registry, name, pars, rets, fn, cost, { legacy: false });
}

function rotateVecByAngle(v, ang) {
  return makeVec(...localToWorld([0, 0, 0], angleMatrix(toTriple(ang)), toTriple(v)));
}

/**
 * LocalToWorld() or WorldToLocal() of the game, `transform` is the function of the
 * same name. An angle is turned by the other one, they are not added up.
 */
function convertPosAng(transform, pos, ang, originPos, originAng) {
  const origin = angleMatrix(toTriple(originAng));
  const axes = angleMatrix(toTriple(ang)).map((axis) => transform([0, 0, 0], origin, axis));
  return {
    pos: makeVec(...transform(toTriple(originPos), origin, toTriple(pos))),
    ang: new Angle(matrixAngles(axes))
  };
}

export function registerVectorCore(registry) {
  registry.__e2?.registerType("vector", "v", makeVec(0, 0, 0), (v) => !isVec(v));
  registry.__e2.registerConstant("VECTOR_ORIGIN", makeVec(0, 0, 0), "v", "Origin of the map. This is vec(0, 0, 0)");
  registry.__e2.registerConstant("VECTOR_UP", makeVec(0, 0, 1), "v", "Upward direction. This is vec(0, 0, 1)");

  // Constructors (explicit E2 signatures)
  registerFunction(registry, "vec()", () => makeVec(0, 0, 0), 1, "v");
  registerFunction(registry, "vec(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const n = toNum(args[0]);
    return makeVec(n, n, n);
  }, 2, "v");
  registerFunction(registry, "vec(n,n,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return makeVec(args[0], args[1], args[2]);
  }, 2, "v");
  registerFunction(registry, "vec(xv2)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v2 = args[0] || {};
    return makeVec(v2.x, v2.y, 0);
  }, 2, "v");
  registerFunction(registry, "vec(xv2,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v2 = args[0] || {};
    return makeVec(v2.x, v2.y, args[1]);
  }, 2, "v");
  registerFunction(registry, "vec(xv4)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v4 = args[0] || {};
    return makeVec(v4.x, v4.y, v4.z);
  }, 2, "v");
  registerFunction(registry, "vec(a)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const ang = toAngle(args[0]);
    return makeVec(ang.p, ang.y, ang.r);
  }, 2, "v");

  // Operators
  regVecOp(registry, "is", "v", "n", (_state, v) => {
    const t = toVec(v);
    return (t.x !== 0 || t.y !== 0 || t.z !== 0) ? 1 : 0;
  }, 2);

  regVecOp(registry, "eq", "vv", "n", (_state, lhs, rhs) => {
    const a = toVec(lhs);
    const b = toVec(rhs);
    return (a.x === b.x && a.y === b.y && a.z === b.z) ? 1 : 0;
  }, 1);

  regVecOp(registry, "neg", "v", "v", (_state, v) => {
    const t = toVec(v);
    return makeVec(-t.x, -t.y, -t.z);
  }, 1);

  regVecOp(registry, "add", "nv", "v", (_state, lhs, rhs) => {
    const n = toNum(lhs);
    const b = toVec(rhs);
    return makeVec(n + b.x, n + b.y, n + b.z);
  }, 1);
  regVecOp(registry, "add", "vn", "v", (_state, lhs, rhs) => {
    const a = toVec(lhs);
    const n = toNum(rhs);
    return makeVec(a.x + n, a.y + n, a.z + n);
  }, 1);
  regVecOp(registry, "add", "vv", "v", (_state, lhs, rhs) => {
    const a = toVec(lhs);
    const b = toVec(rhs);
    return makeVec(a.x + b.x, a.y + b.y, a.z + b.z);
  }, 1);

  regVecOp(registry, "sub", "nv", "v", (_state, lhs, rhs) => {
    const n = toNum(lhs);
    const b = toVec(rhs);
    return makeVec(n - b.x, n - b.y, n - b.z);
  }, 1);
  regVecOp(registry, "sub", "vn", "v", (_state, lhs, rhs) => {
    const a = toVec(lhs);
    const n = toNum(rhs);
    return makeVec(a.x - n, a.y - n, a.z - n);
  }, 1);
  regVecOp(registry, "sub", "vv", "v", (_state, lhs, rhs) => {
    const a = toVec(lhs);
    const b = toVec(rhs);
    return makeVec(a.x - b.x, a.y - b.y, a.z - b.z);
  }, 1);

  regVecOp(registry, "mul", "nv", "v", (_state, lhs, rhs) => {
    const n = toNum(lhs);
    const b = toVec(rhs);
    return makeVec(n * b.x, n * b.y, n * b.z);
  }, 1);
  regVecOp(registry, "mul", "vn", "v", (_state, lhs, rhs) => {
    const a = toVec(lhs);
    const n = toNum(rhs);
    return makeVec(a.x * n, a.y * n, a.z * n);
  }, 1);
  regVecOp(registry, "mul", "vv", "v", (_state, lhs, rhs) => {
    const a = toVec(lhs);
    const b = toVec(rhs);
    return makeVec(a.x * b.x, a.y * b.y, a.z * b.z);
  }, 1);

  regVecOp(registry, "div", "nv", "v", (_state, lhs, rhs) => {
    const n = toNum(lhs);
    const b = toVec(rhs);
    return makeVec(n / b.x, n / b.y, n / b.z);
  }, 1);
  regVecOp(registry, "div", "vn", "v", (_state, lhs, rhs) => {
    const a = toVec(lhs);
    const n = toNum(rhs);
    return makeVec(a.x / n, a.y / n, a.z / n);
  }, 1);
  regVecOp(registry, "div", "vv", "v", (_state, lhs, rhs) => {
    const a = toVec(lhs);
    const b = toVec(rhs);
    return makeVec(a.x / b.x, a.y / b.y, a.z / b.z);
  }, 1);

  regVecOp(registry, "add", "sv", "s", (state, lhs, rhs) => {
    const s = String(lhs ?? "");
    if (state) state.prf = (state.prf || 0) + s.length * 0.01;
    return s + formatVec(rhs);
  }, 1);
  regVecOp(registry, "add", "vs", "s", (state, lhs, rhs) => {
    const s = String(rhs ?? "");
    if (state) state.prf = (state.prf || 0) + s.length * 0.01;
    return formatVec(lhs) + s;
  }, 1);

  regVecOp(registry, "indexget", "vn", "n", (_state, v, index) => {
    const t = toVec(v);
    const idx = Math.floor(Math.min(Math.max(toNum(index), 1), 3) + 0.5);
    return idx === 1 ? t.x : idx === 2 ? t.y : t.z;
  }, 2);

  regVecOp(registry, "indexset", "vnn", "", (_state, v, index, value) => {
    const t = toVec(v);
    const idx = Math.floor(Math.min(Math.max(toNum(index), 1), 3) + 0.5);
    const val = toNum(value);
    if (idx === 1) t.x = val;
    else if (idx === 2) t.y = val;
    else t.z = val;
  }, 2);

  // Functions (explicit signatures)
  registerFunction(registry, "randvec()", () => {
    let s = 2, x = 0, y = 0;
    while (s > 1) {
      x = Math.random() * 2 - 1;
      y = Math.random() * 2 - 1;
      s = x * x + y * y;
    }
    const factor = 2 * Math.sqrt(Math.max(0, 1 - s));
    return makeVec(x * factor, y * factor, s * 2 - 1);
  }, 10, "v");

  registerFunction(registry, "randvec(n,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const minV = toNum(args[0]);
    const maxV = toNum(args[1]);
    const r = () => minV + Math.random() * (maxV - minV);
    return makeVec(r(), r(), r());
  }, 5, "v");

  registerFunction(registry, "randvec(v,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const minV = toVec(args[0]);
    const maxV = toVec(args[1]);
    return makeVec(
      minV.x + Math.random() * (maxV.x - minV.x),
      minV.y + Math.random() * (maxV.y - minV.y),
      minV.z + Math.random() * (maxV.z - minV.z)
    );
  }, 5, "v");

  registerFunction(registry, "positive(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    return makeVec(Math.abs(t.x), Math.abs(t.y), Math.abs(t.z));
  }, 5, "v");

  registerFunction(registry, "toRad(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    return makeVec(t.x * DEG2RAD, t.y * DEG2RAD, t.z * DEG2RAD);
  }, 3, "v");

  registerFunction(registry, "toDeg(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    return makeVec(t.x * RAD2DEG, t.y * RAD2DEG, t.z * RAD2DEG);
  }, 3, "v");

  registerFunction(registry, "clamp(v,n,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    const minLen = Math.max(0, toNum(args[1]));
    const maxLen = toNum(args[2]);
    const lenSq = vecLenSq(t);
    if (lenSq === 0) return makeVec(0, 0, 0);
    const len = Math.sqrt(lenSq);
    let targetLen = len;
    if (len < minLen) targetLen = minLen;
    else if (len > maxLen) targetLen = maxLen;
    const scale = targetLen / len;
    return makeVec(t.x * scale, t.y * scale, t.z * scale);
  }, 5, "v");

  registerFunction(registry, "clamp(v,v,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    const lo = toVec(args[1]);
    const hi = toVec(args[2]);
    const clampAxis = (x, minV, maxV) => (x < minV ? minV : x > maxV ? maxV : x);
    return makeVec(
      clampAxis(t.x, lo.x, hi.x),
      clampAxis(t.y, lo.y, hi.y),
      clampAxis(t.z, lo.z, hi.z)
    );
  }, 10, "v");

  registerFunction(registry, "lerp(v,v,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const fromV = toVec(args[0]);
    const toV = toVec(args[1]);
    const f = toNum(args[2]);
    return makeVec(
      fromV.x + (toV.x - fromV.x) * f,
      fromV.y + (toV.y - fromV.y) * f,
      fromV.z + (toV.z - fromV.z) * f
    );
  }, 10, "v");

  registerFunction(registry, "mix(v,v,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const toV = toVec(args[0]);
    const fromV = toVec(args[1]);
    const f = toNum(args[2]);
    return makeVec(
      fromV.x + (toV.x - fromV.x) * f,
      fromV.y + (toV.y - fromV.y) * f,
      fromV.z + (toV.z - fromV.z) * f
    );
  }, 10, "v");

  registerFunction(registry, "bezier(v,v,v,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const p0 = toVec(args[0]), p1 = toVec(args[1]), p2 = toVec(args[2]);
    const t = toNum(args[3]);
    const u = 1 - t;
    return makeVec(
      u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
      u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z
    );
  }, 10, "v");

  registerFunction(registry, "bezier(v,v,v,v,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const p0 = toVec(args[0]), p1 = toVec(args[1]), p2 = toVec(args[2]), p3 = toVec(args[3]);
    const t = toNum(args[4]);
    const u = 1 - t;
    const u2 = u * u, t2 = t * t;
    const k0 = u2 * u, k1 = 3 * u2 * t, k2 = 3 * u * t2, k3 = t2 * t;
    return makeVec(
      k0 * p0.x + k1 * p1.x + k2 * p2.x + k3 * p3.x,
      k0 * p0.y + k1 * p1.y + k2 * p2.y + k3 * p3.y,
      k0 * p0.z + k1 * p1.z + k2 * p2.z + k3 * p3.z
    );
  }, 10, "v");

  registerFunction(registry, "round(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    return makeVec(Math.floor(t.x + 0.5), Math.floor(t.y + 0.5), Math.floor(t.z + 0.5));
  }, 6, "v");
  registerFunction(registry, "round(v,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    const shf = 10 ** toNum(args[1]);
    return makeVec(
      Math.floor(t.x * shf + 0.5) / shf,
      Math.floor(t.y * shf + 0.5) / shf,
      Math.floor(t.z * shf + 0.5) / shf
    );
  }, 6, "v");

  registerFunction(registry, "ceil(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    return makeVec(Math.ceil(t.x), Math.ceil(t.y), Math.ceil(t.z));
  }, 6, "v");
  registerFunction(registry, "ceil(v,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    const shf = 10 ** toNum(args[1]);
    return makeVec(Math.ceil(t.x * shf) / shf, Math.ceil(t.y * shf) / shf, Math.ceil(t.z * shf) / shf);
  }, 6, "v");

  registerFunction(registry, "floor(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    return makeVec(Math.floor(t.x), Math.floor(t.y), Math.floor(t.z));
  }, 6, "v");
  registerFunction(registry, "floor(v,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    const shf = 10 ** toNum(args[1]);
    return makeVec(Math.floor(t.x * shf) / shf, Math.floor(t.y * shf) / shf, Math.floor(t.z * shf) / shf);
  }, 6, "v");

  registerFunction(registry, "min(v,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec(args[0]), v2 = toVec(args[1]);
    return vecLenSq(v1) < vecLenSq(v2) ? v1 : v2;
  }, 10, "v");
  registerFunction(registry, "max(v,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec(args[0]), v2 = toVec(args[1]);
    return vecLenSq(v1) > vecLenSq(v2) ? v1 : v2;
  }, 10, "v");

  registerFunction(registry, "minVec(v,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec(args[0]), v2 = toVec(args[1]);
    return makeVec(Math.min(v1.x, v2.x), Math.min(v1.y, v2.y), Math.min(v1.z, v2.z));
  }, 10, "v");
  registerFunction(registry, "maxVec(v,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec(args[0]), v2 = toVec(args[1]);
    return makeVec(Math.max(v1.x, v2.x), Math.max(v1.y, v2.y), Math.max(v1.z, v2.z));
  }, 10, "v");

  // Modulo with the sign of the number, the % of Lua has the sign of the divisor
  const mod = (x, divisor) => luaMod(x, x >= 0 ? divisor : -divisor);
  registerFunction(registry, "mod(v,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    const d = toNum(args[1], 1);
    return makeVec(mod(t.x, d), mod(t.y, d), mod(t.z, d));
  }, 10, "v");
  registerFunction(registry, "mod(v,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    const d = toVec(args[1]);
    return makeVec(mod(t.x, d.x), mod(t.y, d.y), mod(t.z, d.z));
  }, 10, "v");

  registerFunction(registry, "inrange(v,v,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]), lo = toVec(args[1]), hi = toVec(args[2]);
    if (t.x < lo.x || t.y < lo.y || t.z < lo.z) return 0;
    if (t.x > hi.x || t.y > hi.y || t.z > hi.z) return 0;
    return 1;
  }, 5, "n");

  registerFunction(registry, "shiftR(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    return makeVec(t.z, t.x, t.y);
  }, 2, "v");
  registerFunction(registry, "shiftL(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    return makeVec(t.y, t.z, t.x);
  }, 2, "v");

  registerFunction(registry, "toString(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return formatVec(args[0]);
  }, 5, "s");

  // World/local transforms & bearing/elevation/heading
  for (const [name, transform] of Object.entries({ toWorld: localToWorld, toLocal: worldToLocal })) {
    const convert = (a, b) => convertPosAng(transform, ...unwrapArgs(a, b).args);
    registerFunction(registry, `${name}(v,a,v,a)`, (a, b) => convert(a, b).pos, 15, "v");
    registerFunction(registry, `${name}Ang(v,a,v,a)`, (a, b) => convert(a, b).ang, 15, "a");
    registerFunction(registry, `${name}PosAng(v,a,v,a)`, (a, b) => {
      const { pos, ang } = convert(a, b);
      return toE2Array([pos, ang]);
    }, 15, "r");
  }

  registerFunction(registry, "bearing(v,a,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const local = convertPosAng(worldToLocal, args[2], null, args[0], args[1]).pos;
    return RAD2DEG * -Math.atan2(local.y, local.x);
  }, 15, "n");
  registerFunction(registry, "elevation(v,a,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const local = convertPosAng(worldToLocal, args[2], null, args[0], args[1]).pos;
    const len = Math.hypot(local.x, local.y, local.z);
    if (len === 0) return 0;
    return RAD2DEG * Math.asin(Math.max(-1, Math.min(1, local.z / len)));
  }, 15, "n");
  registerFunction(registry, "heading(v,a,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const local = convertPosAng(worldToLocal, args[2], null, args[0], args[1]).pos;
    const len = Math.hypot(local.x, local.y, local.z);
    const bearing = RAD2DEG * -Math.atan2(local.y, local.x);
    if (len === 0) return new Angle(0, bearing, 0);
    const elev = RAD2DEG * Math.asin(Math.max(-1, Math.min(1, local.z / len)));
    return new Angle(elev, bearing, 0);
  }, 15, "a");

  // Methods
  registerMethod(registry, "vector", "x()", (a, b) => toVec(unwrapArgs(a, b).args[0]).x, 1, "n");
  registerMethod(registry, "vector", "y()", (a, b) => toVec(unwrapArgs(a, b).args[0]).y, 1, "n");
  registerMethod(registry, "vector", "z()", (a, b) => toVec(unwrapArgs(a, b).args[0]).z, 1, "n");

  registerMethod(registry, "vector", "setX(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    return makeVec(args[1], t.y, t.z);
  }, 2, "v");
  registerMethod(registry, "vector", "setY(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    return makeVec(t.x, args[1], t.z);
  }, 2, "v");
  registerMethod(registry, "vector", "setZ(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const t = toVec(args[0]);
    return makeVec(t.x, t.y, args[1]);
  }, 2, "v");

  registerMethod(registry, "vector", "length()", (a, b) => Math.sqrt(vecLenSq(toVec(unwrapArgs(a, b).args[0]))), 2, "n");
  registerMethod(registry, "vector", "length2()", (a, b) => vecLenSq(toVec(unwrapArgs(a, b).args[0])), 2, "n");

  registerMethod(registry, "vector", "distance(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec(args[0]), v2 = toVec(args[1]);
    return Math.hypot(v1.x - v2.x, v1.y - v2.y, v1.z - v2.z);
  }, 2, "n");
  registerMethod(registry, "vector", "distance2(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec(args[0]), v2 = toVec(args[1]);
    const dx = v1.x - v2.x, dy = v1.y - v2.y, dz = v1.z - v2.z;
    return dx * dx + dy * dy + dz * dz;
  }, 2, "n");

  registerMethod(registry, "vector", "normalized()", (a, b) => {
    const t = toVec(unwrapArgs(a, b).args[0]);
    const len = Math.sqrt(vecLenSq(t));
    if (len === 0) return makeVec(0, 0, 0);
    return makeVec(t.x / len, t.y / len, t.z / len);
  }, 2, "v");

  registerMethod(registry, "vector", "dot(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec(args[0]), v2 = toVec(args[1]);
    return v1.x * v2.x + v1.y * v2.y + v1.z * v2.z;
  }, 2, "n");

  registerMethod(registry, "vector", "cross(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec(args[0]), v2 = toVec(args[1]);
    return makeVec(
      v1.y * v2.z - v1.z * v2.y,
      v1.z * v2.x - v1.x * v2.z,
      v1.x * v2.y - v1.y * v2.x
    );
  }, 2, "v");

  registerMethod(registry, "vector", "outerProduct(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const v1 = toVec(args[0]), v2 = toVec(args[1]);
    return [
      v1.x * v2.x, v1.x * v2.y, v1.x * v2.z,
      v1.y * v2.x, v1.y * v2.y, v1.y * v2.z,
      v1.z * v2.x, v1.z * v2.y, v1.z * v2.z
    ];
  }, 10, "m");

  registerMethod(registry, "vector", "rotateAroundAxis(v,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return makeVec(...rotateAround(toTriple(args[0]), toTriple(args[1]), toNum(args[2])));
  }, 15, "v");

  registerMethod(registry, "vector", "rotate(a)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return rotateVecByAngle(args[0], args[1]);
  }, 5, "v");

  registerMethod(registry, "vector", "rotate(n,n,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return rotateVecByAngle(args[0], new Angle(args[1], args[2], args[3]));
  }, 5, "v");

  registerMethod(registry, "vector", "dehomogenized()", (a, b) => {
    const t = toVec(unwrapArgs(a, b).args[0]);
    return t.z === 0 ? makeVec2(t.x, t.y) : makeVec2(t.x / t.z, t.y / t.z);
  }, 5, "xv2");

  // Vector:Angle(): the angles are 0..360, a vector without a direction looks down
  registerMethod(registry, "vector", "toAngle()", (a, b) => {
    const t = toVec(unwrapArgs(a, b).args[0]);
    if (t.x === 0 && t.y === 0) return new Angle(t.z > 0 ? 270 : 90, 0, 0);
    const pitch = RAD2DEG * Math.atan2(-t.z, Math.hypot(t.x, t.y));
    const yaw = RAD2DEG * Math.atan2(t.y, t.x);
    return new Angle(pitch < 0 ? pitch + 360 : pitch, yaw < 0 ? yaw + 360 : yaw, 0);
  }, 3, "a");

  registerMethod(registry, "vector", "toAngle(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const forward = normalize(toTriple(args[0]));
    const left = normalize(cross(toTriple(args[1]), forward));
    return new Angle(matrixAngles([forward, left, cross(forward, left)]));
  }, 3, "a");

  registerMethod(registry, "vector", "isInWorld()", (_state, [v]) => (isInWorld(toTriple(v)) ? 1 : 0), 10, "n");
  registerFunction(registry, "pointHasContent(v,s)", (_state, [, names]) =>
    String(names).toLowerCase().replaceAll(" ", "_").split(",").includes("empty") ? 1 : 0, 20, "n");
  registerFunction(registry, "pointContents(v)", () => "empty", 15, "s");
  registerFunction(registry, "pointContentsArray(v)", () => [], 15, "r");

  registerMethod(registry, "vector", "toString()", (a, b) => formatVec(unwrapArgs(a, b).args[0]), 5, "s");
}