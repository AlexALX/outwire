// js/expression2/core/compat.js
// Port of compat.lua: old functions that are only here for old chips.

import { isValidEntity } from "../../world/entities.js";
import { applyAngForce, applyForce, applyForceOffset, applyTorque, hasPhysics } from "../../world/entity_methods.js";
import { registerFunction, registerMethod } from "./init.js";

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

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

  const push = (sig, action) =>
    registerFunction(registry, sig, ({ entity }, args) => {
      if (hasPhysics(entity)) action(entity, ...args);
    }, 30);
  push("applyForce(v)", applyForce);
  push("applyOffsetForce(v,v)", applyForceOffset);
  push("applyAngForce(a)", applyAngForce);
  push("applyTorque(v)", applyTorque);

  registerMethod(registry, "entity", "height()", (state, [ent]) =>
    isValidEntity(ent) ? ent.boundsMax[2] - ent.boundsMin[2] : state.throw("Invalid entity!", 0), 10, "n");
}
