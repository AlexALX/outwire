// js/expression2/chip/ports.js
// Inputs, outputs and cells of a chip: ENT:TriggerInput(), ENT:TriggerOutputs(), ENT:ReadCell() and ENT:WriteCell().

import { isListType } from "../../wire/wirelib.js";
import { WireEntity } from "../../wire/wire_entity.js";

export class ChipPorts {
  #chip;
  #initialInputs;

  /**
   * @param {import("./chip.js").Chip} chip
   * @param {Record<string, any>} initialInputs values that inputs get when the chip gets them
   */
  constructor(chip, initialInputs) {
    this.#chip = chip;
    this.#initialInputs = initialInputs;
    this.trigger = null; // inputs that run the main code, from @trigger: { all, vars }
  }

  /** From now on the entity of the chip reacts as the program does. The world has no ports, see e2tests.js. */
  attach() {
    const { entity } = this.#chip;
    if (!(entity instanceof WireEntity)) return;
    entity.onInputChange = (name) => this.#onInput(name);
    entity.readCell = (address) => this.#readCell(address);
    entity.writeCell = (address, value) => this.#writeCell(address, value);
  }

  /** Gives the entity the ports of a program that starts, and the variables of the program their values. */
  init() {
    const { context: { GlobalScope }, entity, program, registry: { __e2: e2 } } = this.#chip;
    const { inputs, outputs, persist } = program;
    this.trigger = program.meta.trigger;
    if (entity instanceof WireEntity) {
      entity.adjustPorts("inputs", inputs.map((port) => ({ ...port, value: this.#initialInputs[port.name] })));
      entity.adjustPorts("outputs", outputs);
      for (const { name } of inputs) GlobalScope[name] = this.#readInput(name);
    }
    // Every value has to exist from the start: what a chip writes into 0 is lost (V[1] = 5)
    for (const { name, type } of [...inputs, ...outputs, ...persist]) {
      GlobalScope[name] ??= e2.createDefault(type);
      GlobalScope[`$${name}`] = GlobalScope[name];
    }
  }

  /** What the program gets of an input: a copy of an array, which costs something. */
  #readInput(name) {
    const { context, entity, registry: { __e2: e2 } } = this.#chip;
    const { type, value } = entity.inputs.get(name);
    if (type !== "r" || !Array.isArray(value)) return value ?? e2.createDefault(type);
    context.prf += Math.max(0, value.length - 1) / 3;
    return value.slice();
  }

  /**
   * WireLib.TriggerInput(): gives an input a value. This runs "event input" and then the main code if @trigger
   * allows it, also while the chip runs, when it writes its own input, and when the input has this value already.
   */
  setInput(name, value) {
    this.#chip.entity.triggerInput(name, value);
  }

  #onInput(name) {
    const { context } = this.#chip;
    if (!context) return;
    const { GlobalScope } = context;
    GlobalScope[`$${name}`] = GlobalScope[name];
    GlobalScope[name] = this.#readInput(name);

    this.#chip.executeEvent("input", [name]);
    const { all, vars } = this.trigger;
    if ((all ?? true) || vars[name]) this.#chip.execute(null, name);
  }

  /** ENT:TriggerOutputs(): wires get what an execution has written into the outputs. */
  publish() {
    const { context: { GlobalScope, written }, entity, program } = this.#chip;
    if (!(entity instanceof WireEntity)) return;
    for (const { name, type } of program.outputs) {
      const value = GlobalScope[name];
      // The same list goes through its wires only if it was written again or if something in it has changed
      const isOld = isListType(type) && value === entity.outputs.get(name)?.value;
      if (!isOld || written.has(name) || written.has(value)) entity.setOutput(name, value);
    }
  }

  /** The value from hispeedReturnValue() in "event readCell", null if there is none. */
  #readCell(address) {
    const { context, entity } = this.#chip;
    if (!context?.registeredEvents.readCell) return null;
    const { data } = context;
    data.hispeedIOError = false;
    data.readCellValue = 0;
    this.#chip.executeEvent("readCell", [address]);
    return data.hispeedIOError || entity.error ? null : data.readCellValue;
  }

  /** False if there is no "event writeCell" or it called hispeedSetError(1). */
  #writeCell(address, value) {
    const { context, entity } = this.#chip;
    if (!context?.registeredEvents.writeCell) return false;
    const { data } = context;
    data.hispeedIOError = false;
    this.#chip.executeEvent("writeCell", [address, value]);
    return !data.hispeedIOError && !entity.error;
  }
}
