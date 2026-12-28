import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { makeVec } from "../../world/vector.js";
import { Angle } from "../../world/angle.js";
import { luaRound } from "../../libs/lua/math.js";
import { isValidEntity } from "../../world/entities.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const toNum = Number;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function unwrapArgs(a, b) {
  if (Array.isArray(a)) {
    return { state: b && typeof b === "object" && !Array.isArray(b) ? b : null, args: a };
  }
  if (Array.isArray(b)) {
    return { state: a, args: b };
  }
  return { state: null, args: [a, b].filter((v) => v !== undefined) };
}

function formatQuat(q) {
  const t = toQuat(q);
  const v1 = t.r, v2 = t.i, v3 = t.j, v4 = t.k;
  let r = "";
  let i = "";
  let j = "";
  let k = "";
  let dbginfo = "";

  if (Math.abs(v1) > 0.0005) {
    r = String(luaRound(v1 * 1000) / 1000);
  }
  dbginfo = r;
  if (Math.abs(v2) > 0.0005) {
    i = String(luaRound(v2 * 1000) / 1000);
    if (!i.startsWith("-") && dbginfo !== "") i = `+${i}`;
    i = `${i}i`;
  }
  dbginfo += i;
  if (Math.abs(v3) > 0.0005) {
    j = String(luaRound(v3 * 1000) / 1000);
    if (!j.startsWith("-") && dbginfo !== "") j = `+${j}`;
    j = `${j}j`;
  }
  dbginfo += j;
  if (Math.abs(v4) > 0.0005) {
    k = String(luaRound(v4 * 1000) / 1000);
    if (!k.startsWith("-") && dbginfo !== "") k = `+${k}`;
    k = `${k}k`;
  }
  dbginfo += k;
  if (dbginfo === "") dbginfo = "0";
  return dbginfo;
}

export class E2Quat {
  constructor(r = 0, i = 0, j = 0, k = 0) {
    this.r = toNum(r);
    this.i = toNum(i);
    this.j = toNum(j);
    this.k = toNum(k);
  }

  clone() {
    return new E2Quat(this.r, this.i, this.j, this.k);
  }

  toString() {
    return formatQuat(this);
  }
}

export function isQuat(v) {
  return v instanceof E2Quat;
}

export function makeQuat(r = 0, i = 0, j = 0, k = 0) {
  return new E2Quat(r, i, j, k);
}

export function toQuat(v) {
  if (v instanceof E2Quat) return v;
  if (Array.isArray(v)) return new E2Quat(v[0], v[1], v[2], v[3]);
  if (v && typeof v === "object") {
    if ("r" in v || "i" in v || "j" in v || "k" in v) {
      return new E2Quat(v.r ?? 0, v.i ?? 0, v.j ?? 0, v.k ?? 0);
    }
    if ("w" in v || "x" in v || "y" in v || "z" in v) {
      return new E2Quat(v.w ?? 0, v.x ?? 0, v.y ?? 0, v.z ?? 0);
    }
  }
  return new E2Quat(0, 0, 0, 0);
}

function toComplexParts(c) {
  if (Array.isArray(c)) return [toNum(c[0]), toNum(c[1])];
  if (c && typeof c === "object") {
    if ("r" in c || "i" in c) return [toNum(c.r), toNum(c.i)];
    if ("re" in c || "im" in c) return [toNum(c.re), toNum(c.im)];
    if ("real" in c || "imag" in c) return [toNum(c.real), toNum(c.imag)];
  }
  return [0, 0];
}

function toVecParts(v) {
  if (Array.isArray(v)) return [toNum(v[0]), toNum(v[1]), toNum(v[2])];
  if (v && typeof v === "object") {
    return [toNum(v.x), toNum(v.y), toNum(v.z)];
  }
  return [0, 0, 0];
}

function toAngleParts(a) {
  if (Array.isArray(a)) return [toNum(a[0]), toNum(a[1]), toNum(a[2])];
  if (a && typeof a === "object") {
    return [toNum(a.p ?? a.pitch ?? a.x), toNum(a.y ?? a.yaw), toNum(a.r ?? a.roll ?? a.z)];
  }
  return [0, 0, 0];
}

function getEntityAngles(ent) {
  if (typeof ent.GetAngles === "function") return toAngleParts(ent.GetAngles());
  if (typeof ent.getAngles === "function") return toAngleParts(ent.getAngles());
  if (ent.angles) return toAngleParts(ent.angles);
  if (ent.ang) return toAngleParts(ent.ang);
  return [0, 0, 0];
}

// ---------- Wiremod quaternion helpers ----------

function qmul(lhs, rhs) {
  const lhs1 = lhs.r, lhs2 = lhs.i, lhs3 = lhs.j, lhs4 = lhs.k;
  const rhs1 = rhs.r, rhs2 = rhs.i, rhs3 = rhs.j, rhs4 = rhs.k;
  return new E2Quat(
    lhs1 * rhs1 - lhs2 * rhs2 - lhs3 * rhs3 - lhs4 * rhs4,
    lhs1 * rhs2 + lhs2 * rhs1 + lhs3 * rhs4 - lhs4 * rhs3,
    lhs1 * rhs3 + lhs3 * rhs1 + lhs4 * rhs2 - lhs2 * rhs4,
    lhs1 * rhs4 + lhs4 * rhs1 + lhs2 * rhs3 - lhs3 * rhs2
  );
}

function qexp(q) {
  const m = Math.sqrt(q.i * q.i + q.j * q.j + q.k * q.k);
  let u1 = 0, u2 = 0, u3 = 0;
  if (m !== 0) {
    const s = Math.sin(m) / m;
    u1 = q.i * s;
    u2 = q.j * s;
    u3 = q.k * s;
  }
  const r = Math.exp(q.r);
  return new E2Quat(r * Math.cos(m), r * u1, r * u2, r * u3);
}

function qlog(q) {
  const l = Math.sqrt(q.r * q.r + q.i * q.i + q.j * q.j + q.k * q.k);
  if (l === 0) return new E2Quat(-1e100, 0, 0, 0);
  const u1 = q.r / l, u2 = q.i / l, u3 = q.j / l, u4 = q.k / l;
  const a = Math.acos(clamp(u1, -1, 1));
  const m = Math.sqrt(u2 * u2 + u3 * u3 + u4 * u4);
  if (Math.abs(m) > 0) {
    return new E2Quat(Math.log(l), a * u2 / m, a * u3 / m, a * u4 / m);
  }
  return new E2Quat(Math.log(l), 0, 0, 0);
}

function qDot(q1, q2) {
  return q1.r * q2.r + q1.i * q2.i + q1.j * q2.j + q1.k * q2.k;
}

function qGetNormalized(q) {
  const len = Math.sqrt(q.r * q.r + q.i * q.i + q.j * q.j + q.k * q.k);
  return new E2Quat(q.r / len, q.i / len, q.j / len, q.k / len);
}

function qNormalize(q) {
  const len = Math.sqrt(q.r * q.r + q.i * q.i + q.j * q.j + q.k * q.k);
  q.r /= len;
  q.i /= len;
  q.j /= len;
  q.k /= len;
}

function eulerToQuat(pDeg, yDeg, rDeg) {
  const p = pDeg * DEG2RAD * 0.5;
  const y = yDeg * DEG2RAD * 0.5;
  const r = rDeg * DEG2RAD * 0.5;
  const qr = new E2Quat(Math.cos(r), Math.sin(r), 0, 0);
  const qp = new E2Quat(Math.cos(p), 0, Math.sin(p), 0);
  const qy = new E2Quat(Math.cos(y), 0, 0, Math.sin(y));
  return qmul(qy, qmul(qp, qr));
}

function vecToPitchYaw(x, y, z) {
  let yaw = Math.atan2(y, x) * RAD2DEG;
  let pitch = Math.atan2(-z, Math.hypot(x, y)) * RAD2DEG;
  if (pitch > 180) pitch -= 360;
  if (yaw > 180) yaw -= 360;
  return [pitch, yaw];
}

function regQuatOp(registry, name, pars, rets, fn, cost = 2) {
  registerOperator(registry, name, pars, rets, fn, cost, { legacy: false });
}

export function registerQuaternionCore(registry) {
  const e2 = registry?.__e2;
  if (e2?.registerType) {
    e2.registerType("quaternion", "q", new E2Quat(0, 0, 0, 0), (v) => !isQuat(v));
  }

  // ---------- Constructors (cost 1) ----------
  registerFunction(registry, "quat()", () => new E2Quat(0, 0, 0, 0), 1, "q");

  registerFunction(registry, "quat(n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return new E2Quat(toNum(args[0]), 0, 0, 0);
  }, 1, "q");

  registerFunction(registry, "quat(c)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const [c1, c2] = toComplexParts(args[0]);
    return new E2Quat(c1, c2, 0, 0);
  }, 1, "q");

  registerFunction(registry, "quat(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const [x, y, z] = toVecParts(args[0]);
    return new E2Quat(0, x, y, z);
  }, 1, "q");

  registerFunction(registry, "quat(n,n,n,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return new E2Quat(args[0], args[1], args[2], args[3]);
  }, 1, "q");

  // ---------- Constructors (cost 6) ----------
  registerFunction(registry, "quat(a)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const [p, y, r] = toAngleParts(args[0]);
    return eulerToQuat(p, y, r);
  }, 6, "q");

  // ---------- Constructors (cost 15) ----------
  registerFunction(registry, "quat(v,v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const [xx, xy, xz] = toVecParts(args[0]);
    const [zx, zy, zz] = toVecParts(args[1]);

    // y = (z x x):GetNormalized() (up x forward = left)
    let yx = zy * xz - zz * xy;
    let yy = zz * xx - zx * xz;
    let yz = zx * xy - zy * xx;
    const yLen = Math.hypot(yx, yy, yz);
    if (yLen > 0) {
      yx /= yLen;
      yy /= yLen;
      yz /= yLen;
    } else {
      yx = 0; yy = 0; yz = 0;
    }

    const [angP, angY] = vecToPitchYaw(xx, xy, xz);

    // yyaw = Vector(0, 1, 0) rotated by Angle(0, angY, 0)
    const yRad = angY * DEG2RAD;
    const yyawX = -Math.sin(yRad);
    const yyawY = Math.cos(yRad);

    let roll = Math.acos(clamp(yx * yyawX + yy * yyawY, -1, 1)) * RAD2DEG;
    if (yz < 0) roll = -roll;

    return eulerToQuat(angP, angY, roll);
  }, 15, "q");

  registerFunction(registry, "quat(e)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const ent = args[0];
    if (!isValidEntity(ent)) return new E2Quat(0, 0, 0, 0);
    const [p, y, r] = getEntityAngles(ent);
    return eulerToQuat(p, y, r);
  }, 15, "q");

  // ---------- Basis quaternions (cost 1) ----------
  registerFunction(registry, "qi()", () => new E2Quat(0, 1, 0, 0), 1, "q");
  registerFunction(registry, "qi(n)", (a, b) => new E2Quat(0, toNum(unwrapArgs(a, b).args[0]), 0, 0), 1, "q");
  registerFunction(registry, "qj()", () => new E2Quat(0, 0, 1, 0), 1, "q");
  registerFunction(registry, "qj(n)", (a, b) => new E2Quat(0, 0, toNum(unwrapArgs(a, b).args[0]), 0), 1, "q");
  registerFunction(registry, "qk()", () => new E2Quat(0, 0, 0, 1), 1, "q");
  registerFunction(registry, "qk(n)", (a, b) => new E2Quat(0, 0, 0, toNum(unwrapArgs(a, b).args[0])), 1, "q");

  // ---------- Operators ----------
  regQuatOp(registry, "neg", "q", "q", (_state, q) => {
    const t = toQuat(q);
    return new E2Quat(-t.r, -t.i, -t.j, -t.k);
  }, 4);

  regQuatOp(registry, "add", "q,q", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs), b = toQuat(rhs);
    return new E2Quat(a.r + b.r, a.i + b.i, a.j + b.j, a.k + b.k);
  }, 4);
  regQuatOp(registry, "add", "n,q", "q", (_state, lhs, rhs) => {
    const n = toNum(lhs), b = toQuat(rhs);
    return new E2Quat(n + b.r, b.i, b.j, b.k);
  }, 4);
  regQuatOp(registry, "add", "q,n", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs), n = toNum(rhs);
    return new E2Quat(a.r + n, a.i, a.j, a.k);
  }, 4);
  regQuatOp(registry, "add", "c,q", "q", (_state, lhs, rhs) => {
    const [c1, c2] = toComplexParts(lhs), b = toQuat(rhs);
    return new E2Quat(c1 + b.r, c2 + b.i, b.j, b.k);
  }, 4);
  regQuatOp(registry, "add", "q,c", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs), [c1, c2] = toComplexParts(rhs);
    return new E2Quat(a.r + c1, a.i + c2, a.j, a.k);
  }, 4);

  regQuatOp(registry, "sub", "q,q", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs), b = toQuat(rhs);
    return new E2Quat(a.r - b.r, a.i - b.i, a.j - b.j, a.k - b.k);
  }, 4);
  regQuatOp(registry, "sub", "n,q", "q", (_state, lhs, rhs) => {
    const n = toNum(lhs), b = toQuat(rhs);
    return new E2Quat(n - b.r, -b.i, -b.j, -b.k);
  }, 4);
  regQuatOp(registry, "sub", "q,n", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs), n = toNum(rhs);
    return new E2Quat(a.r - n, a.i, a.j, a.k);
  }, 4);
  regQuatOp(registry, "sub", "c,q", "q", (_state, lhs, rhs) => {
    const [c1, c2] = toComplexParts(lhs), b = toQuat(rhs);
    return new E2Quat(c1 - b.r, c2 - b.i, -b.j, -b.k);
  }, 4);
  regQuatOp(registry, "sub", "q,c", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs), [c1, c2] = toComplexParts(rhs);
    return new E2Quat(a.r - c1, a.i - c2, a.j, a.k);
  }, 4);

  regQuatOp(registry, "mul", "n,q", "q", (_state, lhs, rhs) => {
    const n = toNum(lhs), b = toQuat(rhs);
    return new E2Quat(n * b.r, n * b.i, n * b.j, n * b.k);
  }, 4);
  regQuatOp(registry, "mul", "q,n", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs), n = toNum(rhs);
    return new E2Quat(a.r * n, a.i * n, a.j * n, a.k * n);
  }, 4);

  regQuatOp(registry, "mul", "c,q", "q", (_state, lhs, rhs) => {
    const [lhs1, lhs2] = toComplexParts(lhs);
    const b = toQuat(rhs);
    const rhs1 = b.r, rhs2 = b.i, rhs3 = b.j, rhs4 = b.k;
    return new E2Quat(
      lhs1 * rhs1 - lhs2 * rhs2,
      lhs1 * rhs2 + lhs2 * rhs1,
      lhs1 * rhs3 - lhs2 * rhs4,
      lhs1 * rhs4 + lhs2 * rhs3
    );
  }, 6);
  regQuatOp(registry, "mul", "q,c", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs);
    const lhs1 = a.r, lhs2 = a.i, lhs3 = a.j, lhs4 = a.k;
    const [rhs1, rhs2] = toComplexParts(rhs);
    return new E2Quat(
      lhs1 * rhs1 - lhs2 * rhs2,
      lhs1 * rhs2 + lhs2 * rhs1,
      lhs3 * rhs1 + lhs4 * rhs2,
      lhs4 * rhs1 - lhs3 * rhs2
    );
  }, 6);

  regQuatOp(registry, "mul", "q,q", "q", (_state, lhs, rhs) => qmul(toQuat(lhs), toQuat(rhs)), 9);

  regQuatOp(registry, "mul", "q,v", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs);
    const lhs1 = a.r, lhs2 = a.i, lhs3 = a.j, lhs4 = a.k;
    const [rhs2, rhs3, rhs4] = toVecParts(rhs);
    return new E2Quat(
      -lhs2 * rhs2 - lhs3 * rhs3 - lhs4 * rhs4,
      lhs1 * rhs2 + lhs3 * rhs4 - lhs4 * rhs3,
      lhs1 * rhs3 + lhs4 * rhs2 - lhs2 * rhs4,
      lhs1 * rhs4 + lhs2 * rhs3 - lhs3 * rhs2
    );
  }, 9);

  regQuatOp(registry, "mul", "v,q", "q", (_state, lhs, rhs) => {
    const [lhs2, lhs3, lhs4] = toVecParts(lhs);
    const b = toQuat(rhs);
    const rhs1 = b.r, rhs2 = b.i, rhs3 = b.j, rhs4 = b.k;
    return new E2Quat(
      -lhs2 * rhs2 - lhs3 * rhs3 - lhs4 * rhs4,
      lhs2 * rhs1 + lhs3 * rhs4 - lhs4 * rhs3,
      lhs3 * rhs1 + lhs4 * rhs2 - lhs2 * rhs4,
      lhs4 * rhs1 + lhs2 * rhs3 - lhs3 * rhs2
    );
  }, 9);

  regQuatOp(registry, "div", "q,n", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs), n = toNum(rhs);
    return new E2Quat(a.r / n, a.i / n, a.j / n, a.k / n);
  }, 9);

  regQuatOp(registry, "div", "n,q", "q", (_state, lhs, rhs) => {
    const n = toNum(lhs);
    const b = toQuat(rhs);
    const rhs1 = b.r, rhs2 = b.i, rhs3 = b.j, rhs4 = b.k;
    const l = rhs1 * rhs1 + rhs2 * rhs2 + rhs3 * rhs3 + rhs4 * rhs4;
    return new E2Quat((n * rhs1) / l, (-n * rhs2) / l, (-n * rhs3) / l, (-n * rhs4) / l);
  }, 9);

  regQuatOp(registry, "div", "q,c", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs);
    const lhs1 = a.r, lhs2 = a.i, lhs3 = a.j, lhs4 = a.k;
    const [rhs1, rhs2] = toComplexParts(rhs);
    const l = rhs1 * rhs1 + rhs2 * rhs2;
    return new E2Quat(
      (lhs1 * rhs1 + lhs2 * rhs2) / l,
      (-lhs1 * rhs2 + lhs2 * rhs1) / l,
      (lhs3 * rhs1 - lhs4 * rhs2) / l,
      (lhs4 * rhs1 + lhs3 * rhs2) / l
    );
  }, 9);

  regQuatOp(registry, "div", "c,q", "q", (_state, lhs, rhs) => {
    const [lhs1, lhs2] = toComplexParts(lhs);
    const b = toQuat(rhs);
    const rhs1 = b.r, rhs2 = b.i, rhs3 = b.j, rhs4 = b.k;
    const l = rhs1 * rhs1 + rhs2 * rhs2 + rhs3 * rhs3 + rhs4 * rhs4;
    return new E2Quat(
      (lhs1 * rhs1 + lhs2 * rhs2) / l,
      (-lhs1 * rhs2 + lhs2 * rhs1) / l,
      (-lhs1 * rhs3 + lhs2 * rhs4) / l,
      (-lhs1 * rhs4 - lhs2 * rhs3) / l
    );
  }, 9);

  regQuatOp(registry, "div", "q,q", "q", (_state, lhs, rhs) => {
    const a = toQuat(lhs), b = toQuat(rhs);
    const lhs1 = a.r, lhs2 = a.i, lhs3 = a.j, lhs4 = a.k;
    const rhs1 = b.r, rhs2 = b.i, rhs3 = b.j, rhs4 = b.k;
    const l = rhs1 * rhs1 + rhs2 * rhs2 + rhs3 * rhs3 + rhs4 * rhs4;
    return new E2Quat(
      (lhs1 * rhs1 + lhs2 * rhs2 + lhs3 * rhs3 + lhs4 * rhs4) / l,
      (-lhs1 * rhs2 + lhs2 * rhs1 - lhs3 * rhs4 + lhs4 * rhs3) / l,
      (-lhs1 * rhs3 + lhs3 * rhs1 - lhs4 * rhs2 + lhs2 * rhs4) / l,
      (-lhs1 * rhs4 + lhs4 * rhs1 - lhs2 * rhs3 + lhs3 * rhs2) / l
    );
  }, 10);

  regQuatOp(registry, "exp", "n,q", "q", (_state, lhs, rhs) => {
    const n = toNum(lhs);
    if (n === 0) return new E2Quat(0, 0, 0, 0);
    const b = toQuat(rhs);
    const l = Math.log(n);
    return qexp(new E2Quat(l * b.r, l * b.i, l * b.j, l * b.k));
  }, 4);

  regQuatOp(registry, "exp", "q,n", "q", (_state, lhs, rhs) => {
    const l = qlog(toQuat(lhs));
    const n = toNum(rhs);
    return qexp(new E2Quat(l.r * n, l.i * n, l.j * n, l.k * n));
  }, 4);

  regQuatOp(registry, "indexget", "q,n", "n", (_state, thisQ, index) => {
    const q = toQuat(thisQ);
    const idx = luaRound(clamp(toNum(index), 1, 4));
    return idx === 1 ? q.r : idx === 2 ? q.i : idx === 3 ? q.j : q.k;
  }, 5);

  regQuatOp(registry, "indexset", "q,n,n", "", (_state, thisQ, index, value) => {
    const q = toQuat(thisQ);
    const idx = luaRound(clamp(toNum(index), 1, 4));
    const val = toNum(value);
    if (idx === 1) q.r = val;
    else if (idx === 2) q.i = val;
    else if (idx === 3) q.j = val;
    else q.k = val;
  }, 5);

  regQuatOp(registry, "eq", "q,q", "n", (_state, lhs, rhs) => {
    const a = toQuat(lhs), b = toQuat(rhs);
    return (a.r === b.r && a.i === b.i && a.j === b.j && a.k === b.k) ? 1 : 0;
  }, 6);

  // ---------- Functions ----------
  registerFunction(registry, "abs(q)", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    return Math.sqrt(q.r * q.r + q.i * q.i + q.j * q.j + q.k * q.k);
  }, 4, "n");

  registerFunction(registry, "conj(q)", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    return new E2Quat(q.r, -q.i, -q.j, -q.k);
  }, 4, "q");

  registerFunction(registry, "inv(q)", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    const l = q.r * q.r + q.i * q.i + q.j * q.j + q.k * q.k;
    if (l === 0) return new E2Quat(0, 0, 0, 0);
    return new E2Quat(q.r / l, -q.i / l, -q.j / l, -q.k / l);
  }, 4, "q");

  // ---------- Methods (cost 1) ----------
  registerMethod(registry, "quaternion", "real()", (a, b) => toQuat(unwrapArgs(a, b).args[0]).r, 1, "n");
  registerMethod(registry, "quaternion", "i()", (a, b) => toQuat(unwrapArgs(a, b).args[0]).i, 1, "n");
  registerMethod(registry, "quaternion", "j()", (a, b) => toQuat(unwrapArgs(a, b).args[0]).j, 1, "n");
  registerMethod(registry, "quaternion", "k()", (a, b) => toQuat(unwrapArgs(a, b).args[0]).k, 1, "n");

  // ---------- exp / log / qMod / slerp / nlerp ----------
  registerFunction(registry, "exp(q)", (a, b) => qexp(toQuat(unwrapArgs(a, b).args[0])), 7, "q");
  registerFunction(registry, "log(q)", (a, b) => qlog(toQuat(unwrapArgs(a, b).args[0])), 7, "q");

  registerFunction(registry, "qMod(q)", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    if (q.r < 0) return new E2Quat(-q.r, -q.i, -q.j, -q.k);
    return new E2Quat(q.r, q.i, q.j, q.k);
  }, 2, "q");

  registerFunction(registry, "slerp(q,q,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const q0 = toQuat(args[0]);
    let q1 = toQuat(args[1]);
    const t = toNum(args[2]);
    let dot = qDot(q0, q1);

    if (dot < 0) {
      q1 = new E2Quat(-q1.r, -q1.i, -q1.j, -q1.k);
      dot = -dot;
    }

    if (dot > 0.9995) {
      const lerped = new E2Quat(
        q0.r + t * (q1.r - q0.r),
        q0.i + t * (q1.i - q0.i),
        q0.j + t * (q1.j - q0.j),
        q0.k + t * (q1.k - q0.k)
      );
      qNormalize(lerped);
      return lerped;
    }

    const theta0 = Math.acos(dot);
    const theta = theta0 * t;
    const sinTheta = Math.sin(theta);
    const sinTheta0 = Math.sin(theta0);

    const s0 = Math.cos(theta) - (dot * sinTheta) / sinTheta0;
    const s1 = sinTheta / sinTheta0;

    const slerped = new E2Quat(
      q0.r * s0 + q1.r * s1,
      q0.i * s0 + q1.i * s1,
      q0.j * s0 + q1.j * s1,
      q0.k * s0 + q1.k * s1
    );
    qNormalize(slerped);
    return slerped;
  }, 13, "q");

  registerFunction(registry, "nlerp(q,q,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const q0 = toQuat(args[0]);
    const q1 = toQuat(args[1]);
    const t = toNum(args[2]);
    const t1 = 1 - t;
    const q2 = qDot(q0, q1) < 0
      ? new E2Quat(q0.r * t1 - q1.r * t, q0.i * t1 - q1.i * t, q0.j * t1 - q1.j * t, q0.k * t1 - q1.k * t)
      : new E2Quat(q0.r * t1 + q1.r * t, q0.i * t1 + q1.i * t, q0.j * t1 + q1.j * t, q0.k * t1 + q1.k * t);
    qNormalize(q2);
    return q2;
  }, 13, "q");

  // ---------- Direction methods (cost 7) ----------
  registerMethod(registry, "quaternion", "forward()", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    const t1 = q.r, t2 = q.i, t3 = q.j, t4 = q.k;
    const x2 = t2 * 2, x3 = t3 * 2, x4 = t4 * 2;
    return makeVec(
      t1 * t1 + t2 * t2 - t3 * t3 - t4 * t4,
      x3 * t2 + x4 * t1,
      x4 * t2 - x3 * t1
    );
  }, 7, "v");

  registerMethod(registry, "quaternion", "right()", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    const t1 = q.r, t2 = q.i, t3 = q.j, t4 = q.k;
    const x2 = t2 * 2, x3 = t3 * 2, x4 = t4 * 2;
    return makeVec(
      x4 * t1 - x2 * t3,
      t2 * t2 - t1 * t1 + t4 * t4 - t3 * t3,
      -x2 * t1 - x3 * t4
    );
  }, 7, "v");

  registerMethod(registry, "quaternion", "up()", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    const t1 = q.r, t2 = q.i, t3 = q.j, t4 = q.k;
    const x2 = t2 * 2, x3 = t3 * 2, x4 = t4 * 2;
    return makeVec(
      x3 * t1 + x2 * t4,
      x3 * t4 - x2 * t1,
      t1 * t1 - t2 * t2 - t3 * t3 + t4 * t4
    );
  }, 7, "v");

  // ---------- Rotation helpers (cost 9) ----------
  registerFunction(registry, "qRotation(v,n)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    let [ax, ay, az] = toVecParts(args[0]);
    const len = Math.hypot(ax, ay, az);
    if (len > 0) {
      ax /= len;
      ay /= len;
      az /= len;
    }
    const ang2 = toNum(args[1]) * DEG2RAD * 0.5;
    const s = Math.sin(ang2);
    return new E2Quat(Math.cos(ang2), ax * s, ay * s, az * s);
  }, 9, "q");

  registerFunction(registry, "qRotation(v)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    const [rx, ry, rz] = toVecParts(args[0]);
    const angSquared = rx * rx + ry * ry + rz * rz;
    if (angSquared === 0) return new E2Quat(1, 0, 0, 0);
    const len = Math.sqrt(angSquared);
    const ang = ((len + 180) % 360) - 180;
    const ang2 = ang * DEG2RAD * 0.5;
    const sang2len = Math.sin(ang2) / len;
    return new E2Quat(Math.cos(ang2), rx * sang2len, ry * sang2len, rz * sang2len);
  }, 9, "q");

  registerFunction(registry, "rotationAngle(q)", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    const l2 = q.r * q.r + q.i * q.i + q.j * q.j + q.k * q.k;
    if (l2 === 0) return 0;
    const l = Math.sqrt(l2);
    let ang = 2 * Math.acos(clamp(q.r / l, -1, 1)) * RAD2DEG;
    if (ang > 180) ang -= 360;
    return ang;
  }, 9, "n");

  registerFunction(registry, "rotationAxis(q)", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    const m2 = q.i * q.i + q.j * q.j + q.k * q.k;
    if (m2 === 0) return makeVec(0, 0, 1);
    const m = Math.sqrt(m2);
    return makeVec(q.i / m, q.j / m, q.k / m);
  }, 9, "v");

  registerFunction(registry, "rotationVector(q)", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    const l2 = q.r * q.r + q.i * q.i + q.j * q.j + q.k * q.k;
    const m2 = Math.max(q.i * q.i + q.j * q.j + q.k * q.k, 0);
    if (l2 === 0 || m2 === 0) return makeVec(0, 0, 0);
    let s = 2 * Math.acos(clamp(q.r / Math.sqrt(l2), -1, 1)) * RAD2DEG;
    if (s > 180) s -= 360;
    s /= Math.sqrt(m2);
    return makeVec(q.i * s, q.j * s, q.k * s);
  }, 9, "v");

  // ---------- Conversions & misc ----------
  registerFunction(registry, "vec(q)", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    return makeVec(q.i, q.j, q.k);
  }, 3, "v");

  registerFunction(registry, "matrix(q)", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    const w = q.r, x = q.i, y = q.j, z = q.k;
    return [
      1 - 2 * y * y - 2 * z * z, 2 * x * y - 2 * z * w,     2 * x * z + 2 * y * w,
      2 * x * y + 2 * z * w,     1 - 2 * x * x - 2 * z * z, 2 * y * z - 2 * x * w,
      2 * x * z - 2 * y * w,     2 * y * z + 2 * x * w,     1 - 2 * x * x - 2 * y * y
    ];
  }, 15, "m");

  registerMethod(registry, "quaternion", "toAngle()", (a, b) => {
    const q = toQuat(unwrapArgs(a, b).args[0]);
    const l = Math.sqrt(q.r * q.r + q.i * q.i + q.j * q.j + q.k * q.k);
    if (l === 0) return new Angle(0, 0, 0);
    const q1 = q.r / l, q2 = q.i / l, q3 = q.j / l, q4 = q.k / l;

    const xx = q1 * q1 + q2 * q2 - q3 * q3 - q4 * q4;
    const xy = 2 * q3 * q2 + 2 * q4 * q1;
    const xz = 2 * q4 * q2 - 2 * q3 * q1;

    const yx = 2 * q2 * q3 - 2 * q4 * q1;
    const yy = q1 * q1 - q2 * q2 + q3 * q3 - q4 * q4;

    const [angP, angY] = vecToPitchYaw(xx, xy, xz);

    const yRad = angY * DEG2RAD;
    const yyawX = -Math.sin(yRad);
    const yyawY = Math.cos(yRad);

    let roll = Math.acos(clamp(yx * yyawX + yy * yyawY, -1, 1)) * RAD2DEG;
    const dot = q2 * q1 + q3 * q4;
    if (dot < 0) roll = -roll;

    return new Angle(angP, angY, roll);
  }, 15, "a");

  registerMethod(registry, "quaternion", "normalized()", (a, b) => qGetNormalized(toQuat(unwrapArgs(a, b).args[0])), 15, "q");

  registerMethod(registry, "quaternion", "dot(q)", (a, b) => {
    const { args } = unwrapArgs(a, b);
    return qDot(toQuat(args[0]), toQuat(args[1]));
  }, 15, "n");

  registerFunction(registry, "toString(q)", (a, b) => formatQuat(unwrapArgs(a, b).args[0]), 15, "s");
  registerMethod(registry, "quaternion", "toString()", (a, b) => formatQuat(unwrapArgs(a, b).args[0]), 15, "s");
}
