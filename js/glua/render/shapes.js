// js/glua/render/shapes.js
// Shapes of the library render as vertices for Renderer.draw(): x, y, z, u, v, red, green, blue, alpha.

import { add, angleMatrix, cross, length, matrixAngles, scale, sub } from "../../libs/transform.js";

export const SHAPES = Object.freeze({ LINES: 1, TRIANGLES: 2, QUADS: 7 });

const unit = (v) => scale(v, 1 / (length(v) || 1));
const vertex = (pos, u, v, color) => [...pos, u, v, ...color];
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** render.DrawQuad() */
export const createQuad = (corners, color) => corners.flatMap((corner, i) => vertex(corner, ...CORNERS[i], color));

/** render.DrawQuadEasy(): seen from where the normal looks to. */
export function createFacingQuad(pos, normal, width, height, color, degrees) {
  const [, left, up] = angleMatrix(matrixAngles([normal, [0, 0, 0], [0, 0, 0]]).map((angle, i) => (i < 2 ? angle : 0)));
  const angle = (degrees * Math.PI) / 180, [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [side, down] = [left, scale(up, -1)];
  const along = add(scale(side, cos), scale(down, sin)), across = sub(scale(down, cos), scale(side, sin));
  const corners = CORNERS.map(([u, v]) => add(pos, add(scale(along, (u - 0.5) * width), scale(across, (v - 0.5) * height))));
  return createQuad(corners, color);
}

/** The eight corners of a box that is turned, each side of it as four of them from the outside. */
const SIDES = [[1, 3, 7, 5], [2, 0, 4, 6], [3, 2, 6, 7], [0, 1, 5, 4], [6, 4, 5, 7], [0, 2, 3, 1]];
const EDGES = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

function getCorners(origin, angles, mins, maxs) {
  const axes = angleMatrix(angles);
  return Array.from({ length: 8 }, (_, i) =>
    [0, 1, 2].reduce((pos, axis) => add(pos, scale(axes[axis], i & (1 << axis) ? maxs[axis] : mins[axis])), origin));
}

/** render.DrawBox(), quads */
export function createBox(origin, angles, mins, maxs, color) {
  const corners = getCorners(origin, angles, mins, maxs);
  return SIDES.flatMap((side) => createQuad([side[3], side[2], side[1], side[0]].map((i) => corners[i]), color));
}

/** render.DrawWireframeBox(), lines */
export function createBoxLines(origin, angles, mins, maxs, color) {
  const corners = getCorners(origin, angles, mins, maxs);
  return EDGES.flat().flatMap((i) => vertex(corners[i], 0, 0, color));
}

/** render.DrawSphere(), quads, and the lines of render.DrawWireframeSphere() */
export function createSphere(center, radius, longitudes, latitudes, color, isWireframe = false) {
  const at = (i, j) => {
    const [turn, height] = [(i / longitudes) * Math.PI * 2, (j / latitudes) * Math.PI];
    const way = [Math.sin(height) * Math.cos(turn), Math.sin(height) * Math.sin(turn), Math.cos(height)];
    return vertex(add(center, scale(way, radius)), i / longitudes, j / latitudes, color);
  };
  const data = [];
  for (let i = 0; i < longitudes; i += 1) {
    for (let j = 0; j < latitudes; j += 1) {
      const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
      data.push(...(isWireframe ? [...a, ...b, ...a, ...d] : [...d, ...c, ...b, ...a]));
    }
  }
  return data;
}

/**
 * A band between places that looks to the eyes: render.DrawBeam() and render.StartBeam().
 * @param {{ pos: number[], width: number, u: number, color: number[] }[]} points @param {number[]|null} eye null: of a plane
 */
export function createBeam(points, eye) {
  const data = [];
  const getSide = (i) => {
    const way = sub(points[Math.min(i + 1, points.length - 1)].pos, points[Math.max(i - 1, 0)].pos);
    return scale(unit(cross(way, eye ? sub(eye, points[i].pos) : [0, 0, -1])), points[i].width / 2);
  };
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [from, to] = [points[i], points[i + 1]], [sideFrom, sideTo] = [getSide(i), getSide(i + 1)];
    data.push(...vertex(sub(from.pos, sideFrom), 0, from.u, from.color), ...vertex(add(from.pos, sideFrom), 1, from.u, from.color),
      ...vertex(add(to.pos, sideTo), 1, to.u, to.color), ...vertex(sub(to.pos, sideTo), 0, to.u, to.color));
  }
  return data;
}

/** render.DrawSprite(): it always looks to the eyes. @param {{ angles: number[] }|null} camera null: a plane */
export function createSprite(pos, width, height, color, camera) {
  const [, left, up] = camera ? angleMatrix(camera.angles) : [null, [-1, 0, 0], [0, -1, 0]];
  return createQuad(CORNERS.map(([u, v]) => add(pos, add(scale(left, (0.5 - u) * width), scale(up, (0.5 - v) * height)))), color);
}
