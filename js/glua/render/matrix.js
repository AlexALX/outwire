// js/glua/render/matrix.js
// Matrices of 4 x 4 as lists of 16 numbers, row after row like those of Lua. Columns are the axes and the place.

import { angleMatrix } from "../../libs/transform.js";

export const IDENTITY = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/** What `b` does and after it `a`. */
export function multiply(a, b) {
  const m = new Array(16);
  for (let row = 0; row < 16; row += 4) {
    for (let column = 0; column < 4; column += 1) {
      m[row + column] = a[row] * b[column] + a[row + 1] * b[column + 4] + a[row + 2] * b[column + 8] + a[row + 3] * b[column + 12];
    }
  }
  return m;
}

/** What is that deep or that near is not seen on a plane. Nobody draws so far away in a picture of some hundred pixels. */
const PLANE_DEPTH = 65536;

/** A plane with x to the right, y down and z away from the viewer, whose left top corner is `left`, `top`. */
export function createPlaneProjection(left, top, right, bottom, near = -PLANE_DEPTH, far = PLANE_DEPTH) {
  const width = right - left || 1, height = bottom - top || 1, depth = far - near || 1;
  return [
    2 / width, 0, 0, -(right + left) / width,
    0, 2 / height, 0, -(bottom + top) / height,
    0, 0, 2 / depth, -(far + near) / depth,
    0, 0, 0, 1
  ];
}

/**
 * What a camera sees after createView().
 * @param {number} fov from left to right in degrees @param {number} aspect width through height
 * @param {{ left: number, right: number, top: number, bottom: number }} [part] of the picture that is shown, from 0 to 1
 */
export function createCameraProjection(fov, aspect, near, far, part = null) {
  const width = Math.tan((Math.min(Math.max(fov, 1), 179) * Math.PI) / 360), height = width / (aspect || 1);
  const { left, right, top, bottom } = part ?? { left: 0, right: 1, top: 0, bottom: 1 };
  const [x1, x2, y1, y2] = [(left * 2 - 1) * width, (right * 2 - 1) * width, (top * 2 - 1) * height, (bottom * 2 - 1) * height];
  return [
    2 / (x2 - x1), 0, -(x2 + x1) / (x2 - x1), 0,
    0, 2 / (y2 - y1), -(y2 + y1) / (y2 - y1), 0,
    0, 0, (far + near) / (far - near), (-2 * far * near) / (far - near),
    0, 0, 1, 0
  ];
}

/** From the world to a camera: x to its right, y down, z where it looks. */
export function createView(origin, angles) {
  const [forward, left, up] = angleMatrix(angles);
  const rows = [left.map((part) => -part), up.map((part) => -part), forward];
  const move = (axis) => -(axis[0] * origin[0] + axis[1] * origin[1] + axis[2] * origin[2]);
  return [...rows.flatMap((axis) => [...axis, move(axis)]), 0, 0, 0, 1];
}
