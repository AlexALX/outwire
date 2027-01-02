// js/expression2/core/custom/constraintcore.js
// Port of custom/constraintcore.lua. Nothing pulls or turns an entity here: a constraint is only known, so that other functions find it. That is why
// everything about its strength and its look is only taken.

import { isEntityOwner } from "../entity.js";
import { registerFunction, registerMethod } from "../init.js";
import { COLLISION_GROUPS, isValidEntity } from "../../../world/entities.js";
import { getBoneEntity } from "../../../world/spawned.js";

const SPECIAL_NAMES = { nocollide: "NoCollide", advballsocket: "AdvBallsocket" };
const readType = (text) => SPECIAL_NAMES[text] ?? text.slice(0, 1).toUpperCase() + text.slice(1).toLowerCase();

export function registerConstraintCore(registry) {
  const { constraints: graph, convars } = registry.world;
  const ropes = new WeakMap(); // entity -> index -> rope or hydraulic of a chip, as ent.E2Data.Ropes
  convars.define("wire_expression2_constraints_cleanup", 0, { type: "number", description: "1: constraints go with the chip that has made them" });
  const shouldCleanUp = () => convars.getNumber("wire_expression2_constraints_cleanup") !== 0;
  registry.__e2.registerCallback("construct", ({ data }) => {
    data.constraints = [];
  });
  registry.__e2.registerCallback("destruct", ({ data }) => {
    for (const con of data.constraints ?? []) graph.removeConstraint(con);
    data.constraints = [];
  });

  const checkEntities = (state, ent1, ent2) => {
    for (const [ent, name] of [[ent1, "entity"], [ent2, "target entity"]]) {
      if (!ent) return state.throw("Invalid entity!", false);
      if (ent.isWorld) continue;
      if (!isValidEntity(ent)) return state.throw(`Invalid ${name}!`, false);
      if (ent.isPlayer) return state.throw("Cannot constrain players!", false);
      if (!isEntityOwner(state, ent)) return state.throw(`You are not the owner of the ${name}!`, false);
    }
    return true;
  };
  const create = (state, type, ent1, ent2) => {
    if (!checkEntities(state, ent1, ent2)) return null;
    const con = graph.constrain(type, ent1, ent2);
    if (!con) return state.throw("Constraint creation failed!", null);
    if (shouldCleanUp()) state.data.constraints.push(con);
    return con;
  };

  const getRopes = (ent) => {
    if (!ropes.has(ent)) ropes.set(ent, new Map());
    return ropes.get(ent);
  };
  /** Ropes and hydraulics have an index of their first entity, and take the place of what was there. */
  const createRope = (state, type, index, ent1, ent2) => {
    if (!checkEntities(state, ent1, ent2)) return;
    const list = getRopes(ent1);
    if (list.has(index)) graph.removeConstraint(list.get(index));
    list.delete(index);
    const con = create(state, type, ent1, ent2);
    if (con) list.set(index, con);
  };

  registerFunction(registry, "enableConstraintUndo(n)", () => {}, 1);

  /** The two entities of a function: all of its arguments that are one, or a bone of one. */
  const getEntities = (params, args) =>
    params.flatMap((param, i) => (param === "b" ? [getBoneEntity(args[i])] : param === "e" ? [args[i]] : []));
  const define = (name, type, signatures) => {
    for (const sig of signatures) {
      const params = sig.split(","), isRope = params[0] === "n";
      registerFunction(registry, `${name}(${sig})`, (state, args) => {
        const entities = getEntities(params, args);
        if (!isRope) return void create(state, type, ...entities);
        // With an entity and a bone the original takes the number of the bone as the index
        createRope(state, type, params[1] === "e" && params[3] === "b" ? 0 : args[0], ...entities);
      }, 30);
    }
  };
  define("axis", "Axis", ["e,v,e,v", "e,v,e,v,n", "e,v,e,v,n,v"]);
  define("ballsocket", "Ballsocket", ["e,v,e"]);
  define("ballsocket", "AdvBallsocket", ["e,v,e,n", "e,v,e,v,v,v", "e,v,e,v,v,v,n"]);
  define("weldAng", "AdvBallsocket", ["e,v,e"]);
  const LOOKS = ["n", "n,n,n,s,n,n", "n,n,n,s,n,n,v"];
  define("hydraulic", "Elastic", [
    ...["n,e,v,b,v", "n,b,v,b,v", "n,e,v,e,v"].flatMap((ends) => LOOKS.map((look) => `${ends},${look}`)), "n,e,v,e,v,n,n,s,n,n"
  ]);
  define("winch", "Elastic", ["n,e,v,e,v,n"]);
  define("rope", "Rope", [
    ...["n,e,v,b,v", "n,b,v,b,v", "n,e,v,e,v"].flatMap((ends) => [ends, `${ends},n,n,s,n,v`]), "n,e,v,e,v,n,n,s", "n,e,v,e,v,n,n,s,n"
  ]);
  define("slider", "Slider", [...["e,v,b,v", "b,v,b,v", "e,v,e,v"].flatMap((ends) => [ends, `${ends},n,s,v`]), "e,v,e,v,n"]);
  define("noCollide", "NoCollide", ["e,e"]);
  define("weld", "Weld", ["e,e"]);

  for (const [own, name] of [["e", "entity"], ["b", "bone"]]) {
    for (const other of ["e", "b"]) {
      for (const [sig, type] of [[`noCollide(${other})`, "NoCollide"], [`weld(${other})`, "Weld"], [`weld(${other},n,n)`, "Weld"]]) {
        registerMethod(registry, name, sig, (state, args) => void create(state, type, ...getEntities([own, other], args)), 30);
      }
    }
  }

  registerFunction(registry, "noCollideAll(e,n)", (state, [ent, isOn]) => {
    if (!isValidEntity(ent)) return state.throw("Invalid entity!");
    if (!isEntityOwner(state, ent)) return state.throw("You do not own this prop!");
    ent.collisionGroup = isOn === 0 ? COLLISION_GROUPS.COLLISION_GROUP_NONE : COLLISION_GROUPS.COLLISION_GROUP_WORLD;
  }, 30);

  // How long and how strong a rope is changes nothing here
  for (const sig of ["setLength(n,n)", "setConstant(n,n)", "setConstant(n,n,n)", "setDamping(n,n)"]) registerMethod(registry, "entity", sig, () => {}, 5);

  const defineBreak = (sig, findBroken) =>
    registerMethod(registry, "entity", sig, (state, [ent, ...args]) => {
      if (!isValidEntity(ent)) return state.throw("Invalid entity!");
      if (!isEntityOwner(state, ent)) return state.throw("You do not own this prop!");
      for (const con of findBroken(graph.constraints.filter(({ ents }) => ents.includes(ent)), ...args)) graph.removeConstraint(con);
    }, 5);
  defineBreak("constraintBreak()", (list) => list);
  defineBreak("constraintBreak(e)", (list, other) => list.filter(({ ents }) => ents.includes(other)));
  defineBreak("constraintBreak(s)", (list, type) => list.filter((con) => con.type === readType(type)));
  defineBreak("constraintBreak(s,e)", (list, type, other) => list.filter((con) => con.type === readType(type) && con.ents.includes(other)).slice(0, 1));
}
