// js/glua/render/text.js
// Fonts of surface.CreateFont() and the pictures of their letters. Each letter is painted once, white, into a big texture, and the renderer draws
// it from there in any color.

import { drawTextAt, fontMetrics, textSize } from "../../wire/fonts.js";
import { Texture } from "./materials.js";

const TAB = 4; // letters
const PAGE_SIZE = 1024, MAX_PAGES = 4;
const MAX_LETTER = 512; // pixels, the biggest that gets into a page. Bigger ones are painted smaller

const face = (font, size, weight = 500, more = {}) => ({ font, size, weight, antialias: true, ...more });

/** Fonts that the game has by itself. */
const GAME_FONTS = {
  Default: face("Tahoma", 16), DebugFixed: face("Courier New", 14), DebugFixedSmall: face("Courier New", 14), Marlett: face("Marlett", 13),
  Trebuchet18: face("Trebuchet MS", 18, 900), Trebuchet24: face("Trebuchet MS", 24, 900), ChatFont: face("Verdana", 17, 700, { shadow: true }),
  HudHintTextLarge: face("Verdana", 14, 1000, { additive: true }), HudHintTextSmall: face("Verdana", 11, 0, { additive: true }),
  CenterPrintText: face("Trebuchet MS", 18, 900, { additive: true }), HudSelectionText: face("Verdana", 8, 700),
  CloseCaption_Normal: face("Tahoma", 26), CloseCaption_Bold: face("Tahoma", 26, 900), CloseCaption_BoldItalic: face("Tahoma", 26, 900, { italic: true }),
  TargetID: face("Trebuchet MS", 24, 900, { shadow: true }), TargetIDSmall: face("Trebuchet MS", 18, 900, { shadow: true }),
  HL2MPTypeDeath: face("Verdana", 30, 0), BudgetLabel: face("Courier New", 14, 400, { outline: true }), HudNumbers: face("Verdana", 32, 0, { additive: true }),
  DermaDefault: face("Tahoma", 13), DermaDefaultBold: face("Tahoma", 13, 800), DermaLarge: face("Roboto", 32), GModNotify: face("Arial", 20, 1000),
  ScoreboardDefault: face("Helvetica", 22, 800), ScoreboardDefaultTitle: face("Helvetica", 32, 800), GModToolName: face("Roboto", 80, 1000),
  GModToolSubtitle: face("Roboto", 24, 1000), GModToolHelp: face("Roboto", 17, 1000), GModToolScreen: face("Helvetica", 60, 900),
  ContentHeader: face("Helvetica", 50, 1000), GModWorldtip: face("Helvetica", 20, 700)
};

/** Measures without a canvas, for Node: about the size that letters have. */
const PLAIN_PAINTER = {
  getAdvance: (_font, _letter, { height }) => Math.round(height / 2),
  paint: () => null
};

/**
 * Paints letters with the canvas of a browser.
 * @param {(width: number, height: number) => HTMLCanvasElement|OffscreenCanvas} createCanvas
 */
export function createCanvasPainter(createCanvas) {
  const ruler = createCanvas(1, 1).getContext("2d");
  return {
    getAdvance: (_font, letter, metrics) => textSize(ruler, letter, metrics).w,
    paint(font, letter, metrics, scale) {
      const { blursize = 0, outline, shadow, antialias } = font;
      const margin = Math.ceil(metrics.height / 4) + blursize + 2;
      const advance = textSize(ruler, letter, metrics).w;
      const width = Math.ceil((advance + margin * 2) * scale), height = Math.ceil((metrics.height + margin * 2) * scale);
      const canvas = createCanvas(width, height), ctx = canvas.getContext("2d", { willReadFrequently: !antialias });
      ctx.scale(scale, scale);
      const draw = (x, y, color) => {
        ctx.fillStyle = color;
        if (!font.italic) return drawTextAt(ctx, letter, margin + x, margin + y, metrics);
        ctx.save();
        ctx.transform(1, 0, -0.2, 1, (margin + metrics.ascent) * 0.2, 0);
        drawTextAt(ctx, letter, margin + x, margin + y, metrics);
        ctx.restore();
      };
      if (outline) for (const [x, y] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) draw(x, y, "#000000");
      else if (shadow) draw(1, 1, "#000000");
      if (blursize > 0) ctx.filter = `blur(${blursize * scale * 0.5}px)`;
      draw(0, 0, "#ffffff");
      if (font.underline) ctx.fillRect(margin, margin + metrics.ascent + 1, advance, 1);
      if (font.strikeout) ctx.fillRect(margin, margin + Math.round(metrics.ascent * 0.7), advance, 1);
      if (!antialias) sharpen(ctx, width, height);
      return { picture: canvas, width, height, margin };
    }
  };
}

/** Pixels of a font without smooth edges are there or not. */
function sharpen(ctx, width, height) {
  const image = ctx.getImageData(0, 0, width, height);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] > 110 ? 255 : 0;
  ctx.putImageData(image, 0, 0);
}

export class Fonts {
  #fonts = new Map(); // name in lower case -> { ...options, metrics, letters }
  #pages = [];
  #painter;
  #write;
  #beforeReset;

  /**
   * @param {object} options
   * @param {{ getAdvance: Function, paint: Function }|null} options.painter see createCanvasPainter()
   * @param {(texture: Texture, x: number, y: number, picture: *) => void} options.write puts a picture into a texture
   * @param {() => void} options.beforeReset the letters that are drawn already have to get on their way, their places will be used again
   */
  constructor({ painter, write, beforeReset }) {
    this.#painter = painter ?? PLAIN_PAINTER;
    this.#write = write;
    this.#beforeReset = beforeReset;
    for (const [name, options] of Object.entries(GAME_FONTS)) this.create(name, options);
  }

  /** @param {object} options those of surface.CreateFont() */
  create(name, options) {
    const metrics = fontMetrics(options.font ?? "Arial", Math.min(Math.max(options.size ?? 13, 4), 255), options.weight ?? 500);
    this.#fonts.set(name.toLowerCase(), { antialias: true, ...options, metrics, letters: new Map() });
  }

  has(name) {
    return this.#fonts.has(name.toLowerCase());
  }

  /** A font, that of the game if there is none with this name. */
  get(name) {
    return this.#fonts.get(name.toLowerCase()) ?? this.#fonts.get("default");
  }

  /** surface.GetTextSize() @returns {[number, number]} */
  getSize(font, text) {
    const lines = text.split("\n");
    const width = Math.max(...lines.map((line) => [...line].reduce((sum, letter) => sum + this.#getAdvance(font, letter), 0)));
    return [width, lines.length * font.metrics.height];
  }

  /**
   * Gives the places of the letters of a line to `draw`: the texture, x, y, width, height, and the part of the texture from 0 to 1.
   * @param {number} scale pixels for each unit of the picture
   * @returns {number} where the next letter would be
   */
  layOut(font, text, x, y, scale, draw) {
    for (const letter of text) {
      const cell = letter === " " || letter === "\t" ? null : this.#getCell(font, letter, scale);
      if (cell) draw(cell.texture, x - cell.margin, y - cell.margin, cell.width, cell.height, cell.part);
      x += this.#getAdvance(font, letter);
    }
    return x;
  }

  #getAdvance(font, letter) {
    const key = `advance ${letter}`;
    let advance = font.letters.get(key);
    if (advance === undefined) {
      advance = letter === "\t" ? this.#painter.getAdvance(font, " ", font.metrics) * TAB : letter < " " ? 0
        : this.#painter.getAdvance(font, letter, font.metrics);
      font.letters.set(key, advance);
    }
    return advance;
  }

  #getCell(font, letter, scale) {
    const key = `${scale} ${letter}`;
    let cell = font.letters.get(key);
    if (cell === undefined) {
      cell = this.#paint(font, letter, scale);
      font.letters.set(key, cell);
    }
    return cell;
  }

  #paint(font, letter, scale) {
    const fitting = Math.min(scale, MAX_LETTER / (font.metrics.height * 1.5 + 8 + (font.blursize ?? 0) * 2));
    const painted = this.#painter.paint(font, letter, font.metrics, fitting);
    if (!painted || painted.width > PAGE_SIZE || painted.height > PAGE_SIZE) return null;
    const { picture, width, height, margin } = painted, { page, x, y } = this.#findPlace(width, height);
    this.#write(page.texture, x, y, picture);
    return {
      texture: page.texture, margin, width: width / fitting, height: height / fitting,
      part: [x, y, x + width, y + height].map((at) => at / PAGE_SIZE)
    };
  }

  /** Letters fill a page in rows, each as high as its highest letter. */
  #findPlace(width, height) {
    let page = this.#pages.at(-1);
    if (page && page.x + width > PAGE_SIZE) Object.assign(page, { x: 0, y: page.y + page.rowHeight, rowHeight: 0 });
    if (!page || page.y + height > PAGE_SIZE) {
      if (this.#pages.length === MAX_PAGES) this.#reset();
      const texture = new Texture("letters", PAGE_SIZE, PAGE_SIZE, { clamps: true });
      page = { texture, x: 0, y: 0, rowHeight: 0 };
      this.#pages.push(page);
    }
    const place = { page, x: page.x, y: page.y };
    page.x += width;
    page.rowHeight = Math.max(page.rowHeight, height);
    return place;
  }

  #reset() {
    this.#beforeReset(this.#pages.map(({ texture }) => texture));
    this.forget();
  }

  /** The pictures of all letters are gone, they are painted again when they are needed. */
  forget() {
    this.#pages = [];
    for (const font of this.#fonts.values()) {
      for (const key of font.letters.keys()) if (!key.startsWith("advance")) font.letters.delete(key);
    }
  }
}
