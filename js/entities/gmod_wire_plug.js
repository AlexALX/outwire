import { BaseEntity } from "./base_entity.js";
import { withOriginalClass } from "./original_class.js";

export const PLUG_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];
export const PLUG_LETTER_INDEX = Object.fromEntries(
  PLUG_LETTERS.map((letter, idx) => [letter, idx])
);

/** Ports of a plug or a socket: letters, or one array for all of them. */
export function adjustPlugPorts(entity) {
  const letters = PLUG_LETTERS.map((name) => ({ name, type: "n" }));
  const { arrayInput } = entity.config;
  entity.changePorts("inputs", arrayInput ? [{ name: "In", type: "r" }] : letters);
  entity.changePorts("outputs", arrayInput ? [{ name: "Out", type: "r" }] : letters);
}

/** What the card of a plug or a socket says about its settings. */
export const describePlug = ({ arrayInput, socketKey }) => [arrayInput ? "ARRAY" : "A-H", `key:${socketKey}`];

/**
 * Wire Plug (lua/entities/gmod_wire_plug.lua). While the original code of Wiremod runs, it passes on the values and the cells, and the page still says what is
 * plugged in, see gmod_wire_socket.js.
 */
export class WirePlugEntity extends withOriginalClass(BaseEntity) {
  static className = "gmod_wire_plug";
  static title = "Wire Plug";
  static printName = "Wire Plug";
  static category = "Wiremod";
  static connectorSide = "left";

  static schema = [
    { key: "arrayInput", label: "Array Mode (In/Out)", type: "checkbox" },
    { key: "socketKey", label: "Socket Key", type: "text" }
  ];

  constructor(opts = {}) {
    super(opts);
    const cfg = opts.config || {};
    this.config = {
      arrayInput: Boolean(cfg.arrayInput ?? false),
      socketKey: String(cfg.socketKey ?? "default")
    };

    this.linkedSocketId = null;
    this.memory = Object.create(null);
    adjustPlugPorts(this);
  }

  onInputChange(name, _value, _prev, world) {
    if (this.original) this.original.triggerInput(name);
    else world?.sendToPartner(this);
  }

  onOriginal(part) {
    this.memory = Object.create(null);
    if (!part) return;
    part.setUp(this.config.arrayInput);
    this._world.entities.get(this.linkedSocketId)?.takePlug(this);
  }

  /** A socket that is connected with this plug in another way than by being its socket: it gets the same cells. For subclasses. */
  getFarSocket() {
    return null;
  }

  shouldRebuildNodeForConfig(key) {
    return key === "arrayInput";
  }

  updateConfig(patch = {}, world) {
    if ("arrayInput" in patch) {
      this.config.arrayInput = Boolean(patch.arrayInput);
    }
    if ("socketKey" in patch) {
      this.config.socketKey = String(patch.socketKey ?? "default").trim() || "default";
    }
    adjustPlugPorts(this);
    this.original?.setUp(this.config.arrayInput);
    if (!this.original && this.linkedSocketId && world) {
      const socket = world.entities.get(this.linkedSocketId);
      if (socket) world.syncPlugPair(socket, this);
    }
  }

  getInspectorActions() {
    const actions = [];
    if (this.linkedSocketId) {
      actions.push({ id: "unplug", label: "Unplug", primary: true, kind: "button" });
    }
    return actions;
  }

  async performAction(actionId, _payload, { world, view, renderInspector } = {}) {
    if (actionId === "unplug") {
      world?.unlinkPlugByPlugId?.(this.id);
      view?.refreshReadouts?.();
      renderInspector?.(this);
    }
  }

  resetValues() {
    if (this.original) {
      this.original.call("reset_values");
      return;
    }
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
    if (this.original) return this.original.readCell(address);
    const addr = Math.floor(Number(address) || 0);
    return this.memory[addr] ?? 0;
  }

  /** What is written into a plug can be read from its socket, and the other way round. */
  writeCell(address, value) {
    if (this.original) return this.original.writeCell(address, value);
    const socket = this._world?.entities.get(this.linkedSocketId);
    if (!socket) return false;
    socket.memory[Math.floor(Number(address) || 0)] = Number(value) || 0;
    return true;
  }

  /** The socket has got a cell for its plug. */
  receiveCell(address, value) {
    this.memory[Math.floor(Number(address) || 0)] = Number(value) || 0;
  }

  /** What the card says about its settings, one text for each. */
  describeSettings() {
    return describePlug(this.config);
  }

  renderCardPreview() {
    const linked = Boolean(this.linkedSocketId);
    const settings = this.describeSettings().join(" · ");
    return {
      previewKey: `plug:${linked ? this.linkedSocketId : 0}:${settings}`,
      tag: "div",
      className: `wire-puzzle-badge wire-puzzle-badge--plug${linked ? " is-linked" : ""}`,
      children: [
        {
          tag: "span",
          className: "wire-puzzle-status",
          text: linked ? `Linked -> ${this.linkedSocketId}` : "Unlinked"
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