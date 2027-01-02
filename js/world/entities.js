// js/world/entities.js
// The entities of the world: everything that has a number (EntIndex) and a place.

import { angleMatrix, localToWorld, toTriple, worldToLocal } from "../libs/transform.js";

export const COLLISION_GROUPS = Object.freeze({
  COLLISION_GROUP_NONE: 0,
  COLLISION_GROUP_DEBRIS: 1,
  COLLISION_GROUP_DEBRIS_TRIGGER: 2,
  COLLISION_GROUP_INTERACTIVE_DEBRIS: 3,
  COLLISION_GROUP_INTERACTIVE: 4,
  COLLISION_GROUP_PLAYER: 5,
  COLLISION_GROUP_BREAKABLE_GLASS: 6,
  COLLISION_GROUP_VEHICLE: 7,
  COLLISION_GROUP_PLAYER_MOVEMENT: 8,
  COLLISION_GROUP_NPC: 9,
  COLLISION_GROUP_IN_VEHICLE: 10,
  COLLISION_GROUP_WEAPON: 11,
  COLLISION_GROUP_VEHICLE_CLIP: 12,
  COLLISION_GROUP_PROJECTILE: 13,
  COLLISION_GROUP_DOOR_BLOCKER: 14,
  COLLISION_GROUP_PASSABLE_DOOR: 15,
  COLLISION_GROUP_DISSOLVING: 16,
  COLLISION_GROUP_PUSHAWAY: 17,
  COLLISION_GROUP_NPC_ACTOR: 18,
  COLLISION_GROUP_NPC_SCRIPTED: 19,
  COLLISION_GROUP_WORLD: 20
});

export const SOLID_TYPES = Object.freeze({
  SOLID_NONE: 0,
  SOLID_BSP: 1,
  SOLID_BBOX: 2,
  SOLID_OBB: 3,
  SOLID_OBB_YAW: 4,
  SOLID_CUSTOM: 5,
  SOLID_VPHYSICS: 6
});

const MAP_LIMIT = 16384;

/** WireLib.clampPos(): the nearest place that is on the map, an empty space of the size of the largest one. */
export const clampToMap = (pos) => pos.map((v) => Math.max(-MAP_LIMIT, Math.min(MAP_LIMIT, v)));

/** util.IsInWorld() */
export const isInWorld = (pos) => pos.every((v) => Math.abs(v) <= MAP_LIMIT);

// Mirrors GMod's IsValid(): the world entity (Entity(0)) is never valid, so
// `if (world())`, `world():isValid()` and entity(0) checks all yield false.
export function isValidEntity(ent) {
  return Boolean(ent && typeof ent === "object" && ent.valid !== false && !ent.isWorld && ent.entIndex >= 0);
}

// ENT:LocalToWorld() and ENT:WorldToLocal(): the angles of the entity count too.
export function entityToWorld(ent, localPos) {
  return localToWorld(ent.pos, angleMatrix(ent.angles), localPos);
}

export function entityToLocal(ent, worldPos) {
  return worldToLocal(ent.pos, angleMatrix(ent.angles), worldPos);
}

/** An entity: something with a number and a place. It is in a world since EntityWorld.add(). */
export class Entity {
  /**
   * name: e:name(), only players have one. e:getName() is something else, see core/selfaware.js:
   * wireName is given by the user or by E2, printName belongs to the class, gateName to a chip.
   */
  constructor({
    entIndex = null,
    className = "virtual_node",
    name = "",
    wireName = null,
    printName = "",
    gateName = null,
    model = "",
    ownerId = "local",
    pos = [0, 0, 0],
    angles = [0, 0, 0],
    mass = 1,
    isWorld = false
  } = {}) {
    this.entIndex = entIndex; // EntIndex of the game, e:id() of E2. Null: the world gives it the next one
    this.creationId = 0;
    this.createdAt = 0;
    this.valid = true; // false: it has been removed
    this.className = String(className || "virtual_node");
    this.name = String(name || "");
    this.wireName = wireName;
    this.printName = printName;
    this.gateName = gateName;
    this.model = String(model || "");
    this.ownerId = ownerId ?? "local";
    this.isWorld = Boolean(isWorld);
    this.pos = toTriple(pos);
    this.vel = [0, 0, 0];
    this.angles = toTriple(angles);
    this.angVel = [0, 0, 0];
    this.mass = Math.max(0.001, Number(mass) || 1);
    this.frozen = false;
    this.gravity = true;
    this.collisionGroup = isWorld ? COLLISION_GROUPS.COLLISION_GROUP_WORLD : COLLISION_GROUPS.COLLISION_GROUP_NONE;
    this.solid = isWorld ? SOLID_TYPES.SOLID_BSP : SOLID_TYPES.SOLID_VPHYSICS;
    this.collider = null; // its shape for traces, see libs/trace.js
    this.material = "";
    this.subMaterials = Object.create(null);
    this.skin = 0;
    this.skinCount = 1;
    this.bodygroups = Object.create(null);
    this.effects = 0;
    this.noDraw = false;
    this.onFire = false;
    this.health = 100;
    this.maxHealth = 100;
    this.boundsMin = [-8, -8, -8];
    this.boundsMax = [8, 8, 8];
    this.attachments = new Map();
    this.bones = [];
    this.flexes = [];
    this.keyValues = Object.create(null);
    this.onRemove = new Set(); // called with the entity after its removal
  }
}

export class EntityWorld {
  /** @param {import("./clock.js").Clock|null} [clock] without it no time goes by */
  constructor(clock = null) {
    this.clock = clock;
    this.nextIndex = 1;
    this.creations = 0; // every entity ever made, for its GetCreationID()
    this.entities = new Map(); // entIndex -> Entity
    this.locals = new Map(); // the same for those of addLocal()
    // Called with the entity, like the hooks OnEntityCreated and EntityRemoved
    this.onCreate = new Set();
    this.circuit = null; // CircuitAccess on the page with a circuit: wires for E2
    this.onRemove = new Set();
    this.removing = new Set(); // entities whose onRemove is running
    this.world = this.createEntity({
      entIndex: 0,
      className: "worldspawn",
      name: "world",
      ownerId: "world",
      isWorld: true
    });
  }

  /**
   * Reserves the number of an entity that is added later.
   * @param {number|null} [wanted] the one that a removed entity had, it gets it back if it is free
   */
  takeIndex(wanted = null) {
    return wanted !== null && !this.entities.has(wanted) ? wanted : this.nextIndex++;
  }

  /** From now on the entity is in the world, and E2 can find it. */
  add(ent) {
    ent.entIndex ??= this.takeIndex();
    this.nextIndex = Math.max(this.nextIndex, ent.entIndex + 1);
    ent.creationId = ++this.creations;
    ent.createdAt = this.clock?.nowSec() ?? 0;
    this.entities.set(ent.entIndex, ent);
    for (const cb of this.onCreate) cb(ent);
    return ent;
  }

  /**
   * ents.CreateClientside(): an entity that only the side of the player knows. It has a negative number, and neither getById() nor getAll() finds it,
   * so chips of the server do not either. Parents and places work as for all others.
   */
  addLocal(ent) {
    ent.entIndex = -this.locals.size - 1;
    while (this.locals.has(ent.entIndex)) ent.entIndex -= 1;
    ent.createdAt = this.clock?.nowSec() ?? 0;
    this.locals.set(ent.entIndex, ent);
    return ent;
  }

  /** Nobody hears of it but who has added it. */
  removeLocal(ent) {
    ent.valid = false;
    this.locals.delete(ent.entIndex);
  }

  /** @param {object} options see Entity */
  createEntity(options) {
    return this.add(new Entity(options));
  }

  getById(entIndex) {
    const ent = this.entities.get(Number(entIndex));
    return ent && ent.valid ? ent : null;
  }

  getAll() {
    return Array.from(this.entities.values()).filter((e) => e.valid);
  }

  remove(ent) {
    if (this.entities.get(ent.entIndex) !== ent || ent.isWorld || this.removing.has(ent)) return false;
    this.removing.add(ent);
    for (const cb of this.onRemove) cb(ent);
    this.removing.delete(ent);
    ent.valid = false;
    for (const cb of Array.from(ent.onRemove)) {
      try {
        cb(ent);
      } catch {
        // Ignore errors from removal hooks
      }
    }
    ent.onRemove.clear();
    this.entities.delete(ent.entIndex);
    return true;
  }
}
