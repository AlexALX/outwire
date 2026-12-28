// js/wire/egp/geometry.js
// Small math helpers that mirror the functions used by EGP.
import { luaMod } from "../../libs/lua/math.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/** GMod math.Clamp */
export function clamp(value, min, max) {
  const n = Number(value);
  if (Number.isNaN(n)) return min;
  return n < min ? min : n > max ? max : n;
}

/** Number or 0, like Vector(nil, nil, 0) in GMod. */
export function num(value) {
  const n = Number(value);
  return Number.isFinite(n) || Number.isNaN(n) ? n : 0;
}

/** Angle normalization done by GMod when angles come out of a matrix: (-180, 180]. */
export function normalizeYaw(deg) {
  let a = luaMod(deg + 180, 360) - 180;
  if (a === -180) a = 180;
  return a;
}

/** Rotates (x, y) around the origin by `deg` degrees of yaw. */
export function rotate2D(x, y, deg) {
  const r = deg * DEG2RAD;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [x * c - y * s, x * s + y * c];
}

/**
 * LocalToWorld(Vector(lx, ly, 0), Angle(0, lyaw, 0), Vector(ox, oy, 0), Angle(0, oyaw, 0))
 * restricted to the plane EGP works in. Returns the position and the world yaw.
 */
export function localToWorld2D(lx, ly, lyaw, ox, oy, oyaw) {
  const [rx, ry] = rotate2D(num(lx), num(ly), num(oyaw));
  return { x: num(ox) + rx, y: num(oy) + ry, yaw: normalizeYaw(num(oyaw) + num(lyaw)) };
}

export function deg(rad) {
  return rad * RAD2DEG;
}

export function rad(degrees) {
  return degrees * DEG2RAD;
}
