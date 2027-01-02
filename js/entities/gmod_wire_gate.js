import { BaseEntity } from "./base_entity.js";
import { luaNumberToString } from "../libs/lua/tostring.js";
import { getGate } from "../wire/gates/index.js";
import { createDefaultValue } from "../wire/types.js";
import { isAngle } from "../world/angle.js";
import { luaValueToString } from "../world/tostring.js";
import { isVec } from "../world/vector.js";

export const DEFAULT_GATE = "+";
const THINK_INTERVAL = 0.02; // seconds between two results of a gate that works all the time
const MAX_TEXT_LENGTH = 100; // of a string on the card

const toPorts = (types) => Object.entries(types).map(([name, type]) => ({ name, type }));

/** A value on the card. */
function toText(value) {
  const list = (numbers) => `(${numbers.map((x) => luaNumberToString(Math.round(x * 100) / 100)).join(",")})`;
  if (isVec(value)) return list([value.x, value.y, value.z]);
  if (isAngle(value)) return list(value.unpack());
  const text = luaValueToString(value);
  return text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}...` : text;
}

/**
 * Wire Gate (lua/entities/gmod_wire_gate.lua): one simple operation of js/wire/gates/, "action" is the id of the gate.
 * Inputs count only while they are wired, otherwise they have the empty value of their type.
 */
export class WireGateEntity extends BaseEntity {
  static className = "gmod_wire_gate";
  static title = "Gate";
  static printName = "Wire Gate";
  static category = "Wiremod";

  #memory = null; // of the gate, see wire/gates/index.js. Null: it does not work yet
  #nextThink = 0;

  constructor(opts = {}) {
    super(opts);
    this.config = { ...this.config, action: String(opts.config?.action ?? DEFAULT_GATE) };
    this.#adjustPorts();
  }

  /** Null: a gate that does not exist here, e.g. one from a dupe of the game. */
  get gate() {
    return getGate(this.config.action);
  }

  getDebugName() {
    return this.gate?.name ?? super.getDebugName();
  }

  #adjustPorts() {
    const { inputs = {}, outputs, out = "n" } = this.gate ?? { outputs: {} };
    this.adjustPorts("inputs", toPorts(inputs));
    this.adjustPorts("outputs", toPorts(outputs ?? { Out: out }));
  }

  initialize(world) {
    super.initialize(world);
    this.#start();
  }

  /** The second part of ENT:Setup(). */
  #start() {
    const { gate } = this;
    this.readCell = gate?.readCell && ((address) => gate.readCell(this.#memory, address));
    this.writeCell = gate?.writeCell && ((address, value) => gate.writeCell(this.#memory, address, value));
    this.#memory = { entity: this, world: this._world?.e2?.registry.world ?? null };
    gate?.reset?.(this.#memory);
    this.calcOutput();
  }

  /** ENT:Setup(): another gate. Wires stay at ports that it has too, with the same name and type. */
  setAction(action) {
    if (action === this.config.action || !getGate(action)) return;
    this.#memory = null;
    this.config.action = action;
    this.#adjustPorts();
    this._world?.dropDanglingWires(this.id);
    if (!this._world) return;
    this.#start();
    this._world.emit({ type: "entity:ports-changed", entityId: this.id, entity: this });
  }

  onInputChange() {
    if (!this.gate?.timed) this.calcOutput();
  }

  think() {
    if (!this.gate?.timed) return;
    const now = this.#memory.world.clock.nowSec();
    if (now < this.#nextThink) return;
    this.#nextThink = now + THINK_INTERVAL;
    this.calcOutput();
  }

  calcOutput() {
    const { gate } = this;
    if (!gate || !this.#memory) return;
    const values = this.#getInputs((name, source) => {
      const { type, value } = this.inputs.get(name);
      return (source && value) ?? createDefaultValue(type);
    });
    const result = gate.output(this.#memory, ...values);
    const results = gate.outputs ? result ?? [] : [result];
    Object.keys(gate.outputs ?? { Out: "" }).forEach((name, i) => {
      this.setOutput(name, results[i] ?? createDefaultValue(this.outputs.get(name).type));
    });
  }

  /**
   * ENT:GetActionInputs(): what the gate works with.
   * @param {(name: string, source: object|null) => any} get gives something for an input, source: the entity that
   *   it is wired to, null: none
   */
  #getInputs(get) {
    const { inputs, compactInputs } = this.gate;
    const names = Object.keys(inputs);
    const ports = names.map((name) => ({ name, source: this._world?.getInputSource(this.id, name) ?? null }));
    if (!compactInputs) return ports.map(({ name, source }) => get(name, source));

    // { 0, nothing, nothing, 5 } becomes { 0, 5 }, and { 5 } gets one more value
    const values = ports.filter(({ source }) => source).map(({ name, source }) => get(name, source));
    while (values.length < compactInputs) values.push(get(names[values.length], null));
    return values;
  }

  /** What the gate does, with the names of what is wired to it: "Button + B = 1". */
  getLabel() {
    const { gate } = this;
    if (!gate) return this.config.action;
    const texts = Object.fromEntries([...this.outputs].map(([name, { value }]) => [name, toText(value)]));
    const names = this.#getInputs((name, source) => (source ? this._world.getShortName(source) : name));
    return gate.label?.(gate.outputs ? texts : texts.Out, ...names) ?? "";
  }

  getInspectorActions() {
    return [{ id: "configure", label: "Choose Gate...", primary: true, kind: "button" }];
  }

  performAction(actionId, _payload, { openGateModal } = {}) {
    if (actionId === "configure") openGateModal(this);
  }

  /** ENT:PrepareOverlayData() */
  renderCardPreview() {
    const { gate } = this;
    const label = this.getLabel();
    return {
      previewKey: `gate:${this.config.action}:${label}`,
      tag: "div",
      className: "wire-puzzle-badge",
      attrs: { "data-hint": [gate?.description, gate?.limit].filter(Boolean).join(" ") },
      children: [
        { tag: "span", className: "wire-puzzle-status", text: gate?.name ?? "Invalid gate!" },
        { tag: "span", className: "wire-puzzle-meta wire-gate-label", text: label }
      ]
    };
  }
}
