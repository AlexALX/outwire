import { BaseEntity } from "./base_entity.js";
import { adjustPlugPorts, describePlug, PLUG_LETTERS } from "./gmod_wire_plug.js";

export class WireSocketEntity extends BaseEntity {
  static className = "gmod_wire_socket";
  static title = "Wire Socket";
  static printName = "Wire Socket";
  static category = "Wiremod";
  static connectorSide = "right";

  static schema = [
    { key: "arrayInput", label: "Array Mode (In/Out)", type: "checkbox" },
    { key: "attachRange", label: "Snap Radius (px)", type: "number", step: "1" },
    { key: "socketKey", label: "Socket Key", type: "text" }
  ];

  constructor(opts = {}) {
    super(opts);
    const cfg = opts.config || {};
    this.config = {
      arrayInput: Boolean(cfg.arrayInput ?? false),
      attachRange: Math.max(16, Number(cfg.attachRange ?? 72)),
      socketKey: String(cfg.socketKey ?? "default")
    };

    this.linkedPlugId = null;
    this.cooldownUntil = 0;
    this.memory = Object.create(null);
    adjustPlugPorts(this);
  }

  onInputChange(_name, _value, _prev, world) {
    world?.sendToPartner(this);
  }

  shouldRebuildNodeForConfig(key) {
    return key === "arrayInput";
  }

  updateConfig(patch = {}, world) {
    if ("arrayInput" in patch) {
      this.config.arrayInput = Boolean(patch.arrayInput);
    }
    if ("attachRange" in patch) {
      this.config.attachRange = Math.max(16, Number(patch.attachRange) || 72);
    }
    if ("socketKey" in patch) {
      this.config.socketKey = String(patch.socketKey ?? "default").trim() || "default";
    }
    adjustPlugPorts(this);
    if (this.linkedPlugId && world) {
      const plug = world.entities.get(this.linkedPlugId);
      if (plug) world.syncPlugPair(this, plug);
    }
  }

  // Wiremod ENT:BuildDupeInfo(): the socket remembers the plug inserted into it.
  buildDupeInfo() {
    return this.linkedPlugId ? { Socket: { Plug: this.linkedPlugId } } : null;
  }

  // Wiremod ENT:ApplyDupeInfo(): re-insert the pasted plug. The layout stored
  // in the blueprint is kept (no snapping).
  applyDupeInfo(info, ctx) {
    const plug = ctx?.getEntByID?.(info?.Socket?.Plug);
    if (plug && typeof ctx?.world?.linkPlug === "function") {
      ctx.world.linkPlug(this.id, plug.id);
    }
  }

  canLink(plug, now = Date.now()) {
    if (!plug || plug.className !== "gmod_wire_plug") return false;
    if (this.linkedPlugId || plug.linkedSocketId) return false;
    if (now < this.cooldownUntil) return false;
    return (this.config.socketKey || "default") === (plug.config.socketKey || "default");
  }

  getInspectorActions() {
    const actions = [];
    if (this.linkedPlugId) {
      actions.push({ id: "unplug", label: "Unplug", primary: true, kind: "button" });
    }
    return actions;
  }

  async performAction(actionId, _payload, { world, view, renderInspector } = {}) {
    if (actionId === "unplug") {
      world?.unlinkPlugBySocketId?.(this.id);
      view?.refreshReadouts?.();
      renderInspector?.(this);
    }
  }

  resetValues() {
    if (this.config.arrayInput) {
      this.setOutput("Out", []);
    } else {
      for (const letter of PLUG_LETTERS) {
        this.setOutput(letter, 0);
      }
    }
    this.memory = Object.create(null);
  }

  readCell(address) {
    const addr = Math.floor(Number(address) || 0);
    return this.memory[addr] ?? 0;
  }

  /** What is written into a socket can be read from its plug, and the other way round. */
  writeCell(address, value) {
    const plug = this._world?.entities.get(this.linkedPlugId);
    if (!plug) return false;
    plug.receiveCell(address, value);
    return true;
  }

  /** What the card says about its settings, one text for each. */
  describeSettings() {
    return describePlug(this.config);
  }

  renderCardPreview() {
    const linked = Boolean(this.linkedPlugId);
    const settings = this.describeSettings().join(" · ");
    return {
      previewKey: `socket:${linked ? this.linkedPlugId : 0}:${this.config.attachRange}:${settings}`,
      tag: "div",
      className: `wire-puzzle-badge wire-puzzle-badge--socket${linked ? " is-linked" : ""}`,
      children: [
        {
          tag: "span",
          className: "wire-puzzle-status",
          text: linked ? `Linked <- ${this.linkedPlugId}` : `Slot ready (${this.config.attachRange}px)`
        },
        {
          tag: "span",
          className: "wire-puzzle-meta",
          text: settings
        }
      ]
    };
  }
}