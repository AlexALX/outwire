// js/world/angle.js
// An angle of three numbers: pitch, yaw and roll, in degrees.

import { luaFormat } from "../libs/lua/format.js";
import { angleMatrix, length, matrixAngles, rotateAround, scale, toTriple } from "../libs/transform.js";

export class Angle {
  constructor(p = 0, y = 0, r = 0) {
    if (p instanceof Angle) {
      this.p = Number(p.p);
      this.y = Number(p.y);
      this.r = Number(p.r);
    } else if (Array.isArray(p)) {
      this.p = Number(p[0] ?? 0);
      this.y = Number(p[1] ?? 0);
      this.r = Number(p[2] ?? 0);
    } else if (p && typeof p === "object" && ("p" in p || "pitch" in p)) {
      this.p = Number(p.p ?? p.pitch ?? 0);
      this.y = Number(p.y ?? p.yaw ?? 0);
      this.r = Number(p.r ?? p.roll ?? 0);
    } else {
      this.p = Number(p);
      this.y = Number(y);
      this.r = Number(r);
    }
  }

  clone() {
    return new Angle(this.p, this.y, this.r);
  }

  unpack() {
    return [this.p, this.y, this.r];
  }

  isZero() {
    return this.p === 0 && this.y === 0 && this.r === 0;
  }

  normalize() {
    const norm = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;
    this.p = norm(this.p);
    this.y = norm(this.y);
    this.r = norm(this.r);
    return this;
  }

  forward() {
    return angleMatrix(this.unpack())[0];
  }

  right() {
    return scale(angleMatrix(this.unpack())[1], -1);
  }

  up() {
    return angleMatrix(this.unpack())[2];
  }

  rotateAroundAxis(axisVec, degrees) {
    const axis = toTriple(axisVec);
    if (length(axis) === 0) return this.clone();
    const matrix = angleMatrix(this.unpack()).map((v) => rotateAround(v, axis, Number(degrees)));
    return new Angle(matrixAngles(matrix));
  }

  toString() {
    return luaFormat("ang(%g,%g,%g)", [this.p, this.y, this.r]);
  }
}

export function isAngle(v) {
  return v instanceof Angle;
}

export function toAngle(v) {
  if (v instanceof Angle) return v;
  if (Array.isArray(v)) return new Angle(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
  if (v && typeof v === "object") {
    return new Angle(v.p ?? v.pitch ?? v.x ?? 0, v.y ?? v.yaw ?? v.y ?? 0, v.r ?? v.roll ?? v.z ?? 0);
  }
  const n = Number(v);
  return new Angle(n, n, n);
}
