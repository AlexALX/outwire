// js/expression2/core/entity.js
// Port of entity.lua: the entities of our world and what E2 can do with them. There are no functions
// for fire, trails, flexes and looks of models: our world does not have them.

import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { getChipOwner } from "./selfaware.js";
import {
  applyAngForce,
  applyForce,
  applyForceOffset,
  applyTorque,
  canChangeEntity,
  getAngleVelocity,
  getBoundingRadius,
  getCenter,
  getInertia,
  getMatrix,
  getMoveType,
  getSize,
  getWorldBox,
  hasPhysics,
  isAlive,
  isOnGround,
  setMass,
  toLocalAngles,
  toLocalAxis,
  toWorldAngles,
  toWorldAxis
} from "../../world/entity_methods.js";
import { COLLISION_GROUPS, entityToLocal, entityToWorld, isValidEntity, SOLID_TYPES } from "../../world/entities.js";
import { isEntityValue, luaEntityToString } from "../../world/tostring.js";
import { add, cross, dot, length, scale, sub, toTriple } from "../../libs/transform.js";
import { toE2Array } from "../../wire/wirelib.js";

const DEG = 180 / Math.PI;
const SUB_MATERIALS = 256;
const NO_VECTOR = () => [0, 0, 0];

/** ENT:Remove() called by E2: the entity disappears in the next tick, not during the execution of the chip. */
export function removeEntity({ clock, entities }, ent) {
  clock.createTimer(0, () => {
    if (entities.circuit?.remove(ent)) return;
    ent.context?.chip.stop();
    entities.remove(ent);
  });
}

/** isOwner(): may a chip change this entity? */
export const isEntityOwner = (state, ent) => canChangeEntity(state.entity, ent);

/** E2Lib.getOwner(): the player that a valid entity belongs to. */
export function getEntityOwner(registry, state, ent) {
  const owner = getChipOwner(registry, state);
  if (ent === state.entity || ent === owner || ent.ownerId === "local") return owner;
  if (ent.isPlayer) return null; // nobody owns another player
  return registry.world.players.getAll().find((ply) => ply.steamId === ent.ownerId) ?? null;
}

export function registerEntityLib(registry) {
  const e2 = registry.__e2;
  const { entities: world } = registry.world;
  e2.registerType("entity", "e", null, (v) => v !== null && !isEntityValue(v));
  registerEvents(e2, registry.world);

  e2.registerConstant("NO_ENTITY", null, "e", "An invalid entity");
  for (const [name, value] of Object.entries({ ...COLLISION_GROUPS, ...SOLID_TYPES })) e2.registerConstant(name, value);

  /** Defines a function of entities: the check, its error, and what the function returns after the error. */
  const define = (isValid, error) => (sig, cost, ret, getFallback, action) =>
    registerMethod(registry, "entity", sig, (state, [ent, ...args]) =>
      isValid(ent) ? action(ent, ...args) : state.throw(error, getFallback()), cost, ret);
  const method = define(isValidEntity, "Invalid entity!");
  const moving = define(hasPhysics, "Invalid entity!");
  const physics = define(hasPhysics, "Invalid physics object!");
  const check = (name, cost, action) => method(`${name}()`, cost, "n", () => 0, (ent) => (action(ent) ? 1 : 0));
  /** A function that changes an entity of the player. */
  const change = (sig, cost, action, ownerError = "You do not own this entity!") =>
    registerMethod(registry, "entity", sig, (state, [ent, ...args]) => {
      if (!isValidEntity(ent)) return state.throw("Invalid entity!");
      if (!isEntityOwner(state, ent)) return state.throw(ownerError);
      action(ent, ...args);
    }, cost);

  registerOperator(registry, "is", "e", "n", (_state, ent) => (isValidEntity(ent) ? 1 : 0), 5);
  registerFunction(registry, "entity(n)", (_state, [id]) => world.getById(id), 5, "e");
  registerFunction(registry, "noentity()", () => null, 5, "e");
  registerFunction(registry, "world()", () => world.world, 5, "e");
  registerFunction(registry, "entities()", (state) => {
    const list = world.getAll();
    state.prf += list.length / 2;
    return toE2Array(list);
  }, 100, "r");

  method("id()", 5, "n", () => 0, (ent) => ent.entIndex);
  method("mapCreationID()", 5, "n", () => 0, () => -1); // it was not made by a map
  method("creationID()", 5, "n", () => 0, (ent) => ent.creationId);
  method("creationTime()", 5, "n", () => 0, (ent) => ent.createdAt);
  method("name()", 5, "s", () => "", (ent) => ent.name);
  method("getClass()", 5, "s", () => "", (ent) => ent.className);
  method("type()", 5, "s", () => "", (ent) => ent.className);
  method("model()", 5, "s", () => "", (ent) => ent.model);
  registerMethod(registry, "entity", "owner()", (state, [ent]) =>
    isValidEntity(ent) ? getEntityOwner(registry, state, ent) : state.throw("Invalid entity!", null), 5, "e");

  // Functions getting a vector
  method("pos()", 5, "v", NO_VECTOR, (ent) => [...ent.pos]);
  method("forward()", 5, "v", NO_VECTOR, (ent) => getMatrix(ent)[0]);
  method("right()", 5, "v", NO_VECTOR, (ent) => scale(getMatrix(ent)[1], -1));
  method("up()", 5, "v", NO_VECTOR, (ent) => getMatrix(ent)[2]);
  method("vel()", 5, "v", NO_VECTOR, (ent) => [...ent.vel]);
  method("velL()", 5, "v", NO_VECTOR, (ent) => toLocalAxis(ent, ent.vel));
  method("velAtPoint(v)", 5, "v", NO_VECTOR, (ent, pos) => {
    const spin = scale(toWorldAxis(ent, getAngleVelocity(ent)), 1 / DEG);
    return add(ent.vel, cross(spin, sub(toTriple(pos), entityToWorld(ent, getCenter(ent)))));
  });
  moving("angVel()", 5, "a", NO_VECTOR, (ent) => [...ent.angVel]);
  moving("angVelVector()", 5, "v", NO_VECTOR, getAngleVelocity);

  // Functions using a vector or an angle
  method("toWorld(v)", 15, "v", NO_VECTOR, (ent, pos) => entityToWorld(ent, toTriple(pos)));
  method("toLocal(v)", 15, "v", NO_VECTOR, (ent, pos) => entityToLocal(ent, toTriple(pos)));
  method("toWorldAxis(v)", 15, "v", NO_VECTOR, (ent, axis) => toWorldAxis(ent, toTriple(axis)));
  method("toLocalAxis(v)", 15, "v", NO_VECTOR, (ent, axis) => toLocalAxis(ent, toTriple(axis)));
  method("toWorld(a)", 15, "a", NO_VECTOR, (ent, angles) => toWorldAngles(ent, toTriple(angles)));
  method("toLocal(a)", 15, "a", NO_VECTOR, (ent, angles) => toLocalAngles(ent, toTriple(angles)));

  // Functions getting a number
  method("health()", 5, "n", () => 0, (ent) => ent.health);
  method("maxHealth()", 5, "n", () => 0, (ent) => ent.maxHealth);
  method("radius()", 5, "n", () => 0, getBoundingRadius);
  const getBearing = ([x, y]) => DEG * -Math.atan2(y, x);
  const getElevation = (local) => DEG * Math.asin(local[2] / length(local)); // nan for the place of the entity
  method("bearing(v)", 15, "n", () => 0, (ent, pos) => getBearing(entityToLocal(ent, toTriple(pos))));
  method("elevation(v)", 15, "n", () => 0, (ent, pos) => getElevation(entityToLocal(ent, toTriple(pos))));
  method("heading(v)", 15, "a", NO_VECTOR, (ent, pos) => {
    const local = entityToLocal(ent, toTriple(pos));
    return [getElevation(local), getBearing(local), 0];
  });
  method("mass()", 10, "n", () => 0, (ent) => ent.mass);
  method("massCenter()", 10, "v", NO_VECTOR, (ent) => entityToWorld(ent, getCenter(ent)));
  method("massCenterL()", 10, "v", NO_VECTOR, getCenter);
  registerFunction(registry, "setMass(n)", (state, [mass]) => {
    if (!hasPhysics(state.entity)) return state.throw("Invalid entity!");
    setMass(state.entity, mass);
  }, 10);
  registerMethod(registry, "entity", "setMass(n)", (state, [ent, mass]) => {
    if (!hasPhysics(ent)) return state.throw("Invalid physics object!");
    if (!isEntityOwner(state, ent)) return state.throw("You do not own this prop!");
    setMass(ent, mass);
  }, 10);
  physics("volume()", 10, "n", () => 0, (ent) => getSize(ent).reduce((a, b) => a * b));
  physics("surfaceArea()", 10, "n", () => 0, (ent) => {
    const [x, y, z] = getSize(ent);
    return 2 * (x * y + y * z + z * x);
  });

  // Functions getting a boolean. Our world has no water, weapons, ragdolls and creatures.
  check("isPlayer", 10, (ent) => ent.isPlayer);
  check("isVehicle", 10, (ent) => ent.isVehicle);
  for (const name of ["isNPC", "isNextBot", "isRagdoll", "isUnderWater", "isPlayerHolding", "isWeapon"]) {
    check(name, 10, () => false);
  }
  registerMethod(registry, "entity", "isWorld()", (_state, [ent]) => (ent?.isWorld ? 1 : 0), 10, "n");
  check("isOnGround", 10, isOnGround);
  check("isAlive", 10, isAlive);
  registerMethod(registry, "entity", "isValid()", (_state, [ent]) => (isValidEntity(ent) ? 1 : 0), 10, "n");
  registerMethod(registry, "entity", "isValidPhysics()", (_state, [ent]) => (hasPhysics(ent) ? 1 : 0), 10, "n");
  check("isOnFire", 10, (ent) => ent.onFire);
  const checkPhysics = (name, action) => moving(`${name}()`, 10, "n", () => 0, (ent) => (action(ent) ? 1 : 0));
  checkPhysics("isFrozen", (ent) => ent.frozen);
  checkPhysics("isAsleep", (ent) => ent.frozen || (dot(ent.vel, ent.vel) === 0 && dot(ent.angVel, ent.angVel) === 0));
  checkPhysics("isGravityEnabled", (ent) => ent.gravity);
  checkPhysics("isPenetrating", () => false);

  method("angles()", 10, "a", NO_VECTOR, (ent) => [...ent.angles]);

  // Looks and models
  method("getMaterial()", 10, "s", () => "", (ent) => ent.material);
  method("getSubMaterial(n)", 10, "s", () => "", (ent, index) => ent.subMaterials[index] ?? "");
  method("getModelRadius()", 10, "n", () => 0, getBoundingRadius);
  method("getModelScale()", 10, "n", () => 0, () => 1);
  method("getMoveType()", 10, "n", () => -1, getMoveType);
  change("setMaterial(s)", 10, (ent, material) => {
    ent.material = material;
  });
  change("setSubMaterial(n,s)", 10, (ent, index, material) => {
    ent.subMaterials[Math.min(Math.max(index, 1), SUB_MATERIALS)] = material;
  });
  method("getSkin()", 10, "n", () => 0, (ent) => ent.skin);
  change("setSkin(n)", 10, (ent, skin) => {
    ent.skin = Math.trunc(skin) || 0;
  });
  method("getSkinCount()", 10, "n", () => 0, (ent) => ent.skinCount);

  const push = (sig, action) =>
    registerMethod(registry, "entity", sig, (state, [ent, ...args]) => {
      if (!hasPhysics(ent)) return state.throw("Invalid physics object!");
      if (!isEntityOwner(state, ent)) return state.throw("You do not own this entity!");
      return action(ent, ...args);
    }, 30);
  push("applyForce(v)", applyForce);
  push("applyOffsetForce(v,v)", applyForceOffset);
  push("applyAngForce(a)", applyAngForce);
  push("applyTorque(v)", applyTorque);
  physics("inertia()", 30, "v", NO_VECTOR, getInertia);

  registerVehicles(registry);

  // Boxes: the first ones are in the axes of the entity, aabbWorld*() are in those of the world
  method("boxSize()", 10, "v", NO_VECTOR, getSize);
  method("boxCenter()", 10, "v", NO_VECTOR, getCenter);
  method("boxCenterW()", 10, "v", NO_VECTOR, (ent) => entityToWorld(ent, getCenter(ent)));
  method("boxMax()", 10, "v", NO_VECTOR, (ent) => [...ent.boundsMax]);
  method("boxMin()", 10, "v", NO_VECTOR, (ent) => [...ent.boundsMin]);
  const box = define(isValidEntity, "Invalid physics object!");
  box("aabbMin()", 10, "v", NO_VECTOR, (ent) => [...ent.boundsMin]);
  box("aabbMax()", 10, "v", NO_VECTOR, (ent) => [...ent.boundsMax]);
  box("aabbSize()", 10, "v", NO_VECTOR, getSize);
  method("aabbWorldMin()", 10, "v", NO_VECTOR, (ent) => getWorldBox(ent).min);
  method("aabbWorldMax()", 10, "v", NO_VECTOR, (ent) => getWorldBox(ent).max);
  method("aabbWorldSize()", 10, "v", NO_VECTOR, (ent) => {
    const { min, max } = getWorldBox(ent);
    return sub(max, min);
  });
  method("nearestPoint(v)", 15, "v", NO_VECTOR, (ent, pos) => {
    const local = entityToLocal(ent, toTriple(pos));
    return entityToWorld(ent, local.map((v, i) => Math.max(ent.boundsMin[i], Math.min(ent.boundsMax[i], v))));
  });

  const toText = (_state, [ent]) => {
    if (ent?.isWorld) return "(world)";
    return isValidEntity(ent) ? luaEntityToString(ent) : "(null)";
  };
  registerFunction(registry, "toString(e)", toText, 5, "s");
  registerMethod(registry, "entity", "toString()", toText, 5, "s");

  method("getCollisionGroup()", 15, "n", () => -1, (ent) => ent.collisionGroup);
  registerMethod(registry, "entity", "setCollisionGroup(n)", (state, [ent, group]) => {
    if (!isValidEntity(ent)) return state.throw("Invalid entity!");
    if (group < 0 || group > COLLISION_GROUPS.COLLISION_GROUP_WORLD) return state.throw("Invalid collision group");
    if (!isEntityOwner(state, ent)) return state.throw("You do not own this entity!");
    if (ent.isPlayer) return state.throw("You cannot set the collision group of a player!");
    ent.collisionGroup = Math.trunc(group);
  }, 15);
  change("noCollideAll(n)", 15, (ent, state) => {
    ent.collisionGroup = state === 0 ? COLLISION_GROUPS.COLLISION_GROUP_NONE : COLLISION_GROUPS.COLLISION_GROUP_WORLD;
  }, "You do not own this prop!");
  method("getSolid()", 5, "n", () => -1, (ent) => ent.solid);
  check("isSolid", 5, (ent) => ent.solid !== SOLID_TYPES.SOLID_NONE);

  registerFields(registry);
}

/** Seats: the only vehicles here, see seatSpawn(). */
function registerVehicles(registry) {
  const { players } = registry.world;
  const change = (sig, action) =>
    registerMethod(registry, "entity", sig, (state, [ent, value]) => {
      if (!isValidEntity(ent) || !ent.isVehicle) return state.throw("Invalid vehicle!");
      if (!isEntityOwner(state, ent)) return state.throw("You do not own this entity!");
      return action(ent, value);
    }, 10);
  change("lockPod(n)", (ent, isLocked) => {
    ent.isLocked = isLocked !== 0;
  });
  change("ejectPod()", (ent) => {
    const driver = players.getDriver(ent);
    if (driver) players.leaveVehicle(driver);
  });
  change("killPod()", (ent) => {
    const driver = players.getDriver(ent);
    if (driver && isAlive(driver)) players.killPlayer(driver);
  });
  change("podStripWeapons()", () => {}); // nobody has weapons
  // A seat of a chip has no name in the game either, only one of the menu has
  registerMethod(registry, "entity", "podSetName(s)", (state) => state.throw("Invalid vehicle!"), 10);
  for (const name of ["driver", "passenger"]) {
    registerMethod(registry, "entity", `${name}()`, (state, [ent]) =>
      (isValidEntity(ent) && ent.isVehicle ? players.getDriver(ent) : state.throw("Invalid vehicle!", null)), 5, "e");
  }
}

function registerEvents(e2, { clock, entities, players }) {
  const ENTITY = { name: "Entity", type: "e" };
  const PLAYER = { name: "Player", type: "e" };
  const VEHICLE = { name: "Vehicle", type: "e" };
  e2.registerEvent("entityCreated", [ENTITY]);
  e2.registerEvent("entityRemoved", [ENTITY]);
  // timer.Simple(0) in the game: not during the execution that created the entity
  entities.onCreate.add((ent) => clock.createTimer(0, () => e2.triggerEvent("entityCreated", [ent])));
  entities.onRemove.add((ent) => e2.triggerEvent("entityRemoved", [ent]));

  for (const [name, hook] of [["playerLeftVehicle", "leftVehicle"], ["playerEnteredVehicle", "enteredVehicle"]]) {
    e2.registerEvent(name, [PLAYER, VEHICLE]);
    players.on(hook, (ply, seat) => e2.triggerEvent(name, [ply, seat]));
  }

  // Nothing in our world can cause these, but chips made for the game have to compile
  for (const name of [
    "playerPhysgunPickup", "playerPhysgunDrop", "playerGravGunPickup", "playerGravGunDrop", "playerPhysicsPickup"
  ]) {
    e2.registerEvent(name, [PLAYER, ENTITY]);
  }
  e2.registerEvent("playerPhysicsDrop", [PLAYER, ENTITY, { name: "Thrown", type: "n" }]);
}

/**
 * E[Key, type]: values that chips keep for an entity until it is removed. As in the original all
 * chips of a player share them, and a key has one value for all types.
 */
function registerFields(registry) {
  const e2 = registry.__e2;
  const fields = new Map(); // id of the owner -> entity -> key -> value
  const getOwnerId = (state) => state.entity?.ownerId ?? "local";

  const registerType = (id) => {
    const hasNull = id === "e" || id === "xwl"; // null is a value there, and no value at all elsewhere
    registerOperator(registry, "indexget", `e,s,${id}`, id, (state, ent, key) =>
      (isValidEntity(ent) ? fields.get(getOwnerId(state))?.get(ent)?.get(key) : null) ?? e2.createDefault(id), 6);
    registerOperator(registry, "indexset", `e,s,${id}`, "", (state, ent, key, value) => {
      if (!isValidEntity(ent) || (value == null && !hasNull)) return;
      const ownerId = getOwnerId(state);
      if (!fields.has(ownerId)) fields.set(ownerId, new WeakMap());
      const entities = fields.get(ownerId);
      if (!entities.has(ent)) entities.set(ent, new Map());
      entities.get(ent).set(key, value);
    }, 6);
  };

  e2.registerCallback("postinit", () => {
    for (const { id } of e2.getTypes()) if (id !== "xgt") registerType(id);
  });
}
