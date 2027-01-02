import { BaseWireEntity } from "./base_wire_entity.js";
import { withOriginalClass } from "./original_class.js";
import { BEAM_TARGET, WireDataTransfererEntity } from "./gmod_wire_data_transferer.js";
import { SOLID_TYPES } from "../world/entities.js";

// Default of the Satellite Dish tool (lua/wire/stools/data_satellitedish.lua)
const DEFAULT_MODEL = "models/props_wasteland/prison_lamp001c.mdl";

/**
 * Wire Data Satellite Dish (lua/entities/gmod_wire_data_satellitedish.lua): passes what a Data Transferer
 * beams at it on to the Transferer that it is linked to. Together they are a station: one sends, the other
 * receives. Several dishes can receive for the same Transferer.
 *
 * It has no ports, so unlike in Wiremod its "Entity" output is there from the start.
 */
export class WireDataSatelliteDishEntity extends withOriginalClass(BaseWireEntity) {
  static className = "gmod_wire_data_satellitedish";
  static title = "Satellite Dish";
  static printName = "Wire Data Satellite Dish";
  static category = "Memory";
  static defaultEntityOutput = true;
  static mainPorts = ["Entity"];
  static cardAnchor = BEAM_TARGET.cardAnchor;
  static rightCardAnchor = BEAM_TARGET.rightCardAnchor;
  static connectorSide = "left";
  static movesWhileDragged = true;
  static receivesBeams = true;
  static schema = [
    { key: "model", label: "Model", type: "text" }
  ];

  constructor(opts = {}) {
    super(opts);
    this.transmitterId = null; // and not the entity: undo brings a removed one back under its number
    this.setModel(opts.config?.model ?? DEFAULT_MODEL);
    this.solid = SOLID_TYPES.SOLID_NONE; // the shape of its model is not known
    this.frozen = true;
  }

  setModel(model) {
    this.model = String(model ?? "").trim();
    this.config.model = this.model;
  }

  updateConfig(patch = {}) {
    if ("model" in patch) this.setModel(patch.model);
  }

  /** The Transferer that it is linked to, or null. */
  get transmitter() {
    return this._world?.entities.get(this.transmitterId) ?? null;
  }

  /** ENT:LinkEnt() */
  linkTo(transmitter) {
    if (!(transmitter instanceof WireDataTransfererEntity) || !transmitter.valid) return false;
    this.transmitterId = transmitter.id;
    this.#tellLua();
    return true;
  }

  /** Lua is also told with each beam that hits the dish: undo changes the link and brings removed Transferers back. */
  #tellLua() {
    const { original, transmitter } = this;
    original?.call("link_dish", transmitter ? original.getRealm(0).getEntity(transmitter) : undefined);
  }

  onOriginal(part) {
    if (part) this.#tellLua();
  }

  /** ENT:UnlinkEnt() */
  unlink() {
    this.transmitterId = null;
    this.#tellLua();
  }

  buildDupeInfo() {
    return this.transmitter ? { Transmitter: this.transmitter.id } : null;
  }

  applyDupeInfo(info, { getEntByID }) {
    this.linkTo(getEntByID(info?.Transmitter));
  }

  getInspectorActions() {
    if (this.transmitter) return [{ id: "unlink", label: "Unlink", primary: true, kind: "button" }];
    const options = [...(this._world?.entities.values() ?? [])]
      .filter((entity) => entity instanceof WireDataTransfererEntity)
      .map((entity) => ({ value: entity.id, label: this._world.getDisplayName(entity) }));
    return options.length ? [{ id: "link", label: "Link", primary: true, kind: "select", options }] : [];
  }

  async performAction(actionId, payload, { world, view, renderInspector } = {}) {
    if (actionId === "link") this.linkTo(world.entities.get(payload));
    else if (actionId === "unlink") this.unlink();
    else return;
    view?.refreshReadouts?.();
    renderInspector?.(this);
  }

  /** What happens to a beam that hits it: one or two texts, as describeBeam() of a Transferer. */
  describeBeam() {
    if (!this.transmitter) return ["Not linked, so it receives nothing", "Put its card beside a Data Transferer"];
    return [`Receives for ${this._world.getDisplayName(this.transmitter)}`];
  }

  /** ENT:ShowOutput() */
  renderCardPreview() {
    const partner = this.transmitter ? this._world.getDisplayName(this.transmitter) : "";
    return {
      previewKey: `satellitedish:${partner}`,
      tag: "div",
      className: `wire-puzzle-badge${partner ? " is-linked" : ""}`,
      children: [
        { tag: "span", className: "wire-puzzle-status", text: partner ? "Linked" : "Unlinked" },
        ...(partner ? [{ tag: "span", className: "wire-puzzle-meta", text: `to ${partner}` }] : [])
      ]
    };
  }
}
