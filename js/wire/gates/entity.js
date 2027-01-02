// js/wire/gates/entity.js
// Port of wire/gates/entity.lua. There is no physics: a force changes the speed of an entity, but only CD Disks and the parts of their drives
// turn. Nothing here has attachments, and there is no water, and no weapons and creatures: gates for them output what the game says then.
import { angleMatrix, length, scale, toTriple } from "../../libs/transform.js";
import { Angle } from "../../world/angle.js";
import { entityToLocal, entityToWorld, isValidEntity } from "../../world/entities.js";
import {
  applyAngForce,
  applyForce,
  applyForceOffset,
  applyTorque,
  canChangeEntity,
  getAngleVelocity,
  getBoundingRadius,
  getCenter,
  getColor,
  getInertia,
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
  setVelocity,
  toLocalAngles,
  toLocalAxis,
  toWorldAngles
} from "../../world/entity_methods.js";
import { isValidPlayer, TEAM_NAMES } from "../../world/players.js";
import { getEyeTrace } from "../../world/util_trace.js";
import { makeVec } from "../../world/vector.js";
import { toE2Array } from "../wirelib.js";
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
  output(gate, ent, ...values) {
    if (hasPhysics(ent) && canChangeEntity(gate.entity, ent)) action(ent, ...values);
    return 0;
  },
  label: (_out, ent, ...values) => `(${ent}):${functionName}(${values})`,
  ...parts
});

/** One that asks for something that nobody has here. */
const makeNeverGate = (name, limit, parts) => makeReadGate(name, "n", () => 0, { limit, ...parts });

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

const PUSH_LIMIT = "Nothing moves from it: there is no physics here. It only changes the speed that chips and gates read.";
const TURN_LIMIT = "Only a CD Disk and the parts of its drive turn here. For everything else it only changes the speed that chips and gates read.";
const NO_ATTACHMENTS = "Does nothing here: models have no attachments.";
const NO_WEAPONS = "Does nothing here: nobody has weapons.";

export const ENTITY_GATES = {
  entity_applyf: makeChangeGate("Apply Force", "applyForce", { Ent: "e", Vec: "v" }, applyForce, { limit: PUSH_LIMIT, timed: true }),
  entity_applyof: makeChangeGate("Apply Offset Force", "applyForceOffset", { Ent: "e", Vec: "v", Offset: "v" }, applyForceOffset, {
    limit: PUSH_LIMIT,
    timed: true
  }),
  entity_applytorq: makeChangeGate("Apply Torque", "applyTorque", { Ent: "e", Vec: "v" }, applyTorque, { limit: PUSH_LIMIT, timed: true }),
  entity_setvelocity: makeChangeGate("Set Velocity", "setVelocity", { Ent: "e", Vec: "v" }, setVelocity, { limit: PUSH_LIMIT, timed: true }),
  entity_applyaf: makeChangeGate("Apply Angular Force", "applyAngForce", { Ent: "e", Ang: "a" }, applyAngForce, {
    description: "Turns an entity all the time.",
    limit: TURN_LIMIT,
    timed: true
  }),
  entity_setanglevelocity: makeChangeGate(
    "Set Angle Velocity", "setAngleVelocity", { Ent: "e", Vec: "v" }, setAngleVelocity, {
      description: "How fast an entity turns: roll, pitch and yaw in degrees per second.",
      limit: TURN_LIMIT,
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
  entity_vell: makeReadGate("Velocity (local)", "v", (ent) => toVec(toLocalAxis(ent, ent.vel))),
  entity_vel: makeReadGate("Velocity", "v", (ent) => toVec(ent.vel)),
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
  entity_isnpc: makeNeverGate("Is NPC", "Always 0 here: there are no NPCs."),
  entity_isvehicle: makeReadGate("Is Vehicle", "n", (ent) => Number(Boolean(ent.isVehicle))),
  entity_isworld: makeNeverGate("Is World", "Always 0, in the game too: the world is not a valid entity."),
  entity_isunderwater: makeNeverGate("Is Under Water", "Always 0 here: there is no water."),
  entity_isheld: makeNeverGate("Is Player Holding", "Always 0 here: nobody can hold something.", {
    description: "Outputs 1 if a player is holding the object with the physgun, gravgun, or use key."
  }),
  entity_isonfire: makeReadGate("Is On Fire", "n", (ent) => Number(ent.onFire), {
    limit: "Nearly always 0 here: only Lua can set something on fire."
  }),
  entity_isweapon: makeNeverGate("Is Weapon", "Always 0 here: there are no weapons."),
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
  player_invehicle: makeReadGate("Is In Vehicle", "n", (ent) => Number(Boolean(ent.isPlayer && ent.vehicle))),
  entity_inertia: makeReadGate("Inertia", "v", (ent) => toVec(getInertia(ent)), { isFor: hasPhysics }),
  entity_driver: makeReadGate("Driver", "e", (ent, { world }) => (ent.isVehicle ? world.players.getDriver(ent) : null), {
    label: (out) => `Driver: ${out}`
  }),
  entity_vehicle: makePlayerGate("Vehicle", "e", (ply) => ply.vehicle, {
    description: "Outputs the vehicle that the player is sitting in, and no entity if there is none."
  }),
  entity_getattachments: {
    name: "Attachments",
    description: "Returns an array of all attachment IDs for the entity's model.",
    limit: NO_ATTACHMENTS,
    inputs: { Ent: "e" },
    outputs: { IDs: "r", Names: "r" },
    output: () => null,
    label: () => "Attachments: 0 found"
  },
  entity_getattachment: {
    name: "Attachment",
    description: "Gets the position and angle of a specific attachment by ID or Name.",
    limit: NO_ATTACHMENTS,
    inputs: { Ent: "e", ID: "n", Name: "s", "Return Position": "n", "Return Angles": "n" },
    outputs: { Position: "v", Angles: "a" },
    timed: true,
    output: () => null,
    label: (out, ent, id, name) => `attachment(${ent}, id=${id}, name=${name}) Pos=${out.Position} Ang=${out.Angles}`
  },
  entity_getchildren: {
    name: "Children",
    description: "Returns an array of all children entities parented to the given entity.",
    inputs: { Ent: "e" },
    outputs: { Children: "r", Count: "n" },
    output({ world }, ent) {
      if (!isValidEntity(ent)) return null;
      const children = world.constraints.getChildren(ent, world.entities);
      return [toE2Array(children), children.length];
    },
    label: (out) => `Children: ${out.Count} found`
  },
  entity_activeweapon: makePlayerGate("Weapon", "e", () => null, {
    description: "Returns the weapon the player is currently holding.",
    limit: NO_WEAPONS
  }),
  entity_weapons: makePlayerGate("Weapons", "r", () => [], {
    description: "Returns an array of all weapons in the player's inventory.",
    limit: NO_WEAPONS
  }),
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
