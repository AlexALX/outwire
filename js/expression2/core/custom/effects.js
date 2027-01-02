// js/expression2/core/custom/effects.js
// Port of custom/effects.lua. Nothing draws effects here, so this only checks what a chip does with them and keeps their limit.

import { registerFunction, registerMethod } from "../init.js";
import { isValidEntity } from "../../../world/entities.js";

const BLACKLIST = new Set(["dof_node"]);
// What can be set: name -> type
const FIELDS = Object.freeze({
  Origin: "v", Start: "v", Magnitude: "n", Angles: "a", Scale: "n", Entity: "e", Normal: "v", SurfaceProp: "n", Radius: "n", MaterialIndex: "n",
  HitBox: "n", Flags: "n", EntIndex: "n", DamageType: "n", Color: "n", Attachment: "n"
});

/** CEffectData of the game. */
class Effect {
  values = {};
}

export function registerEffectsLib(registry) {
  const e2 = registry.__e2, { clock, convars } = registry.world;
  convars.define("wire_expression2_effect_burst_max", 4, { type: "number" });
  convars.define("wire_expression2_effect_burst_rate", 0.1, { type: "number" });
  e2.registerType("effect", "xef", null, (value) => !(value instanceof Effect));
  e2.registerCallback("construct", ({ data }) => {
    data.effects = { left: Math.trunc(convars.getNumber("wire_expression2_effect_burst_max")), timer: null };
  });
  const stopTimer = ({ data: { effects } }) => {
    effects?.timer?.remove();
  };
  e2.registerCallback("destruct", stopTimer);

  const isAllowed = ({ data }) => data.effects.left >= 0;
  const count = (state) => {
    const { effects } = state.data;
    effects.left -= 1;
    effects.timer ??= clock.createTimer(convars.getNumber("wire_expression2_effect_burst_rate") * 1000, () => {
      effects.left += 1;
      if (effects.left !== Math.trunc(convars.getNumber("wire_expression2_effect_burst_max"))) return;
      stopTimer(state);
      effects.timer = null;
    }, Infinity);
  };

  registerFunction(registry, "effect()", () => new Effect(), 1, "xef");
  for (const [name, type] of Object.entries(FIELDS)) {
    registerMethod(registry, "xef", `set${name}(${type})`, (state, [effect, value]) => {
      if (!effect) return state.throw("Invalid effect!", null);
      if (type === "e" && !isValidEntity(value)) return state.throw("Invalid entity!", null);
      effect.values[name] = value;
      return effect;
    }, 1, "xef");
  }
  registerMethod(registry, "xef", "play(s)", (state, [effect, name]) => {
    if (!effect) return state.throw("Invalid effect!");
    if (!isAllowed(state)) return state.throw("Effect play() burst limit reached!");
    return BLACKLIST.has(name.toLowerCase()) ? state.throw("This effect is blacklisted!") : count(state);
  }, 1);
  registerFunction(registry, "effectCanPlay()", (state) => (isAllowed(state) ? 1 : 0), 1, "n");
  registerFunction(registry, "effectCanPlay(s)", (state, [name]) => (isAllowed(state) && !BLACKLIST.has(name) ? 1 : 0), 1, "n");
}
