import { BaseEntity } from "./base_entity.js";
import { withOriginalClass } from "./original_class.js";

export const USUAL_BUTTON_COLOR = "#d64545"; // it is red in the game when it is on

/** The color of a text that can be read on a lit cap of this color, "#rrggbb". */
function getInk(color) {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.24 ? "#1b1b1b" : "#ffffff";
}

/**
 * Wire Button (lua/entities/gmod_wire_button.lua). While the original code of Wiremod runs, a player uses it there, and it holds the button as long as the
 * mouse does here: see lua_part.js.
 */
export class WireButtonEntity extends withOriginalClass(BaseEntity) {
  #isOnInLua = false;

  static className = "gmod_wire_button";
  static title = "Button";
  static printName = "Wire Button";
  static category = "Wiremod";

  static schema = [
    { key: "toggle", label: "Toggle", type: "checkbox" },
    { key: "entityout", label: "Output Entity / EntID", type: "checkbox" },
    { key: "offValue", label: "Value Off", type: "number", step: "any" },
    { key: "onValue", label: "Value On", type: "number", step: "any" }
  ];

  constructor(opts = {}) {
    super(opts);
    const cfg = opts.config || {};

    this.config = {
      toggle: Boolean(cfg.toggle ?? false),
      entityout: Boolean(cfg.entityout ?? false),
      offValue: Number(cfg.offValue ?? 0),
      onValue: Number(cfg.onValue ?? 1),
      toggledOn: Boolean(cfg.toggledOn ?? false)
    };

    this._held = false;
    this._lastActivator = null;
    this._syncPorts();
    this._applyState(this._isOn(), null, null);
  }

  _isOn() {
    if (this.original) return this.#isOnInLua;
    return this.config.toggle ? this.config.toggledOn : this._held;
  }

  /** Is the mouse on it? Lua asks for it. */
  get isHeld() {
    return this._held;
  }

  /** ENT:Switch() of Lua */
  onSwitched(isOn) {
    this.#isOnInLua = isOn;
    if (this.config.toggle) this.config.toggledOn = isOn;
  }

  #setUpLua() {
    const { toggle, entityout, offValue, onValue } = this.config;
    this.original.setUp(toggle, offValue, onValue, "", entityout);
  }

  onOriginal(part) {
    if (part) {
      part.call("set_on", this.config.toggle ? this.config.toggledOn : this._held);
      this.#setUpLua();
    } else this._applyState(this._isOn(), null);
  }

  _syncPorts() {
    const { entityout, offValue, toggle } = this.config;
    this.changePorts("inputs", toggle ? [{ name: "Set", type: "n" }] : []);
    this.changePorts("outputs", [
      { name: "Out", type: "n", value: offValue },
      ...(entityout ? [{ name: "EntID", type: "n" }, { name: "Entity", type: "e" }] : [])
    ]);
  }

  _applyState(on, world, activator = null) {
    const value = on ? this.config.onValue : this.config.offValue;
    this.setOutput("Out", value);

    if (this.config.entityout) {
      this._lastActivator = on ? activator ?? this._lastActivator : null;
      this.setOutput("EntID", this._lastActivator?.entIndex ?? 0);
      this.setOutput("Entity", this._lastActivator);
    }

    world?.propagateWires?.();
  }

  onInputChange(name, value) {
    if (this.original) {
      this.original.triggerInput(name);
      return;
    }
    if (name === "Set" && this.config.toggle) {
      this.config.toggledOn = Number(value) !== 0;
      this._applyState(this.config.toggledOn, null);
    }
  }

  pressDown(world, activator = world?.localPlayer ?? null) {
    if (this.original) {
      this._held = true;
      world.playerWorld.useEntity(activator, this);
      world.propagateWires();
      return;
    }
    if (this.config.toggle) {
      this.config.toggledOn = !this.config.toggledOn;
      this._applyState(this.config.toggledOn, world, activator);
    } else {
      this._held = true;
      this._applyState(true, world, activator);
    }
  }

  pressUp(world) {
    if (this.original) {
      this._held = false; // Lua lets it go in its next Think()
      return;
    }
    if (this.config.toggle) return;
    if (!this._held) return;
    this._held = false;
    this._applyState(false, world, null);
  }

  trigger(world) {
    if (this.config.toggle && !this.original) {
      this.pressDown(world);
    } else {
      this.pressDown(world);
      this._pulseTicksLeft = 2;
    }
  }

  shouldRebuildNodeForConfig(key) {
    return key === "toggle" || key === "entityout";
  }

  getInspectorActions() {
    const label = this.config.toggle
      ? (this.config.toggledOn ? "Turn Off" : "Turn On")
      : "Press / Toggle";
    return [{ id: "toggle", label, primary: true, kind: "button" }];
  }

  async performAction(actionId, _payload, { world, view, renderInspector } = {}) {
    if (actionId === "pressDown") {
      this.pressDown(world);
    } else if (actionId === "pressUp") {
      this.pressUp(world);
    } else if (actionId === "toggle") {
      this.trigger(world);
    } else {
      return;
    }

    view?.refreshReadouts?.();
    renderInspector?.(this);
  }

  updateConfig(patch = {}, world) {
    if ("toggle" in patch) {
      this.config.toggle = Boolean(patch.toggle);
      if (!this.config.toggle) {
        this.config.toggledOn = false;
      }
    }
    if ("entityout" in patch) this.config.entityout = Boolean(patch.entityout);
    if ("offValue" in patch) this.config.offValue = Number(patch.offValue) || 0;
    if ("onValue" in patch) this.config.onValue = Number(patch.onValue) || 0;

    this._syncPorts();
    if (this.original) this.#setUpLua();
    else this._applyState(this._isOn(), world);
  }

  think(_dt, world) {
    if (this._pulseTicksLeft > 0) {
      this._pulseTicksLeft -= 1;
      if (this._pulseTicksLeft === 0) {
        this.pressUp(world);
      }
    }
  }

  renderCardPreview() {
    const isOn = this._isOn();
    const outVal = this.outputs.get("Out")?.value ?? this.config.offValue;
    const modeLabel = this.config.toggle ? "TOGGLE" : "HOLD";

    const syncInspector = (entity, view) => {
      if (typeof view.onSelect === "function" && view.selectedId === entity.id) {
        view.onSelect(entity);
      }
    };

    this._shown = { isOn, meta: `${modeLabel} · ${this.config.offValue} / ${this.config.onValue} -> ${outVal}` };
    this._paintPreview();
    return {
      previewKey: "button", // the element stays and is only painted again, or its cap could not move
      tag: "div",
      className: "push-button",
      children: [
        {
          tag: "button",
          className: "push-button-control",
          attrs: { type: "button" },
          children: [{ tag: "span", className: "push-button-cap", children: [{ tag: "span" }] }],
          events: {
            pointerdown: (e, { entity, world, view }) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              if (e.isTrusted !== false) e.currentTarget.setPointerCapture?.(e.pointerId); // or there may be no such pointer
              entity.pressDown(world);
              view.refreshReadouts();
              syncInspector(entity, view);
            },
            pointerup: (e, { entity, world, view }) => {
              e.stopPropagation();
              if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              entity.pressUp(world);
              view.refreshReadouts();
              syncInspector(entity, view);
            },
            pointercancel: (e, { entity, world, view }) => {
              e.stopPropagation();
              entity.pressUp(world);
              view.refreshReadouts();
              syncInspector(entity, view);
            }
          }
        },
        {
          tag: "div",
          className: "push-button-meta"
        }
      ],
      mount: (el) => {
        this._previewEl = el;
        this._paintedKey = "";
        this._paintPreview();
      }
    };
  }

  /** Color and text of the cap, "": the usual ones. See button_look.js. */
  getLook() {
    return { color: "", text: "" };
  }

  _paintPreview() {
    if (!this._previewEl) return; // there is no card yet
    const { isOn, meta } = this._shown;
    const look = this.getLook();
    const color = look.color || USUAL_BUTTON_COLOR;
    const text = look.text || (isOn ? "PRESSED" : "PRESS");
    const key = JSON.stringify([isOn, meta, color, text]);
    if (this._paintedKey === key) return;
    this._paintedKey = key;
    const [control, metaEl] = this._previewEl.children;
    this._previewEl.classList.toggle("is-on", isOn);
    this._previewEl.style.setProperty("--button", color);
    this._previewEl.style.setProperty("--button-ink", getInk(color));
    control.querySelector(".push-button-cap > span").textContent = text;
    metaEl.textContent = meta;
  }
}
