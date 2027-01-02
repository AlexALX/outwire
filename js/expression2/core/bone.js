// js/expression2/core/bone.js
// Port of bone.lua. Models have no bones of their own in our world: an entity with physics has one, the whole entity.

import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { isEntityOwner } from "./entity.js";
import { entityToLocal, entityToWorld, isValidEntity } from "../../world/entities.js";
import {
  applyAngForce, applyForce, applyForceOffset, applyTorque, getAngleVelocity, getCenter, getInertia, getMatrix, setMass
} from "../../world/entity_methods.js";
import { getBone, getBoneEntity } from "../../world/spawned.js";
import { length, scale, toTriple } from "../../libs/transform.js";

const DEG = 180 / Math.PI;
const NO_NAME = "__INVALIDBONE__";
const NO_VECTOR = () => [0, 0, 0];

const boneToString = (bone) => {
  const ent = getBoneEntity(bone);
  return ent ? `bone ${bone.index} [${NO_NAME}][Entity ${ent.entIndex}]` : "(null bone)";
};

export function registerBoneType(registry) {
  registry.__e2.registerType("bone", "b");

  /** A function of bones, its action gets the entity of the bone. */
  const method = (sig, cost, ret, getFallback, action) =>
    registerMethod(registry, "bone", sig, (state, [bone, ...args]) => {
      const ent = getBoneEntity(bone);
      return ent ? action(ent, ...args) : state.throw("Invalid bone!", getFallback());
    }, cost, ret);
  const change = (sig, cost, action) =>
    registerMethod(registry, "bone", sig, (state, [bone, ...args]) => {
      const ent = getBoneEntity(bone);
      if (!ent) return state.throw("Invalid bone!");
      if (!isEntityOwner(state, ent)) return state.throw("You do not own this entity!");
      return action(ent, ...args);
    }, cost);

  registerOperator(registry, "is", "b", "n", (_state, bone) => (getBoneEntity(bone) ? 1 : 0), 1);

  registerMethod(registry, "entity", "bone(n)", (state, [ent, index]) => {
    if (!isValidEntity(ent)) return state.throw("Invalid entity!", null);
    return index < 0 ? state.throw(`Invalid bone index ${index}`, null) : getBone(ent, index);
  }, 3, "b");
  registerMethod(registry, "entity", "bones()", (state, [ent]) => {
    if (!isValidEntity(ent)) return state.throw("Invalid entity!", []);
    const bone = getBone(ent);
    return bone ? [bone] : []; // the first one has the index 0
  }, 3, "r");
  registerMethod(registry, "entity", "boneCount()", (state, [ent]) =>
    isValidEntity(ent) ? Number(getBone(ent) !== null) : state.throw("Invalid entity!", 0), 3, "n");

  registerFunction(registry, "nobone()", () => null, 1, "b");
  registerMethod(registry, "bone", "entity()", (_state, [bone]) => getBoneEntity(bone), 1, "e");
  registerMethod(registry, "bone", "index()", (_state, [bone]) => (getBoneEntity(bone) ? bone.index : -1), 1, "n");

  method("pos()", 1, "v", NO_VECTOR, (ent) => [...ent.pos]);
  method("forward()", 1, "v", NO_VECTOR, (ent) => getMatrix(ent)[0]);
  method("right()", 1, "v", NO_VECTOR, (ent) => scale(getMatrix(ent)[1], -1));
  method("up()", 1, "v", NO_VECTOR, (ent) => getMatrix(ent)[2]);
  method("vel()", 1, "v", NO_VECTOR, (ent) => [...ent.vel]);
  // The original misspells a method, so it fails in the game too
  registerMethod(registry, "bone", "velL()", (state, [bone]) =>
    getBoneEntity(bone) ? state.forceThrow("attempt to call method 'WorldtoLocal' (a nil value)") : state.throw("Invalid bone!", NO_VECTOR()), 1, "v");
  method("toWorld(v)", 1, "v", NO_VECTOR, (ent, pos) => entityToWorld(ent, toTriple(pos)));
  method("toLocal(v)", 1, "v", NO_VECTOR, (ent, pos) => entityToLocal(ent, toTriple(pos)));
  method("angVel()", 1, "a", NO_VECTOR, (ent) => [...ent.angVel]);
  method("angVelVector()", 1, "v", NO_VECTOR, getAngleVelocity);
  method("angles()", 1, "a", NO_VECTOR, (ent) => [...ent.angles]);

  const getBearing = ([x, y]) => DEG * -Math.atan2(y, x);
  const getElevation = (local) => DEG * Math.asin(local[2] / length(local)); // nan for the place of the bone
  method("bearing(v)", 1, "n", () => 0, (ent, pos) => getBearing(entityToLocal(ent, toTriple(pos))));
  method("elevation(v)", 1, "n", () => 0, (ent, pos) => getElevation(entityToLocal(ent, toTriple(pos))));
  method("heading(v)", 1, "a", NO_VECTOR, (ent, pos) => {
    const local = entityToLocal(ent, toTriple(pos));
    return [getElevation(local), getBearing(local), 0];
  });

  method("mass()", 1, "n", () => 0, (ent) => ent.mass);
  method("massCenter()", 1, "v", NO_VECTOR, (ent) => entityToWorld(ent, getCenter(ent)));
  method("massCenterL()", 1, "v", NO_VECTOR, getCenter);
  method("inertia()", 1, "v", NO_VECTOR, getInertia);
  change("setMass(n)", 1, setMass);

  change("applyForce(v)", 30, applyForce);
  change("applyOffsetForce(v,v)", 30, applyForceOffset);
  change("applyAngForce(a)", 30, applyAngForce);
  change("applyTorque(v)", 30, applyTorque);

  method("isFrozen()", 2, "n", () => 0, (ent) => (ent.frozen ? 1 : 0));
  change("boneGravity(n)", 10, (ent, gravity) => {
    ent.gravity = gravity !== 0;
  });
  method("getBoneName()", 10, "s", () => "", () => NO_NAME);
  method("toModelBone()", 10, "n", () => -1, () => -1);
  registerMethod(registry, "entity", "fromModelBone(n)", (state, [ent]) =>
    isValidEntity(ent) ? null : state.throw("Invalid entity!", null), 10, "b");
  registerFunction(registry, "toString(b)", (_state, [bone]) => boneToString(bone), 10, "s");
}
