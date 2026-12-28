// js/wire/gates/entity.js
// Port of wire/gates/entity.lua. Left out is what our world does not have: speed, forces (but for those that turn
// something, as a CD Disk), children, attachments, water, fire, weapons, vehicles and creatures.
import { angleMatrix, length, scale, toTriple } from "../../libs/transform.js";
import { Angle } from "../../world/angle.js";
import { entityToLocal, entityToWorld, isValidEntity } from "../../world/entities.js";
import {
  applyAngForce,
  canChangeEntity,
  getAngleVelocity,
  getBoundingRadius,
  getCenter,
  getColor,
  getMatrix,
  getMoveType,
  getOwner,
  hasPhysics,
  isAlive,
  isOnGround,
  MOVETYPE,
  setAngleVelocity,
  setColor,
  setMass,
  toLocalAngles,
  toWorldAngles
} from "../../world/entity_methods.js";
import { isValidPlayer, TEAM_NAMES } from "../../world/players.js";
import { getEyeTrace } from "../../world/util_trace.js";
import { makeVec } from "../../world/vector.js";
import { eight, numbers } from "./gate_helpers.js";

const DEG = 180 / Math.PI;
const MOVETYPE_NAMES = new Map(Object.entries(MOVETYPE).map(([name, value]) => [value, name]));

const toVec = (triple) => makeVec(...triple);
const toAngle = (triple) => new Angle(triple);

/**
 * A gate that reads something of an entity. If there is no such entity it outputs nothing (0, "" and so on).
 * @param {string} name also what its label begins with
 * @param {string} out type of the output
 * @param {(ent: object, gate: object) => any} get
 * @param {object} [options] isFor: which entities have it, the rest: other parts of the gate
 */
const makeReadGate = (name, out, get, { isFor = isValidEntity, ...parts } = {}) => ({
  name,
  inputs: { Ent: "e" },
  out,
  timed: true,
  output: (gate, ent) => (isFor(ent) ? get(ent, gate) : null),
  label: (result) => `${name} = ${result}`,
  ...parts
});
const makePlayerGate = (name, out, get, parts) => makeReadGate(name, out, get, { isFor: isValidPlayer, ...parts });

/** A gate that takes something from the axes of an entity to those of the world, or the other way round. */
const makeAxisGate = (name, type, get, description) => ({
  name,
  description,
  inputs: { Ent: "e", [type === "v" ? "Vec" : "Ang"]: type },
  out: type,
  timed: true,
  output: (_gate, ent, value) => (isValidEntity(ent) ? get(ent, toTriple(value)) : null),
  label: (out) => `${name} = ${out}`
});

/** A gate that does something with an entity of its owner. */
const makeChangeGate = (name, functionName, inputs, action, parts) => ({
  name,
  inputs,
  output(gate, ent, value) {
    if (hasPhysics(ent) && canChangeEntity(gate.entity, ent)) action(ent, value);
    return 0;
  },
  label: (_out, ent, value) => `(${ent}):${functionName}(${value})`,
  ...parts
});

const getBearing = ([x, y]) => DEG * Math.atan2(y, x);
const getElevation = (local) => DEG * Math.asin(local[2] / length(local));

/** Gates with an entity and a position, seen from the entity. */
const makeDirectionGate = (name, description, get, parts) => ({
  name,
  description,
  inputs: { Entity: "e", Position: "v" },
  timed: true,
  output: (_gate, ent, position) => (isValidEntity(ent) ? get(entityToLocal(ent, toTriple(position))) : null),
  label: (out, ent, position) => `${ent}:${name}(${position}) = ${out}`,
  ...parts
});

const getAimDirection = (ply) => toVec(angleMatrix(ply.eyeAngles)[0]);

export const ENTITY_GATES = {
  entity_applyaf: makeChangeGate("Apply Angular Force", "applyAngForce", { Ent: "e", Ang: "a" }, applyAngForce, {
    description: "Turns an entity all the time. Here this only does something for a CD Disk and the parts of its drive.",
    timed: true
  }),
  entity_setanglevelocity: makeChangeGate(
    "Set Angle Velocity", "setAngleVelocity", { Ent: "e", Vec: "v" }, setAngleVelocity, {
      description: "How fast an entity turns: roll, pitch and yaw in degrees per second. "
        + "Here this only does something for a CD Disk and the parts of its drive.",
      timed: true
    }
  ),
  entity_class: makeReadGate("Class", "s", (ent) => ent.className, { timed: false }),
  entity_entid: makeReadGate("Entity ID", "n", (ent) => ent.entIndex, {
    inputs: { A: "e" },
    timed: false,
    label: (out, a) => `entID(${a}) = ${out}`
  }),
  entity_id2ent: {
    name: "ID to Entity",
    inputs: numbers("A"),
    out: "e",
    output(gate, id) {
      const ent = gate.world.entities.getById(Math.trunc(id));
      return isValidEntity(ent) ? ent : null;
    },
    label: (out, a) => `Entity(${a}) = ${out}`
  },
  entity_model: makeReadGate("Model", "s", (ent) => ent.model, { timed: false }),
  entity_steamid: makePlayerGate("SteamID", "s", (ply) => ply.steamId, { timed: false }),
  entity_pos: makeReadGate("Position", "v", (ent) => toVec(ent.pos)),
  entity_fruvecs: {
    name: "Direction - (forward, right, up)",
    inputs: { Ent: "e" },
    outputs: { Forward: "v", Right: "v", Up: "v" },
    timed: true,
    output(_gate, ent) {
      if (!isValidEntity(ent)) return null;
      const [forward, left, up] = getMatrix(ent);
      return [forward, scale(left, -1), up].map(toVec);
    },
    label: (out) => `Forward = ${out.Forward}\nRight = ${out.Right}\nUp = ${out.Up}`
  },
  entity_isvalid: makeReadGate("Is Valid", "n", () => 1, {
    inputs: { A: "e" },
    label: (out, a) => `isValid(${a}) = ${out}`
  }),
  entity_angvel: makeReadGate("Angular Velocity", "a", (ent) => toAngle(ent.angVel), { isFor: hasPhysics }),
  entity_angvelvec: makeReadGate("Angular Velocity (vector)", "v", (ent) => toVec(getAngleVelocity(ent)), {
    isFor: hasPhysics
  }),
  entity_loc2wor: makeAxisGate("Local To World (Vector)", "v", (ent, pos) => toVec(entityToWorld(ent, pos)),
    "Takes a position relative to the entity and outputs where it is in the world."),
  entity_wor2loc: makeAxisGate("World To Local (Vector)", "v", (ent, pos) => toVec(entityToLocal(ent, pos)),
    "Takes a position in the world and outputs where it is relative to the entity."),
  entity_loc2worang: makeAxisGate("Local To World (Angle)", "a", (ent, ang) => toAngle(toWorldAngles(ent, ang)),
    "Takes an angle relative to the entity and outputs the one in the world."),
  entity_wor2locang: makeAxisGate("World To Local (Angle)", "a", (ent, ang) => toAngle(toLocalAngles(ent, ang)),
    "Takes an angle in the world and outputs the one relative to the entity."),
  entity_health: makeReadGate("Health", "n", (ent) => ent.health),
  entity_isalive: makeReadGate("Is Alive", "n", (ent) => Number(isAlive(ent))),
  entity_radius: makeReadGate("Radius", "n", getBoundingRadius, {
    description: "Gets the widest radius of the entity's bounding box."
  }),
  entity_mass: makeReadGate("Mass", "n", (ent) => ent.mass, { isFor: hasPhysics }),
  entity_masscenter: makeReadGate("Mass Center", "v", (ent) => toVec(entityToWorld(ent, getCenter(ent))), {
    description: "Gets the entity's center of mass.",
    isFor: hasPhysics
  }),
  entity_masscenterlocal: makeReadGate("Mass Center (local)", "v", (ent) => toVec(getCenter(ent)), {
    description: "Gets the entity's center of mass relative to itself.",
    isFor: hasPhysics
  }),
  entity_isplayer: makeReadGate("Is Player", "n", (ent) => Number(Boolean(ent.isPlayer))),
  entity_isongrnd: makeReadGate("Is On Ground", "n", (ent) => Number(isOnGround(ent))),
  entity_angles: makeReadGate("Angles", "a", (ent) => toAngle(ent.angles)),
  entity_material: makeReadGate("Material", "s", (ent) => ent.material),
  entity_skin: makeReadGate("Skin", "n", (ent) => ent.skin),
  entity_owner: {
    name: "Owner",
    description: "Outputs the player that the entity belongs to, and without an entity the owner of the gate.",
    inputs: { Ent: "e" },
    out: "e",
    timed: true,
    output: ({ entity, world }, ent) => (isValidEntity(ent) ? getOwner(world, ent) : null) ?? getOwner(world, entity),
    label: (out, ent) => `owner(${ent}) = ${out}`
  },
  entity_iscrouching: makePlayerGate("Is Crouching", "n", (ply) => Number(ply.crouching)),
  player_armor: makePlayerGate("Armor", "n", (ply) => ply.armor),
  player_kd: {
    name: "Kills/Deaths",
    inputs: { Ent: "e" },
    outputs: numbers("Kills", "Deaths"),
    timed: true,
    output: (_gate, ply) => (isValidPlayer(ply) ? [ply.frags, ply.deaths] : null),
    label: (out) => `Kills: ${out.Kills}  Deaths: ${out.Deaths}`
  },
  player_team: {
    name: "Team",
    inputs: { Ent: "e" },
    outputs: { Team: "n", TeamName: "s" },
    timed: true,
    output: (_gate, ply) => (isValidPlayer(ply) ? [ply.team, TEAM_NAMES.get(ply.team)] : [-1, "(none)"]),
    label: (out) => `Team: ${out.TeamName} (${out.Team})`
  },
  player_connected: makePlayerGate("Time Connected", "n", (ply, { world }) => world.players.getTimeConnected(ply), {
    description: "Outputs the duration the player has been in the server in seconds."
  }),
  entity_aimentity: makePlayerGate("AimEntity", "e", (ply, { world }) => getEyeTrace(world.entities, ply)?.Entity, {
    description: "Gets the entity that the player is looking at."
  }),
  entity_aimenormal: makeReadGate("AimNormal", "v",
    (ent) => (ent.isPlayer ? getAimDirection(ent) : toVec(getMatrix(ent)[0])),
    { description: "Gets the aim direction of an entity." }),
  entity_aimedirection: makePlayerGate("AimDirection", "v", getAimDirection, {
    description: "Gets the aim direction of a player."
  }),
  entity_aimpos: makePlayerGate("AimPosition", "v", (ply, { world }) => toVec(getEyeTrace(world.entities, ply).HitPos), {
    description: "Gets the position that the player is looking at."
  }),
  entity_eyepos: makePlayerGate("Eye Position", "v", (ply) => toVec(ply.eyePos), {
    description: "Returns the position of the player's eyes."
  }),
  entity_name: makePlayerGate("Name", "s", (ply) => ply.name, { description: "Gets the name of a player." }),
  entity_setmass: makeChangeGate("Set Mass", "setMass", { Ent: "e", Val: "n" }, setMass),
  entity_setcol: makeChangeGate("Set Color", "setColor", { Ent: "e", Col: "v" }, (ent, { x, y, z }) =>
    setColor(ent, x, y, z, 255)),
  entity_clr: makeReadGate("Color", "v", (ent) => {
    const { r, g, b } = getColor(ent);
    return makeVec(r, g, b);
  }),
  entity_equal: {
    name: "Equal",
    inputs: { A: "e", B: "e" },
    output: (_gate, a, b) => Number(a === b),
    label: (out, a, b) => `(${a} == ${b}) = ${out}`
  },
  entity_inequal: {
    name: "Inequal",
    inputs: { A: "e", B: "e" },
    output: (_gate, a, b) => Number(a !== b),
    label: (out, a, b) => `(${a} != ${b}) = ${out}`
  },
  entity_select: {
    name: "Select",
    description: "Outputs the input with the number Choice, 1 is A.",
    inputs: { Choice: "n", ...eight("e") },
    out: "e",
    output: (_gate, choice, ...entities) => entities[choice - 1],
    label: (out, choice) => `select(${choice}) = ${out}`
  },
  entity_bearing: makeDirectionGate("Bearing", "Gets the angle along the X, Y plane from the entity to the position.",
    getBearing),
  entity_elevation: makeDirectionGate("Elevation", "Gets the difference in elevation from the entity to the position.",
    getElevation),
  entity_heading: makeDirectionGate("Heading", "Gets the elevation and bearing from the entity to the position.",
    (local) => {
      const [bearing, elevation] = [getBearing(local), getElevation(local)];
      return [bearing, elevation, new Angle(bearing, elevation, 0)];
    }, {
      outputs: { Bearing: "n", Elevation: "n", Heading: "a" },
      label: (out, ent, position) => `${ent}:Heading(${position}) = ${out.Heading}`
    }),
  entity_isfrozen: makeReadGate("Is Frozen", "n", (ent) => Number(ent.frozen), { isFor: hasPhysics }),
  entity_getmovetype: {
    name: "Move Type",
    description: "Returns the move type of an entity.",
    inputs: { Ent: "e" },
    out: "s",
    timed: true,
    output: (_gate, ent) => (isValidEntity(ent) ? MOVETYPE_NAMES.get(getMoveType(ent)) : "NONE"),
    label: (out, ent) => `getMoveType(${ent}) = ${out}`
  }
};
