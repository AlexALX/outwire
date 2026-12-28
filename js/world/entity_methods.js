// js/world/entity_methods.js
// Methods that entities have in the game, for all that works with them: E2 and gates.
// Vectors are [x, y, z] and angles [pitch, yaw, roll], as in the fields of an entity.

import {
  add,
  angleMatrix,
  length,
  localToWorld,
  matrixAngles,
  scale,
  sub,
  toTriple,
  worldToLocal
} from "../libs/transform.js";
import { entityToWorld, isValidEntity } from "./entities.js";

export const MOVETYPE = Object.freeze({ WALK: 2, VPHYSICS: 6, NOCLIP: 8 });
const MASS_LIMITS = [0.001, 50000];
const MAX_FORCE = 50000000; // WireLib.clampForce()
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

/** Entity:GetPhysicsObject():IsValid(). Players move without physics. */
export const hasPhysics = (ent) => isValidEntity(ent) && !ent.isPlayer;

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

// What it does

export const isOnGround = (ent) => Boolean(ent.isPlayer && !ent.noclip);
export const isAlive = (ent) => Boolean(ent.isPlayer && ent.health > 0);

/** Entity:GetMoveType() */
export function getMoveType(ent) {
  if (!ent.isPlayer) return MOVETYPE.VPHYSICS;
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

/** e:applyAngForce(). There is no physics engine: a force changes the speed at once. */
export function applyAngForce(ent, force) {
  if (!ent.frozen) ent.angVel = add(ent.angVel, scale(clampForce(force), 0.05 / ent.mass));
}

// Its look

/** Entity:GetColor() */
export const getColor = (ent) => ent.color ?? WHITE;

/** Entity:SetColor() */
export function setColor(ent, r, g, b, a = getColor(ent).a) {
  const [red, green, blue, alpha] = [r, g, b, a].map((value) => clamp(Number(value) || 0, 0, 255));
  ent.color = { r: red, g: green, b: blue, a: alpha };
}
