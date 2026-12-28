// js/expression2/core/compat.js
// Port of compat.lua: old functions that are only here for old chips.

import { isValidEntity } from "../../world/entities.js";
import { registerFunction, registerMethod } from "./init.js";
import { add, cross, scale, sub, toTriple } from "../../libs/transform.js";

const MAX_FORCE = 50000000; // WireLib.clampForce()
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const clampForce = (force) => toTriple(force).map((v) => clamp(v, -MAX_FORCE, MAX_FORCE));

export function registerCompatLib(registry) {
  // number:team*() are the functions of player.js
  for (const [name, ret] of [
    ["teamName", "s"], ["teamScore", "n"], ["teamPlayers", "n"], ["teamDeaths", "n"], ["teamFrags", "n"]
  ]) {
    registerMethod(registry, "number", `${name}()`, registry.functions[`${name}(n)`].fn, 10, ret);
  }

  registerFunction(registry, "setColor(n,n,n)", (state, color) => {
    const [r, g, b] = color.map((value) => clamp(value, 0, 255));
    state.entity.color = { r, g, b, a: 255 };
  }, 10);

  // There is no physics engine: a force changes the speed of the chip at once
  const push = (sig, action) =>
    registerFunction(registry, sig, (state, args) => {
      const chip = state.entity;
      if (isValidEntity(chip) && !chip.frozen) action(chip, ...args.map(clampForce));
    }, 30);
  const turn = (chip, torque, factor) => {
    chip.angVel = add(chip.angVel, scale(clampForce(torque), factor / chip.mass));
  };
  push("applyForce(v)", (chip, force) => {
    chip.vel = add(chip.vel, scale(force, 0.05 / chip.mass));
  });
  push("applyOffsetForce(v,v)", (chip, force, pos) => {
    chip.vel = add(chip.vel, scale(force, 0.05 / chip.mass));
    turn(chip, cross(sub(pos, chip.pos), force), 0.01);
  });
  push("applyAngForce(a)", (chip, force) => turn(chip, force, 0.05));
  push("applyTorque(v)", (chip, torque) => turn(chip, torque, 0.05));

  registerMethod(registry, "entity", "height()", (state, [ent]) =>
    isValidEntity(ent) ? ent.boundsMax[2] - ent.boundsMin[2] : state.throw("Invalid entity!", 0), 10, "n");
}
