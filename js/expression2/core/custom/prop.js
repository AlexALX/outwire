// js/expression2/core/custom/prop.js
// Port of custom/prop.lua, the extension propcore. Props and seats are in the world, but nobody sees them, and nothing falls or collides. There are no
// ragdolls, no faces (flexes) and no list of entities for sentSpawn(), so those functions do what they do with an entity that has none of it.
// Not here: customProp...(), which make a prop out of a mesh.

import { getChipOwner } from "../selfaware.js";
import { isEntityOwner, removeEntity } from "../entity.js";
import { registerFunction, registerMethod } from "../init.js";
import { clampToMap, entityToWorld, isValidEntity, SOLID_TYPES } from "../../../world/entities.js";
import {
  hasPhysics, placeEntity, setAngles, setAngleVelocity, setFrozen, setLocalAngles, setLocalPos, setPos, setVelocity, toWorldAngles, toWorldAxis
} from "../../../world/entity_methods.js";
import { getBoneEntity, isModel, PROP_CLASS, SEAT_CLASS, SEAT_TYPES, spawnEntity } from "../../../world/spawned.js";
import { add, scale, toTriple } from "../../../libs/transform.js";
import { Angle } from "../../../world/angle.js";
import { makeVec } from "../../../world/vector.js";
import { createE2Table } from "../../../wire/types.js";

const DEFAULT_SEAT = "Seat_Airboat";
const DEFAULT_SEAT_MODEL = "models/nova/airboat_seat.mdl";
const SPAWN_HEIGHT = 25; // above the chip
const MAX_PARENTS = 16;
const PARENT_DELAY = 0.06; // seconds
const DISSOLVE_TIME = 2000; // ms
const NO_COLLISION = "Invalid collision data!";
const NO_VECTOR = () => [0, 0, 0];
const ENTITY = "Invalid entity!";

const CONVARS = Object.freeze({
  sbox_E2_maxProps: -1, sbox_E2_maxPropsPerSecond: 4, sbox_E2_PropCore: 2, sbox_E2_canMakeStatue: 1, wire_expression2_propcore_sents_whitelist: 0,
  wire_expression2_propcore_sents_enabled: 1, wire_expression2_propcore_canMakeUnbreakable: 1, sbox_persist: 0
});
const DISSOLVE_TYPES = Object.freeze({
  ENTITY_DISSOLVE_NORMAL: 0, ENTITY_DISSOLVE_ELECTRICAL: 1, ENTITY_DISSOLVE_ELECTRICAL_LIGHT: 2, ENTITY_DISSOLVE_CORE: 3
});
/** Actions that work without physics. */
const WITHOUT_PHYSICS = new Set([
  "delete", "parent", "deparent", "solid", "shadow", "draw", "use", "pos", "ang", "manipulate", "noDupe", "dissolve"
]);

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export function registerPropCore(registry) {
  const e2 = registry.__e2, { world } = registry, { clock, constraints: graph, convars, entities } = world;
  for (const [name, value] of Object.entries(CONVARS)) convars.define(name, value, { type: "number" });
  for (const [name, value] of Object.entries(DISSOLVE_TYPES)) e2.registerConstant(name, value);
  const limits = new WeakMap(); // player -> { count, until }: props of this second
  const lastActions = new WeakMap(); // entity or bone -> name of an action -> when it was
  const remembered = new WeakMap(); // entity -> what functions here have changed of it, which does nothing in our world
  let propCount = 0;

  const getOwn = (ent) => {
    if (!remembered.has(ent)) remembered.set(ent, { friction: 1, elasticity: 1, material: "default", parentedAt: -Infinity });
    return remembered.get(ent);
  };

  e2.registerCallback("construct", ({ data }) => {
    data.props = { hasUndo: true, spawned: new Map(), tracked: new Set() };
  });
  e2.registerCallback("destruct", ({ data }) => {
    for (const [ent, hasUndo] of data.props?.spawned ?? []) if (!hasUndo) removeEntity(world, ent);
  });

  // What PropCore of the original gives other files

  /** PropCore.ValidAction(): each action works only once in a tick for an entity. @param {object|null} [target] a bone, it has its own actions */
  const isAllowed = (state, ent, action = null, target = ent) => {
    if (!isValidEntity(ent)) return state.throw(ENTITY, false);
    if (!isEntityOwner(state, ent)) return state.throw("You do not own this entity!", false);
    if (ent.isPlayer) return state.throw("You cannot modify players", false);
    if (action) {
      if (!WITHOUT_PHYSICS.has(action) && !hasPhysics(ent)) return state.throw("Invalid physics object!", false);
      if (!lastActions.has(target)) lastActions.set(target, new Map());
      const actions = lastActions.get(target), now = clock.timeMs;
      if (actions.get(action) === now) return state.throw("You can only perform one type of action per tick!", false);
      actions.set(action, now);
    }
    return canUseCore(state);
  };
  const canUseCore = (state) => {
    const level = convars.getNumber("sbox_E2_PropCore");
    return level === 2 || (level === 1 && Boolean(getChipOwner(registry, state)?.admin));
  };
  const getLimit = (state) => {
    const ply = getChipOwner(registry, state), now = clock.nowSec();
    if (!(now < limits.get(ply)?.until)) limits.set(ply, { count: 0, until: now + 1 });
    return limits.get(ply);
  };
  const isWithinLimits = (state) => {
    const max = Math.trunc(convars.getNumber("sbox_E2_maxProps"));
    return (max <= 0 || propCount < max) && getLimit(state).count < Math.trunc(convars.getNumber("sbox_E2_maxPropsPerSecond"));
  };

  /** PropCore.CreateProp() */
  const createProp = (state, model, pos, angles, isFrozen, seat = null) => {
    if (!isWithinLimits(state)) return state.throw("Prop limit reached! (cooldown or max)", null);
    if (!isModel(model)) return null;
    if (seat !== null && !SEAT_TYPES.has(seat)) return state.throw(`Seat type '${seat}' is invalid`, null);
    const { entity, data: { props } } = state;
    const ent = spawnEntity(world, { className: seat === null ? PROP_CLASS : SEAT_CLASS, model, pos: clampToMap(toTriple(pos)), angles, ownerId: entity.ownerId });
    if (isFrozen > 0) setFrozen(ent, true);

    // In the game the player can undo what a chip has made. Here it goes with the chip, but not when it gets another code
    const removeWithChip = () => entities.remove(ent);
    entity.onRemove?.add(removeWithChip);
    ent.onRemove.add(() => {
      entity.onRemove?.delete(removeWithChip);
      props.spawned.delete(ent);
      propCount -= 1;
    });
    props.spawned.set(ent, props.hasUndo);
    propCount += 1;
    getLimit(state).count += 1;
    return ent;
  };
  const getPlaceAbove = ({ entity }) => add(entity.pos, scale(toWorldAxis(entity, [0, 0, 1]), SPAWN_HEIGHT));

  // Making props

  for (const [params, getPlace] of [
    ["n", (state) => [getPlaceAbove(state), state.entity.angles]],
    ["v,n", ({ entity }, pos) => [pos, entity.angles]],
    ["a,n", (state, angles) => [getPlaceAbove(state), angles]],
    ["v,a,n", (_state, pos, angles) => [pos, angles]]
  ]) {
    const spawn = (state, model, args) => createProp(state, model, ...getPlace(state, ...args), args.at(-1));
    registerFunction(registry, `propSpawn(s,${params})`, (state, [model, ...args]) => spawn(state, model, args), 40, "e");
    registerFunction(registry, `propSpawn(e,${params})`, (state, [template, ...args]) =>
      (isValidEntity(template) ? spawn(state, template.model, args) : null), 40, "e");
  }
  const createSeat = (state, model, pos, angles, isFrozen, seat = DEFAULT_SEAT) =>
    createProp(state, model || DEFAULT_SEAT_MODEL, pos, angles, isFrozen, seat || DEFAULT_SEAT);
  registerFunction(registry, "seatSpawn(s,n)", (state, [model, isFrozen]) =>
    createSeat(state, model, getPlaceAbove(state), state.entity.angles, isFrozen), 50, "e");
  for (const params of ["s,v,a,n", "s,v,a,n,s"]) registerFunction(registry, `seatSpawn(${params})`, (state, args) => createSeat(state, ...args), 50, "e");

  registerFunction(registry, "propSpawnEffect(n)", () => {}, 1); // nobody sees it
  registerFunction(registry, "propSpawnUndo(n)", ({ data }, [hasUndo]) => {
    data.props.hasUndo = hasUndo !== 0;
  }, 1);
  registerFunction(registry, "propCanCreate()", (state) => (isWithinLimits(state) ? 1 : 0), 1, "n");

  // Entities of other addons: none of them is there

  for (const params of ["s", "s,v", "s,t", "s,v,t", "s,v,a", "s,v,a,t", "s,v,a,n", "s,v,a,n,t"]) {
    registerFunction(registry, `sentSpawn(${params})`, (state, [className]) => {
      if (convars.getNumber("wire_expression2_propcore_sents_enabled") === 0) {
        return state.throw("Sent spawning is disabled by server! (wire_expression2_propcore_sents_enabled)", null);
      }
      if (!isWithinLimits(state)) return state.throw("Prop limit reached! (cooldown or max)", null);
      return state.throw(`Sent class '${className}' is not registered nor in entity tab!`, null);
    }, 150, "e");
  }
  registerFunction(registry, "sentGetWhitelisted()", () => [], 25, "r");
  const defineData = (sig, cost, ret) =>
    registerFunction(registry, sig, (state, [className]) => {
      state.throw(`No class '${className}' found in sent registry`);
      return ret === "t" ? createE2Table() : "";
    }, cost, ret);
  defineData("sentGetData(s)", 30, "t");
  defineData("sentGetData(s,s)", 10, "t");
  for (const [name, plural] of [["Type", "Types"], ["DefaultValue", "DefaultValues"], ["Description", "Descriptions"]]) {
    defineData(`sentGetData${plural}(s)`, 25, "t");
    defineData(`sentGetData${name}(s,s)`, 5, "s");
  }
  registerFunction(registry, "sentCanCreate()", (state) => (isWithinLimits(state) ? 1 : 0), 5, "n");
  registerFunction(registry, "sentCanCreate(s)", () => 0, 5, "n");
  const readSwitch = (sig, name) => registerFunction(registry, sig, () => (convars.getNumber(name) !== 0 ? 1 : 0), 1, "n");
  readSwitch("sentIsWhitelist()", "wire_expression2_propcore_sents_whitelist");
  readSwitch("sentIsEnabled()", "wire_expression2_propcore_sents_enabled");

  // Changing entities

  /** A function for entities that isAllowed() lets a chip change. */
  const define = (sig, cost, action, run) =>
    registerMethod(registry, "entity", sig, (state, [ent, ...args]) => {
      if (isAllowed(state, ent, action)) run(ent, ...args, state);
    }, cost);
  const defineGetter = (sig, cost, ret, getFallback, run) =>
    registerMethod(registry, "entity", sig, (state, [ent]) => (isValidEntity(ent) ? run(ent, state) : state.throw(ENTITY, getFallback())), cost, ret);

  const remove = (ent) => removeEntity(world, ent);
  define("propDelete()", 10, "delete", remove);
  define("propBreak()", 10, "break", remove);
  const dissolve = (ent) => clock.createTimer(DISSOLVE_TIME, () => isValidEntity(ent) && remove(ent));
  for (const params of ["", "n", "n,n"]) define(`propDissolve(${params})`, 10, "dissolve", dissolve);
  const removeAll = (state, list) => {
    const own = list.filter((ent) => isValidEntity(ent) && isEntityOwner(state, ent) && !ent.isPlayer);
    own.forEach(remove);
    state.prf += own.length;
    return own.length;
  };
  const isEntity = (value) => typeof value === "object" && value !== null && "entIndex" in value;
  registerMethod(registry, "table", "propDelete()", (state, [{ s, n }]) =>
    removeAll(state, [...Object.values(s), ...Object.values(n)].filter(isEntity)), 30, "n");
  registerMethod(registry, "array", "propDelete()", (state, [list]) => removeAll(state, list.filter(isEntity)), 30, "n");
  registerFunction(registry, "propDeleteAll()", ({ data }) => {
    for (const ent of data.props.spawned.keys()) remove(ent);
    data.props.spawned.clear();
  }, 30);

  defineGetter("canMakeUnbreakable()", 10, "n", () => 0, (ent) =>
    (convars.getNumber("wire_expression2_propcore_canMakeUnbreakable") !== 0 && ent.className === PROP_CLASS ? 1 : 0));
  registerMethod(registry, "entity", "propMakeBreakable(n)", (state, [ent]) => { // nothing is damaged here
    if (convars.getNumber("wire_expression2_propcore_canMakeUnbreakable") === 0) {
      return state.throw("Making unbreakable is disabled by server! (wire_expression2_propcore_canMakeUnbreakable)");
    }
    return isAllowed(state, ent, "makeUnbreakable") && ent.className !== PROP_CLASS ? state.throw("This entity can not be made unbreakable!") : undefined;
  }, 10);
  defineGetter("propIsBreakable()", 10, "n", () => 0, (ent) => (ent.health > 0 ? 1 : 0));

  define("use()", 10, "use", (ent, state) => {
    const ply = getChipOwner(registry, state);
    if (ply) world.players.useEntity(ply, ent);
  });

  const canMark = (ent, state) => !ent.notDupeable || getOwn(ent).markedBy === state.entity.ownerId;
  defineGetter("propIsDupeable()", 1, "n", () => 0, (ent) => (ent.notDupeable ? 0 : 1));
  defineGetter("propCanSetDupeable()", 1, "n", () => 0, (ent, state) => (canMark(ent, state) ? 1 : 0));
  define("propNoDupe(n)", 2, "noDupe", (ent, isNot, state) => {
    if (!canMark(ent, state)) return state.throw(`Can't mark this entity as ${isNot !== 0 ? "un" : ""}dupeable!`);
    getOwn(ent).markedBy = state.entity.ownerId;
    ent.notDupeable = isNot !== 0;
  });

  const freeze = (ent, isFrozen) => {
    if (!("freeAfterStatic" in getOwn(ent))) setFrozen(ent, isFrozen !== 0);
  };
  const setNotSolid = (ent, isNot) => {
    if (hasPhysics(ent)) ent.solid = isNot !== 0 ? SOLID_TYPES.SOLID_NONE : SOLID_TYPES.SOLID_VPHYSICS;
  };
  const setGravity = (ent, hasGravity) => {
    ent.gravity = hasGravity !== 0;
  };
  define("propManipulate(v,a,n,n,n)", 10, "manipulate", (ent, pos, angles, isFrozen, hasGravity, isNotSolid) => {
    setPos(world, ent, pos);
    setAngles(world, ent, angles);
    if (!hasPhysics(ent)) return;
    freeze(ent, isFrozen);
    setGravity(ent, hasGravity);
    setNotSolid(ent, isNotSolid);
  });
  define("propFreeze(n)", 10, "freeze", freeze);
  define("propNotSolid(n)", 10, "solid", setNotSolid);
  define("propGravity(n)", 10, "gravity", setGravity);
  define("propDraw(n)", 10, "draw", (ent, isDrawn) => {
    ent.noDraw = isDrawn === 0;
  });
  for (const [sig, action] of [["propShadow(n)", "shadow"], ["propSleep(n)", "sleep"], ["propDrag(n)", "drag"], ["propSetBuoyancy(n)", "buoyancy"]]) {
    define(sig, 10, action, () => {});
  }
  const setInertia = (ent, inertia) => {
    const values = toTriple(inertia);
    if (values.some(Boolean)) ent.inertia = values;
  };
  define("propInertia(v)", 10, "inertia", setInertia);
  define("propSetFriction(n)", 10, "friction", (ent, friction) => {
    getOwn(ent).friction = clamp(friction, -1000, 1000);
  });
  defineGetter("propGetFriction()", 10, "n", () => 0, (ent) => getOwn(ent).friction);
  define("propSetElasticity(n)", 10, "elasticity", (ent, elasticity) => {
    getOwn(ent).elasticity = clamp(elasticity, -1000, 1000);
  });
  registerMethod(registry, "entity", "propGetElasticity()", (state, [ent]) => (isAllowed(state, ent, "elasticity") ? getOwn(ent).elasticity : 0), 10, "n");
  define("propMakePersistent(n)", 10, "persist", () => {}); // there is no map to keep it for
  define("propPhysicalMaterial(s)", 10, "physprop", (ent, material) => {
    getOwn(ent).material = material;
  });
  defineGetter("propPhysicalMaterial()", 10, "s", () => "", (ent) => (hasPhysics(ent) ? getOwn(ent).material : ""));
  define("propSetVelocity(v)", 10, "velocitynxt", setVelocity);
  define("propSetVelocityInstant(v)", 10, "velocityins", setVelocity);
  define("propSetAngVelocity(v)", 10, "angvel", setAngleVelocity);
  define("propSetAngVelocityInstant(v)", 10, "angvelinst", setAngleVelocity);
  define("propStatic(n)", 10, "static", (ent, isStatic) => {
    const own = getOwn(ent), wasStatic = "freeAfterStatic" in own;
    if (isStatic !== 0 && !wasStatic) {
      own.freeAfterStatic = !ent.frozen;
      setFrozen(ent, true);
    } else if (isStatic === 0 && wasStatic) {
      if (own.freeAfterStatic) setFrozen(ent, false);
      delete own.freeAfterStatic;
    }
  });

  // Bones, see bone.js

  const defineBone = (sig, cost, action, run) =>
    registerMethod(registry, "bone", sig, (state, [bone, ...args]) => {
      const ent = getBoneEntity(bone);
      if (!ent) return state.throw("Invalid bone!");
      if (!action || isAllowed(state, ent, action, bone)) run(ent, ...args, state);
      return undefined;
    }, cost);
  defineBone("boneManipulate(v,a,n,n,n)", 10, "manipulate", (ent, pos, angles, isFrozen, hasGravity) => {
    setPos(world, ent, pos);
    setAngles(world, ent, angles);
    setFrozen(ent, isFrozen !== 0);
    setGravity(ent, hasGravity);
  });
  defineBone("boneFreeze(n)", 10, null, (ent, isFrozen) => setFrozen(ent, isFrozen !== 0));
  for (const sig of ["setCollisions(n)", "setDrag(n)", "setBuoyancy(n)"]) defineBone(sig, 30, null, () => {});
  defineBone("setInertia(v)", 30, null, setInertia);
  defineBone("setVelocity(v)", 30, "velocitynxt", setVelocity);
  defineBone("setVelocityInstant(v)", 30, "velocityins", setVelocity);
  defineBone("setAngVelocity(v)", 30, "angvelnxt", setAngleVelocity);
  // The original gives these two the bone instead of its entity, so they fail in the game too
  for (const sig of ["setPhysicalMaterial(s)", "setAngVelocityInstant(v)"]) {
    defineBone(sig, 30, null, (_ent, _value, state) => state.forceThrow("attempt to call method 'IsPlayer' (a nil value)"));
  }
  defineBone("setPos(v)", 20, "pos", (ent, pos) => setPos(world, ent, pos));
  defineBone("setAng(a)", 20, "ang", (ent, angles) => setAngles(world, ent, angles));

  // Places

  define("setPos(v)", 20, "pos", (ent, pos) => setPos(world, ent, pos));
  define("reposition(v)", 20, "pos", (ent, pos) => setPos(world, ent, pos));
  define("setLocalPos(v)", 20, "pos", (ent, pos) => setLocalPos(world, ent, pos));
  define("setAng(a)", 20, "ang", (ent, angles) => setAngles(world, ent, angles));
  define("rerotate(a)", 20, "ang", (ent, angles) => setAngles(world, ent, angles));
  define("setLocalAng(a)", 20, "ang", (ent, angles) => setLocalAngles(world, ent, angles));

  // Ragdolls: an entity has one bone, so these move all of it

  registerMethod(registry, "entity", "makeStatue(n)", (state, [ent, isOn]) => {
    if (convars.getNumber("sbox_E2_canMakeStatue") === 0 || !isAllowed(state, ent, "statue") || isOn === 0) return undefined;
    return state.throw("You can only makeStatue on ragdolls!");
  }, 5000);
  define("ragdollFreeze(n)", 60, "freeze", (ent, isFrozen) => setFrozen(ent, isFrozen !== 0));
  registerMethod(registry, "entity", "ragdollGetAng()", (state, [ent]) => {
    if (!isAllowed(state, ent)) return NO_VECTOR();
    return hasPhysics(ent) ? [...ent.angles] : state.throw("Tried to use entity without physics", NO_VECTOR());
  }, 5, "a");
  define("ragdollSetPos(v)", 150, "pos", (ent, pos) => setPos(world, ent, pos));
  define("ragdollSetAng(a)", 150, "rot", (ent, angles) => setAngles(world, ent, angles));
  registerMethod(registry, "entity", "ragdollGetPose()", (state, [ent]) => {
    const pose = createE2Table();
    if (!hasPhysics(ent)) return state.throw(ENTITY, pose);
    const bone = createE2Table();
    Object.assign(bone.n, { 1: makeVec(), 2: new Angle([0, 0, 0]) });
    Object.assign(bone.ntypes, { 1: "v", 2: "a" });
    bone.size = 2;
    Object.assign(pose.n, { 0: bone });
    Object.assign(pose.ntypes, { 0: "t" });
    Object.assign(pose.s, { _origina: new Angle(ent.angles) });
    Object.assign(pose.stypes, { _origina: "a" });
    pose.size = 2;
    return pose;
  }, 150, "t");
  const setPose = (ent, pose, isRotated, state) => {
    if (pose.size === 0) return;
    state.prf += pose.size * 2;
    const origin = { pos: ent.pos, angles: isRotated ? ent.angles : toTriple(pose.stypes._origina === "a" ? pose.s._origina : null) };
    const place = pose.n[0];
    if (pose.ntypes[0] !== "t") return;
    placeEntity(world, ent, { pos: entityToWorld(origin, toTriple(place.n[1])), angles: toWorldAngles(origin, toTriple(place.n[2])) });
  };
  define("ragdollSetPose(t,n)", 150, "pose", (ent, pose, isRotated, state) => setPose(ent, pose, isRotated !== 0, state));
  define("ragdollSetPose(t)", 150, "pose", (ent, pose, state) => setPose(ent, pose, true, state));

  // Parents

  const countParents = (ent) => (ent ? 1 + countParents(graph.getParent(ent, entities)) : 0);
  const countChildren = (ent) => 1 + Math.max(0, ...graph.getChildren(ent, entities).map(countChildren));
  const defineParent = (sig) =>
    registerMethod(registry, "entity", sig, (state, [ent, target]) => {
      if (!isAllowed(state, ent, "parent")) return state.throw("You do not have permission to parent to this prop!");
      if (!isValidEntity(target)) return state.throw("Target prop is invalid.");
      if (!isEntityOwner(state, target)) return state.throw("You do not own the target prop!");
      const own = getOwn(ent), now = clock.nowSec();
      if (now < own.parentedAt + PARENT_DELAY) return state.throw("You are parenting too fast!");
      own.parentedAt = now;
      if (ent === target) return state.throw("You cannot parent a prop to itself");
      if (countParents(target) + countChildren(ent) > MAX_PARENTS) return state.throw("Parenting chain of entities can't exceed 16 or crash may occur");
      graph.setParent(ent, target);
      return undefined;
    }, 20);
  defineParent("parentTo(e)");
  defineParent("parentToAttachment(e,s)"); // no model has an attachment
  for (const name of ["deparent", "parentTo"]) define(`${name}()`, 5, "deparent", (ent) => graph.removeParent(ent));

  // Faces of models

  for (const [sig, cost] of [
    ["setEyeTarget(v)", 10], ["setFlexWeight(n,n)", 10], ["setEyeTargetLocal(v)", 30], ["setEyeTargetWorld(v)", 30], ["setFlexScale(n)", 20]
  ]) define(sig, cost, null, () => {});
  registerMethod(registry, "entity", "setFlexWeight(s,n)", () => {}, 20);

  registerCollisions(registry);
}

/** Nothing collides in our world, but chips made for the game have to compile, and can ask for it. */
function registerCollisions(registry) {
  const e2 = registry.__e2;
  e2.registerType("collision", "xcd");
  e2.registerEvent("entityCollision", [
    { name: "Entity", type: "e" },
    { name: "HitEntity", type: "e" },
    { name: "CollisionData", type: "xcd" }
  ]);

  const define = (sig, cost, ret, getFallback) =>
    registerMethod(registry, "collision", sig, (state) => state.throw(NO_COLLISION, getFallback()), cost, ret);
  define("toTable()", 20, "t", createE2Table);
  for (const name of [
    "hitPos", "pos", "position", "ourOldVelocity", "entityOldVelocity", "theirOldVelocity", "hitEntityOldVelocity", "hitNormal", "hitSpeed",
    "ourNewVelocity", "entityNewVelocity", "theirNewVelocity", "hitEntityNewVelocity", "ourOldAngularVelocity", "entityOldAngularVelocity",
    "theirOldAngularVelocity", "hitEntityOldAngularVelocity"
  ]) define(`${name}()`, 5, "v", NO_VECTOR);
  for (const name of ["speed", "ourSurfaceProps", "entitySurfaceProps", "theirSurfaceProps", "hitEntitySurfaceProps", "deltaTime"]) {
    define(`${name}()`, 2, "n", () => 0);
  }
  define("hitEntity()", 2, "e", () => null);

  // A chip can track an entity, but never hears of anything
  const track = (state, ent) => {
    const { tracked } = state.data.props;
    if (!isValidEntity(ent)) return state.throw("Attempting to track collisions for an invalid entity", 0);
    if (tracked.has(ent)) return state.throw("Attempting to track collisions for an already tracked entity", 0);
    tracked.add(ent);
    return 1;
  };
  registerFunction(registry, "trackCollision(e)", (state, [ent]) =>
    (e2.hasEventHandler(state, "entityCollision") ? track(state, ent) : state.forceThrow("event entityCollision(eexcd) is needed to use trackCollision(e)!")), 20, "n");
  registerFunction(registry, "trackCollision(e,f)", (state, [ent, callback]) => {
    const params = callback?.arg_sig || "void";
    return params === "eexcd" ? track(state, ent) : state.forceThrow(`Collision callback expecting arguments (eexcd), got (${params})`);
  }, 20, "n");
  registerFunction(registry, "isTrackingCollision(e)", (state, [ent]) => {
    if (!isValidEntity(ent)) return state.throw("Attempting to check tracking of collisions for an invalid entity", 0);
    return state.data.props.tracked.has(ent) ? 1 : 0;
  }, 5, "n");
  registerFunction(registry, "stopTrackingCollision(e)", (state, [ent]) => {
    if (!isValidEntity(ent)) return state.throw("Attempting to stop tracking collisions for an invalid entity");
    return state.data.props.tracked.delete(ent) ? undefined : state.throw("Attempting to stop tracking collisions for an untracked entity");
  }, 5);
}
