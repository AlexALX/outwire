import { BaseEntity } from "./base_entity.js";
import { withOriginalClass } from "./original_class.js";
import { add, angleMatrix, dot, length, normalizeAngle, scale, sub } from "../libs/transform.js";

const PORTS = ["A", "B", "C", "D", "E", "F", "G", "H"];
const THINK_INTERVAL = 0.125; // seconds
const ACTIVE_TIME = 0.5; // seconds after the last value
const DEFAULT_RANGE = 25000;
const MAX_RANGE = 32000;

const COLORS = Object.freeze({
  hit: { r: 0, g: 255, b: 0, a: 255 },
  refused: { r: 255, g: 0, b: 0, a: 255 },
  none: { r: 255, g: 255, b: 255, a: 255 }
});

const clampRange = (value) => Math.max(0, Math.min(MAX_RANGE, value));

/**
 * What a beam can hit: Transferers and Satellite Dishes. They have the size of their knobs on the canvas, and
 * these stand where the entities do.
 */
export const BEAM_TARGET = Object.freeze({
  radius: 26, // units
  cardAnchor: { x: -9, y: -9 },
  rightCardAnchor: { x: 309, y: -9 } // such a card is always 300 wide, see .beam-right in css/nodes.css
});

/**
 * Wire Data Transferer (lua/entities/gmod_wire_data_transferer.lua): a laser that sends its inputs to the
 * outputs of the Transferer that its beam hits, or of the one that the Satellite Dish there is linked to.
 *
 * Differences from Wiremod: the beam lies flat, config.direction is its yaw (0 is right on the canvas, 90 is up),
 * and it goes through everything that cannot receive it, also through its own dishes. There is no Data Store here, so "Send" does nothing.
 * While the original code of Wiremod runs, the beam still is that of this class: js/wiremod/lua_part.js asks getBeam() what it hits.
 */
export class WireDataTransfererEntity extends withOriginalClass(BaseEntity) {
  static className = "gmod_wire_data_transferer";
  static title = "Data Transferer";
  static printName = "Wire Data Transferer";
  static category = "Memory";
  static cardAnchor = BEAM_TARGET.cardAnchor;
  static rightCardAnchor = BEAM_TARGET.rightCardAnchor;
  static connectorSide = "right";
  static movesWhileDragged = true;
  static receivesBeams = true;
  static hasOwnColor = true;
  static schema = [
    { key: "range", label: "Max Range", type: "number" },
    { key: "direction", label: "Direction (0: right, 90: up)", type: "number", step: "any" },
    { key: "defaultZero", label: "Default To Zero", type: "checkbox" },
    { key: "ignoreZero", label: "Ignore Zero", type: "checkbox" }
  ];

  #time = 0;
  #nextThink = 0;
  #activeUntil = null; // time, null: nothing has come for a while
  #isActive = false; // the same of Lua

  constructor(opts = {}) {
    super(opts);
    for (const name of ["Send", "Range", ...PORTS]) this.defineInput(name);
    for (const name of PORTS) this.defineOutput(name);
    this.updateConfig({ range: DEFAULT_RANGE, direction: 0, defaultZero: false, ignoreZero: false, ...opts.config });
    this.color = COLORS.none;
  }

  /** ENT:Setup() */
  updateConfig(patch) {
    this.config = { ...this.config, ...patch };
    for (const key of ["defaultZero", "ignoreZero"]) this.config[key] = Boolean(this.config[key]);
    if ("range" in patch) this.beamLength = this.config.range = clampRange(Number(patch.range) || 0);
    if ("direction" in patch) this.turnTo(Number(patch.direction) || 0);
    if (this.original) this.#setUpLua("range" in patch);
  }

  #setUpLua(hasRange) {
    const { range, defaultZero, ignoreZero } = this.config;
    this.original.setUp(hasRange ? range : undefined, defaultZero, ignoreZero);
  }

  onOriginal(part) {
    this.#activeUntil = null;
    this.#isActive = false;
    if (!part) return;
    this.#setUpLua(false);
    part.call("set_beam_length", this.beamLength); // the input can have changed it
    for (const name of PORTS) if (this.inputs.has(name)) part.triggerInput(name);
  }

  /** ENT.Activated of Lua */
  onActive(isActive) {
    this.#isActive = isActive;
  }

  get #isReceiving() {
    return this.original ? this.#isActive : this.#activeUntil !== null;
  }

  onInputChange(name, value) {
    if (this.original) {
      this.original.triggerInput(name);
      this.beamLength = this.original.call("get_beam_length");
      return;
    }
    if (name === "Range") this.beamLength = clampRange(value);
  }

  // --- Beam ----------------------------------------------------------------------

  /** Turns the beam, which is the up axis of the entity. */
  turnTo(direction) {
    this.config.direction = Math.round(normalizeAngle(direction) * 100) / 100;
    this.angles = [90, this.config.direction, 0];
  }

  /** The direction in which a place of the world is, for turnTo(). */
  getDirectionTo([x, y]) {
    return Math.atan2(y - this.pos[1], x - this.pos[0]) * 180 / Math.PI;
  }

  /** All entities that it could hit. The dishes that receive for it stand next to it and would send everything back. */
  getTargets() {
    return [...(this._world?.entities.values() ?? [])]
      .filter((entity) => entity.constructor.receivesBeams && entity !== this && entity.transmitter !== this);
  }

  /**
   * The beam as it is now, null: it has no length.
   * @returns {{ start: number[], end: number[], target: object|null, receiver: object|null }|null} target: what it
   *   hits, receiver: the Transferer that gets the values
   */
  getBeam() {
    if (!(this.beamLength > 0)) return null;
    const [, , up] = angleMatrix(this.angles);
    let [target, distance] = [null, this.beamLength];
    for (const entity of this.getTargets()) {
      const way = sub(entity.pos, this.pos);
      const along = dot(way, up);
      if (along <= 0 || along > distance || length(sub(way, scale(up, along))) > BEAM_TARGET.radius) continue;
      [target, distance] = [entity, along];
    }
    const receiver = target instanceof WireDataTransfererEntity ? target : target?.transmitter ?? null;
    return { start: [...this.pos], end: add(this.pos, scale(up, distance)), target, receiver };
  }

  // --- Values --------------------------------------------------------------------

  think(dtMs) {
    if (this.original) return;
    this.#time += dtMs / 1000;
    if (this.#time < this.#nextThink) return;
    this.#nextThink = this.#time + THINK_INTERVAL;

    if (this.#activeUntil === null && this.config.defaultZero) {
      for (const name of PORTS) this.setOutput(name, 0);
    } else if (this.#activeUntil !== null && this.#time > this.#activeUntil) {
      this.#activeUntil = null;
    }

    const { target, receiver } = this.getBeam() ?? {};
    this.color = receiver ? COLORS.hit : target ? COLORS.refused : COLORS.none;
    if (receiver) for (const name of PORTS) receiver.receiveValue(name, this.inputs.get(name).value);
  }

  /** ENT:ReceiveValue() */
  receiveValue(name, value) {
    this.#activeUntil = this.#time + ACTIVE_TIME;
    if (value !== 0 || !this.config.ignoreZero) this.setOutput(name, value);
  }

  // --- Page ----------------------------------------------------------------------

  getInspectorActions() {
    const options = this.getTargets().map((entity) => ({ value: entity.id, label: this._world.getDisplayName(entity) }));
    return options.length ? [{ id: "aim", label: "Aim", primary: true, kind: "select", options }] : [];
  }

  async performAction(actionId, payload, { world, view, renderInspector } = {}) {
    const target = world?.entities.get(payload);
    if (actionId !== "aim" || !target) return;
    this.turnTo(this.getDirectionTo(target.pos));
    view?.refreshReadouts?.();
    renderInspector?.(this);
  }

  /** What the beam does: one or two texts. */
  describeBeam() {
    const beam = this.getBeam();
    if (!beam) return ["The beam is off"];
    const { target, receiver } = beam;
    if (!target) return ["The beam hits nothing"];
    const getName = (entity) => this._world.getDisplayName(entity);
    if (!receiver) return [`${getName(target)} is not linked`];
    return target === receiver ? [`Sends to ${getName(target)}`] : [`Sends to ${getName(receiver)}`, `via ${getName(target)}`];
  }

  renderCardPreview() {
    const [status, way] = this.describeBeam();
    const isReceiving = this.#isReceiving;
    return {
      previewKey: JSON.stringify([status, way, isReceiving]),
      tag: "div",
      className: `wire-puzzle-badge${isReceiving ? " is-linked" : ""}`,
      children: [
        { tag: "span", className: "wire-puzzle-status", text: status },
        ...(way ? [{ tag: "span", className: "wire-puzzle-meta", text: way }] : []),
        { tag: "span", className: "wire-puzzle-meta", text: isReceiving ? "Receives values" : "Receives nothing" }
      ]
    };
  }
}
