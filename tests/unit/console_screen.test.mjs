import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { WireConsoleScreenEntity } from "../../js/entities/gmod_wire_consolescreen.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";

const createScreen = () => new WireConsoleScreenEntity({ id: "cs" });

/** Writes text to a row, all characters with the same CharParam. */
function print(screen, row, text, param = 999) {
  [...text].forEach((char, i) => {
    screen.writeCell(row * 60 + i * 2, char.codePointAt(0));
    screen.writeCell(row * 60 + i * 2 + 1, param);
  });
}

/** Characters of a row, a dot for an empty one. */
function readRow(cells, row, length = 5) {
  return Array.from({ length }, (_, i) => cells[row * 60 + i * 2])
    .map((code) => (code ? String.fromCodePoint(code) : "."))
    .join("");
}

/** A canvas stand-in that remembers what was drawn. */
function mockCanvas() {
  const drawn = { texts: [], boxes: [], shapes: 0, turns: [], zooms: [] };
  const ctx = {
    fillRect: (x, y, w, h) => drawn.boxes.push({ x, y, w, h, color: ctx.fillStyle }),
    fillText: (text, x, y) => drawn.texts.push({ text, x, y, color: ctx.fillStyle, font: ctx.font }),
    measureText: () => ({ width: 24 }),
    fill: () => { drawn.shapes += 1; },
    rotate: (angle) => drawn.turns.push(angle),
    scale: (x) => drawn.zooms.push(x),
    setTransform() {},
    translate() {},
    beginPath() {},
    lineTo() {}
  };
  return { drawn, ctx, isConnected: true, getContext: () => ctx };
}

function draw(screen, flash = false) {
  const { drawn, ctx } = mockCanvas();
  const blinks = screen._draw(ctx, flash);
  return { ...drawn, blinks };
}

test("the console screen is a node with the ports of the game", () => {
  assert.equal(ENTITY_CLASSES.get("gmod_wire_consolescreen"), WireConsoleScreenEntity);
  const screen = createScreen();
  assert.deepEqual([...screen.inputs.keys()], ["CharX", "CharY", "Char", "CharParam", "Clk", "Reset"]);
  assert.deepEqual([...screen.outputs.keys()], ["Memory"]);
});

test("inputs write a character while Clk is on", () => {
  const screen = createScreen();
  screen.setInput("CharX", 2);
  screen.setInput("CharY", 1);
  screen.setInput("CharParam", 90900);
  screen.setInput("Char", 65);
  assert.deepEqual([screen.readCell(64), screen.readCell(65)], [65, 90900]);
  screen.setInput("CharX", 30);
  assert.equal(screen.readCell(1 * 60 + 60), 0);
  screen.writeCell(2046, 1);
  screen.writeCell(2042, 9);
  screen.setInput("Reset", 1);
  assert.deepEqual([64, 2042, 2046].map((cell) => screen.readCell(cell)), [0, 0, 0]);
});

test("registers keep fractions, and cells outside of the memory are refused", () => {
  const screen = createScreen();
  assert.deepEqual([2022, 2025, 2032, 2034, 2043, 2044, 2047].map((cell) => screen.readCell(cell)), [1, 1, 29, 17, 0.5, 0.25, 1]);
  assert.equal(screen.writeCell(2043, 0.2), true);
  assert.equal(screen.readCell(2043), 0.2);
  assert.deepEqual([-1, 2048, NaN].map((cell) => screen.writeCell(cell, 1)), [false, false, false]);
  assert.deepEqual([-1, 2048, NaN].map((cell) => screen.readCell(cell)), [null, null, null]);
});

test("writes are hidden until Clk is on again", () => {
  const screen = createScreen();
  print(screen, 0, "old");
  screen.writeCell(2047, 0);
  print(screen, 0, "new");
  assert.deepEqual([readRow(screen.memory, 0), readRow(screen.visibleMemory, 0)], ["new..", "old.."]);
  screen.writeCell(2038, 1);
  assert.equal(readRow(screen.visibleMemory, 0), "old..");
  print(screen, 0, "new");
  screen.writeCell(2047, 1);
  assert.equal(readRow(screen.visibleMemory, 0), "new..");
});

test("rows and columns shift inside of the viewport", () => {
  const screen = createScreen();
  ["abcde", "fghij", "klmno"].forEach((text, row) => print(screen, row, text));
  const rows = () => [0, 1, 2, 3].map((row) => readRow(screen.visibleMemory, row));

  screen.writeCell(2038, 1);
  assert.deepEqual(rows(), ["fghij", "klmno", ".....", "....."]);
  screen.writeCell(2038, -2);
  assert.deepEqual(rows(), [".....", ".....", "fghij", "klmno"]);
  screen.writeCell(2037, 1);
  assert.deepEqual(rows().slice(2), [".fghi", ".klmn"]);
  screen.writeCell(2037, -2);
  assert.deepEqual(rows().slice(2), ["ghij.", "lmno."]);
  assert.equal(screen.readCell(2 * 60 + 1), 999);

  // Only columns 1-2 of row 2
  for (const [cell, value] of [[2031, 1], [2032, 2], [2033, 2], [2034, 2]]) screen.writeCell(cell, value);
  screen.writeCell(2037, 1);
  assert.deepEqual(rows().slice(2), ["g.hj.", "lmno."]);
  screen.writeCell(2037, 30);
  assert.deepEqual(rows().slice(2), ["g..j.", "lmno."]);
});

test("a row, a column, the viewport and the screen are cleared", () => {
  const screen = createScreen();
  const fill = () => [0, 1, 2].forEach((row) => print(screen, row, "abcde"));
  const rows = () => [0, 1, 2].map((row) => readRow(screen.memory, row));

  fill();
  screen.writeCell(2039, 1);
  assert.deepEqual(rows(), ["abcde", ".....", "abcde"]);
  fill();
  screen.writeCell(2040, 2);
  assert.deepEqual(rows(), ["a.cde", "a.cde", "a.cde"]);
  assert.equal(screen.readCell(3), 999);
  fill();
  for (const [cell, value] of [[2031, 1], [2032, 2], [2033, 1], [2034, 2]]) screen.writeCell(cell, value);
  screen.writeCell(2019, 0);
  assert.deepEqual(rows(), ["abcde", "a..de", "a..de"]);
  screen.writeCell(2041, 1);
  assert.deepEqual(rows(), [".....", ".....", "....."]);
  // A row that does not exist must not reach the registers
  screen.writeCell(2039, 34);
  assert.equal(screen.readCell(2047), 1);
});

test("characters are drawn with their colors and the brightness", () => {
  const screen = createScreen();
  print(screen, 0, "A", 900090);
  print(screen, 1, "\u0416", 9);
  print(screen, 2, "\u0092", 999); // 146: a filled box
  screen.writeCell(2042, 100);
  let { texts, boxes, shapes, blinks } = draw(screen);
  assert.deepEqual(texts.map(({ text, color }) => [text, color]), [["A", "rgb(0, 252, 0)"], ["\u0416", "rgb(0, 0, 252)"]]);
  assert.match(texts[0].font, /^800 40px "Lucida Console"/);
  assert.deepEqual([boxes[0].color, boxes[1].color, boxes[2].color], ["rgb(28, 0, 0)", "rgb(252, 0, 0)", "rgb(28, 0, 0)"]);
  assert.deepEqual([shapes, blinks], [1, false]);

  screen.writeCell(2025, 0.5);
  screen.writeCell(2036, 10);
  ({ texts } = draw(screen));
  assert.equal(texts[0].color, "rgb(10, 136, 10)");
});

test("the picture can be turned and made smaller", () => {
  const screen = createScreen();
  assert.deepEqual([draw(screen).turns, draw(screen).zooms], [[], [1]]);
  screen.writeCell(2024, 1);
  screen.writeCell(2023, 0.5);
  assert.deepEqual([draw(screen).turns, draw(screen).zooms], [[Math.PI / 2], [0.5]]);
});

test("the cursor and flashing characters blink", () => {
  const screen = createScreen();
  print(screen, 0, "A", 1900009);
  assert.deepEqual([draw(screen).texts[0].color, draw(screen, true).texts[0].color], ["rgb(0, 0, 252)", "rgb(252, 0, 0)"]);
  assert.equal(draw(screen).blinks, true);

  screen.writeCell(2041, 0);
  assert.equal(draw(screen).blinks, false);
  screen.writeCell(2045, 62);
  screen.writeCell(2046, 1);
  assert.equal(draw(screen).blinks, true);
  assert.equal(draw(screen, true).boxes.length, draw(screen).boxes.length + 1);
  const cursor = draw(screen, true).boxes.at(-1);
  assert.equal(cursor.color, "rgb(252, 252, 252)");
  assert.deepEqual([Math.floor(cursor.x / (1024 / 31)), Math.floor(cursor.y / (1024 / 19))], [1, 2]);
});

test("the card is painted again only when the screen changes", () => {
  const screen = createScreen();
  const canvas = mockCanvas();
  screen.renderCardPreview().mount(canvas, { entity: screen });
  const paints = () => canvas.drawn.zooms.length;
  assert.equal(paints(), 1);
  screen.renderCardPreview();
  screen.writeCell(0, 0);
  screen.writeCell(2047, 1);
  screen.renderCardPreview();
  assert.equal(paints(), 1);
  print(screen, 0, "A");
  screen.renderCardPreview();
  assert.equal(paints(), 2);
  screen.writeCell(2047, 0);
  screen.renderCardPreview();
  print(screen, 0, "B");
  screen.renderCardPreview();
  assert.equal(canvas.drawn.texts.at(-1).text, "A");
});

test("a chip writes to the screen by wirelink", async () => {
  const registry = createCoreRegistry();
  const world = new CircuitWorld(ENTITY_CLASSES, {
    entityWorld: registry.world.entities
  });
  const screen = await world.spawnEntity("gmod_wire_consolescreen");
  const chip = await createChip(`@inputs CS:wirelink
@persist Type:string Rate
if (->CS) {
  Type = CS:entity():type()
  CS:writeString("Hi", 1, 2, 90, 900)
  CS[2043] = 0.25
  Rate = CS[2043]
}`, registry);
  chip.ports.setInput("CS", screen);
  assert.deepEqual([chip.vars.Type, chip.vars.Rate], ["gmod_wire_consolescreen", 0.25]);
  assert.equal(readRow(screen.visibleMemory, 2), ".Hi..");
  assert.equal(screen.readCell(2 * 60 + 3), 900090);

  world.removeEntity(screen.id);
  assert.equal(screen.valid, false);
});

/** Cells of a console screen after a chip called its methods. */
async function runOnScreen(body) {
  const screen = createScreen();
  const chip = await createChip(`@inputs CS:wirelink\nif (->CS) { ${body} }`, createCoreRegistry());
  chip.ports.setInput("CS", screen);
  return screen;
}

test("writeString and writeUnicodeString take colors as numbers and as vectors", async () => {
  const red = "vec(255, 0, 0)";
  const blue = "vec(0, 27, 252)";
  const calls = [
    ["", 999],
    [", 90", 90],
    [`, ${red}`, 900],
    [", 90, 9", 9090],
    [`, 90, ${blue}`, 9090],
    [`, ${red}, 9`, 9900],
    [`, ${red}, ${blue}`, 9900],
    [", 90, 9, 1", 1009090],
    [`, 90, ${blue}, 1`, 1009090],
    [`, ${red}, 9, 1`, 1009900],
    [`, ${red}, ${blue}, 0`, 9900]
  ];
  for (const name of ["writeString", "writeUnicodeString"]) {
    for (const [args, param] of calls) {
      const screen = await runOnScreen(`CS:${name}("A", 1, 1${args})`);
      assert.deepEqual([screen.readCell(62), screen.readCell(63)], [65, param], `${name}(${args})`);
    }
  }
});

test("strings go on in the next row, and only unicode strings keep a long code in one cell", async () => {
  const wrapped = await runOnScreen(`CS:writeUnicodeString("abc\\nd", 28, 0) CS:writeString("yz", 29, 17)`);
  assert.deepEqual([28, 29, 30, 88].map((i) => wrapped.readCell(i * 2)), [97, 98, 99, 100]);
  assert.equal(wrapped.readCell(1078), 121);

  const codes = (screen) => [0, 2, 4].map((cell) => screen.readCell(cell));
  assert.deepEqual(codes(await runOnScreen(`CS:writeUnicodeString("\u0416\u{1F600}!", 0, 0)`)), [0x416, 0x1f600, 33]);
  assert.deepEqual(codes(await runOnScreen(`CS:writeString("\u0416" + toChar(200), 0, 0)`)), [0x416, 200, 0]);
});
