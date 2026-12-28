// js/libs/trace.js
// util.TraceLine for entities that have a solid shape. A shape is stored in
// ent.collider in the local axes of the entity:
//   { type: "box", min: [x, y, z], max: [x, y, z] }
//   { type: "ring", radius, hole, z0, z1 }  a cylinder around the Z axis
// Entities without a collider do not stop a trace.

import { add, angleMatrix, localToWorld, scale, sub, worldToLocal } from "./transform.js";

const EPS = 1e-9;

function traceBox({ min, max }, start, delta) {
  let enter = 0;
  let exit = 1;
  for (let i = 0; i < 3; i += 1) {
    if (Math.abs(delta[i]) < EPS) {
      if (start[i] <= min[i] || start[i] >= max[i]) return null;
      continue;
    }
    const a = (min[i] - start[i]) / delta[i];
    const b = (max[i] - start[i]) / delta[i];
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
  }
  return enter < exit ? enter : null;
}

/** Fractions at which the line crosses an endless cylinder of radius r. */
function crossCylinder(r, start, delta) {
  const a = delta[0] ** 2 + delta[1] ** 2;
  if (a < EPS) return [];
  const b = start[0] * delta[0] + start[1] * delta[1];
  const d = b * b - a * (start[0] ** 2 + start[1] ** 2 - r * r);
  if (d < 0) return [];
  const root = Math.sqrt(d);
  return [(-b - root) / a, (-b + root) / a];
}

function traceRing({ radius, hole = 0, z0, z1 }, start, delta) {
  const at = (t) => start.map((v, i) => v + delta[i] * t);
  const inside = ([x, y, z]) => {
    const r = Math.hypot(x, y);
    return z > z0 && z < z1 && r < radius && r >= hole;
  };
  if (inside(start)) return 0;

  const crossings = [...crossCylinder(radius, start, delta), ...crossCylinder(hole, start, delta)];
  if (Math.abs(delta[2]) > EPS) {
    crossings.push((z0 - start[2]) / delta[2], (z1 - start[2]) / delta[2]);
  }
  crossings.sort((a, b) => a - b);
  // The line is inside the solid between two crossings or it is not
  for (let i = 0; i < crossings.length - 1; i += 1) {
    if (crossings[i] < 0 || crossings[i] > 1) continue;
    if (inside(at((crossings[i] + crossings[i + 1]) / 2))) return crossings[i];
  }
  return null;
}

/** Direction out of the shape at a point of its surface. */
export function shapeNormal(shape, point) {
  // [distance to a side, direction out of it]
  const sides = [];
  if (shape.type === "box") {
    for (let i = 0; i < 3; i += 1) {
      const axis = [0, 1, 2].map((n) => (n === i ? 1 : 0));
      sides.push([Math.abs(point[i] - shape.max[i]), axis]);
      sides.push([Math.abs(point[i] - shape.min[i]), scale(axis, -1)]);
    }
  } else {
    const r = Math.hypot(point[0], point[1]);
    const out = r > 0 ? [point[0] / r, point[1] / r, 0] : [1, 0, 0];
    sides.push([Math.abs(r - shape.radius), out]);
    if (shape.hole) sides.push([Math.abs(r - shape.hole), scale(out, -1)]);
    sides.push([Math.abs(point[2] - shape.z1), [0, 0, 1]], [Math.abs(point[2] - shape.z0), [0, 0, -1]]);
  }
  return sides.reduce((best, side) => (side[0] < best[0] ? side : best))[1].map((v) => v + 0);
}

/**
 * Shape that a point hits where a box with the corners `min` and `max`, which is not turned, would
 * hit `shape` of an entity with this matrix. Turned entities are a bit too big at their edges,
 * and a ring counts as a box.
 */
function growShape(shape, matrix, { min, max }) {
  const box = shape.type === "box"
    ? shape
    : { min: [-shape.radius, -shape.radius, shape.z0], max: [shape.radius, shape.radius, shape.z1] };
  const reach = (axis, side) =>
    axis.reduce((sum, v, i) => sum + side(v * min[i], v * max[i]), 0);
  return {
    type: "box",
    min: box.min.map((v, i) => v - reach(matrix[i], Math.max)),
    max: box.max.map((v, i) => v - reach(matrix[i], Math.min))
  };
}

/** Fraction of the line where it enters the shape, 0 if it starts inside, or null. */
export function traceShape(shape, start, delta) {
  if (shape?.type === "box") return traceBox(shape, start, delta);
  if (shape?.type === "ring") return traceRing(shape, start, delta);
  return null;
}

/**
 * The first entity on the way from `start` to `end`.
 * @param {Iterable<object>} entities entities of the entity world
 * @param {object[]} [filter] entities to skip
 * @param {object} [options]
 * @param {(ent: object) => object|null} [options.getShape] shape of an entity, its collider by default
 * @param {{ min: number[], max: number[] }} [options.hull] box that moves along the line, like in
 *   util.TraceHull
 */
export function traceLine(entities, start, end, filter = [], { getShape = (ent) => ent.collider, hull = null } = {}) {
  const result = { entity: null, fraction: 1, pos: [...end], normal: [0, 0, 0] };
  for (const ent of entities) {
    if (!ent?.valid || filter.includes(ent)) continue;
    let shape = getShape(ent);
    if (!shape) continue;
    const m = angleMatrix(ent.angles);
    if (hull) shape = growShape(shape, m, hull);
    const a = worldToLocal(ent.pos, m, start);
    const b = worldToLocal(ent.pos, m, end);
    const delta = sub(b, a);
    const fraction = traceShape(shape, a, delta);
    if (fraction === null || (result.entity && fraction >= result.fraction)) continue;
    result.entity = ent;
    result.fraction = fraction;
    const normal = shapeNormal(shape, add(a, scale(delta, fraction)));
    result.normal = localToWorld([0, 0, 0], m, normal);
  }
  if (result.entity) {
    result.pos = start.map((v, i) => v + (end[i] - v) * result.fraction);
  }
  return result;
}
