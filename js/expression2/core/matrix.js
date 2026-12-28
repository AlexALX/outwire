import { Angle } from "../../world/angle.js";
import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { isValidEntity } from "../../world/entities.js";
import { makeVec, makeVec2, makeVec4 } from "../../world/vector.js";
import { angleMatrix, toTriple } from "../../libs/transform.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const ZERO_M2 = Object.freeze([0, 0, 0, 0]);
const ZERO_M3 = Object.freeze([0, 0, 0, 0, 0, 0, 0, 0, 0]);
const ZERO_M4 = Object.freeze([
  0, 0, 0, 0,
  0, 0, 0, 0,
  0, 0, 0, 0,
  0, 0, 0, 0
]);

const num = Number;

function clampInt(v, min, max) {
  const n = num(v);
  if (n < min) return min;
  if (n > max) return max;
  return Math.trunc(n);
}

function readVec2(v) {
  if (Array.isArray(v)) return [num(v[0]), num(v[1])];
  if (v && typeof v === "object") return [num(v.x), num(v.y)];
  return [0, 0];
}

function readVec3(v) {
  if (Array.isArray(v)) return [num(v[0]), num(v[1]), num(v[2])];
  if (v && typeof v === "object") return [num(v.x), num(v.y), num(v.z)];
  return [0, 0, 0];
}

function readVec4(v) {
  if (Array.isArray(v)) return [num(v[0]), num(v[1]), num(v[2]), num(v[3])];
  if (v && typeof v === "object") return [num(v.x), num(v.y), num(v.z), num(v.w)];
  return [0, 0, 0, 0];
}

function toEulerZYX(a0, a3, a6, a7, a8) {
  const pitch = Math.asin(Math.max(-1, Math.min(1, -a6))) * RAD2DEG;
  const yaw = Math.atan2(a3, a0) * RAD2DEG;
  const roll = Math.atan2(a7, a8) * RAD2DEG;
  return new Angle(pitch, yaw, roll);
}

function isValidMatrix(v, len) {
  return Array.isArray(v) && v.length === len;
}

function ensureMatrix(v, len, fallback) {
  return isValidMatrix(v, len) ? v : fallback.slice();
}

/** For functions that change a matrix: they return a new one and leave their argument as it is. */
function copyMatrix(v, len, fallback) {
  return ensureMatrix(v, len, fallback).slice();
}

/**
 * Index of M:element(I, J) and the like. As in the original I is the column and J the row, although
 * its documentation says the opposite.
 */
function elementIndex(i, j, size) {
  return clampInt(i, 1, size) - 1 + (clampInt(j, 1, size) - 1) * size;
}

// --- 2x2 solvers ---
function det2(a) {
  return num(a[0]) * num(a[3]) - num(a[2]) * num(a[1]);
}

function inverse2(a) {
  const d = det2(a);
  if (d === 0) return ZERO_M2.slice();
  return [
    num(a[3]) / d, -num(a[1]) / d,
    -num(a[2]) / d, num(a[0]) / d
  ];
}

function mul2(a, b) {
  return [
    num(a[0]) * num(b[0]) + num(a[1]) * num(b[2]),
    num(a[0]) * num(b[1]) + num(a[1]) * num(b[3]),
    num(a[2]) * num(b[0]) + num(a[3]) * num(b[2]),
    num(a[2]) * num(b[1]) + num(a[3]) * num(b[3])
  ];
}

// --- 3x3 solvers ---
function det3(a) {
  return (
    num(a[0]) * (num(a[4]) * num(a[8]) - num(a[7]) * num(a[5])) -
    num(a[1]) * (num(a[3]) * num(a[8]) - num(a[6]) * num(a[5])) +
    num(a[2]) * (num(a[3]) * num(a[7]) - num(a[6]) * num(a[4]))
  );
}

function inverse3(a) {
  const d = det3(a);
  if (d === 0) return ZERO_M3.slice();
  return [
    (num(a[4]) * num(a[8]) - num(a[7]) * num(a[5])) / d,
    (num(a[7]) * num(a[2]) - num(a[1]) * num(a[8])) / d,
    (num(a[1]) * num(a[5]) - num(a[4]) * num(a[2])) / d,
    (num(a[6]) * num(a[5]) - num(a[3]) * num(a[8])) / d,
    (num(a[0]) * num(a[8]) - num(a[6]) * num(a[2])) / d,
    (num(a[3]) * num(a[2]) - num(a[0]) * num(a[5])) / d,
    (num(a[3]) * num(a[7]) - num(a[6]) * num(a[4])) / d,
    (num(a[6]) * num(a[1]) - num(a[0]) * num(a[7])) / d,
    (num(a[0]) * num(a[4]) - num(a[3]) * num(a[1])) / d
  ];
}

function mul3(a, b) {
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] =
        num(a[r * 3 + 0]) * num(b[0 * 3 + c]) +
        num(a[r * 3 + 1]) * num(b[1 * 3 + c]) +
        num(a[r * 3 + 2]) * num(b[2 * 3 + c]);
    }
  }
  return out;
}

// --- 4x4 solvers ---
function mul4(a, b) {
  const out = new Array(16);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      out[r * 4 + c] =
        num(a[r * 4 + 0]) * num(b[0 * 4 + c]) +
        num(a[r * 4 + 1]) * num(b[1 * 4 + c]) +
        num(a[r * 4 + 2]) * num(b[2 * 4 + c]) +
        num(a[r * 4 + 3]) * num(b[3 * 4 + c]);
    }
  }
  return out;
}

export function registerMatrixLib(registry) {
  const e2 = registry?.__e2;
  if (e2?.registerType) {
    e2.registerType("matrix2", "xm2", ZERO_M2.slice(), (v) => !isValidMatrix(v, 4));
    e2.registerType("matrix", "m", ZERO_M3.slice(), (v) => !isValidMatrix(v, 9));
    e2.registerType("matrix4", "xm4", ZERO_M4.slice(), (v) => !isValidMatrix(v, 16));
  }

  // ==================== 2x2 MATRICES (xm2) ====================
  registerFunction(registry, "matrix2()", () => ZERO_M2.slice(), 1, "xm2");
  registerFunction(registry, "identity2()", () => [1, 0, 0, 1], 5, "xm2");
  registerFunction(registry, "matrix2(xv2,xv2)", (_s, [v1, v2]) => {
    const a = readVec2(v1);
    const b = readVec2(v2);
    return [a[0], b[0], a[1], b[1]];
  }, 5, "xm2");
  registerFunction(registry, "rowMatrix2(xv2,xv2)", (_s, [v1, v2]) => {
    const a = readVec2(v1);
    const b = readVec2(v2);
    return [a[0], a[1], b[0], b[1]];
  }, 5, "xm2");
  registerFunction(registry, "matrix2(n,n,n,n)", (_s, args) => args.map(num), 5, "xm2");
  // The original always fails with a Lua error here, it reads a variable that does not exist (rv2)
  registerFunction(registry, "matrix2(m)", (_s, [m]) => {
    const src = ensureMatrix(m, 9, ZERO_M3);
    return [src[0], src[1], src[3], src[4]];
  }, 5, "xm2");

  registerOperator(registry, "is", "xm2", "n", (_s, m) => {
    const a = ensureMatrix(m, 4, ZERO_M2);
    return (a[0] !== 0 || a[1] !== 0 || a[2] !== 0) ? 1 : 0;
  }, 5);

  registerOperator(registry, "eq", "xm2,xm2", "n", (_s, m1, m2) => {
    const a = ensureMatrix(m1, 4, ZERO_M2);
    const b = ensureMatrix(m2, 4, ZERO_M2);
    return (a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]) ? 1 : 0;
  }, 5);

  registerOperator(registry, "neg", "xm2", "xm2", (_s, m) => ensureMatrix(m, 4, ZERO_M2).map((x) => -num(x)), 5);
  registerOperator(registry, "add", "xm2,xm2", "xm2", (_s, m1, m2) => {
    const a = ensureMatrix(m1, 4, ZERO_M2);
    const b = ensureMatrix(m2, 4, ZERO_M2);
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
  }, 5);
  registerOperator(registry, "sub", "xm2,xm2", "xm2", (_s, m1, m2) => {
    const a = ensureMatrix(m1, 4, ZERO_M2);
    const b = ensureMatrix(m2, 4, ZERO_M2);
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]];
  }, 5);
  registerOperator(registry, "mul", "n,xm2", "xm2", (_s, k, m) => ensureMatrix(m, 4, ZERO_M2).map((x) => num(k) * num(x)), 5);
  registerOperator(registry, "mul", "xm2,n", "xm2", (_s, m, k) => ensureMatrix(m, 4, ZERO_M2).map((x) => num(x) * num(k)), 5);
  registerOperator(registry, "mul", "xm2,xv2", "xv2", (_s, m, v) => {
    const a = ensureMatrix(m, 4, ZERO_M2);
    const b = readVec2(v);
    return makeVec2(a[0] * b[0] + a[1] * b[1], a[2] * b[0] + a[3] * b[1]);
  }, 5);
  registerOperator(registry, "mul", "xm2,xm2", "xm2", (_s, m1, m2) => mul2(ensureMatrix(m1, 4, ZERO_M2), ensureMatrix(m2, 4, ZERO_M2)), 5);
  registerOperator(registry, "div", "xm2,n", "xm2", (_s, m, k) => {
    const d = num(k);
    return ensureMatrix(m, 4, ZERO_M2).map((x) => num(x) / d);
  }, 5);
  registerOperator(registry, "exp", "xm2,n", "xm2", (_s, m, p) => {
    const a = ensureMatrix(m, 4, ZERO_M2);
    const exp = num(p);
    if (exp === -1) return inverse2(a);
    if (exp === 0) return [1, 0, 0, 1];
    if (exp === 1) return a.slice();
    if (exp === 2) return mul2(a, a);
    return ZERO_M2.slice();
  }, 5);

  registerMethod(registry, "xm2", "row(n)", (_s, [m, r]) => {
    const a = ensureMatrix(m, 4, ZERO_M2);
    const k = clampInt(r, 1, 2);
    return makeVec2(a[k * 2 - 2], a[k * 2 - 1]);
  }, 5, "xv2");
  registerMethod(registry, "xm2", "column(n)", (_s, [m, c]) => {
    const a = ensureMatrix(m, 4, ZERO_M2);
    const k = clampInt(c, 1, 2) - 1;
    return makeVec2(a[k], a[k + 2]);
  }, 5, "xv2");
  registerMethod(registry, "xm2", "setRow(n,n,n)", (_s, [m, r, x, y]) => {
    const out = copyMatrix(m, 4, ZERO_M2);
    const k = clampInt(r, 1, 2);
    out[k * 2 - 2] = num(x);
    out[k * 2 - 1] = num(y);
    return out;
  }, 5, "xm2");
  registerMethod(registry, "xm2", "setRow(n,xv2)", (_s, [m, r, v]) => {
    const out = copyMatrix(m, 4, ZERO_M2);
    const [x, y] = readVec2(v);
    const k = clampInt(r, 1, 2);
    out[k * 2 - 2] = x;
    out[k * 2 - 1] = y;
    return out;
  }, 5, "xm2");
  registerMethod(registry, "xm2", "setColumn(n,n,n)", (_s, [m, c, x, y]) => {
    const out = copyMatrix(m, 4, ZERO_M2);
    const k = clampInt(c, 1, 2) - 1;
    out[k] = num(x);
    out[k + 2] = num(y);
    return out;
  }, 5, "xm2");
  registerMethod(registry, "xm2", "setColumn(n,xv2)", (_s, [m, c, v]) => {
    const out = copyMatrix(m, 4, ZERO_M2);
    const [x, y] = readVec2(v);
    const k = clampInt(c, 1, 2) - 1;
    out[k] = x;
    out[k + 2] = y;
    return out;
  }, 5, "xm2");
  registerMethod(registry, "xm2", "swapRows()", (_s, [m]) => {
    const a = ensureMatrix(m, 4, ZERO_M2);
    return [a[2], a[3], a[0], a[1]];
  }, 5, "xm2");
  registerMethod(registry, "xm2", "swapColumns()", (_s, [m]) => {
    const a = ensureMatrix(m, 4, ZERO_M2);
    return [a[1], a[0], a[3], a[2]];
  }, 5, "xm2");
  registerMethod(registry, "xm2", "element(n,n)", (_s, [m, i, j]) => {
    return ensureMatrix(m, 4, ZERO_M2)[elementIndex(i, j, 2)];
  }, 5, "n");
  registerMethod(registry, "xm2", "setElement(n,n,n)", (_s, [m, i, j, val]) => {
    const out = copyMatrix(m, 4, ZERO_M2);
    out[elementIndex(i, j, 2)] = num(val);
    return out;
  }, 5, "xm2");
  // The original has the bounds 1..3 here, so indexes that are too big break the matrix
  registerMethod(registry, "xm2", "swapElements(n,n,n,n)", (_s, [m, i1, j1, i2, j2]) => {
    const out = copyMatrix(m, 4, ZERO_M2);
    const k1 = elementIndex(i1, j1, 2);
    const k2 = elementIndex(i2, j2, 2);
    [out[k1], out[k2]] = [out[k2], out[k1]];
    return out;
  }, 5, "xm2");

  registerFunction(registry, "diagonal(xm2)", (_s, [m]) => {
    const a = ensureMatrix(m, 4, ZERO_M2);
    return makeVec2(a[0], a[3]);
  }, 5, "xv2");
  // The original always fails with a Lua error here, it reads a variable that does not exist (rv)
  registerFunction(registry, "trace(xm2)", (_s, [m]) => {
    const a = ensureMatrix(m, 4, ZERO_M2);
    return num(a[0]) + num(a[3]);
  }, 5, "n");
  registerFunction(registry, "det(xm2)", (_s, [m]) => det2(ensureMatrix(m, 4, ZERO_M2)), 5, "n");
  registerFunction(registry, "transpose(xm2)", (_s, [m]) => {
    const a = ensureMatrix(m, 4, ZERO_M2);
    return [a[0], a[2], a[1], a[3]];
  }, 5, "xm2");
  registerFunction(registry, "adj(xm2)", (_s, [m]) => {
    const a = ensureMatrix(m, 4, ZERO_M2);
    return [a[3], -a[1], -a[2], a[0]];
  }, 5, "xm2");

  // ==================== 3x3 MATRICES (m) ====================
  registerFunction(registry, "matrix()", () => ZERO_M3.slice(), 1, "m");
  registerFunction(registry, "identity()", () => [1, 0, 0, 0, 1, 0, 0, 0, 1], 5, "m");
  registerFunction(registry, "matrix(v,v,v)", (_s, [v1, v2, v3]) => {
    const a = readVec3(v1), b = readVec3(v2), c = readVec3(v3);
    return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
  }, 5, "m");
  registerFunction(registry, "rowMatrix(v,v,v)", (_s, [v1, v2, v3]) => {
    const a = readVec3(v1), b = readVec3(v2), c = readVec3(v3);
    return [a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]];
  }, 5, "m");
  registerFunction(registry, "matrix(n,n,n,n,n,n,n,n,n)", (_s, args) => args.map(num), 5, "m");
  registerFunction(registry, "matrix(xm2)", (_s, [m2]) => {
    const a = ensureMatrix(m2, 4, ZERO_M2);
    return [a[0], a[1], 0, a[2], a[3], 0, 0, 0, 0];
  }, 5, "m");

  registerOperator(registry, "is", "m", "n", (_s, m) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    return a.some((x) => num(x) !== 0) ? 1 : 0;
  }, 5);
  registerOperator(registry, "eq", "m,m", "n", (_s, m1, m2) => {
    const a = ensureMatrix(m1, 9, ZERO_M3);
    const b = ensureMatrix(m2, 9, ZERO_M3);
    for (let i = 0; i < 9; i++) if (num(a[i]) !== num(b[i])) return 0;
    return 1;
  }, 5);
  registerOperator(registry, "neg", "m", "m", (_s, m) => ensureMatrix(m, 9, ZERO_M3).map((x) => -num(x)), 5);
  registerOperator(registry, "add", "m,m", "m", (_s, m1, m2) => {
    const a = ensureMatrix(m1, 9, ZERO_M3), b = ensureMatrix(m2, 9, ZERO_M3);
    return a.map((x, i) => num(x) + num(b[i]));
  }, 5);
  registerOperator(registry, "sub", "m,m", "m", (_s, m1, m2) => {
    const a = ensureMatrix(m1, 9, ZERO_M3), b = ensureMatrix(m2, 9, ZERO_M3);
    return a.map((x, i) => num(x) - num(b[i]));
  }, 5);
  registerOperator(registry, "mul", "n,m", "m", (_s, k, m) => ensureMatrix(m, 9, ZERO_M3).map((x) => num(k) * num(x)), 5);
  registerOperator(registry, "mul", "m,n", "m", (_s, m, k) => ensureMatrix(m, 9, ZERO_M3).map((x) => num(x) * num(k)), 5);
  registerOperator(registry, "mul", "m,v", "v", (_s, m, v) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    const [x, y, z] = readVec3(v);
    return makeVec(
      a[0] * x + a[1] * y + a[2] * z,
      a[3] * x + a[4] * y + a[5] * z,
      a[6] * x + a[7] * y + a[8] * z
    );
  }, 5);
  registerOperator(registry, "mul", "m,m", "m", (_s, m1, m2) => mul3(ensureMatrix(m1, 9, ZERO_M3), ensureMatrix(m2, 9, ZERO_M3)), 5);
  registerOperator(registry, "div", "m,n", "m", (_s, m, k) => {
    const d = num(k);
    return ensureMatrix(m, 9, ZERO_M3).map((x) => num(x) / d);
  }, 5);
  registerOperator(registry, "exp", "m,n", "m", (_s, m, p) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    const exp = num(p);
    if (exp === -1) return inverse3(a);
    if (exp === 0) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    if (exp === 1) return a.slice();
    if (exp === 2) return mul3(a, a);
    return ZERO_M3.slice();
  }, 5);

  registerMethod(registry, "m", "row(n)", (_s, [m, r]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    const k = clampInt(r, 1, 3);
    return makeVec(a[k * 3 - 3], a[k * 3 - 2], a[k * 3 - 1]);
  }, 5, "v");
  registerMethod(registry, "m", "column(n)", (_s, [m, c]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    const k = clampInt(c, 1, 3) - 1;
    return makeVec(a[k], a[k + 3], a[k + 6]);
  }, 5, "v");
  registerMethod(registry, "m", "setRow(n,n,n,n)", (_s, [m, r, x, y, z]) => {
    const out = copyMatrix(m, 9, ZERO_M3);
    const k = clampInt(r, 1, 3);
    out[k * 3 - 3] = num(x); out[k * 3 - 2] = num(y); out[k * 3 - 1] = num(z);
    return out;
  }, 5, "m");
  registerMethod(registry, "m", "setRow(n,v)", (_s, [m, r, v]) => {
    const out = copyMatrix(m, 9, ZERO_M3);
    const [x, y, z] = readVec3(v);
    const k = clampInt(r, 1, 3);
    out[k * 3 - 3] = x; out[k * 3 - 2] = y; out[k * 3 - 1] = z;
    return out;
  }, 5, "m");
  registerMethod(registry, "m", "setColumn(n,n,n,n)", (_s, [m, c, x, y, z]) => {
    const out = copyMatrix(m, 9, ZERO_M3);
    const k = clampInt(c, 1, 3) - 1;
    out[k] = num(x); out[k + 3] = num(y); out[k + 6] = num(z);
    return out;
  }, 5, "m");
  registerMethod(registry, "m", "setColumn(n,v)", (_s, [m, c, v]) => {
    const out = copyMatrix(m, 9, ZERO_M3);
    const [x, y, z] = readVec3(v);
    const k = clampInt(c, 1, 3) - 1;
    out[k] = x; out[k + 3] = y; out[k + 6] = z;
    return out;
  }, 5, "m");
  registerMethod(registry, "m", "swapRows(n,n)", (_s, [m, r1, r2]) => {
    const out = copyMatrix(m, 9, ZERO_M3);
    const a = clampInt(r1, 1, 3) - 1;
    const b = clampInt(r2, 1, 3) - 1;
    if (a === b) return out;
    for (let c = 0; c < 3; c++) {
      const i = a * 3 + c, j = b * 3 + c;
      const t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }, 5, "m");
  registerMethod(registry, "m", "swapColumns(n,n)", (_s, [m, c1, c2]) => {
    const out = copyMatrix(m, 9, ZERO_M3);
    const a = clampInt(c1, 1, 3) - 1;
    const b = clampInt(c2, 1, 3) - 1;
    if (a === b) return out;
    for (let r = 0; r < 3; r++) {
      const i = r * 3 + a, j = r * 3 + b;
      const t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }, 5, "m");
  registerMethod(registry, "m", "element(n,n)", (_s, [m, i, j]) => {
    return ensureMatrix(m, 9, ZERO_M3)[elementIndex(i, j, 3)];
  }, 5, "n");
  registerMethod(registry, "m", "setElement(n,n,n)", (_s, [m, i, j, val]) => {
    const out = copyMatrix(m, 9, ZERO_M3);
    out[elementIndex(i, j, 3)] = num(val);
    return out;
  }, 5, "m");
  registerMethod(registry, "m", "swapElements(n,n,n,n)", (_s, [m, i1, j1, i2, j2]) => {
    const out = copyMatrix(m, 9, ZERO_M3);
    const k1 = elementIndex(i1, j1, 3);
    const k2 = elementIndex(i2, j2, 3);
    [out[k1], out[k2]] = [out[k2], out[k1]];
    return out;
  }, 5, "m");
  // As in the original: besides the diagonal the rest of the matrix is transposed, unlike in a 4x4 one
  registerMethod(registry, "m", "setDiagonal(v)", (_s, [m, v]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    const [x, y, z] = readVec3(v);
    return [x, a[3], a[6], a[1], y, a[7], a[2], a[5], z];
  }, 5, "m");
  registerMethod(registry, "m", "setDiagonal(n,n,n)", (_s, [m, x, y, z]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    return [num(x), a[3], a[6], a[1], num(y), a[7], a[2], a[5], num(z)];
  }, 5, "m");

  registerFunction(registry, "diagonal(m)", (_s, [m]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    return makeVec(a[0], a[4], a[8]);
  }, 5, "v");
  registerFunction(registry, "trace(m)", (_s, [m]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    return num(a[0]) + num(a[4]) + num(a[8]);
  }, 5, "n");
  registerFunction(registry, "det(m)", (_s, [m]) => det3(ensureMatrix(m, 9, ZERO_M3)), 5, "n");
  registerFunction(registry, "transpose(m)", (_s, [m]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    return [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
  }, 5, "m");
  registerFunction(registry, "adj(m)", (_s, [m]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    return [
      a[4] * a[8] - a[7] * a[5], a[7] * a[2] - a[1] * a[8], a[1] * a[5] - a[4] * a[2],
      a[6] * a[5] - a[3] * a[8], a[0] * a[8] - a[6] * a[2], a[3] * a[2] - a[0] * a[5],
      a[3] * a[7] - a[6] * a[4], a[6] * a[1] - a[0] * a[7], a[0] * a[4] - a[3] * a[1]
    ];
  }, 5, "m");

  registerMethod(registry, "m", "x()", (_s, [m]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    return makeVec(a[0], a[3], a[6]);
  }, 5, "v");
  registerMethod(registry, "m", "y()", (_s, [m]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    return makeVec(a[1], a[4], a[7]);
  }, 5, "v");
  registerMethod(registry, "m", "z()", (_s, [m]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    return makeVec(a[2], a[5], a[8]);
  }, 5, "v");

  registerFunction(registry, "matrix(a)", (_s, [ang]) => {
    const [x, y, z] = angleMatrix(toTriple(ang));
    return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
  }, 5, "m");
  registerMethod(registry, "m", "toAngle()", (_s, [m]) => {
    const a = ensureMatrix(m, 9, ZERO_M3);
    return toEulerZYX(a[0], a[3], a[6], a[7], a[8]);
  }, 5, "a");
  registerFunction(registry, "mRotation(v,n)", (_s, [v, deg]) => {
    const [vx, vy, vz] = readVec3(v);
    const len = Math.hypot(vx, vy, vz);
    if (len === 0) return ZERO_M3.slice();
    const x = vx / len, y = vy / len, z = vz / len;
    const rad = num(deg) * DEG2RAD;
    const c = Math.cos(rad), s = Math.sin(rad), t = 1 - c;
    return [
      x * x * t + c, x * y * t - z * s, x * z * t + y * s,
      y * x * t + z * s, y * y * t + c, y * z * t - x * s,
      z * x * t - y * s, z * y * t + x * s, z * z * t + c
    ];
  }, 5, "m");

  registerFunction(registry, "matrix(e)", (_s, [ent]) => {
    if (!isValidEntity(ent)) return ZERO_M3.slice();
    const [x, y, z] = angleMatrix(ent.angles);
    return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
  }, 5, "m");

  // ==================== 4x4 MATRICES (xm4) ====================
  registerFunction(registry, "matrix4()", () => ZERO_M4.slice(), 1, "xm4");
  registerFunction(registry, "identity4()", () => [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ], 5, "xm4");
  registerFunction(registry, "matrix4(xv4,xv4,xv4,xv4)", (_s, args) => {
    const rows = args.map(readVec4);
    return [
      rows[0][0], rows[1][0], rows[2][0], rows[3][0],
      rows[0][1], rows[1][1], rows[2][1], rows[3][1],
      rows[0][2], rows[1][2], rows[2][2], rows[3][2],
      rows[0][3], rows[1][3], rows[2][3], rows[3][3]
    ];
  }, 5, "xm4");
  registerFunction(registry, "rowMatrix4(xv4,xv4,xv4,xv4)", (_s, args) => args.flatMap(readVec4), 5, "xm4");
  registerFunction(registry, "matrix4(n,n,n,n,n,n,n,n,n,n,n,n,n,n,n,n)", (_s, args) => args.map(num), 5, "xm4");
  registerFunction(registry, "matrix4(xm2)", (_s, [m2]) => {
    const a = ensureMatrix(m2, 4, ZERO_M2);
    return [a[0], a[1], 0, 0, a[2], a[3], 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }, 5, "xm4");
  registerFunction(registry, "matrix4(xm2,xm2,xm2,xm2)", (_s, args) => {
    const m = args.map((x) => ensureMatrix(x, 4, ZERO_M2));
    return [
      m[0][0], m[0][1], m[1][0], m[1][1],
      m[0][2], m[0][3], m[1][2], m[1][3],
      m[2][0], m[2][1], m[3][0], m[3][1],
      m[2][2], m[2][3], m[3][2], m[3][3]
    ];
  }, 5, "xm4");
  registerFunction(registry, "matrix4(m)", (_s, [m3]) => {
    const a = ensureMatrix(m3, 9, ZERO_M3);
    return [
      a[0], a[1], a[2], 0,
      a[3], a[4], a[5], 0,
      a[6], a[7], a[8], 0,
      0, 0, 0, 0
    ];
  }, 5, "xm4");

  registerOperator(registry, "is", "xm4", "n", (_s, m) => ensureMatrix(m, 16, ZERO_M4).some((x) => num(x) !== 0) ? 1 : 0, 5);
  registerOperator(registry, "eq", "xm4,xm4", "n", (_s, m1, m2) => {
    const a = ensureMatrix(m1, 16, ZERO_M4), b = ensureMatrix(m2, 16, ZERO_M4);
    for (let i = 0; i < 16; i++) if (num(a[i]) !== num(b[i])) return 0;
    return 1;
  }, 5);
  registerOperator(registry, "neg", "xm4", "xm4", (_s, m) => ensureMatrix(m, 16, ZERO_M4).map((x) => -num(x)), 5);
  registerOperator(registry, "add", "xm4,xm4", "xm4", (_s, m1, m2) => {
    const a = ensureMatrix(m1, 16, ZERO_M4), b = ensureMatrix(m2, 16, ZERO_M4);
    return a.map((x, i) => num(x) + num(b[i]));
  }, 5);
  registerOperator(registry, "sub", "xm4,xm4", "xm4", (_s, m1, m2) => {
    const a = ensureMatrix(m1, 16, ZERO_M4), b = ensureMatrix(m2, 16, ZERO_M4);
    return a.map((x, i) => num(x) - num(b[i]));
  }, 5);
  registerOperator(registry, "mul", "n,xm4", "xm4", (_s, k, m) => ensureMatrix(m, 16, ZERO_M4).map((x) => num(k) * num(x)), 5);
  registerOperator(registry, "mul", "xm4,n", "xm4", (_s, m, k) => ensureMatrix(m, 16, ZERO_M4).map((x) => num(x) * num(k)), 5);
  registerOperator(registry, "mul", "xm4,xv4", "xv4", (_s, m, v) => {
    const a = ensureMatrix(m, 16, ZERO_M4);
    const [x, y, z, w] = readVec4(v);
    return makeVec4(
      a[0] * x + a[1] * y + a[2] * z + a[3] * w,
      a[4] * x + a[5] * y + a[6] * z + a[7] * w,
      a[8] * x + a[9] * y + a[10] * z + a[11] * w,
      a[12] * x + a[13] * y + a[14] * z + a[15] * w
    );
  }, 5);
  registerOperator(registry, "mul", "xm4,xm4", "xm4", (_s, m1, m2) => mul4(ensureMatrix(m1, 16, ZERO_M4), ensureMatrix(m2, 16, ZERO_M4)), 5);
  registerOperator(registry, "div", "xm4,n", "xm4", (_s, m, k) => {
    const d = num(k);
    return ensureMatrix(m, 16, ZERO_M4).map((x) => num(x) / d);
  }, 5);
  registerOperator(registry, "exp", "xm4,n", "xm4", (_s, m, p) => {
    const a = ensureMatrix(m, 16, ZERO_M4);
    const exp = num(p);
    if (exp === 0) return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    if (exp === 1) return a.slice();
    if (exp === 2) return mul4(a, a);
    return ZERO_M4.slice();
  }, 5);

  registerMethod(registry, "xm4", "row(n)", (_s, [m, r]) => {
    const a = ensureMatrix(m, 16, ZERO_M4);
    const k = clampInt(r, 1, 4);
    return makeVec4(a[k * 4 - 4], a[k * 4 - 3], a[k * 4 - 2], a[k * 4 - 1]);
  }, 5, "xv4");
  registerMethod(registry, "xm4", "column(n)", (_s, [m, c]) => {
    const a = ensureMatrix(m, 16, ZERO_M4);
    const k = clampInt(c, 1, 4) - 1;
    return makeVec4(a[k], a[k + 4], a[k + 8], a[k + 12]);
  }, 5, "xv4");
  registerMethod(registry, "xm4", "setRow(n,n,n,n,n)", (_s, [m, r, x, y, z, w]) => {
    const out = copyMatrix(m, 16, ZERO_M4);
    const k = clampInt(r, 1, 4);
    out[k * 4 - 4] = num(x); out[k * 4 - 3] = num(y); out[k * 4 - 2] = num(z); out[k * 4 - 1] = num(w);
    return out;
  }, 5, "xm4");
  registerMethod(registry, "xm4", "setRow(n,xv4)", (_s, [m, r, v]) => {
    const out = copyMatrix(m, 16, ZERO_M4);
    const [x, y, z, w] = readVec4(v);
    const k = clampInt(r, 1, 4);
    out[k * 4 - 4] = x; out[k * 4 - 3] = y; out[k * 4 - 2] = z; out[k * 4 - 1] = w;
    return out;
  }, 5, "xm4");
  registerMethod(registry, "xm4", "setColumn(n,n,n,n,n)", (_s, [m, c, x, y, z, w]) => {
    const out = copyMatrix(m, 16, ZERO_M4);
    const k = clampInt(c, 1, 4) - 1;
    out[k] = num(x); out[k + 4] = num(y); out[k + 8] = num(z); out[k + 12] = num(w);
    return out;
  }, 5, "xm4");
  registerMethod(registry, "xm4", "setColumn(n,xv4)", (_s, [m, c, v]) => {
    const out = copyMatrix(m, 16, ZERO_M4);
    const [x, y, z, w] = readVec4(v);
    const k = clampInt(c, 1, 4) - 1;
    out[k] = x; out[k + 4] = y; out[k + 8] = z; out[k + 12] = w;
    return out;
  }, 5, "xm4");
  // The original registers this function for 3x3 matrices by mistake: there xm4:swapRows() does not exist
  // and m:swapRows() returns broken matrices
  registerMethod(registry, "xm4", "swapRows(n,n)", (_s, [m, r1, r2]) => {
    const out = copyMatrix(m, 16, ZERO_M4);
    const a = clampInt(r1, 1, 4) - 1;
    const b = clampInt(r2, 1, 4) - 1;
    if (a === b) return out;
    for (let c = 0; c < 4; c++) {
      const i = a * 4 + c, j = b * 4 + c;
      const t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }, 3, "xm4");
  registerMethod(registry, "xm4", "swapColumns(n,n)", (_s, [m, c1, c2]) => {
    const out = copyMatrix(m, 16, ZERO_M4);
    const a = clampInt(c1, 1, 4) - 1;
    const b = clampInt(c2, 1, 4) - 1;
    if (a === b) return out;
    for (let r = 0; r < 4; r++) {
      const i = r * 4 + a, j = r * 4 + b;
      const t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }, 5, "xm4");
  registerMethod(registry, "xm4", "element(n,n)", (_s, [m, i, j]) => {
    return ensureMatrix(m, 16, ZERO_M4)[elementIndex(i, j, 4)];
  }, 5, "n");
  registerMethod(registry, "xm4", "setElement(n,n,n)", (_s, [m, i, j, val]) => {
    const out = copyMatrix(m, 16, ZERO_M4);
    out[elementIndex(i, j, 4)] = num(val);
    return out;
  }, 5, "xm4");
  registerMethod(registry, "xm4", "swapElements(n,n,n,n)", (_s, [m, i1, j1, i2, j2]) => {
    const out = copyMatrix(m, 16, ZERO_M4);
    const k1 = elementIndex(i1, j1, 4);
    const k2 = elementIndex(i2, j2, 4);
    [out[k1], out[k2]] = [out[k2], out[k1]];
    return out;
  }, 5, "xm4");
  registerMethod(registry, "xm4", "setDiagonal(xv4)", (_s, [m, v]) => {
    const out = copyMatrix(m, 16, ZERO_M4);
    const [x, y, z, w] = readVec4(v);
    out[0] = x; out[5] = y; out[10] = z; out[15] = w;
    return out;
  }, 5, "xm4");
  registerMethod(registry, "xm4", "setDiagonal(n,n,n,n)", (_s, [m, x, y, z, w]) => {
    const out = copyMatrix(m, 16, ZERO_M4);
    out[0] = num(x); out[5] = num(y); out[10] = num(z); out[15] = num(w);
    return out;
  }, 5, "xm4");

  registerFunction(registry, "diagonal(xm4)", (_s, [m]) => {
    const a = ensureMatrix(m, 16, ZERO_M4);
    return makeVec4(a[0], a[5], a[10], a[15]);
  }, 5, "xv4");
  registerFunction(registry, "trace(xm4)", (_s, [m]) => {
    const a = ensureMatrix(m, 16, ZERO_M4);
    return num(a[0]) + num(a[5]) + num(a[10]) + num(a[15]);
  }, 5, "n");
  registerFunction(registry, "transpose(xm4)", (_s, [m]) => {
    const a = ensureMatrix(m, 16, ZERO_M4);
    const out = new Array(16);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out[c * 4 + r] = a[r * 4 + c];
    return out;
  }, 5, "xm4");
  registerFunction(registry, "inverseA(xm4)", (_s, [m]) => {
    const a = ensureMatrix(m, 16, ZERO_M4);
    const t1 = a[0] * a[3] + a[4] * a[7] + a[8] * a[11];
    const t2 = a[1] * a[3] + a[5] * a[7] + a[9] * a[11];
    const t3 = a[2] * a[3] + a[6] * a[7] + a[10] * a[11];
    return [
      a[0], a[4], a[8], -t1,
      a[1], a[5], a[9], -t2,
      a[2], a[6], a[10], -t3,
      0, 0, 0, 1
    ];
  }, 5, "xm4");

  registerFunction(registry, "matrix4(e)", (_s, [ent]) => {
    if (!isValidEntity(ent)) return ZERO_M4.slice();
    const [x, y, z] = angleMatrix(ent.angles);
    return [
      x[0], y[0], z[0], ent.pos[0],
      x[1], y[1], z[1], ent.pos[1],
      x[2], y[2], z[2], ent.pos[2],
      0, 0, 0, 1
    ];
  }, 5, "xm4");

  registerMethod(registry, "xm4", "x()", (_s, [m]) => makeVec(ensureMatrix(m, 16, ZERO_M4)[0], m[4], m[8]), 5, "v");
  registerMethod(registry, "xm4", "y()", (_s, [m]) => makeVec(ensureMatrix(m, 16, ZERO_M4)[1], m[5], m[9]), 5, "v");
  registerMethod(registry, "xm4", "z()", (_s, [m]) => makeVec(ensureMatrix(m, 16, ZERO_M4)[2], m[6], m[10]), 5, "v");
  registerMethod(registry, "xm4", "pos()", (_s, [m]) => makeVec(ensureMatrix(m, 16, ZERO_M4)[3], m[7], m[11]), 5, "v");

  registerFunction(registry, "matrix4(a)", (_s, [ang]) => {
    const [x, y, z] = angleMatrix(toTriple(ang));
    return [
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      0, 0, 0, 1
    ];
  }, 5, "xm4");
  registerFunction(registry, "matrix4(a,v)", (_s, [ang, pos]) => {
    const [x, y, z] = angleMatrix(toTriple(ang));
    const [px, py, pz] = readVec3(pos);
    return [
      x[0], y[0], z[0], px,
      x[1], y[1], z[1], py,
      x[2], y[2], z[2], pz,
      0, 0, 0, 1
    ];
  }, 5, "xm4");
  registerMethod(registry, "xm4", "toAngle()", (_s, [m]) => {
    const a = ensureMatrix(m, 16, ZERO_M4);
    return toEulerZYX(a[0], a[4], a[8], a[9], a[10]);
  }, 5, "a");
  registerMethod(registry, "xm4", "rotationMatrix()", (_s, [m]) => {
    const a = ensureMatrix(m, 16, ZERO_M4);
    return [
      a[0], a[1], a[2],
      a[4], a[5], a[6],
      a[8], a[9], a[10]
    ];
  }, 5, "m");
}