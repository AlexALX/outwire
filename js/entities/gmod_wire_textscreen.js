import { ScreenEntity } from "./screen_entity.js";
import { drawTextLayout, fontLabel, fontMetrics } from "../wire/fonts.js";
import { WIRELINK_OUTPUT_NAME } from "../wire/wirelib.js";
import { makeVec } from "../world/vector.js";

// Fonts offered by the Wiremod text screen tool (lua/wire/stools/textscreen.lua),
// without its Half-Life 2 icon fonts, which a browser cannot draw
const TEXTSCREEN_FONTS = [
  "WireGPU_ConsoleFont",
  "Coolvetica",
  "Arial",
  "Lucida Console",
  "Trebuchet",
  "Courier New",
  "Times New Roman",
  "ChatFont",
  "Marlett",
  "Verdana",
  "Tahoma",
  "Trebuchet MS"
];

// The text screen draws on a 1024x1024 render target (ENT:Draw)
const RT_SIZE = 1024;

function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampByte(val, fallback = 0) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(255, n));
}

/** ENT:Setup / TriggerInput("Font"): any font name, at most 32 characters. */
function normalizeFontName(raw) {
  const clean = String(raw ?? "").slice(0, 32);
  return clean.trim() ? clean : "Arial";
}

function normalizeColor(input, fallback) {
  if (input && typeof input === "object") {
    if ("r" in input || "g" in input || "b" in input) {
      return {
        r: clampByte(input.r, fallback.r),
        g: clampByte(input.g, fallback.g),
        b: clampByte(input.b, fallback.b)
      };
    }
    if ("x" in input || "y" in input || "z" in input) {
      return {
        r: clampByte(input.x, fallback.r),
        g: clampByte(input.y, fallback.g),
        b: clampByte(input.z, fallback.b)
      };
    }
  }
  if (typeof input === "string") {
    const hex = input.trim();
    const m = hex.match(/^#?([0-9a-f]{6})$/i);
    if (m) {
      const num = parseInt(m[1], 16);
      return {
        r: (num >> 16) & 255,
        g: (num >> 8) & 255,
        b: num & 255
      };
    }
    const parts = hex.split(",").map((s) => Number(s.trim()));
    if (parts.length >= 3 && parts.every((n) => Number.isFinite(n))) {
      return {
        r: clampByte(parts[0], fallback.r),
        g: clampByte(parts[1], fallback.g),
        b: clampByte(parts[2], fallback.b)
      };
    }
  }
  return { ...fallback };
}

function colorToCss({ r, g, b }) {
  return `rgb(${r}, ${g}, ${b})`;
}

const colorToVec = ({ r, g, b }) => makeVec(r, g, b);

function formatTextScreenText(raw) {
  return String(raw ?? "").replace(/<br\s*\/?>/gi, "\n").slice(0, 1024);
}

export class WireTextScreenEntity extends ScreenEntity {
  static className = "gmod_wire_textscreen";
  static title = "Text Screen";
  static printName = "Wire Text Screen";
  static category = "Wiremod";
  static isScreen = true;

  static schema = [
    { key: "text", label: "Default Text", type: "text" },
    { key: "chrPerLine", label: "Chars Per Line (1-15)", type: "number" },
    {
      key: "textJust",
      label: "Horizontal Align",
      type: "select",
      options: [
        { value: "0", label: "Left (0)" },
        { value: "1", label: "Center (1)" },
        { value: "2", label: "Right (2)" }
      ]
    },
    {
      key: "valign",
      label: "Vertical Align",
      type: "select",
      options: [
        { value: "0", label: "Top (0)" },
        { value: "1", label: "Middle (1)" },
        { value: "2", label: "Bottom (2)" }
      ]
    },
    {
      key: "tfont",
      label: "Font",
      type: "select",
      options: TEXTSCREEN_FONTS.map((f) => ({ value: f, label: fontLabel(f) }))
    },
    { key: "fgColorHex", label: "Text Color", type: "color" },
    { key: "bgColorHex", label: "Background Color", type: "color" }
  ];

  constructor(opts = {}) {
    super(opts);
    const cfg = opts.config || {};

    this.text = formatTextScreenText(cfg.text ?? "READY");
    this.chrPerLine = clampInt(cfg.chrPerLine ?? 10, 1, 15, 10);
    this.textJust = clampInt(cfg.textJust ?? 1, 0, 2, 1);
    this.valign = clampInt(cfg.valign ?? 0, 0, 2, 0);
    this.tfont = normalizeFontName(cfg.tfont);

    this.fgColor = normalizeColor(cfg.fgColor, { r: 255, g: 255, b: 255 });
    this.bgColor = normalizeColor(cfg.bgColor, { r: 0, g: 0, b: 0 });

    this._syncConfigFields();

    this.defineInput("String", "s", this.text);
    this.defineInput("Font", "s", this.tfont);
    this.defineInput("FGColor", "v", colorToVec(this.fgColor));
    this.defineInput("BGColor", "v", colorToVec(this.bgColor));
    this.setSpecialOutput(WIRELINK_OUTPUT_NAME, true);
  }

  _toHex({ r, g, b }) {
    const h = (n) => n.toString(16).padStart(2, "0");
    return `#${h(r)}${h(g)}${h(b)}`;
  }

  _syncConfigFields() {
    this.config.text = this.text;
    this.config.chrPerLine = this.chrPerLine;
    this.config.textJust = this.textJust;
    this.config.valign = this.valign;
    this.config.tfont = this.tfont;
    this.config.fgColor = { ...this.fgColor };
    this.config.bgColor = { ...this.bgColor };
    this.config.fgColorHex = this._toHex(this.fgColor);
    this.config.bgColorHex = this._toHex(this.bgColor);
  }

  setup(defaultText, chrPerLine, textJust, valign, tfont, fgColor, bgColor) {
    this.fgColor = normalizeColor(fgColor, { r: 255, g: 255, b: 255 });
    this.bgColor = normalizeColor(bgColor, { r: 0, g: 0, b: 0 });
    this.chrPerLine = clampInt(chrPerLine, 1, 15, 10);
    this.textJust = clampInt(textJust, 0, 2, 1);
    this.valign = clampInt(valign, 0, 2, 0);
    this.tfont = normalizeFontName(tfont);
    this.onInputChange("String", defaultText ?? "");
    this._syncConfigFields();
  }

  updateConfig(patch = {}, world) {
    if ("text" in patch) {
      this.text = formatTextScreenText(patch.text);
      this.setInput("String", this.text);
    }
    if ("chrPerLine" in patch) {
      this.chrPerLine = clampInt(patch.chrPerLine, 1, 15, 10);
    }
    if ("textJust" in patch) {
      this.textJust = clampInt(patch.textJust, 0, 2, 1);
    }
    if ("valign" in patch) {
      this.valign = clampInt(patch.valign, 0, 2, 0);
    }
    if ("tfont" in patch) {
      this.tfont = normalizeFontName(patch.tfont);
      this.setInput("Font", this.tfont);
    }
    if ("fgColorHex" in patch || "fgColor" in patch) {
      this.fgColor = normalizeColor(patch.fgColorHex ?? patch.fgColor, this.fgColor);
      this.setInput("FGColor", colorToVec(this.fgColor));
    }
    if ("bgColorHex" in patch || "bgColor" in patch) {
      this.bgColor = normalizeColor(patch.bgColorHex ?? patch.bgColor, this.bgColor);
      this.setInput("BGColor", colorToVec(this.bgColor));
    }

    this._syncConfigFields();
    this.onLuaScreen(this.luaScreen);
    world?.propagateWires?.();
  }

  /** ENT:Setup(), colors as lists */
  onLuaScreen(screen) {
    const [fgColor, bgColor] = [this.fgColor, this.bgColor].map(({ r, g, b }) => [r, g, b]);
    screen?.setUp(this.text, this.chrPerLine, this.textJust, this.valign, this.tfont, fgColor, bgColor);
  }

  onInputChange(name, value) {
    if (name === "String") {
      this.text = formatTextScreenText(value);
      this.config.text = this.text;
    } else if (name === "Font") {
      this.tfont = normalizeFontName(value);
      this.config.tfont = this.tfont;
    } else if (name === "FGColor") {
      this.fgColor = normalizeColor(value, this.fgColor);
      this._syncConfigFields();
    } else if (name === "BGColor") {
      this.bgColor = normalizeColor(value, this.bgColor);
      this._syncConfigFields();
    }
    this.luaScreen?.triggerInput(name);
  }

  _renderKey() {
    const { r, g, b } = this.fgColor;
    const bg = this.bgColor;
    return JSON.stringify([this.text, this.chrPerLine, this.textJust, this.valign, this.tfont, r, g, b, bg.r, bg.g, bg.b]);
  }

  /** ENT:Draw: the text on the 1024x1024 render target. */
  _paintPreview(force = false) {
    const canvas = this._previewCanvas;
    if (!canvas || !canvas.isConnected) return;
    const key = this._renderKey();
    if (!force && key === this._paintedKey) return;
    this._paintedKey = key;

    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(canvas.width / RT_SIZE, canvas.height / RT_SIZE);
    ctx.fillStyle = colorToCss(this.bgColor);
    ctx.fillRect(0, 0, RT_SIZE, RT_SIZE);

    // ENT:CreateFont: size 760 / chrPerLine, weight 400
    const chr = clampInt(this.chrPerLine, 1, 15, 10);
    const metrics = fontMetrics(this.tfont, 760 / chr, 400);
    ctx.font = metrics.css;
    ctx.fillStyle = colorToCss(this.fgColor);
    drawTextLayout(ctx, this.text, 0, 0, RT_SIZE, RT_SIZE, this.textJust, this.valign, metrics);
  }

  renderCardPreview() {
    if (this.luaScreen) return this.renderLuaPicture("wire-textscreen-box");
    this._paintPreview();
    return {
      tag: "canvas",
      className: "wire-textscreen-box",
      previewKey: "textscreen",
      attrs: { width: RT_SIZE, height: RT_SIZE },
      mount: (el, { entity }) => {
        entity._previewCanvas = el;
        entity._paintPreview(true);
      }
    };
  }
}