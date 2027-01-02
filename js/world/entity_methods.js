// js/world/entity_methods.js
// Methods that entities have in the game, for all that works with them: E2 and gates.
// Vectors are [x, y, z] and angles [pitch, yaw, roll], as in the fields of an entity.

import {
  add,
  angleMatrix,
  cross,
  length,
  localToWorld,
  matrixAngles,
  scale,
  sub,
  toTriple,
  worldToLocal
} from "../libs/transform.js";
import { clampToMap, entityToLocal, entityToWorld, isValidEntity } from "./entities.js";

export const MOVETYPE = Object.freeze({ NONE: 0, WALK: 2, VPHYSICS: 6, NOCLIP: 8 });
const MASS_LIMITS = [0.001, 50000];
const MAX_FORCE = 50000000; // WireLib.clampForce()
const INCH = 0.0254; // in meters
const DEGREES = 180 / Math.PI;
const WHITE = Object.freeze({ r: 255, g: 255, b: 255, a: 255 });

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const clampForce = (force) => toTriple(force).map((v) => clamp(v, -MAX_FORCE, MAX_FORCE));

/** WireLib.CanTool(): may an entity (a chip, a gate) of a player change another one? */
export const canChangeEntity = (byEntity, ent) => ent.ownerId === byEntity.ownerId || byEntity.ownerId === "local";

/** WireLib.GetOwner(): the player that an entity belongs to, nobody owns another player. */
export function getOwner({ localPlayer, players }, ent) {
  if (ent === localPlayer || ent.ownerId === "local") return localPlayer;
  return ent.isPlayer ? null : players.getAll().find(({ steamId }) => steamId === ent.ownerId) ?? null;
}

/** Entity:GetPhysicsObject():IsValid(). Players move without physics, and holograms have none. */
export const hasPhysics = (ent) => isValidEntity(ent) && !ent.isPlayer && !ent.hasNoPhysics;

// Its axes

/** [forward, left, up] */
export const getMatrix = (ent) => angleMatrix(ent.angles);
export const toWorldAxis = (ent, axis) => localToWorld([0, 0, 0], getMatrix(ent), axis);
export const toLocalAxis = (ent, axis) => worldToLocal([0, 0, 0], getMatrix(ent), axis);
/** Entity:LocalToWorldAngles() */
export const toWorldAngles = (ent, angles) => matrixAngles(angleMatrix(angles).map((axis) => toWorldAxis(ent, axis)));
/** Entity:WorldToLocalAngles() */
export const toLocalAngles = (ent, angles) => matrixAngles(angleMatrix(angles).map((axis) => toLocalAxis(ent, axis)));

// Its box

export const getSize = (ent) => sub(ent.boundsMax, ent.boundsMin);
/** The middle of the box, which is also PhysObj:GetMassCenter() here. */
export const getCenter = (ent) => scale(add(ent.boundsMin, ent.boundsMax), 0.5);
/** Entity:BoundingRadius(): radius of a ball around the box of the entity. */
export const getBoundingRadius = (ent) => length(getSize(ent)) / 2;

/** Entity:WorldSpaceAABB() */
export function getWorldBox(ent) {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((n) =>
    entityToWorld(ent, [0, 1, 2].map((i) => (n & (1 << i) ? ent.boundsMax[i] : ent.boundsMin[i]))));
  return {
    min: [0, 1, 2].map((i) => Math.min(...corners.map((corner) => corner[i]))),
    max: [0, 1, 2].map((i) => Math.max(...corners.map((corner) => corner[i])))
  };
}

/**
 * Entity:SetPos() and Entity:SetAngles(): what is parented to it goes with it.
 * @param {import("./world.js").World} world
 * @param {{ pos?: number[], angles?: number[] }} place
 */
export function placeEntity(world, ent, { pos = ent.pos, angles = ent.angles }) {
  const children = world.constraints.getChildren(ent, world.entities, true)
    .map((child) => ({ child, pos: entityToLocal(ent, child.pos), angles: toLocalAngles(ent, child.angles) }));
  if (ent.eyePos) ent.eyePos = add(ent.eyePos, sub(pos, ent.pos)); // the eyes of a player go with them
  ent.pos = toTriple(pos);
  ent.angles = toTriple(angles);
  for (const { child, ...local } of children) {
    placeEntity(world, child, { pos: entityToWorld(ent, local.pos), angles: toWorldAngles(ent, local.angles) });
  }
}

const hasNaN = (value) => (Array.isArray(value) ? value : [value.x ?? value.p, value.y, value.z ?? value.r]).some(Number.isNaN);

/** WireLib.setPos(): keeps the entity inside the map. */
export function setPos(world, ent, pos) {
  if (!hasNaN(pos)) placeEntity(world, ent, { pos: clampToMap(toTriple(pos)) });
}

/** WireLib.setAng() */
export function setAngles(world, ent, angles) {
  if (!hasNaN(angles)) placeEntity(world, ent, { angles });
}

/** WireLib.setLocalPos(): seen from its parent, if it has one. */
export function setLocalPos(world, ent, pos) {
  if (hasNaN(pos)) return;
  const parent = world.constraints.getParent(ent, world.entities), place = clampToMap(toTriple(pos));
  placeEntity(world, ent, { pos: parent ? entityToWorld(parent, place) : place });
}

/** WireLib.setLocalAng() */
export function setLocalAngles(world, ent, angles) {
  if (hasNaN(angles)) return;
  const parent = world.constraints.getParent(ent, world.entities);
  placeEntity(world, ent, { angles: parent ? toWorldAngles(parent, toTriple(angles)) : angles });
}

// What it does

/** PhysObj:EnableMotion(): a frozen entity stops at once. */
export function setFrozen(ent, isFrozen) {
  ent.frozen = Boolean(isFrozen);
  if (ent.frozen) ent.vel = [0, 0, 0], ent.angVel = [0, 0, 0];
}

/** PhysObj:SetVelocity() */
export function setVelocity(ent, velocity) {
  if (!ent.frozen) ent.vel = toTriple(velocity);
}

export const isOnGround = (ent) => Boolean(ent.isPlayer && !ent.noclip);
export const isAlive = (ent) => Boolean(ent.isPlayer && ent.health > 0);

/** Entity:GetMoveType() */
export function getMoveType(ent) {
  if (!ent.isPlayer) return ent.hasNoPhysics ? ent.moveType ?? MOVETYPE.NONE : MOVETYPE.VPHYSICS;
  return ent.noclip ? MOVETYPE.NOCLIP : MOVETYPE.WALK;
}

/** PhysObj:SetMass() */
export function setMass(ent, mass) {
  const value = Number(mass);
  ent.mass = Number.isNaN(value) ? MASS_LIMITS[1] : clamp(value, ...MASS_LIMITS);
}

/** PhysObj:GetAngleVelocity(), degrees per second around the axes of the entity: angVel as a vector. */
export const getAngleVelocity = ({ angVel: [pitch, yaw, roll] }) => [roll, pitch, yaw];

/** PhysObj:SetAngleVelocity() */
export function setAngleVelocity(ent, velocity) {
  if (ent.frozen) return;
  const [roll, pitch, yaw] = clampForce(velocity);
  ent.angVel = [pitch, yaw, roll];
}

/** A push turns the entity, torque is in its axes. */
function turn(ent, torque) {
  const inertia = getInertia(ent);
  setAngleVelocity(ent, getAngleVelocity(ent).map((value, i) => value + (torque[i] * INCH * INCH * DEGREES) / inertia[i]));
}

/** PhysObj:GetInertia(), that of a full box if nobody has set it. */
export function getInertia(ent) {
  if (ent.inertia) return [...ent.inertia];
  const [x, y, z] = getSize(ent).map((size) => size * size);
  return [y + z, x + z, x + y].map((value) => (value * ent.mass * INCH * INCH) / 12);
}

/** PhysObj:ApplyForceCenter(). There is no physics engine: a force changes the speed at once. */
export function applyForce(ent, force) {
  if (!ent.frozen) ent.vel = add(ent.vel, scale(clampForce(force), 1 / ent.mass));
}

/** PhysObj:ApplyForceOffset() */
export function applyForceOffset(ent, force, pos) {
  if (ent.frozen) return;
  const push = clampForce(force), arm = sub(clampForce(pos), entityToWorld(ent, getCenter(ent)));
  applyForce(ent, push);
  turn(ent, toLocalAxis(ent, cross(arm, push)));
}

/** e:applyTorque(): torque is in the axes of the entity. */
export function applyTorque(ent, torque) {
  if (!ent.frozen) turn(ent, clampForce(torque));
}

const ANG_FORCE = 0.05; // what e:applyAngForce() does to the speed of something that weighs 1 kg

/** e:applyAngForce(). There is no physics engine: a force changes the speed at once. */
export function applyAngForce(ent, force) {
  if (!ent.frozen) ent.angVel = add(ent.angVel, scale(clampForce(force), ANG_FORCE / ent.mass));
}

/** The inertia of something that the original code of applyAngForce(), which pushes at two places, turns as fast as ours. */
export const getTurnedInertia = ({ mass }) => new Array(3).fill((mass * INCH * INCH * DEGREES) / ANG_FORCE);

// Its look

/** Entity:GetColor() */
export const getColor = (ent) => ent.color ?? WHITE;

/** Entity:SetColor(), the game keeps colors as bytes. */
export function setColor(ent, r, g, b, a = getColor(ent).a) {
  const [red, green, blue, alpha] = [r, g, b, a].map((value) => Math.floor(clamp(Number(value) || 0, 0, 255)));
  ent.color = { r: red, g: green, b: blue, a: alpha };
}
