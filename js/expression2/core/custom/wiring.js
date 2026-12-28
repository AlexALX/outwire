// js/expression2/core/custom/wiring.js
// Port of custom/wiring.lua: wires, wirelinks and links between entities of the circuit.
import { isEntityOwner } from "../entity.js";
import { isValidEntity } from "../../../world/entities.js";
import { registerMethod } from "../init.js";
import { getInputSource, getPortNames, getPortType, toE2Array } from "../../../wire/wirelib.js";

const NO_TRIGGER = Object.freeze({ all: false, vars: {} });
const WIRE_MATERIALS = new Set([
  "cable/rope", "cable/cable2", "cable/xbeam", "cable/redlaser", "cable/blue_elec", "cable/physbeam",
  "cable/hydra", "arrowire/arrowire", "arrowire/arrowire2"
]);

/** A chip that changes its own wires is not executed by the new value of its input. */
function withoutTrigger(state, change) {
  const { ports } = state.chip;
  const { trigger } = ports;
  ports.trigger = NO_TRIGGER;
  try {
    return change();
  } finally {
    ports.trigger = trigger;
  }
}

export function registerWiringLib(registry) {
  const getCircuit = () => registry.world.entities.circuit;
  const define = (name, cost, ret, fn) => registerMethod(registry, "entity", name, fn, cost, ret);

  const createWire = (state, ent, source, input, output) => {
    if (!getPortType(ent, "inputs", input) || !getPortType(source, "outputs", output)) return 0;
    const old = getInputSource(registry, ent, input);
    if (old?.ent === source && old.port === output) return 0;
    // Without a circuit there are no entities to wire. A wire of another type is not made, but
    // the original returns 1 for it too
    withoutTrigger(state, () => getCircuit()?.createWire(ent, input, source, output));
    return 1;
  };

  define("createWire(e,s,s)", 30, "n", (state, [ent, source, input, output]) => {
    if (!isValidEntity(ent) || !isValidEntity(source)) return 0;
    if (!isEntityOwner(state, ent) || !isEntityOwner(state, source)) return 0;
    return createWire(state, ent, source, input, output);
  });

  // The circuit draws all its wires in the same way: width, color and material do nothing
  define("createWire(e,s,s,n,v,s)", 30, "n", (state, [ent, source, input, output, , , material]) => {
    if (!isValidEntity(ent) || !isValidEntity(source)) {
      return state.throw("One or more invalid entities in createWire!", 0);
    }
    if (!isEntityOwner(state, ent) || !isEntityOwner(state, source)) {
      return state.throw("You do not own one or more of these entities!", 0);
    }
    if (!["", "cable/", "arrowire/"].some((folder) => WIRE_MATERIALS.has(folder + material))) return 0;
    return createWire(state, ent, source, input, output);
  });

  /** A function for an entity of the player, like most of them in the original. */
  const defineOwn = (name, cost, ret, getFallback, fn) =>
    define(name, cost, ret, (state, [ent, ...args]) => {
      if (!isValidEntity(ent)) return state.throw("Invalid entity!", getFallback());
      if (!isEntityOwner(state, ent)) return state.throw("You do not own this entity!", getFallback());
      return fn(state, ent, ...args);
    });

  defineOwn("deleteWire(s)", 30, "n", () => 0, (state, ent, input) => {
    if (!getInputSource(registry, ent, input)) return state.throw("Invalid inputname!", 0);
    withoutTrigger(state, () => getCircuit().deleteWire(ent, input));
    return 1;
  });
  defineOwn("getWireInputs()", 10, "r", () => [], (_state, ent) => toE2Array(getPortNames(ent, "inputs") ?? []));
  defineOwn("getWireOutputs()", 10, "r", () => [], (_state, ent) => toE2Array(getPortNames(ent, "outputs") ?? []));

  defineOwn("wirelink()", 5, "xwl", () => null, (_state, ent) => ent);
  defineOwn("createWirelink()", 5, "xwl", () => null, (_state, ent) => {
    getCircuit()?.createWirelink(ent);
    return ent;
  });

  // Links are for pods, vehicles and such, nothing in our world has them
  const defineLink = (name, message) =>
    define(name, 10, "n", (state, [ent, other]) => {
      if (!isValidEntity(ent) || !isValidEntity(other)) return state.throw("Invalid Entity!", 0);
      if (!isEntityOwner(state, ent) || !isEntityOwner(state, other)) return state.throw("You do not own this entity", 0);
      return state.throw(message, 0);
    });
  defineLink("linkTo(e)", "Entity can't be linked");
  defineLink("unlinkFrom(e)", "Entity can't be unlinked");
  define("clearLinks()", 10, "", (state, [ent]) => {
    if (!isValidEntity(ent)) return state.throw("Invalid Entity!");
    if (!isEntityOwner(state, ent)) return state.throw("You do not own this entity!");
    return state.throw("Entity links cannot be cleared!");
  });
}
