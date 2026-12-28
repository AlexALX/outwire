import { isValidEntity } from "../../world/entities.js";
import { registerFunction, registerMethod } from "./init.js";

/**
 * Tables sent to other chips, which get them in "event remote" at once. As in
 * Wiremod the table is not copied: both chips work with the same one.
 */
export function registerRemoteLib(registry) {
  const e2 = registry.__e2;

  e2.registerEvent("remote", [
    { name: "Sender", type: "e" },
    { name: "Player", type: "e" },
    { name: "Payload", type: "t" }
  ]);

  const createEventArgs = (state, payload) => {
    const player = registry.world.players?.getById(1) ?? registry.world.localPlayer ?? null;
    return [state.entity, player, payload];
  };

  registerMethod(registry, "e", "sendRemoteEvent(t)", (state, [ent, payload]) => {
    if (!isValidEntity(ent)) return state.throw("Invalid entity!");
    if (ent.className !== "gmod_wire_expression2") return state.throw("Expected an E2 chip, got Entity");
    ent.context?.chip.executeEvent("remote", createEventArgs(state, payload));
  }, 100, "");

  registerFunction(registry, "broadcastRemoteEvent(t)", (state, [payload]) => {
    e2.triggerEvent("remote", createEventArgs(state, payload), state);
  }, 200, "");
}
