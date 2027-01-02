import { drawTextAt, fontMetrics } from "../wire/fonts.js";
import { ScreenEntity } from "./screen_entity.js";

const COLUMNS = 30;
const ROWS = 18;
// A character takes two cells: its code and its CharParam (LBBBFFF)
const ROW_CELLS = COLUMNS * 2;
const TEXT_CELLS = ROW_CELLS * ROWS;
const MEMORY_SIZE = 2048;

const CLEAR_VIEWPORT_ADDRESS = 2019;
const SCREEN_RATIO_ADDRESS = 2022;
const SCALE_ADDRESS = 2023;
const ROTATION_ADDRESS = 2024;
const BRIGHTNESS_ADDRESS = 2025;
const BRIGHTNESS_B_ADDRESS = 2026;
const BRIGHTNESS_G_ADDRESS = 2027;
const BRIGHTNESS_R_ADDRESS = 2028;
const LOW_COLUMN_ADDRESS = 2031;
const HIGH_COLUMN_ADDRESS = 2032;
const LOW_ROW_ADDRESS = 2033;
const HIGH_ROW_ADDRESS = 2034;
const ADD_BRIGHTNESS_ADDRESS = 2036;
const SHIFT_COLUMNS_ADDRESS = 2037;
const SHIFT_ROWS_ADDRESS = 2038;
const CLEAR_ROW_ADDRESS = 2039;
const CLEAR_COLUMN_ADDRESS = 2040;
const CLEAR_SCREEN_ADDRESS = 2041;
const BACKGROUND_ADDRESS = 2042;
const BLINK_RATE_ADDRESS = 2043;
const CURSOR_SIZE_ADDRESS = 2044;
const CURSOR_ADDRESS = 2045;
const CURSOR_ENABLED_ADDRESS = 2046;
const CLOCK_ADDRESS = 2047;

const DEFAULT_REGISTERS = [
  [BRIGHTNESS_ADDRESS, 1],
  [BRIGHTNESS_B_ADDRESS, 1],
  [BRIGHTNESS_G_ADDRESS, 1],
  [BRIGHTNESS_R_ADDRESS, 1],
  // Vertical and horizontal scale: a chip can read them, but the game does not draw with them
  [2029, 1],
  [2030, 1],
  [HIGH_COLUMN_ADDRESS, COLUMNS - 1],
  [HIGH_ROW_ADDRESS, ROWS - 1],
  [BLINK_RATE_ADDRESS, 0.5],
  [CURSOR_SIZE_ADDRESS, 0.25],
  [CLOCK_ADDRESS, 1]
];

// ENT:Draw paints on a 1024x1024 render target with half a character of border
const RT_SIZE = 1024;
const CHAR_WIDTH = RT_SIZE / (COLUMNS + 1);
const CHAR_HEIGHT = RT_SIZE / (ROWS + 1);
// The box of a character reaches under the next ones, which are painted over it
const BOX_WIDTH = CHAR_WIDTH * 1.2;
const BOX_HEIGHT = CHAR_HEIGHT * 1.2;
// surface.CreateFont("WireGPU_ConsoleFont") in lua/wire/gpulib.lua
const FONT = fontMetrics("Lucida Console", 40, 800);

// Characters that are drawn as shapes: corners in parts of a character
const SPECIAL_CHARACTERS = {
  128: [[0, 1], [1, 1], [1, 0]],
  129: [[0, 1], [0, 0], [1, 1]],
  130: [[0, 1], [1, 0], [0, 0]],
  131: [[0, 0], [1, 0], [1, 1]],
  132: [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]],
  133: [[0.5, 0], [1, 0], [1, 0.5], [0.5, 0.5]],
  134: [[0, 0], [1, 0], [1, 0.5], [0, 0.5]],
  135: [[0, 0.5], [0.5, 0.5], [0.5, 1], [0, 1]],
  136: [[0, 0], [0.5, 0], [0.5, 1], [0, 1]],
  137: [[0.5, 0.5], [0.5, 0], [1, 0], [1, 0.5], [0.5, 0.5], [0.5, 1], [0, 1], [0, 0.5]],
  138: [[0, 0], [1, 0], [1, 0.5], [0.5, 0.5], [0.5, 1], [0, 1]],
  139: [[0.5, 0.5], [1, 0.5], [1, 1], [0.5, 1]],
  140: [[0.5, 0.5], [1, 0.5], [1, 1], [0.5, 1], [0.5, 0.5], [0, 0.5], [0, 0], [0.5, 0]],
  141: [[0.5, 0], [1, 0], [1, 1], [0.5, 1]],
  142: [[1, 0], [1, 1], [0.5, 1], [0.5, 0.5], [0, 0.5], [0, 0]],
  143: [[0, 0.5], [1, 0.5], [1, 1], [0, 1]],
  144: [[0, 1], [0, 0], [0.5, 0], [0.5, 0.5], [1, 0.5], [1, 1]],
  145: [[1, 1], [0, 1], [0, 0.5], [0.5, 0.5], [0.5, 0], [1, 0]],
  146: [[0, 0], [1, 0], [1, 1], [0, 1]],
  147: [[0.33, 0.66], [0.33, 0], [0.66, 0], [0.66, 0.33], [1, 0.33], [1, 0.66]],
  148: [[0.33, 0], [0.66, 0], [0.66, 1], [0.33, 1]],
  149: [[0.66, 0.66], [0, 0.66], [0, 0.33], [0.33, 0.33], [0.33, 0], [0.66, 0]],
  150: [[0, 0.33], [1, 0.33], [1, 0.66], [0, 0.66]],
  151: [[0.66, 0.33], [1, 0.33], [1, 0.66], [0, 0.66], [0, 0.33], [0.33, 0.33], [0.33, 0], [0.66, 0]],
  152: [[0.66, 0.33], [1, 0.33], [1, 0.66], [0.66, 0.66], [0.66, 1], [0.33, 1], [0.33, 0], [0.66, 0]],
  153: [[0.66, 0.66], [1, 0.66], [1, 0.33], [0, 0.33], [0, 0.66], [0.33, 0.66], [0.33, 1], [0.66, 1]],
  154: [[0.33, 0.33], [0, 0.33], [0, 0.66], [0.33, 0.66], [0.33, 1], [0.66, 1], [0.66, 0], [0.33, 0]],
  155: [
    [0.66, 0.33], [1, 0.33], [1, 0.66], [0.66, 0.66], [0.66, 1], [0.33, 1],
    [0.33, 0.66], [0, 0.66], [0, 0.33], [0.33, 0.33], [0.33, 0], [0.66, 0]
  ],
  156: [[0.33, 0], [0.66, 0], [0.66, 0.33], [0.33, 0.33]],
  157: [[0.66, 0.33], [1, 0.33], [1, 0.66], [0.66, 0.66]],
  158: [[0.33, 0.66], [0.66, 0.66], [0.66, 1], [0.33, 1]],
  159: [[0, 0.33], [0.33, 0.33], [0.33, 0.66], [0, 0.66]],
  160: [[0.33, 0.33], [0.66, 0.33], [0.66, 0.66], [0.33, 0.66]]
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export class WireConsoleScreenEntity extends ScreenEntity {
  static className = "gmod_wire_consolescreen";
  static title = "Console Screen";
  static printName = "Wire Console Screen";
  static category = "Wiremod";
  static isScreen = true;

  constructor(opts = {}) {
    super(opts);
    this.memory = new Float64Array(MEMORY_SIZE);
    for (const [address, value] of DEFAULT_REGISTERS) this.memory[address] = value;
    // What is drawn. While Clk is 0, writes wait in `memory`
    this.visibleMemory = this.memory.slice();
    this.clock = true;
    this.previewRevision = 0;

    this.charX = 0;
    this.charY = 0;
    this.char = 0;
    this.charParam = 0;
    this.defineInput("CharX", "n");
    this.defineInput("CharY", "n");
    this.defineInput("Char", "n");
    this.defineInput("CharParam", "n");
    this.defineInput("Clk", "n");
    this.defineInput("Reset", "n");
    this.defineOutput("Memory", "n"); // only for wires of a CPU or a GPU, chips need the wirelink of the entity
  }

  /** What wires have written before any chip ran goes to Lua. */
  onLuaScreen(screen) {
    if (!screen) return;
    for (const name of ["CharX", "CharY", "Char", "CharParam"]) if (this.inputs.get(name)?.value) screen.triggerInput(name);
    // While Clk is 0 writes are not shown, so it comes last. Registers below the shifts only keep their value, the others do something
    for (const [cell, value] of this.memory.entries()) {
      const isCommand = cell === CLEAR_VIEWPORT_ADDRESS || (cell >= SHIFT_COLUMNS_ADDRESS && cell <= CLEAR_SCREEN_ADDRESS);
      if (!isCommand && cell !== SCREEN_RATIO_ADDRESS && cell !== CLOCK_ADDRESS && value !== screen.readCell(cell)) screen.writeCell(cell, value);
    }
    if (this.memory[CLOCK_ADDRESS] === 0) screen.writeCell(CLOCK_ADDRESS, 0);
  }

  /** See CircuitWorld.setWiremod(). */
  clearScreen() {
    this.writeCell(CLOCK_ADDRESS, 1);
    this.writeCell(CLEAR_SCREEN_ADDRESS, 0);
    for (let cell = TEXT_CELLS; cell < MEMORY_SIZE; cell += 1) this.memory[cell] = 0;
    for (const [address, value] of DEFAULT_REGISTERS) this.memory[address] = value;
    this.visibleMemory.set(this.memory);
    this.previewRevision += 1;
  }

  readCell(address) {
    if (this.luaScreen) return this.luaScreen.readCell(address);
    const cell = Math.floor(Number(address));
    if (!(cell >= 0 && cell < MEMORY_SIZE)) return null;
    // Belongs to the model of the screen in the game; ours is a square
    if (cell === SCREEN_RATIO_ADDRESS) return 1;
    return this.memory[cell];
  }

  writeCell(address, value) {
    if (this.luaScreen) return this.luaScreen.writeCell(address, value);
    const cell = Math.floor(Number(address));
    const number = Number(value ?? 0);
    if (!Number.isFinite(number) || !(cell >= 0 && cell < MEMORY_SIZE)) return false;

    this.memory[cell] = number;
    if (cell === CLOCK_ADDRESS && this.clock !== (number !== 0)) {
      this.clock = number !== 0;
      this.visibleMemory.set(this.memory);
      this.previewRevision += 1;
    } else if (this.clock && this.visibleMemory[cell] !== number) {
      this.visibleMemory[cell] = number;
      this.previewRevision += 1;
    }
    this._runCommand(cell, number);
    return true;
  }

  /**
   * Registers that do something when they are written. The game does this twice, on
   * the server and on the client; where the two differ, this is what the client draws.
   */
  _runCommand(cell, value) {
    if (cell === CLEAR_VIEWPORT_ADDRESS) {
      const { top, bottom, left, right } = this._getViewport();
      this._clearCells(top, bottom, left * 2, right * 2 + 1);
    } else if (cell === SHIFT_COLUMNS_ADDRESS) {
      this._shift(0, value); // > 0: to the right
    } else if (cell === SHIFT_ROWS_ADDRESS) {
      this._shift(-value, 0); // > 0: up
    } else if (cell === CLEAR_ROW_ADDRESS) {
      this._clearCells(value, value, 0, ROW_CELLS - 1);
    } else if (cell === CLEAR_COLUMN_ADDRESS) {
      // A column of cells: either the characters or their parameters
      this._clearCells(0, ROWS - 1, value, value);
    } else if (cell === CLEAR_SCREEN_ADDRESS) {
      this._clearCells(0, ROWS - 1, 0, ROW_CELLS - 1);
    }
  }

  /** Characters that shifts and "clear viewport" touch. */
  _getViewport() {
    const read = (address, max) => Math.floor(clamp(this.visibleMemory[address], 0, max));
    return {
      top: read(LOW_ROW_ADDRESS, ROWS - 1),
      bottom: read(HIGH_ROW_ADDRESS, ROWS - 1),
      left: read(LOW_COLUMN_ADDRESS, COLUMNS - 1),
      right: read(HIGH_COLUMN_ADDRESS, COLUMNS - 1)
    };
  }

  /** Clears cells first..last of the rows at once, even while Clk is 0. */
  _clearCells(top, bottom, first, last) {
    for (let row = top; row <= bottom; row += 1) {
      for (let i = first; i <= last; i += 1) {
        const cell = row * ROW_CELLS + i;
        if (!(cell >= 0 && cell < TEXT_CELLS)) continue;
        this.memory[cell] = 0;
        this.visibleMemory[cell] = 0;
      }
    }
    this.previewRevision += 1;
  }

  /** Moves the characters of the viewport down and to the right; empty ones come in. */
  _shift(rows, columns) {
    const { top, bottom, left, right } = this._getViewport();
    const down = Math.trunc(rows);
    const aside = Math.trunc(columns);
    for (const cells of this.clock ? [this.memory, this.visibleMemory] : [this.memory]) {
      const old = cells.slice(0, TEXT_CELLS);
      for (let row = top; row <= bottom; row += 1) {
        for (let column = left; column <= right; column += 1) {
          const fromRow = row - down;
          const fromColumn = column - aside;
          const inside = fromRow >= top && fromRow <= bottom && fromColumn >= left && fromColumn <= right;
          const from = fromRow * ROW_CELLS + fromColumn * 2;
          const to = row * ROW_CELLS + column * 2;
          cells[to] = inside ? old[from] : 0;
          cells[to + 1] = inside ? old[from + 1] : 0;
        }
      }
    }
    this.previewRevision += 1;
  }

  sendPixel() {
    if (this.memory[CLOCK_ADDRESS] === 0) return;
    if (!(this.charX >= 0 && this.charX < COLUMNS && this.charY >= 0 && this.charY < ROWS)) return;
    const cell = Math.floor(this.charY) * ROW_CELLS + Math.floor(this.charX) * 2;
    this.writeCell(cell, this.char);
    this.writeCell(cell + 1, this.charParam);
  }

  onInputChange(name, value) {
    if (this.luaScreen) {
      this.luaScreen.triggerInput(name);
      return;
    }
    const number = Number(value);
    if (name === "CharX") {
      this.charX = number;
      this.sendPixel();
    } else if (name === "CharY") {
      this.charY = number;
      this.sendPixel();
    } else if (name === "Char") {
      this.char = number;
      this.sendPixel();
    } else if (name === "CharParam") {
      this.charParam = number;
      this.sendPixel();
    } else if (name === "Clk") {
      this.writeCell(CLOCK_ADDRESS, number);
      this.sendPixel();
    } else if (name === "Reset") {
      this.writeCell(CLEAR_SCREEN_ADDRESS, 0);
      this.writeCell(CURSOR_ENABLED_ADDRESS, 0);
      this.writeCell(BACKGROUND_ADDRESS, 0);
    }
  }

  /** CSS color of three digits RGB with the brightness registers. */
  _color(rgb, addBrightness) {
    const memory = this.visibleMemory;
    const channel = (digits, address) => {
      const level = 28 * (digits % 10) * memory[address] * memory[BRIGHTNESS_ADDRESS];
      return Math.trunc(clamp(level + addBrightness, 0, 255));
    };
    const r = channel(Math.floor(rgb / 100), BRIGHTNESS_R_ADDRESS);
    const g = channel(Math.floor(rgb / 10), BRIGHTNESS_G_ADDRESS);
    const b = channel(rgb, BRIGHTNESS_B_ADDRESS);
    return `rgb(${r}, ${g}, ${b})`;
  }

  /**
   * ENT:Draw
   * @param {boolean} flash phase of the cursor and of the characters that blink
   * @returns {boolean} whether something on the screen blinks
   */
  _draw(ctx, flash) {
    const memory = this.visibleMemory;
    const addBrightness = memory[ADD_BRIGHTNESS_ADDRESS];
    const background = this._color(memory[BACKGROUND_ADDRESS], addBrightness);
    const hasCursor = memory[CURSOR_ENABLED_ADDRESS] >= 1;
    let blinks = hasCursor;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, RT_SIZE, RT_SIZE);
    // GPU:Render: quarter turns clockwise, and a scale that makes the picture smaller
    const zoom = 1 / (1 + 2 * memory[SCALE_ADDRESS]);
    ctx.translate(RT_SIZE / 2, RT_SIZE / 2);
    if ([1, 2, 3].includes(memory[ROTATION_ADDRESS])) ctx.rotate((memory[ROTATION_ADDRESS] * Math.PI) / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-RT_SIZE / 2, -RT_SIZE / 2);

    // surface.DrawRect takes whole pixels
    const fillBox = (x, y, height, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.trunc(x), Math.trunc(y), Math.trunc(BOX_WIDTH), Math.trunc(height));
    };

    ctx.font = FONT.css;
    for (let cell = 0; cell < TEXT_CELLS; cell += 2) {
      const x = ((cell % ROW_CELLS) / 2 + 0.5) * CHAR_WIDTH;
      const y = (Math.floor(cell / ROW_CELLS) + 0.5) * CHAR_HEIGHT;
      const code = Math.floor(memory[cell]);
      const back = Math.floor(memory[cell + 1] / 1000);
      const front = memory[cell + 1] - back * 1000;
      const isBlinking = back > 999;
      const isInverted = isBlinking && flash;
      blinks ||= isBlinking;

      fillBox(x, y, BOX_HEIGHT, back === 0 ? background : this._color(isInverted ? front : back, addBrightness));
      if (code <= 0 || code > 0x10ffff || front === 0) continue;

      ctx.fillStyle = this._color(isInverted ? back : front, addBrightness);
      const shape = SPECIAL_CHARACTERS[code];
      if (shape) {
        ctx.beginPath();
        for (const [left, top] of shape) ctx.lineTo(x + left * CHAR_WIDTH, y + top * CHAR_HEIGHT);
        ctx.fill();
      } else {
        drawTextAt(ctx, String.fromCodePoint(code), x + CHAR_WIDTH / 8, y + CHAR_HEIGHT / 4, FONT);
      }
    }

    if (hasCursor && flash) {
      const index = Math.floor(clamp(memory[CURSOR_ADDRESS], 0, TEXT_CELLS) / 2);
      const size = clamp(memory[CURSOR_SIZE_ADDRESS], 0, 1);
      const x = ((index % COLUMNS) + 0.5) * CHAR_WIDTH;
      const y = (Math.floor(index / COLUMNS) + 0.5) * CHAR_HEIGHT;
      const back = Math.floor(memory[index * 2 + 1] / 1000);
      fillBox(x, y + BOX_HEIGHT * (1 - size), BOX_HEIGHT * size, this._color(999 - back, 0));
    }
    return blinks;
  }

  _paintPreview(force = false) {
    const canvas = this._previewCanvas;
    if (!canvas || !canvas.isConnected) return;
    const rate = this.visibleMemory[BLINK_RATE_ADDRESS];
    const flash = Boolean(this._blinks) && (performance.now() / 1000) % (rate * 2) < rate;
    const key = `${this.previewRevision}:${flash}`;
    if (!force && key === this._paintedKey) return;
    this._paintedKey = key;
    this._blinks = this._draw(canvas.getContext("2d"), flash);
  }

  renderCardPreview() {
    if (this.luaScreen) return this.renderLuaPicture("wire-consolescreen-box");
    this._paintPreview();
    return {
      tag: "canvas",
      className: "wire-consolescreen-box",
      previewKey: "consolescreen",
      attrs: { width: RT_SIZE, height: RT_SIZE },
      mount: (el, { entity }) => {
        entity._previewCanvas = el;
        entity._paintPreview(true);
      }
    };
  }
}
