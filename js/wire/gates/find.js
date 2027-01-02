// js/wire/gates/find.js
// Port of wire/gates/find.lua.
import { luaPatternToRegExp } from "../../libs/lua/string.js";
import { dot, sub, toTriple } from "../../libs/transform.js";
import { findInBox, findInSphere } from "../../world/find_entities.js";
import { normalize } from "../../world/util_trace.js";
import { toE2Array } from "../wirelib.js";
import { curTime } from "./gate_helpers.js";

const FIND_RATE = 1; // seconds between two searches
const RAD = Math.PI / 180;

/** Has the name of the class this Lua pattern in it? */
function matchesClass(ent, filter) {
  if (!filter) return true;
  try {
    return luaPatternToRegExp(filter.toLowerCase()).test(ent.className.toLowerCase());
  } catch {
    return false; // not a pattern
  }
}

/** Searches while Clk is on, but not more often than once per second. In between it outputs what it has found last. */
function find(gate, clk, filter, ignore, search) {
  if (clk !== 0 && curTime(gate) >= (gate.nextSearch ?? 0)) {
    gate.nextSearch = curTime(gate) + FIND_RATE;
    const found = search().filter((ent) => !ignore.includes(ent) && matchesClass(ent, filter));
    gate.found = { entities: toE2Array(found), count: found.length };
  }
  const { entities, count } = gate.found ?? { entities: [], count: 0 };
  return [entities, count];
}

export const FIND_GATES = {
  find_incone: {
    name: "Find In Cone",
    description: "Finds all entities within a spherical cone. Returns an array of entities. Filter accepts a Lua "
      + "pattern for class name. Ignore is an array of entities to exclude. Updates at most once per second.",
    inputs: { Clk: "n", Position: "v", Direction: "v", Length: "n", Degrees: "n", Filter: "s", Ignore: "r" },
    outputs: { Entities: "r", Count: "n" },
    timed: true,
    output(gate, clk, position, direction, maxDistance, degrees, filter, ignore) {
      const center = toTriple(position);
      const axis = normalize(toTriple(direction));
      const radius = maxDistance > 0 ? maxDistance : 1024;
      const minCos = Math.cos((degrees > 0 ? degrees : 45) * RAD);
      return find(gate, clk, filter, ignore, () =>
        findInSphere(gate.world, center, radius).filter((ent) => dot(axis, normalize(sub(ent.pos, center))) > minCos));
    },
    label: (out, _clk, position, _direction, maxDistance, degrees, filter) =>
      `findInCone(${position}, len=${maxDistance}, deg=${degrees}, filter=${filter}) = ${out.Count}`
  },
  find_inbox: {
    name: "Find In Box",
    description: "Finds all entities within an axis-aligned box. Returns an array of entities. Filter accepts a Lua "
      + "pattern for class name. Ignore is an array of entities to exclude. Updates at most once per second.",
    inputs: { Clk: "n", Min: "v", Max: "v", Filter: "s", Ignore: "r" },
    outputs: { Entities: "r", Count: "n" },
    timed: true,
    output: (gate, clk, corner1, corner2, filter, ignore) =>
      find(gate, clk, filter, ignore, () => findInBox(gate.world, toTriple(corner1), toTriple(corner2))),
    label: (out, _clk, min, max, filter) => `findInBox(${min} -> ${max}, filter=${filter}) = ${out.Count}`
  }
};
