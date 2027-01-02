// js/entities/original_class.js
// What entities have in common whose class the original code of Wiremod can take over, see js/wiremod/lua_part.js.

import { SPECIAL_OUTPUTS } from "../wire/wirelib.js";

/**
 * Adds to a class of entities that its class in Lua can do the work: then that one makes the ports and gets the inputs, and the entity only shows what
 * it does. Its settings stay here.
 * @param {typeof import("./base_entity.js").BaseEntity} Base
 */
export const withOriginalClass = (Base) => class extends Base {
  #original = null;
  #ownPorts = null; // while the ports are those of Lua: { inputs, outputs } of this class, and the special outputs that only Lua has
  #announced = null; // what the page knows of the ports, until it hears of the new ones

  /** What does the work of this class while the original E2 runs, null: this class itself. @type {import("../wiremod/lua_part.js").LuaPart|null} */
  get original() {
    return this.#original;
  }

  set original(part) {
    if (!part && this.#original) this.releaseOriginal();
    this.#original = part;
    const own = this.#ownPorts;
    if (!part) this.#takePortsBack();
    this.onOriginal(part);
    // Newer code of Wiremod can have inputs that onOriginal() knows nothing of
    for (const name of part && own ? this.inputs.keys() : []) {
      if (!own.inputs.some((port) => port.name === name) && this._world.getInputWire(this.id, name)) part.triggerInput(name);
    }
  }

  /** For subclasses: Lua ends soon, it can still be asked for something. */
  releaseOriginal() {}

  /** For subclasses: the class in Lua has to get the settings and the values that are there, null: it has gone. */
  onOriginal(_part) {}

  /** WireLib.AdjustSpecialInputs() and WireLib.AdjustSpecialOutputs(): only Lua calls it. Subclasses that change their own ports call changePorts(). */
  adjustPorts(kind, list) {
    this.#announcePorts();
    this.#ownPorts ??= { inputs: this.#describePorts("inputs"), outputs: this.#describePorts("outputs"), special: [] };
    const isSpecial = (port, { gameName, type }) => kind === "outputs" && port.name === gameName && port.type === type;
    for (const output of SPECIAL_OUTPUTS) {
      if (this.hasSpecialOutput(output.name) || !list.some((port) => isSpecial(port, output))) continue;
      this.setSpecialOutput(output.name, true);
      this.#ownPorts.special.push(output.name);
    }
    const added = this.#ownPorts[kind].filter(({ name }) => this.constructor.customPorts?.includes(name)); // Wiremod does not know them
    this.#setPorts(kind, [...list.filter((port) => !SPECIAL_OUTPUTS.some((output) => isSpecial(port, output))), ...added]);
  }

  /** What adjustPorts() of other entities does. While Lua makes the ports these are only for later. */
  changePorts(kind, list) {
    if (this.#ownPorts) this.#ownPorts[kind] = list;
    else super.adjustPorts(kind, list);
  }

  #describePorts(kind) {
    return [...this[kind]].filter(([name]) => kind === "inputs" || !this.hasSpecialOutput(name)).map(([name, { type }]) => ({ name, type }));
  }

  /** A new input has the value of its wire at once. */
  #setPorts(kind, list) {
    super.adjustPorts(kind, kind === "outputs" ? list : list.map((port) => ({ ...port, value: this._world?.getWiredInputValue(this.id, port.name) })));
  }

  /** Lua has gone. Wires to ports that only its code has stay in the circuit and wait for it, nobody sees them meanwhile. */
  #takePortsBack() {
    if (!this.#ownPorts) return;
    this.#announcePorts();
    const { inputs, outputs, special } = this.#ownPorts;
    this.#ownPorts = null;
    for (const name of special) this.setSpecialOutput(name, false);
    this.#setPorts("inputs", inputs);
    this.#setPorts("outputs", outputs);
    for (const { fromId, fromPort, toId, toPort } of this._world?.wires.values() ?? []) {
      if (fromId === this.id && !this.outputs.has(fromPort)) this._world.clearInput(toId, toPort);
    }
  }

  /** The class in Lua makes its ports in several steps, the page looks at them once after it, and only if others are there than before. */
  #announcePorts() {
    if (this.#announced !== null || !this._world) return;
    const describe = () => JSON.stringify(["inputs", "outputs"].map((kind) => [...this[kind]].map(([name, { type }]) => [name, type])));
    this.#announced = describe();
    queueMicrotask(() => {
      const before = this.#announced;
      this.#announced = null;
      if (!this.valid || describe() === before) return;
      if (this.#ownPorts) this._world.dropDanglingWires(this.id);
      this._world.emit({ type: "entity:ports-changed", entityId: this.id, entity: this });
    });
  }
};
