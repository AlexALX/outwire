// js/entities/foreign_entity.js
import { BaseEntity } from "./base_entity.js";
import { parseWireValue, WIRE_VALUE_TYPES } from "./gmod_wire_value.js";

const CLASS_NAME = /^[\w.-]{1,64}$/;

const readPorts = (ports) => (Array.isArray(ports) ? ports : [])
  .filter((port) => typeof port?.name === "string")
  .map(({ name, type, value }) => ({
    name, type: typeof type === "string" && type ? type : "n", ...(typeof value === "string" ? { value } : {})
  }));

const readFields = (fields) => (Array.isArray(fields) ? fields : [])
  .filter((field) => Array.isArray(field) && field.length === 2)
  .map((field) => field.map(String));

/**
 * Stands for an entity of the game that nobody has written for this project, from a dupe. It keeps the wires and tells E2 its class and
 * its model, but does nothing: its outputs have the empty values of their types, or what the user has written there.
 *
 * config.gameClass is its class in the game, and that is its className too, so that type() of E2 gives it. Blueprints know it by the
 * class name below. config.inputs and config.outputs are its ports: { name, type }, for outputs also "value" as a text, see parseWireValue().
 * config.note says what else is known about it, config.fields is what the dupe has of it, only to read: names and values.
 */
export class ForeignEntity extends BaseEntity {
  static className = "foreign_entity";
  static title = "Unknown Entity";
  static category = "Entities";
  static spawnable = false; // comes only with dupes

  constructor(opts = {}) {
    super(opts);
    const { gameClass, model, note, inputs, outputs, fields } = opts.config ?? {};
    this.className = CLASS_NAME.test(gameClass) ? gameClass : ForeignEntity.className;
    this.model = String(model ?? "");
    this.config = {
      ...this.config, gameClass: this.className, model: this.model, note: String(note ?? ""),
      inputs: readPorts(inputs), outputs: readPorts(outputs), fields: readFields(fields)
    };
    this.adjustPorts("inputs", this.config.inputs);
    this.adjustPorts("outputs", this.config.outputs.map(({ name, type }) => ({ name, type })));
    for (const { name, value } of this.config.outputs) if (value !== undefined) this.setOutputText(name, value);
  }

  /** The outputs that the user can set, as nothing here does. @returns {{ name: string, type: string, value: string, example: string }[]} */
  getOutputTexts() {
    return this.config.outputs.flatMap(({ name, type, value = "" }) => {
      const known = WIRE_VALUE_TYPES.find(({ id }) => id === type);
      return known ? [{ name, type, value, example: known.example }] : [];
    });
  }

  /** @param {string} text "": the empty value @returns {boolean} false: this is no value of its type, and the output has the empty one */
  setOutputText(name, text) {
    const port = this.config.outputs.find((item) => item.name === name);
    port.value = text;
    const { ok, value } = parseWireValue(text, port.type);
    this.setOutput(name, value);
    return ok || text === "";
  }

  getDebugName() {
    return this.className;
  }

  getDupeSpawnData(options) {
    return { ...super.getDupeSpawnData(options), className: ForeignEntity.className };
  }

  renderCardPreview() {
    const { className, model, config: { note } } = this;
    const texts = [note, model.split("/").pop()].filter(Boolean);
    return {
      previewKey: `foreign:${className}:${texts.join(":")}`,
      tag: "div",
      className: "wire-puzzle-badge",
      attrs: { "data-hint": "It is not known here: it keeps its wires, but its outputs only change by hand, in the inspector" },
      children: [
        { tag: "span", className: "wire-puzzle-status", text: className },
        ...texts.map((text) => ({ tag: "span", className: "wire-puzzle-meta", text }))
      ]
    };
  }
}
