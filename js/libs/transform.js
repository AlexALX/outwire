// js/libs/transform.js
// Source engine positions and angles. Vectors are [x, y, z], angles are
// [pitch, yaw, roll] in degrees. A matrix holds the local axes of an entity in
// world space: [forward, left, up], the same as AngleVectors in the engine.

const RAD = Math.PI / 180;

/**
 * [x, y, z] of a vector or [pitch, yaw, roll] of an angle in any form used by
 * the E2 libraries and wire ports: an array, { x, y, z } or { p, y, r }.
 */
export function toTriple(value) {
  if (!value || typeof value !== "object") return [0, 0, 0];
  const raw = Array.isArray(value)
    ? value
    : [value.x ?? value.p, value.y, value.z ?? value.r];
  return [0, 1, 2].map((i) => Number(raw[i]) || 0);
}

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);

/** Angle in degrees within (-180, 180], like math.NormalizeAngle. */
export function normalizeAngle(deg) {
  const a = ((deg % 360) + 360) % 360;
  return a > 180 ? a - 360 : a;
}

/** Local axes [forward, left, up] of an entity with the given angles. */
export function angleMatrix(angles) {
  const [p, y, r] = angles;
  const sp = Math.sin(p * RAD);
  const cp = Math.cos(p * RAD);
  const sy = Math.sin(y * RAD);
  const cy = Math.cos(y * RAD);
  const sr = Math.sin(r * RAD);
  const cr = Math.cos(r * RAD);
  return [
    [cp * cy, cp * sy, -sp],
    [sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, sr * cp],
    [cr * sp * cy + sr * sy, cr * sp * sy - sr * cy, cr * cp]
  ];
}

/** Angles of a matrix made of local axes (MatrixAngles in the engine). */
export function matrixAngles([forward, left, up]) {
  const flat = Math.hypot(forward[0], forward[1]);
  const pitch = Math.atan2(-forward[2], flat) / RAD;
  if (flat > 0.001) {
    return [
      pitch,
      Math.atan2(forward[1], forward[0]) / RAD,
      Math.atan2(left[2], up[2]) / RAD
    ];
  }
  // Looking straight up or down: yaw and roll turn around the same axis.
  return [pitch, Math.atan2(-left[0], left[1]) / RAD, 0];
}

/** Vector turned by degrees around an axis of any length. */
export function rotateAround(v, axis, deg) {
  const k = scale(axis, 1 / (length(axis) || 1));
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  const side = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
  return add(add(scale(v, c), scale(side, s)), scale(k, dot(k, v) * (1 - c)));
}

/** Matrix turned by a yaw around its own up axis. */
export function spinMatrix([forward, left, up], deg) {
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  return [
    add(scale(forward, c), scale(left, s)),
    add(scale(left, c), scale(forward, -s)),
    [...up]
  ];
}

export function localToWorld(pos, matrix, local) {
  return [0, 1, 2].map(
    (i) => pos[i] + matrix[0][i] * local[0] + matrix[1][i] * local[1] + matrix[2][i] * local[2]
  );
}

export function worldToLocal(pos, matrix, world) {
  const rel = sub(world, pos);
  return matrix.map((axis) => dot(axis, rel));
}
