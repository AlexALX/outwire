import { ScreenEntity } from "./screen_entity.js";
import { drawTextAt, fontMetrics, textSize } from "../wire/fonts.js";

// GPU:RenderToWorld(nil, 188) on a model with a square screen, such as "Panel 1x1" in wiremonitors.lua (RatioX = 1):
// the pictures of all screens have the same size on their cards
const SCREEN_H = 188;
const SCREEN_W = SCREEN_H;
// Pixels of the canvas, twice as many as on the card: sharp on a graph that is zoomed in
const PREVIEW_SIZE = 1024;

// Fonts of gmod_wire_screen.lua. "Trebuchet18" is a Garry's Mod font (Trebuchet MS,
// size 18); the others are made from the same coolvetica font data, including
// the one named "Trebuchet36".
const FONTS = {
  header: ["Trebuchet MS", 18, 900],
  headerLarge: ["Coolvetica", 36, 400],
  value: ["Coolvetica", 64, 400],
  valueLarge: ["Coolvetica", 128, 400]
};
const SMALL_HEADER_HEIGHT = 20;
const LARGE_HEADER_HEIGHT = 40;

function toFiniteNumber(v, fallback = 0) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function formatNiceTime(seconds) {
  const sec = Math.max(0, Math.floor(toFiniteNumber(seconds, 0)));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatNiceNumber(n, compact = false) {
  const abs = Math.abs(n);
  if (compact && abs >= 1e9) return `${(n / 1e9).toFixed(1)}G`;
  if (compact && abs >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (compact && abs >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return Number(n.toFixed(2)).toString();
}

export class WireNumScreenEntity extends ScreenEntity {
  static className = "gmod_wire_screen";
  static title = "Wire Screen";
  static printName = "Wire Screen";
  static category = "Wiremod";
  static isScreen = true;

  static schema = [
    { key: "singleValue", label: "Single Value (only A)", type: "checkbox" },
    { key: "singleBigFont", label: "Big Font on Single", type: "checkbox" },
    { key: "leftAlign", label: "Left Align", type: "checkbox" },
    { key: "floor", label: "Floor", type: "checkbox" },
    { key: "formatNumber", label: "Format Number", type: "checkbox" },
    { key: "formatTime", label: "Format Time", type: "checkbox" },
    { key: "textA", label: "Text A", type: "text" },
    { key: "textB", label: "Text B", type: "text" }
  ];

  constructor(opts = {}) {
    super(opts);
    const cfg = opts.config || {};

    this.config = {
      singleValue: Boolean(cfg.singleValue ?? false),
      singleBigFont: Boolean(cfg.singleBigFont ?? false),
      leftAlign: Boolean(cfg.leftAlign ?? false),
      floor: Boolean(cfg.floor ?? false),
      formatNumber: Boolean(cfg.formatNumber ?? false),
      formatTime: Boolean(cfg.formatTime ?? false),
      textA: String(cfg.textA ?? "Value A"),
      textB: String(cfg.textB ?? "Value B")
    };

    this.displayA = "0";
    this.displayB = "0";

    this._syncInputPorts();
  }

  _syncInputPorts() {
    const names = this.config.singleValue ? ["A"] : ["A", "B"];
    this.changePorts("inputs", names.map((name) => ({ name, type: "n" })));
  }

  onInputChange(name, value) {
    if (name === "A") {
      this.displayA = String(value ?? "");
    } else if (name === "B") {
      this.displayB = String(value ?? "");
    }
    this.luaScreen?.triggerInput(name);
  }

  onLuaScreen(screen) {
    if (!screen) return;
    this.#setUpLua();
    for (const name of this.inputs.keys()) screen.triggerInput(name);
  }

  /** ENT:Setup() */
  #setUpLua() {
    const { singleValue, singleBigFont, textA, textB, leftAlign, floor, formatNumber, formatTime } = this.config;
    this.luaScreen?.setUp(singleValue, singleBigFont, textA, textB, leftAlign, floor, formatNumber, formatTime);
  }

  shouldRebuildNodeForConfig(key) {
    return key === "singleValue";
  }

  updateConfig(patch = {}, world) {
    if ("singleValue" in patch) this.config.singleValue = Boolean(patch.singleValue);
    if ("singleBigFont" in patch) this.config.singleBigFont = Boolean(patch.singleBigFont);
    if ("leftAlign" in patch) this.config.leftAlign = Boolean(patch.leftAlign);
    if ("floor" in patch) this.config.floor = Boolean(patch.floor);
    if ("formatNumber" in patch) this.config.formatNumber = Boolean(patch.formatNumber);
    if ("formatTime" in patch) this.config.formatTime = Boolean(patch.formatTime);
    if ("textA" in patch) this.config.textA = String(patch.textA ?? "");
    if ("textB" in patch) this.config.textB = String(patch.textB ?? "");

    this._syncInputPorts();
    this.#setUpLua();
    world?.propagateWires?.();
  }

  formatValue(rawValue) {
    const num = toFiniteNumber(rawValue, 0);

    if (this.config.formatTime) {
      return formatNiceTime(num);
    }
    if (this.config.formatNumber) {
      const target = this.config.floor ? Math.floor(num) : num;
      return formatNiceNumber(target, this.config.floor);
    }
    if (this.config.floor) {
      return String(Math.floor(num));
    }
    return String(rawValue ?? "");
  }

  formatNumber(val) {
    return this.formatValue(val);
  }

  /** drawNumber(self, header, value, x, y, w, h) */
  _drawNumber(ctx, header, rawValue, x, y, w) {
    const big = this.config.singleValue && this.config.singleBigFont;
    const headerHeight = big ? LARGE_HEADER_HEIGHT : SMALL_HEADER_HEIGHT;

    ctx.fillStyle = "rgb(100, 100, 150)";
    ctx.fillRect(x, y, w, headerHeight);

    ctx.fillStyle = "rgb(255, 255, 255)";
    const headerFont = fontMetrics(...(big ? FONTS.headerLarge : FONTS.header));
    ctx.font = headerFont.css;
    const headerText = String(header ?? "");
    const hs = textSize(ctx, headerText, headerFont);
    drawTextAt(ctx, headerText, x + w / 2 - hs.w / 2, y + 2, headerFont);

    const valueFont = fontMetrics(...(big ? FONTS.valueLarge : FONTS.value));
    ctx.font = valueFont.css;
    const value = this.formatValue(rawValue);
    const vs = textSize(ctx, value, valueFont);
    const align = this.config.leftAlign ? 0 : 1;
    drawTextAt(ctx, value, x + (w / 2 - vs.w / 2) * align, y + headerHeight, valueFont);
  }

  _renderKey() {
    return JSON.stringify([this.config, this.displayA, this.displayB]);
  }

  /** ENT:Draw */
  _paintPreview(force = false) {
    const canvas = this._previewCanvas;
    if (!canvas || !canvas.isConnected) return;
    const key = this._renderKey();
    if (!force && key === this._paintedKey) return;
    this._paintedKey = key;

    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(canvas.width / SCREEN_W, canvas.height / SCREEN_H);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, SCREEN_W, SCREEN_H);
    ctx.clip();
    if (this.config.singleValue) {
      this._drawNumber(ctx, this.config.textA, this.displayA, 0, 0, SCREEN_W);
    } else {
      const h = SCREEN_H / 2;
      this._drawNumber(ctx, this.config.textA, this.displayA, 0, 0, SCREEN_W);
      this._drawNumber(ctx, this.config.textB, this.displayB, 0, h, SCREEN_W);
    }
    ctx.restore();
  }

  renderCardPreview() {
    if (this.luaScreen) return this.renderLuaPicture("wire-screen-box");
    this._paintPreview();
    return {
      tag: "canvas",
      className: "wire-screen-box",
      previewKey: "screen",
      attrs: { width: PREVIEW_SIZE, height: PREVIEW_SIZE },
      mount: (el, { entity }) => {
        entity._previewCanvas = el;
        entity._paintPreview(true);
      }
    };
  }
}
