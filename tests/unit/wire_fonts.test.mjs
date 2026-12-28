import test from "node:test";
import assert from "node:assert/strict";
import { drawTextAt, fontLabel, fontMetrics, layoutText, textSize } from "../../js/wire/fonts.js";
import { WireTextScreenEntity } from "../../js/entities/gmod_wire_textscreen.js";
import { WireNumScreenEntity } from "../../js/entities/gmod_wire_screen.js";

// A canvas stand-in: every character is half as wide as the font is big, draw calls are recorded.
function mockCanvas(width, height) {
  const texts = [];
  // Only translations are tracked, enough to know where text ends up
  let offset = { x: 0, y: 0 };
  const stack = [];
  const ctx = {
    font: "",
    fillStyle: "",
    textBaseline: "",
    measureText: (s) => {
      const size = parseFloat(/([\d.]+)px/.exec(ctx.font)[1]);
      return {
        width: String(s).length * size * 0.5,
        actualBoundingBoxLeft: -size * 0.05,
        actualBoundingBoxRight: size * 0.55,
        actualBoundingBoxAscent: size * 0.7,
        actualBoundingBoxDescent: 0
      };
    },
    fillText: (s, x, y) => texts.push({ s, x: x + offset.x, y: y + offset.y, font: ctx.font, color: ctx.fillStyle }),
    fillRect() {},
    setTransform() { offset = { x: 0, y: 0 }; },
    translate(x, y) { offset = { x: offset.x + x, y: offset.y + y }; },
    scale() {},
    save() { stack.push(offset); },
    restore() { offset = stack.pop() ?? { x: 0, y: 0 }; },
    beginPath() {},
    rect() {},
    clip() {}
  };
  return { width, height, isConnected: true, texts, getContext: () => ctx };
}

// The texts that were drawn at one height, letter by letter
function drawnLines(canvas) {
  const lines = new Map();
  for (const { s, y } of canvas.texts) lines.set(y, (lines.get(y) ?? "") + s);
  return [...lines.values()];
}

test("font sizes are GDI cell heights and missing faces fall back to Tahoma", () => {
  const tahoma = fontMetrics("WireGPU_ConsoleFont", 18, 800);
  assert.equal(tahoma.css, '800 15px "Tahoma", sans-serif');
  assert.equal(tahoma.height, 18);
  assert.equal(tahoma.ascent, 15);
  assert.equal(fontMetrics("Arial", 20).css, '500 18px "Arial", sans-serif');
  // Measured with GetTextMetrics() of Windows: 17 px do not fit into the height of 20
  const sizes = [11, 12, 14, 18, 19, 20, 21, 26, 32, 50].map((size) => fontMetrics("Tahoma", size).ppem);
  assert.deepEqual(sizes, [9, 10, 12, 15, 16, 16, 17, 21, 26, 41]);
  const other = fontMetrics("Impact", 20);
  assert.match(other.css, /"Impact", "Tahoma", sans-serif$/);
  assert.equal(other.widthScale, 1);
});

test("fonts Windows does not have are drawn with a close Windows font", () => {
  const cool = fontMetrics("Coolvetica", 20);
  assert.match(cool.css, /"Arial", sans-serif$/);
  assert.equal(cool.widthScale, 0.88);
  assert.equal(fontLabel("Coolvetica"), "Coolvetica (substitute: Arial, narrowed)");
  assert.equal(fontLabel("Arial"), "Arial");
  assert.equal(fontLabel("ChatFont"), "ChatFont (not a font face, Tahoma in game)");
  const ctx = mockCanvas(1, 1).getContext();
  // 18 px, half of them for each letter and a bit narrower, in whole pixels
  assert.equal(textSize(ctx, "abcd", cool).w, 4 * 8);
});

test("small bold texts are as wide as in the game", () => {
  const ctx = mockCanvas(1, 1).getContext();
  const width = (text, font, size, weight = 800) => textSize(ctx, text, fontMetrics(font, size, weight)).w;
  // GetCharABCWidths() of Windows
  assert.equal(width("24/12/2026", "WireGPU_ConsoleFont", 18), 98);
  assert.equal(width("System Information", "Tahoma", 18), 148);
  assert.equal(width("SUB-DIR", "Tahoma", 18), 66);
  assert.equal(width("[ System ]", "Courier New", 18), 100);
  // Not bold, or too big for the hints to matter: the outlines count
  assert.equal(fontMetrics("Tahoma", 18, 400).hinted, null);
  assert.equal(fontMetrics("Tahoma", 24, 800).hinted, null);
});

test("letters of small bold fonts fill their boxes in the game", () => {
  const canvas = mockCanvas(100, 100);
  const ctx = canvas.getContext();
  const metrics = fontMetrics("Tahoma", 18, 800);
  drawTextAt(ctx, "n n", 10.7, 20.4, metrics);
  // Each "n" is drawn two times, the second one a bit to the right
  assert.deepEqual(canvas.texts.map((t) => t.s), ["n", "n", "n", "n"]);
  const advance = textSize(ctx, "n ", metrics).w;
  assert.equal(canvas.texts[2].x - canvas.texts[0].x, advance);
  assert.match(canvas.texts[0].font, /^400 /);
  // Positions are whole pixels: 20 and the ascent of 15
  assert.equal(canvas.texts[0].y, 35);
  // A letter that the tables do not have is drawn like the others
  drawTextAt(ctx, "ї", 0, 0, metrics);
  assert.equal(canvas.texts.at(-1).s, "ї");
  assert.equal(textSize(ctx, "ї", metrics).w, 8);
});

test("the layouter wraps words and keeps line heights like the text screen", () => {
  const ctx = mockCanvas(1, 1).getContext();
  const metrics = fontMetrics("Arial", 20);
  const { lines, bottom } = layoutText(ctx, "aaa bbb\nc", 0, 0, 60, 100, 0, metrics);
  const words = lines.map(([, list]) => list.map(([s]) => s).join(""));
  assert.deepEqual(words, ["aaa", "bbb", "c"]);
  assert.equal(bottom, 60);
});

test("text screen draws with size 760 / chrPerLine and the chosen font", () => {
  const ts = new WireTextScreenEntity({ id: "ts", config: { tfont: "ChatFont", chrPerLine: 15, textJust: 0, text: "Hi" } });
  assert.equal(ts.tfont, "ChatFont");
  const spec = ts.renderCardPreview();
  const canvas = mockCanvas(1024, 1024);
  spec.mount(canvas, { entity: ts });
  assert.deepEqual(drawnLines(canvas), ["Hi"]);
  // 760 / 15 = 50.67 becomes a font height of 50, like in the game
  assert.equal(canvas.texts[0].font, '400 41px "Tahoma", sans-serif');
  canvas.texts.length = 0;
  ts.onInputChange("String", "Changed");
  ts.renderCardPreview();
  assert.deepEqual(drawnLines(canvas), ["Changed"]);
});

test("wire screen draws headers and values with the original fonts", () => {
  const screen = new WireNumScreenEntity({ id: "s", config: { textA: "Speed", textB: "Time" } });
  const spec = screen.renderCardPreview();
  const canvas = mockCanvas(spec.attrs.width, spec.attrs.height);
  screen.onInputChange("A", 42);
  spec.mount(canvas, { entity: screen });
  assert.deepEqual(drawnLines(canvas), ["Speed", "42", "Time", "0"]);
  assert.match(canvas.texts[0].font, /^900 .*"Trebuchet MS"/);
  // Coolvetica is drawn with Arial
  assert.match(canvas.texts.find((t) => t.s === "4").font, /^400 .*"Arial"/);
  assert.equal(canvas.texts.find((t) => t.s === "T").y > 94, true);
});
