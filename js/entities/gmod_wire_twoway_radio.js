import { BaseEntity } from "./base_entity.js";
import { withOriginalClass } from "./original_class.js";

const PORTS = ["A", "B", "C", "D"];

/**
 * Wire Two-way Radio (lua/entities/gmod_wire_twoway_radio.lua): the inputs of a radio are the outputs of
 * the one that it is paired with, and the other way round.
 */
export class WireTwoWayRadioEntity extends withOriginalClass(BaseEntity) {
  static className = "gmod_wire_twoway_radio";
  static title = "Two-way Radio";
  static printName = "Wire Two-way Radio";
  static category = "Wiremod";

  constructor(opts = {}) {
    super(opts);
    this.other = null; // the radio that it is paired with
    this.pairId = null; // a number that both of them have
    for (const name of PORTS) {
      this.defineInput(name);
      this.defineOutput(name);
    }
  }

  onInputChange(name, value) {
    if (this.original) this.original.triggerInput(name);
    else this.other?.setOutput(name, value);
  }

  /** Both are in Lua already, each of them tells its partner. */
  onOriginal(part) {
    if (part) {
      part.setUp();
      if (this.other) this.#callWith("radio_link", this.other, this.pairId);
    } else if (this.other?.other !== this) Object.assign(this, { other: null, pairId: null });
  }

  #callWith(name, other, ...args) {
    return this.original.call(name, this.original.getRealm(0).getEntity(other), ...args);
  }

  /** ENT:RadioLink() of Lua */
  onLinked(other, pairId) {
    Object.assign(this, { other, pairId });
  }

  /** ENT:LinkEnt(). A radio that has another partner leaves it. */
  linkTo(other) {
    if (!(other instanceof WireTwoWayRadioEntity) || !other.valid || other === this || other === this.other) return false;
    if (this.original) return this.#callWith("link_radio", other) === true;
    this.unlink();
    other.unlink();
    const pairIds = this.#getOtherRadios().map(({ pairId }) => pairId ?? 0);
    const pairId = Math.max(0, ...pairIds) + 1;
    Object.assign(this, { other, pairId });
    Object.assign(other, { other: this, pairId });
    this.#sendAll();
    other.#sendAll();
    return true;
  }

  /** ENT:UnlinkEnt(). The outputs of both keep what they have received last. */
  unlink() {
    const { other } = this;
    if (!other) return;
    if (this.original && this.valid) {
      this.original.call("unlink_radio");
      return;
    }
    Object.assign(this, { other: null, pairId: null });
    Object.assign(other, { other: null, pairId: null });
  }

  #sendAll() {
    for (const [name, { value }] of this.inputs) this.other.setOutput(name, value);
  }

  #getOtherRadios() {
    return [...(this._world?.entities.values() ?? [])]
      .filter((entity) => entity instanceof WireTwoWayRadioEntity && entity !== this);
  }

  destroy(world) {
    if (this.original) {
      // Lua sees in the next Think() that it is gone. One that has found another partner can still send to this one there
      for (const radio of this.#getOtherRadios()) if (radio.other === this) radio.onLinked(null, null);
    } else this.unlink();
    super.destroy(world);
  }

  buildDupeInfo() {
    return this.other ? { Other: this.other.id } : null;
  }

  applyDupeInfo(info, { getEntByID }) {
    this.linkTo(getEntByID(info?.Other));
  }

  getInspectorActions() {
    if (this.other) return [{ id: "unpair", label: "Unpair", primary: true, kind: "button" }];
    const options = this.#getOtherRadios()
      .sort((a, b) => (a.pairId ?? 0) - (b.pairId ?? 0)) // first those that have no partner
      .map((radio) => ({
        value: radio.id,
        label: this._world.getDisplayName(radio) + (radio.other ? ` (Pair ID: ${radio.pairId})` : "")
      }));
    return options.length ? [{ id: "pair", label: "Pair", primary: true, kind: "select", options }] : [];
  }

  async performAction(actionId, payload, { world, view, renderInspector } = {}) {
    if (actionId === "pair") this.linkTo(world.entities.get(payload));
    else if (actionId === "unpair") this.unlink();
    else return;
    world.propagateWires();
    view?.refreshReadouts?.();
    renderInspector?.(this);
  }

  /** ENT:ShowOutput(), the values are at the ports. */
  renderCardPreview() {
    const partner = this.other ? this._world.getDisplayName(this.other) : "";
    return {
      previewKey: `radio:${this.pairId}:${partner}`,
      tag: "div",
      className: `wire-puzzle-badge${partner ? " is-linked" : ""}`,
      children: partner
        ? [
          { tag: "span", className: "wire-puzzle-status", text: `Paired <-> ${partner}` },
          { tag: "span", className: "wire-puzzle-meta", text: `Pair ID: ${this.pairId}` }
        ]
        : [{ tag: "span", className: "wire-puzzle-status", text: "Not Paired" }]
    };
  }
}
