// js/world/util_trace.js
// util.TraceLine() and util.TraceHull(): what a line or a box on its way hits. Our world has no map, no
// water and no sky, so only entities stop it. An entity without a shape of its own is the box that
// e:boxMin() and e:boxMax() give.

import { traceLine } from "../libs/trace.js";
import { add, angleMatrix, length, scale, sub } from "../libs/transform.js";

const EYE_TRACE_RANGE = 32768;

export const normalize = (v) => scale(v, 1 / (length(v) || 1));

/** A box of this size around the line. */
export const sizeToHull = (size) => ({ min: scale(size, -0.5), max: scale(size, 0.5) });

function getShape(ent) {
  if (ent.isWorld || ent.solid === 0) return null;
  return ent.collider ?? { type: "box", min: ent.boundsMin, max: ent.boundsMax };
}

/**
 * The TraceResult of the game, null if a place is not made of numbers.
 * @param {Iterable<import("./entities.js").Entity>} entities what it can hit
 * @param {number[]} start
 * @param {number[]} end
 * @param {object[]} filter entities that it goes through
 * @param {{ min: number[], max: number[] }|null} [hull] a box that moves along the line
 */
export function traceEntities(entities, start, end, filter, hull = null) {
  if (![...start, ...end, ...(hull ? [...hull.min, ...hull.max] : [])].every(Number.isFinite)) return null;
  const hit = traceLine(entities, start, end, filter, { getShape, hull });
  const startSolid = Boolean(hit.entity) && hit.fraction === 0;
  return {
    Hit: Boolean(hit.entity),
    HitNonWorld: Boolean(hit.entity),
    HitWorld: false,
    HitSky: false,
    HitNoDraw: false,
    Entity: hit.entity,
    StartPos: start,
    RealStartPos: start,
    HitPos: hit.pos,
    Normal: normalize(sub(end, start)),
    HitNormal: startSolid ? [0, 0, 0] : hit.normal,
    Fraction: hit.fraction,
    FractionLeftSolid: 0,
    StartSolid: startSolid,
    HitTexture: hit.entity ? "**studio**" : "**empty**",
    HitGroup: 0,
    HitBox: 0,
    MatType: 0,
    PhysicsBone: 0
  };
}

/** Player:GetEyeTrace() */
export function getEyeTrace(entityWorld, ply) {
  const end = add(ply.eyePos, scale(angleMatrix(ply.eyeAngles)[0], EYE_TRACE_RANGE));
  return traceEntities(entityWorld.getAll(), [...ply.eyePos], end, [ply]);
}
