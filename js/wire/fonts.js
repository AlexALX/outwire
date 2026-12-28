// js/wire/fonts.js
// Garry's Mod surface fonts on a canvas, shared by the screens that draw text
// (EGP, Text Screen, Wire Screen).
//
// surface.CreateFont({ font = face, size = n }) on Windows makes a GDI font
// whose cell height (ascent + descent) is `n` pixels (truncated to an integer),
// while CSS sizes fonts by their em size, so the CSS size is
// n / (ascent + descent), and GDI only has whole ones. surface.GetTextSize
// returns that cell height as the text height and surface.SetTextPos sets the
// top left corner of the cell. A face that is not installed falls back to
// Tahoma; that is also what happens to names of other surface fonts used as a
// face (EGP's "WireGPU_ConsoleFont", "ChatFont", ...).
//
// The game draws text letter by letter, and each letter takes a whole number of
// pixels. In small bold fonts the hints of the font also move the edges of the
// letters to whole pixels, which makes them thinner than a browser draws them:
// see glyph_boxes.js and drawHintedText().
//
// The page only uses fonts Windows has by default, so screens look the same on
// every Windows PC.

import { hintedFont } from "./glyph_boxes.js";

// Fonts by their Garry's Mod name. Every page font is one that Windows has by
// default; fonts it does not have are drawn with the closest Windows font.
//   family:     the Windows font the canvas draws with
//   ascent, descent: winAscent / winDescent (em units) of the font the game
//               uses, which decide how big `size` draws
//   widthScale: horizontal scale that brings the Windows font to the width of
//               the game font
//   note:       how the font differs from the game, for font pickers
const TAHOMA_METRICS = { ascent: 2049 / 2048, descent: 423 / 2048 };
const ARIAL_METRICS = { ascent: 1854 / 2048, descent: 434 / 2048 };

const TAHOMA = { family: "Tahoma", ...TAHOMA_METRICS };
// What the game draws for a face that is not installed
const GAME_FALLBACK = { ...TAHOMA, note: "not a font face, Tahoma in game" };

const FONT_FACES = {
  tahoma: TAHOMA,
  arial: { family: "Arial", ...ARIAL_METRICS },
  verdana: { family: "Verdana", ascent: 2059 / 2048, descent: 430 / 2048 },
  "trebuchet ms": { family: "Trebuchet MS", ascent: 1923 / 2048, descent: 455 / 2048 },
  "courier new": { family: "Courier New", ascent: 1705 / 2048, descent: 615 / 2048 },
  "lucida console": { family: "Lucida Console", ascent: 1616 / 2048, descent: 432 / 2048 },
  consolas: { family: "Consolas", ascent: 1884 / 2048, descent: 514 / 2048 },
  "times new roman": { family: "Times New Roman", ascent: 1825 / 2048, descent: 443 / 2048 },
  marlett: { family: "Marlett", ascent: 1638 / 2048, descent: 410 / 2048 },
  // Names of other surface fonts, used as a face
  wiregpu_consolefont: GAME_FALLBACK,
  chatfont: GAME_FALLBACK,
  trebuchet: GAME_FALLBACK,
  // Fonts shipped with Garry's Mod (garrysmod/resource/fonts), not with Windows.
  // Coolvetica is narrower than Arial; the scale is an estimate, not measured
  // against the game yet.
  coolvetica: { family: "Arial", ...ARIAL_METRICS, widthScale: 0.88, note: "substitute: Arial, narrowed" },
  roboto: { family: "Segoe UI", ascent: 1946 / 2048, descent: 512 / 2048, note: "substitute: Segoe UI" }
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function fontFace(font) {
  const name = String(font ?? "").trim();
  const known = FONT_FACES[name.toLowerCase()];
  if (known) return known;
  // Any other installed font is used as it is (sized like Tahoma); a missing
  // one falls back to Tahoma like in the game.
  const safe = name.replace(/["\\]/g, "");
  return safe ? { ...TAHOMA_METRICS, family: safe, fallback: "Tahoma" } : TAHOMA;
}

/** Font picker label: the Garry's Mod name and how the page draws it. */
export function fontLabel(font) {
  const note = fontFace(font).note;
  return note ? `${font} (${note})` : String(font);
}

/**
 * The font surface.CreateFont({ font, size, weight }) makes: the CSS font and
 * the metrics surface.GetTextSize / surface.SetTextPos use.
 * @returns {{css: string, height: number, ascent: number, widthScale: number, ppem: number,
 *   outlines: object, hinted: object|null}} `hinted` is for small bold fonts, see glyph_boxes.js
 */
export function fontMetrics(font, size, weight = 500) {
  const face = fontFace(font);
  // The font height ("tall") of a Source surface font is an integer
  const height = Math.max(1, Math.trunc(Number(size) || 1));
  const cell = face.ascent + face.descent;
  const w = Math.max(100, Math.min(900, Math.round(Number(weight) || 500)));
  // Pixels per em. GDI takes the largest size that fits into the height, this rounding gives the
  // same for Tahoma up to 128. Other fonts bring tables for it and can be a bit smaller there
  const ppem = Math.max(1, Math.floor(height / cell + 0.42));
  const families = `"${face.family}", ${face.fallback ? `"${face.fallback}", ` : ""}sans-serif`;
  const hinted = hintedFont(face.family, ppem, w);
  return {
    css: `${w} ${ppem}px ${families}`,
    height,
    ascent: Math.round((height * face.ascent) / cell),
    widthScale: face.widthScale ?? 1,
    ppem,
    outlines: outlinesOf(w, families),
    hinted: hinted && { ...hinted, outlines: outlinesOf(hinted.weight, families) }
  };
}

// ---------------------------------------------------------------------------
// Letters
// ---------------------------------------------------------------------------

// Outlines are measured in this size, where a browser does not round them
const MEASURE_PX = 512;
const outlineFonts = new Map();

/** What is known about the outlines of a font: its name for a canvas and the letters measured so far. */
function outlinesOf(weight, families) {
  const css = `${weight} ${MEASURE_PX}px ${families}`;
  let outlines = outlineFonts.get(css);
  if (!outlines) outlineFonts.set(css, outlines = { css, letters: new Map() });
  return outlines;
}

/** The box around the outline of a letter and its advance in em units (top and bottom go up). */
function letterOutline(ctx, letter, { css, letters }) {
  let outline = letters.get(letter);
  if (!outline) {
    const before = ctx.font;
    ctx.font = css;
    ctx.textBaseline = "alphabetic";
    const m = ctx.measureText(letter);
    ctx.font = before;
    outline = {
      left: -m.actualBoundingBoxLeft / MEASURE_PX,
      right: m.actualBoundingBoxRight / MEASURE_PX,
      top: m.actualBoundingBoxAscent / MEASURE_PX,
      bottom: -m.actualBoundingBoxDescent / MEASURE_PX,
      advance: m.width / MEASURE_PX
    };
    letters.set(letter, outline);
  }
  return outline;
}

/** The box of a letter in a hinted font, in pixels. */
function hintedBox(ctx, letter, { ppem, outlines, hinted }) {
  let box = hinted.boxes.get(letter);
  if (!box) {
    // Not in the table: about what the hints do to most of the letters
    const bold = letterOutline(ctx, letter, outlines);
    const drawn = letterOutline(ctx, letter, hinted.outlines);
    box = {
      left: Math.floor(bold.left * ppem),
      right: Math.floor(bold.right * ppem),
      top: Math.round(drawn.top * ppem),
      bottom: Math.round(drawn.bottom * ppem),
      advance: Math.round(bold.advance * ppem)
    };
    hinted.boxes.set(letter, box);
  }
  return box;
}

/** Pixels from the start of a letter to the next one. */
function letterAdvance(ctx, letter, metrics) {
  if (metrics.hinted) return hintedBox(ctx, letter, metrics).advance;
  return Math.round(letterOutline(ctx, letter, metrics.outlines).advance * metrics.ppem * metrics.widthScale);
}

/** surface.GetTextSize(text) */
export function textSize(ctx, text, metrics) {
  let w = 0;
  for (const letter of String(text)) w += letterAdvance(ctx, letter, metrics);
  return { w, h: metrics.height, ascent: metrics.ascent };
}

/** surface.SetTextPos(x, y) + surface.DrawText(text): (x, y) is the top left corner. */
export function drawTextAt(ctx, text, x, y, metrics) {
  // The surface library only knows whole pixels
  const left = Math.trunc(x);
  const top = Math.trunc(y);
  if (metrics.hinted) {
    drawHintedText(ctx, String(text), left, top, metrics);
    return;
  }
  ctx.font = metrics.css;
  ctx.textBaseline = "alphabetic";
  const scale = metrics.widthScale;
  if (scale !== 1) {
    ctx.save();
    ctx.scale(scale, 1);
  }
  let pen = left;
  for (const letter of String(text)) {
    if (letter !== " ") ctx.fillText(letter, pen / scale, top + metrics.ascent);
    pen += letterAdvance(ctx, letter, metrics);
  }
  if (scale !== 1) ctx.restore();
}

// ---------------------------------------------------------------------------
// Small bold fonts
// ---------------------------------------------------------------------------

// Pictures of texts: letters are drawn one by one and up to two times, which takes about ten
// times as long as a whole text, and a screen draws all its texts again when one of them changes.
const PICTURE_LIMIT = 1000;
// Pixels around the cell of the text, for letters that stand out of it
const PICTURE_PADDING = 4;
// Longer texts than this do not get one, a canvas cannot have any size
const PICTURE_MAX_WIDTH = 4096;
const pictures = new Map();

// Width of the vertical lines in pixels. The hints make them 2 pixels wide, but the game filters its
// screens in linear light: a light text gets a bit bolder by that, and a dark one thinner. This number
// comes closest to a screenshot of the game, and dark letters do so as their thin outlines are.
const LIGHT_STEM = 2.2;

/** The parts of a color as a canvas gives it back: "#rrggbb", or "rgba(r, g, b, a)" if translucent. */
function parseFillStyle(style) {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(style);
  if (hex) return { rgb: hex.slice(1).map((part) => parseInt(part, 16)), alpha: 1 };
  const parts = /^rgba?\(([^)]*)\)$/.exec(style)?.[1].split(",").map(Number);
  return parts?.length >= 3 ? { rgb: parts.slice(0, 3), alpha: parts[3] ?? 1 } : null;
}

/**
 * Draws a text of a hinted font. A picture of it has the full color, so where a letter is
 * drawn two times it does not get darker if the text is translucent.
 */
function drawHintedText(ctx, text, x, y, metrics) {
  const color = parseFillStyle(ctx.fillStyle);
  const isDark = Boolean(color) && Math.max(...color.rgb) < 128;
  const width = textSize(ctx, text, metrics).w;
  if (!width) return;
  if (!color || width > PICTURE_MAX_WIDTH || typeof document === "undefined") {
    drawHintedLetters(ctx, text, x, y, metrics, isDark);
    return;
  }
  const key = `${color.rgb}|${metrics.css}|${metrics.height}|${text}`;
  let picture = pictures.get(key);
  if (picture) {
    // The ones that were not used for the longest time are the first in the map
    pictures.delete(key);
  } else {
    if (pictures.size >= PICTURE_LIMIT) pictures.delete(pictures.keys().next().value);
    picture = document.createElement("canvas");
    picture.width = width + PICTURE_PADDING * 2;
    picture.height = metrics.height + PICTURE_PADDING * 2;
    const inner = picture.getContext("2d");
    inner.fillStyle = `rgb(${color.rgb})`;
    drawHintedLetters(inner, text, PICTURE_PADDING, PICTURE_PADDING, metrics, isDark);
  }
  pictures.set(key, picture);
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * color.alpha;
  ctx.drawImage(picture, x - PICTURE_PADDING, y - PICTURE_PADDING);
  ctx.globalAlpha = alpha;
}

/**
 * Fills the boxes of the letters with their outlines. Light letters are drawn a second time a bit
 * to the right, so that their vertical lines get as wide as LIGHT_STEM.
 */
function drawHintedLetters(ctx, text, x, y, metrics, isDark) {
  const { ppem, hinted } = metrics;
  ctx.textBaseline = "alphabetic";
  let pen = x;
  for (const letter of text) {
    const box = hintedBox(ctx, letter, metrics);
    const outline = letterOutline(ctx, letter, hinted.outlines);
    const width = (outline.right - outline.left) * ppem;
    const height = (outline.top - outline.bottom) * ppem;
    if (width > 0 && height > 0 && box.right > box.left && box.top > box.bottom) {
      const boxWidth = box.right - box.left;
      // A letter that is `offset` narrower than its box and drawn two times fills it
      const share = hinted.stem / width;
      const offset = isDark || share > 0.7 ? 0 : clamp((LIGHT_STEM - share * boxWidth) / (1 - share), 0, 1);
      const scaleX = (boxWidth - offset) / width;
      const scaleY = (box.top - box.bottom) / height;
      ctx.save();
      // A big font made small: a browser changes the shapes of small ones in its own way
      ctx.font = hinted.outlines.css;
      ctx.translate(
        pen + box.left - outline.left * ppem * scaleX,
        y + metrics.ascent - box.bottom + outline.bottom * ppem * scaleY
      );
      ctx.scale((scaleX * ppem) / MEASURE_PX, (scaleY * ppem) / MEASURE_PX);
      ctx.fillText(letter, 0, 0);
      if (offset > 0) ctx.fillText(letter, (offset * MEASURE_PX) / (scaleX * ppem), 0);
      ctx.restore();
    }
    pen += box.advance;
  }
}

/** Lays out text like the text screen layouter (MakeTextScreenLayouter). */
export function layoutText(ctx, text, x, y, w, h, halign, metrics) {
  const x1 = x, y1 = y, x2 = x + w, y2 = y + h;
  const lines = [];
  let cx = x1;
  let cy = y1;
  let lineHeight = 0;
  let drawlist = [];

  const addString = (s) => {
    const size = textSize(ctx, s, metrics);
    const nextx = cx + size.w;
    if (nextx > x2) return false;
    drawlist.push([s, cx, cy]);
    cx = nextx;
    lineHeight = Math.max(size.h, lineHeight);
    return true;
  };
  const resetLine = () => {
    lineHeight = 0;
    cx = x1;
    drawlist = [];
  };
  const nextLine = () => {
    if (lineHeight === 0) addString(" ");
    const nexty = cy + lineHeight;
    if (nexty > y2) return false;
    lines.push([((x2 - cx) * halign) / 2, drawlist]);
    cy = nexty;
    resetLine();
    return true;
  };

  const run = () => {
    for (const m of String(text).matchAll(/([^\n]*)(\n*)/g)) {
      const [, line, newlines] = m;
      for (const wm of line.matchAll(/( *)([^ ]*)/g)) {
        const [, spaces, word] = wm;
        if (!addString(spaces + word)) {
          if (!nextLine()) return;
          addString(word);
        }
      }
      for (let i = 0; i < newlines.length; i++) {
        if (!nextLine()) return;
      }
      if (m[0] === "") break;
    }
    nextLine();
  };
  run();
  return { lines, bottom: cy, y2 };
}

/** Layouter:DrawText(text, x, y, w, h, halign, valign) */
export function drawTextLayout(ctx, text, x, y, w, h, halign, valign, metrics) {
  const { lines, bottom, y2 } = layoutText(ctx, text, x, y, w, h, halign, metrics);
  const offsety = ((y2 - bottom) * valign) / 2;
  for (const [offsetx, drawlist] of lines) {
    for (const [s, sx, sy] of drawlist) drawTextAt(ctx, s, sx + offsetx, sy + offsety, metrics);
  }
}
