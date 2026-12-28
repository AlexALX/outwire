// js/expression2/core/custom/prop.js
// The part of custom/prop.lua (the extension propcore) that moves entities. The limit of one
// action of a kind per tick from PropCore.ValidAction() is not emulated.

import { isEntityOwner } from "../entity.js";
import { clampToMap, isValidEntity } from "../../../world/entities.js";
import { registerMethod } from "../init.js";
import { toTriple } from "../../../libs/transform.js";

/** WireLib.setPos: keeps the entity inside the map. */
export function setEntityPos(ent, pos) {
  ent.pos = clampToMap(toTriple(pos));
}

export function setEntityAngles(ent, angles) {
  ent.angles = toTriple(angles);
}

/** PhysObj:EnableMotion(): a frozen entity stops at once. */
export function setEntityFrozen(ent, frozen) {
  ent.frozen = Boolean(frozen);
  if (ent.frozen) {
    ent.vel = [0, 0, 0];
    ent.angVel = [0, 0, 0];
  }
}

export function registerPropCore(registry) {
  // Nothing collides in our world, but chips made for the game have to compile
  registry.__e2.registerType("collision", "xcd");
  registry.__e2.registerEvent("entityCollision", [
    { name: "Entity", type: "e" },
    { name: "HitEntity", type: "e" },
    { name: "CollisionData", type: "xcd" }
  ]);

  /** A function for entities that PropCore.ValidAction() allows to change. */
  const define = (sig, cost, action) =>
    registerMethod(registry, "entity", sig, (state, [ent, value]) => {
      if (!isValidEntity(ent)) return state.throw("Invalid entity!");
      if (!isEntityOwner(state, ent)) return state.throw("You do not own this entity!");
      if (ent.isPlayer) return state.throw("You cannot modify players");
      action(ent, value);
    }, cost);

  define("propFreeze(n)", 10, (ent, freeze) => setEntityFrozen(ent, freeze !== 0));
  define("setPos(v)", 20, setEntityPos);
  define("reposition(v)", 20, setEntityPos);
  define("setAng(a)", 20, setEntityAngles);
  define("rerotate(a)", 20, setEntityAngles);
}
