import { BaseEntity } from "./base_entity.js";
import { withOriginalClass } from "./original_class.js";

const CHANNELS = ["r", "g", "b", "a"];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function toNumber(value, fallback) {
  const number = Number(value ?? fallback);
  return Number.isFinite(number) ? number : fallback;
}

const toHexColor = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback);

/** @returns {{ r: number, g: number, b: number, a: number }} */
function parseColor(hex, alpha) {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return { r, g, b, a: alpha };
}

/**
 * Wire Indicator (lua/entities/gmod_wire_indicator.lua): a lamp whose color goes from color A to
 * color B while its input goes from value A to value B. E2 gets the color with getColor().
 */
export class WireIndicatorEntity extends withOriginalClass(BaseEntity) {
  static className = "gmod_wire_indicator";
  static title = "Indicator";
  static printName = "Wire Indicator";
  static category = "Wiremod";
  static hasOwnColor = true;
  static schema = [
    { key: "a", label: "A Value", type: "number", step: "any" },
    { key: "aColor", label: "A Color", type: "color" },
    { key: "aAlpha", label: "A Alpha (0-255)", type: "number" },
    { key: "b", label: "B Value", type: "number", step: "any" },
    { key: "bColor", label: "B Color", type: "color" },
    { key: "bAlpha", label: "B Alpha (0-255)", type: "number" }
  ];

  constructor(opts = {}) {
    super(opts);
    this.defineInput("A");
    this.#setup(opts.config);
    this.#showValue(this.config.a);
  }

  /** ENT:Setup() */
  #setup({ a, aColor, aAlpha, b, bColor, bAlpha } = {}) {
    this.config = {
      ...this.config,
      a: toNumber(a, 0),
      aColor: toHexColor(aColor, "#ff0000"),
      aAlpha: clamp(toNumber(aAlpha, 255), 0, 255),
      b: toNumber(b, 1),
      bColor: toHexColor(bColor, "#00ff00"),
      bAlpha: clamp(toNumber(bAlpha, 255), 0, 255)
    };
  }

  updateConfig(patch = {}) {
    this.#setup({ ...this.config, ...patch });
    if (this.original) this.#setUpLua();
    else this.#showValue(this.inputs.get("A").value);
  }

  /** ENT:Setup() of Lua shows color A, a wire says something else. */
  #setUpLua() {
    const { a, aColor, aAlpha, b, bColor, bAlpha } = this.config;
    const [from, to] = [parseColor(aColor, aAlpha), parseColor(bColor, bAlpha)].map((color) => CHANNELS.map((key) => color[key]));
    this.original.setUp(a, ...from, b, ...to);
    if (this._world.getInputWire(this.id, "A")) this.original.triggerInput("A");
  }

  onOriginal(part) {
    if (part) this.#setUpLua();
  }

  onInputChange(name, value) {
    if (this.original) this.original.triggerInput(name);
    else if (name === "A") this.#showValue(value);
  }

  /** ENT:GetColorFromValue() */
  #showValue(value) {
    const { a, aColor, aAlpha, b, bColor, bAlpha } = this.config;
    // Not a number if A, B and the value are the same: then it is color A
    const factor = clamp((value - a) / (b - a), 0, 1) || 0;
    const from = parseColor(aColor, aAlpha);
    const to = parseColor(bColor, bAlpha);
    // The game keeps colors as bytes
    this.color = Object.fromEntries(CHANNELS.map((key) => [key, Math.floor((to[key] - from[key]) * factor + from[key])]));
  }

  renderCardPreview() {
    const { r, g, b, a } = this.color; // setColor() of E2 may have changed it
    const color = `rgba(${r}, ${g}, ${b}, ${a / 255})`;
    return {
      previewKey: color,
      tag: "div",
      className: "wire-indicator",
      attrs: { style: `--indicator-color: ${color}` }
    };
  }
}
