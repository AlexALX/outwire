// js/wire/wire_entity.js
// Entities with inputs and outputs: ENT.Inputs and ENT.Outputs of the game, and what WireLib does with them.

import { Entity } from "../world/entities.js";
import { createDefaultValue } from "./types.js";
import { isListType, SPECIAL_OUTPUTS } from "./wirelib.js";

const PARTS = Object.freeze({ v: ["x", "y", "z"], a: ["p", "y", "r"] });

/** As in Lua: vectors and angles are the same if their numbers are, other objects only if they are one. */
function isSameValue(type, a, b) {
  if (a === b) return true;
  if (!a || !b || !PARTS[type]) return false;
  return PARTS[type].every((key) => typeof a[key] === "number" && a[key] === b[key]);
}

/** Names of ports start with a capital letter, as variables of E2. */
export function normalizePortName(name) {
  const clean = String(name ?? "").trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * An entity that can be wired. For E2 it is also its own wirelink, as in the game.
 *
 * Entities with cells ("Hi-Speed") have the methods readCell(address), which gives a number or null, and
 * writeCell(address, value), which tells if it was written: ENT:ReadCell() and ENT:WriteCell().
 */
export class WireEntity extends Entity {
  #specialOutputs = new Map(); // name -> its port, see SPECIAL_OUTPUTS

  /** @param {object} options see Entity */
  constructor(options) {
    super(options);
    this.inputs = new Map(); // name -> { type, value }
    this.outputs = new Map(); // name -> { type, value }
    this._world = null; // the circuit with its wires, if it is in one
  }

  defineInput(name, type = "n", value = createDefaultValue(type)) {
    this.#definePort("inputs", name, type, value);
  }

  defineOutput(name, type = "n", value = createDefaultValue(type)) {
    this.#definePort("outputs", name, type, value);
  }

  #definePort(kind, name, type, value) {
    const portName = normalizePortName(name);
    if (portName) this[kind].set(portName, { type, value });
  }

  /**
   * WireLib.AdjustInputs() and WireLib.AdjustOutputs(): the ports of this list instead of those that there are.
   * A port that was there with this type keeps its value, and special outputs always stay.
   * @param {"inputs"|"outputs"} kind
   * @param {{ name: string, type: string, value?: any }[]} list value: of a new port
   */
  adjustPorts(kind, list) {
    const old = new Map(this[kind]);
    if (kind === "outputs") for (const name of this.#specialOutputs.keys()) old.delete(name);
    this[kind].clear();
    for (const { name, type, value = createDefaultValue(type) } of list) {
      const port = old.get(name);
      if (port?.type === type) this[kind].set(name, port);
      else this.#definePort(kind, name, type, value);
    }
    if (kind === "outputs") this.#placeSpecialOutputs(this.#specialOutputs);
  }

  /** For subclasses: the name of an output here by its name in the game, and the other way round. */
  getOwnOutputName(gameName) {
    return gameName;
  }

  getGameOutputName(name) {
    return name;
  }

  /** Does it have this one of SPECIAL_OUTPUTS? An output of its own can have the same name. */
  hasSpecialOutput(name) {
    return this.#specialOutputs.has(name);
  }

  /** WireLib.CreateWirelinkOutput() and WireLib.CreateEntityOutput(), or the removal of such an output. */
  setSpecialOutput(name, enabled) {
    const ports = new Map(this.#specialOutputs);
    const { type } = SPECIAL_OUTPUTS.find((output) => output.name === name);
    if (!enabled) ports.delete(name);
    else if (!ports.has(name)) ports.set(name, { type, value: this });
    for (const old of this.#specialOutputs.keys()) this.outputs.delete(old);
    this.#placeSpecialOutputs(ports);
  }

  /** Puts them behind all others. One whose name an output of its own has is left out. */
  #placeSpecialOutputs(ports) {
    this.#specialOutputs = new Map();
    for (const { name } of SPECIAL_OUTPUTS) {
      if (!ports.has(name) || this.outputs.has(name)) continue;
      this.outputs.set(name, ports.get(name));
      this.#specialOutputs.set(name, ports.get(name));
    }
  }

  /** Triggers the input if it has another value. */
  setInput(name, value, world = this._world) {
    const port = this.inputs.get(name);
    if (port && port.value !== value) this.triggerInput(name, value, world);
  }

  /** WireLib.TriggerInput(), for wires and wirelinks: the entity reacts to every value, also to the one that is there. */
  triggerInput(name, value, world = this._world) {
    const port = this.inputs.get(name);
    if (!port) return;
    const previous = port.value;
    port.value = value;
    if (!world || world.canTriggerInput(port)) this.onInputChange(name, value, previous, world);
  }

  /** ENT:TriggerInput(), _previous: the value before, maybe the same */
  onInputChange(_name, _value, _previous, _world) {}

  /** WireLib.TriggerOutput(): a new value goes through the wires at once, an array or a table always. */
  setOutput(name, value) {
    const port = this.outputs.get(name);
    if (!port) return;
    if (!isListType(port.type) && isSameValue(port.type, port.value, value)) return;
    if (this._world && !this._world.canTriggerOutput(port)) return;
    port.value = value;
    this._world?.triggerOutput(this, name, value);
  }
}
