// js/expression2/core/ranger.js
// Rangers, a port of lua/entities/gmod_wire_expression2/core/ranger.lua. In our world only entities stop
// them, see util_trace.js.

import { isValidEntity } from "../../world/entities.js";
import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { createE2Table } from "../../wire/types.js";
import { makeVec } from "../../world/vector.js";
import { getEyeTrace, normalize, sizeToHull, traceEntities } from "../../world/util_trace.js";
import {
  add,
  angleMatrix,
  length,
  localToWorld,
  scale,
  sub
} from "../../libs/transform.js";

const RAD = Math.PI / 180;

const FLAGS = Object.freeze({
  i: "rangerignoreworld",
  w: "rangerwater",
  e: "rangerentities",
  z: "rangerdefaultzero",
  v: "rangerwhitelistmode"
});

export function isRanger(v) {
  return Boolean(v && typeof v === "object" && v.HitPos);
}

function resetRanger(data) {
  data.rangerdefaultzero = false;
  data.rangerignoreworld = false;
  data.rangerwater = false;
  data.rangerentities = true;
  data.rangerwhitelistmode = false;
  data.rangerfilter = new Set();
}

function getData(state) {
  if (!state.data.rangerfilter) resetRanger(state.data);
  return state.data;
}

/** Keeps values that are not a number: such a place gives no ranger at all. */
const toPoint = (v) => (Array.isArray(v) ? v.slice(0, 3) : [v.x, v.y, v.z]);

/** A chip that runs without an entity stands in the middle of the world. */
const getPlace = (ent) => ({ pos: ent?.pos ?? [0, 0, 0], matrix: angleMatrix(ent?.angles ?? [0, 0, 0]) });

/** The corners may come in any order, like after OrderVectors(). */
const cornersToHull = (a, b) => ({
  min: a.map((v, i) => Math.min(v, b[i])),
  max: a.map((v, i) => Math.max(v, b[i]))
});

export function registerRangerLib(registry) {
  const e2 = registry.__e2;
  e2.registerType("ranger", "xrd", null, (v) => !isRanger(v));
  registerOperator(registry, "is", "xrd", "n", (_state, r) => (r ? 1 : 0), 1);

  e2.registerCallback("construct", (state) => {
    state.data.rangerpersist = false;
  });
  e2.registerCallback("preexecute", (state) => {
    if (!state.data.rangerpersist) resetRanger(state.data);
  });

  registerSettings(registry);
  registerTraces(registry, registry.world.entities);
  registerResults(registry);
}

function registerSettings(registry) {
  const flag = (name, key) =>
    registerFunction(registry, `${name}(n)`, (state, [on]) => {
      getData(state)[key] = Number(on) !== 0;
    }, 1);
  flag("rangerPersist", "rangerpersist");
  flag("rangerHitWater", "rangerwater");
  flag("rangerHitEntities", "rangerentities");
  flag("rangerIgnoreWorld", "rangerignoreworld");
  flag("rangerDefaultZero", "rangerdefaultzero");
  flag("rangerWhitelist", "rangerwhitelistmode");

  registerFunction(registry, "rangerReset()", (state) => resetRanger(state.data), 1);
  registerFunction(registry, "rangerFlags()", (state) => {
    const data = getData(state);
    return Object.keys(FLAGS).filter((char) => data[FLAGS[char]]).join("");
  }, 1, "s");
  registerFunction(registry, "rangerFlags(s)", (state, [flags]) => {
    const data = getData(state);
    for (const [char, key] of Object.entries(FLAGS)) data[key] = String(flags).toLowerCase().includes(char);
  }, 1);

  registerFunction(registry, "rangerFilter(e)", (state, [ent]) => {
    if (isValidEntity(ent)) getData(state).rangerfilter.add(ent);
  }, 10);
  registerFunction(registry, "rangerFilter(r)", (state, [list]) => {
    const entities = list.slice(1);
    for (const ent of entities) if (isValidEntity(ent)) getData(state).rangerfilter.add(ent);
    state.spendPrf?.(entities.length * 10);
  }, 1);
}

function registerTraces(registry, entityWorld) {
  /**
   * Traces with the settings of the chip, which are used up by it.
   * @param {(place: { pos: number[], matrix: number[][] }) => [number[], number[]]} getLine start and end
   *   for the place of the chip
   * @param {object} [options]
   * @param {object} [options.hull] box that moves along the line
   * @param {object} [options.self] entity that the ranger does not hit unless there is a filter
   */
  const range = (state, getLine, { hull = null, self = state.entity } = {}) => {
    const data = getData(state);
    const { rangerfilter: filter, rangerwhitelistmode: whitelist, rangerentities, rangerdefaultzero } = data;
    if (filter.size === 0 && !whitelist && self) filter.add(self);
    if (!data.rangerpersist) resetRanger(data);

    let entities = [];
    if (rangerentities) entities = whitelist ? filter : entityWorld.getAll();
    const [start, end] = getLine(getPlace(state.entity));
    const result = traceEntities(entities, start, end, whitelist ? [] : [...filter], hull);
    if (result && !result.Hit && rangerdefaultzero) {
      result.Fraction = 0;
      result.HitPos = start;
    }
    return result;
  };

  const forward = (distance) => ({ pos, matrix }) => [pos, add(pos, scale(matrix[2], distance))];
  const skewed = (distance, x, y) => (place) => {
    if (x === 0 && y === 0) return forward(distance)(place);
    return [place.pos, localToWorld(place.pos, place.matrix, scale(normalize([y, -x, 1]), distance))];
  };
  const angled = (distance, x, y) => (place) => {
    if (x === 0 && y === 0) return forward(distance)(place);
    const depth = -Math.cos(x * RAD) * distance;
    const yaw = (y + 270) * RAD;
    const local = [Math.cos(yaw) * depth, Math.sin(x * RAD) * distance, Math.sin(yaw) * depth];
    return [place.pos, localToWorld(place.pos, place.matrix, local)];
  };
  const between = (from, to) => () => [toPoint(from), toPoint(to)];
  const towards = (distance, from, direction) => () => {
    const start = toPoint(from);
    return [start, add(start, scale(normalize(toPoint(direction)), distance))];
  };

  const fn = (sig, action) => registerFunction(registry, sig, action, 20, "xrd");
  registerFunction(registry, "noranger()", () => null, 1, "xrd");
  fn("ranger(n)", (state, [distance]) => range(state, forward(distance)));
  fn("ranger(n,n,n)", (state, args) => range(state, skewed(...args)));
  fn("ranger(e,n)", (state, [ent, distance]) => {
    if (!isValidEntity(ent)) return null;
    const { pos, matrix } = getPlace(ent);
    return range(state, towards(distance, pos, matrix[2]), { self: ent });
  });
  fn("rangerAngle(n,n,n)", (state, args) => range(state, angled(...args)));
  fn("rangerOffset(v,v)", (state, args) => range(state, between(...args)));
  fn("rangerOffset(n,v,v)", (state, args) => range(state, towards(...args)));

  /** Boxes that do not look for entities cost more, the larger the box the more. */
  const rangeBox = (state, getLine, hull) => {
    if (!getData(state).rangerentities) state.spendPrf(length(sub(hull.max, hull.min)) / 2);
    return range(state, getLine, { hull });
  };
  // The same with a box: its size or two of its corners are the last arguments
  const hulls = (name, params, getLine) => {
    const count = params.split(",").length;
    fn(`${name}(${params},v)`, (state, args) =>
      rangeBox(state, getLine(...args.slice(0, count)), sizeToHull(toPoint(args[count]))));
    fn(`${name}(${params},v,v)`, (state, args) =>
      rangeBox(
        state,
        getLine(...args.slice(0, count)),
        cornersToHull(toPoint(args[count]), toPoint(args[count + 1]))
      ));
  };
  hulls("rangerHull", "n", forward);
  hulls("rangerHull", "n,n,n", skewed);
  hulls("rangerAngleHull", "n,n,n", angled);
  hulls("rangerOffsetHull", "v,v", between);
  hulls("rangerOffsetHull", "n,v,v", towards);
  // util.TraceEntity: the box of the entity as if it was not turned
  fn("rangerOffsetHull(e,v,v)", (state, [ent, from, to]) => {
    if (!isValidEntity(ent)) return state.throw("Invalid entity!", null);
    return range(state, between(from, to), { hull: { min: ent.boundsMin, max: ent.boundsMax }, self: ent });
  });

  const eyeTrace = (_state, [ply]) => (isValidEntity(ply) && ply.isPlayer ? getEyeTrace(entityWorld, ply) : null);
  // There is no cursor in our world that could look somewhere else than the player
  for (const name of ["eyeTrace()", "eyeTraceCursor()"]) {
    registerMethod(registry, "entity", name, eyeTrace, 20, "xrd");
  }
}

// Types of the fields that R:toTable() gives
const TABLE_FIELDS = Object.freeze({
  FractionLeftSolid: "n",
  HitNonWorld: "n",
  Fraction: "n",
  Entity: "e",
  HitNoDraw: "n",
  HitSky: "n",
  HitPos: "v",
  StartSolid: "n",
  HitWorld: "n",
  HitGroup: "n",
  HitNormal: "v",
  HitBox: "n",
  Normal: "v",
  Hit: "n",
  MatType: "n",
  StartPos: "v",
  PhysicsBone: "n",
  RealStartPos: "v",
  HitTexture: "s"
});

function toTable(ranger) {
  const table = createE2Table();
  for (const [name, type] of Object.entries(ranger ? TABLE_FIELDS : {})) {
    const value = ranger[name];
    table.s[name] = type === "v" ? makeVec(...value) : type === "n" ? Number(value) : value;
    table.stypes[name] = type;
    table.size += 1;
  }
  return table;
}

function registerResults(registry) {
  const method = (name, ret, getFallback, action, cost = 2) =>
    registerMethod(registry, "ranger", `${name}()`, (state, [ranger]) =>
      ranger ? action(ranger) : state.throw("Invalid ranger!", getFallback()), cost, ret);
  const number = (name, action) => method(name, "n", () => 0, (r) => Number(action(r)));
  const vector = (name, action) => method(name, "v", () => [0, 0, 0], (r) => [...action(r)]);
  const string = (name, action) => method(name, "s", () => "", action);
  const distance = (a, b) => length(sub(a, b));

  number("distance", (r) => distance(r.StartSolid ? r.RealStartPos : r.StartPos, r.HitPos));
  number("distanceLeftSolid", (r) => distance(r.RealStartPos, r.StartPos));
  number("fraction", (r) => r.Fraction);
  number("fractionLeftSolid", (r) => r.FractionLeftSolid);
  number("hit", (r) => r.Hit);
  number("hitWorld", (r) => r.HitWorld);
  number("hitSky", (r) => r.HitSky);
  number("startSolid", (r) => r.StartSolid);
  vector("position", (r) => (r.StartSolid ? r.StartPos : r.HitPos));
  vector("pos", (r) => r.HitPos);
  vector("positionLeftSolid", (r) => r.StartPos);
  vector("hitNormal", (r) => r.HitNormal);
  method("entity", "e", () => null, (r) => r.Entity);
  string("matType", () => ""); // our entities have no material of their surface
  string("hitGroup", () => "generic");
  string("hitTexture", (r) => r.HitTexture);
  method("toTable", "t", () => toTable(null), toTable);
}
