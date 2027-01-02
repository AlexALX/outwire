// js/wire/gates/rangerdata.js
// Port of wire/gates/rangerdata.lua. "Hit World" is never true: our world has no map that a ranger could hit.
import { add, angleMatrix, length, scale, sub, toTriple } from "../../libs/transform.js";
import { entityToWorld, isValidEntity } from "../../world/entities.js";
import { toWorldAngles } from "../../world/entity_methods.js";
import { sizeToHull, traceEntities } from "../../world/util_trace.js";
import { makeVec } from "../../world/vector.js";

const DEFAULT_DISTANCE = 4096;

/** A trace of a box. It does not hit the parent and the entities of the filter. */
function traceHull(gate, start, end, size, filter, parent) {
  const ignored = [...filter.slice(1), parent].filter(isValidEntity);
  return traceEntities(gate.world.entities.getAll(), start, end, ignored, sizeToHull(toTriple(size)));
}

/** A gate that takes something of a ranger, without a ranger it has nothing. */
const makeFieldGate = (name, description, functionName, out, get, parts) => ({
  name,
  description,
  inputs: { A: "xrd" },
  out,
  timed: true,
  output: (_gate, ranger) => (ranger ? get(ranger) : null),
  label: (result, ranger) => `${functionName}(${ranger}) = ${result}`,
  ...parts
});

export const RANGER_GATES = {
  rd_trace: {
    name: "Trace",
    description: "Traces a line between two positions and outputs a ranger data.",
    inputs: { Startpos: "v", Endpos: "v" },
    out: "xrd",
    timed: true,
    output: (gate, start, end) =>
      traceEntities(gate.world.entities.getAll(), toTriple(start), toTriple(end), []),
    label: (_out, start, end) => `trace(${start} , ${end})`
  },
  rd_hitpos: makeFieldGate("Hit Position", "Outputs the hit position of the ranger.", "hitpos", "v",
    (r) => makeVec(...(r.StartSolid ? r.StartPos : r.HitPos))),
  rd_hitnorm: makeFieldGate("Hit Normal", "Outputs the direction of the hit surface.", "hitnormal", "v",
    (r) => makeVec(...r.HitNormal)),
  rd_entity: makeFieldGate("Entity", "Outputs the entity that the ranger hit, if it did.", "hitentity", "e",
    (r) => r.Entity),
  rd_hit: makeFieldGate("Hit", "Outputs 1 if the ranger hit anything.", "hit", "n",
    (r) => Number(r.Hit)),
  rd_hitworld: makeFieldGate("Hit World", "Outputs 1 if the ranger hit the world.", "hitworld", "n",
    (r) => Number(r.HitWorld), { limit: "Always 0 here: there is no map that a ranger could hit." }),
  rd_distance: makeFieldGate("Distance", "Outputs the distance of the ranger hit.", "distance", "n",
    (r) => length(sub(r.HitPos, r.StartPos))),
  rd_hull_pos: {
    name: "Hull Trace (By Position)",
    description: "Performs a box-shaped (hull) trace between two positions and outputs ranger data. "
      + "If Parent is provided, StartPos and EndPos are treated as local offsets relative to that entity.",
    inputs: { StartPos: "v", EndPos: "v", Size: "v", Filter: "r", Parent: "e" },
    out: "xrd",
    timed: true,
    output(gate, startPos, endPos, size, filter, parent) {
      let [start, end] = [toTriple(startPos), toTriple(endPos)];
      if (isValidEntity(parent)) [start, end] = [entityToWorld(parent, start), entityToWorld(parent, end)];
      return traceHull(gate, start, end, size, filter, parent);
    },
    label: (_out, start, end) => `hullTrace(${start} -> ${end})`
  },
  rd_hull_ang: {
    name: "Hull Trace (By Angle)",
    description: "Performs a box-shaped (hull) trace from a start position along an angle for a set distance, "
      + "and outputs ranger data. If Parent is provided, StartPos and Angle are treated as local offset and "
      + "local angle relative to that entity.",
    inputs: { StartPos: "v", Angle: "a", Distance: "n", Size: "v", Filter: "r", Parent: "e" },
    out: "xrd",
    timed: true,
    output(gate, startPos, angle, distance, size, filter, parent) {
      let [start, angles] = [toTriple(startPos), toTriple(angle)];
      if (isValidEntity(parent)) [start, angles] = [entityToWorld(parent, start), toWorldAngles(parent, angles)];
      const end = add(start, scale(angleMatrix(angles)[0], distance || DEFAULT_DISTANCE));
      return traceHull(gate, start, end, size, filter, parent);
    },
    label: (_out, start, angle, distance) => `hullTrace(${start}, ${angle}, dist=${distance})`
  }
};
