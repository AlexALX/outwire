import { ScreenEntity } from "./screen_entity.js";

const COLOR_MODE_ADDRESS = 1048569;
const CLEAR_ROW_ADDRESS = 1048570;
const CLEAR_COLUMN_ADDRESS = 1048571;
const SCREEN_HEIGHT_ADDRESS = 1048572;
const SCREEN_WIDTH_ADDRESS = 1048573;
const CLEAR_SCREEN_ADDRESS = 1048574;
const CLOCK_ADDRESS = 1048575;
const MAX_CELL_ADDRESS = 1048577;

function clampInt(value, min, max, fallback) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

function clampByte(value) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(255, number));
}

function colorForPixel(memory, pixel, colorMode) {
  if (colorMode === 1) {
    return [
      clampByte(memory.get(pixel * 3) ?? 0),
      clampByte(memory.get(pixel * 3 + 1) ?? 0),
      clampByte(memory.get(pixel * 3 + 2) ?? 0)
    ];
  }

  const color = Number(memory.get(pixel) ?? 0);
  if (colorMode === 2) {
    return [
      clampByte(Math.floor(color / 65536) % 256),
      clampByte(Math.floor(color / 256) % 256),
      clampByte(color % 256)
    ];
  }
  if (colorMode === 3) {
    return [
      clampByte(Math.floor(color / 1e6) % 1000),
      clampByte(Math.floor(color / 1e3) % 1000),
      clampByte(color % 1000)
    ];
  }
  if (colorMode === 4) {
    return [clampByte(color), clampByte(color), clampByte(color)];
  }

  const rgb = Math.floor(color / 1000);
  const gray = color - rgb * 1000;
  return [
    clampByte(gray + 28 * (Math.floor(rgb / 100) % 10)),
    clampByte(gray + 28 * (Math.floor(rgb / 10) % 10)),
    clampByte(gray + 28 * (rgb % 10))
  ];
}

export class WireDigitalScreenEntity extends ScreenEntity {
  static className = "gmod_wire_digitalscreen";
  static title = "Digital Screen";
  static printName = "Wire Digital Screen";
  static category = "Wiremod";
  static isScreen = true;

  static schema = [
    { key: "screenWidth", label: "Screen Width (1-512)", type: "number", step: 1 },
    { key: "screenHeight", label: "Screen Height (1-512)", type: "number", step: 1 }
  ];

  constructor(opts = {}) {
    super(opts);
    const config = opts.config || {};
    this.screenWidth = clampInt(config.screenWidth, 1, 512, 32);
    this.screenHeight = clampInt(config.screenHeight, 1, 512, 32);
    this.memory = new Map([
      [COLOR_MODE_ADDRESS, 0],
      [SCREEN_HEIGHT_ADDRESS, this.screenHeight],
      [SCREEN_WIDTH_ADDRESS, this.screenWidth],
      [CLOCK_ADDRESS, 1]
    ]);
    this.visibleMemory = new Map(this.memory);
    this.previewRevision = 0;
    this.previewPixels = null;
    this.newClock = true;
    this.lastClock = true;

    this.pixelX = 0;
    this.pixelY = 0;
    this.pixelG = 0;
    this.defineInput("PixelX", "n");
    this.defineInput("PixelY", "n");
    this.defineInput("PixelG", "n");
    this.defineInput("Clk", "n");
    this.defineInput("FillColor", "n");
    this.defineInput("ClearRow", "n");
    this.defineInput("ClearCol", "n");
    this.defineOutput("Memory", "n"); // only for wires of a CPU or a GPU, chips need the wirelink of the entity

    this._syncConfigFields();
  }

  _syncConfigFields() {
    this.config.screenWidth = this.screenWidth;
    this.config.screenHeight = this.screenHeight;
  }

  /** Pixels that wires have written before any chip ran go to Lua. What chips have written is gone when they start again in another way. */
  onLuaScreen(screen) {
    if (!screen) return;
    screen.setUp(this.screenWidth, this.screenHeight, 0);
    for (const name of ["PixelX", "PixelY", "PixelG"]) if (this.inputs.get(name)?.value) screen.triggerInput(name);
    // With the size a second time the client would draw all rows again
    const inLua = new Set([SCREEN_HEIGHT_ADDRESS, SCREEN_WIDTH_ADDRESS, CLOCK_ADDRESS]);
    for (const [address, value] of this.memory) if (!inLua.has(address) && value !== 0) screen.writeCell(address, value);
    if (this.memory.get(CLOCK_ADDRESS) === 0) screen.writeCell(CLOCK_ADDRESS, 0);
  }

  /** See CircuitWorld.setWiremod(). */
  clearScreen() {
    this.writeCell(COLOR_MODE_ADDRESS, 0);
    this.writeCell(CLEAR_SCREEN_ADDRESS, 0);
    this.writeCell(CLOCK_ADDRESS, 1);
  }

  /** Chips change the size in Lua without a word. */
  #readLuaSize() {
    if (!this.luaScreen) return;
    [this.screenWidth, this.screenHeight] = this.luaScreen.size;
    for (const [address, value] of [[SCREEN_WIDTH_ADDRESS, this.screenWidth], [SCREEN_HEIGHT_ADDRESS, this.screenHeight]]) {
      this.memory.set(address, value);
      this.visibleMemory.set(address, value);
    }
    this._syncConfigFields();
  }

  getDupeSpawnData(options) {
    this.#readLuaSize();
    return super.getDupeSpawnData(options);
  }

  _markPreviewDirty() {
    this.previewRevision += 1;
    this.previewPixels = null;
  }

  setup(screenWidth, screenHeight) {
    this.writeCell(SCREEN_HEIGHT_ADDRESS, screenHeight ?? 32);
    this.writeCell(SCREEN_WIDTH_ADDRESS, screenWidth ?? 32);
    this._syncConfigFields();
  }

  updateConfig(patch = {}) {
    if ("screenWidth" in patch) {
      this.writeCell(SCREEN_WIDTH_ADDRESS, patch.screenWidth);
    }
    if ("screenHeight" in patch) {
      this.writeCell(SCREEN_HEIGHT_ADDRESS, patch.screenHeight);
    }
    this.#readLuaSize();
    this._syncConfigFields();
  }

  readCell(address) {
    if (this.luaScreen) return this.luaScreen.readCell(address);
    const cell = Math.floor(Number(address));
    if (!Number.isFinite(cell) || cell < 0 || cell >= MAX_CELL_ADDRESS) return null;
    return this.memory.get(cell) ?? 0;
  }

  writeCell(address, value) {
    if (this.luaScreen) return this.luaScreen.writeCell(address, value);
    const cell = Math.floor(Number(address));
    const number = Math.floor(Number(value ?? 0));
    if (
      !Number.isFinite(cell) ||
      !Number.isFinite(number) ||
      cell < 0 ||
      cell >= MAX_CELL_ADDRESS
    ) {
      return false;
    }

    const previousWidth = this.screenWidth;
    const previousHeight = this.screenHeight;

    if (cell < 1048500) {
      if (this.memory.get(cell) === number || (number === 0 && !this.memory.has(cell))) {
        return true;
      }
    } else if (cell === COLOR_MODE_ADDRESS) {
      return this._storeCell(cell, Math.max(0, Math.min(9, number)));
    } else if (cell === CLEAR_ROW_ADDRESS) {
      const row = Math.max(0, Math.min(this.screenHeight - 1, number));
      const start = row * this.screenWidth;
      if (this.readCell(COLOR_MODE_ADDRESS) === 1) {
        this._clearCellRange(start * 3, this.screenWidth * 3);
      } else {
        this._clearCellRange(start, this.screenWidth);
      }
    } else if (cell === CLEAR_COLUMN_ADDRESS) {
      const column = Math.max(0, Math.min(this.screenWidth - 1, number));
      for (let pixel = column; pixel < this.screenWidth * this.screenHeight; pixel += this.screenWidth) {
        this._clearPixel(pixel);
      }
    } else if (cell === SCREEN_HEIGHT_ADDRESS) {
      this.screenHeight = Math.max(1, Math.min(512, number));
    } else if (cell === SCREEN_WIDTH_ADDRESS) {
      this.screenWidth = Math.max(1, Math.min(512, number));
    } else if (cell === CLEAR_SCREEN_ADDRESS) {
      this._clearScreenMemory();
    }

    this._storeCell(cell, number);
    if (cell === SCREEN_HEIGHT_ADDRESS || cell === SCREEN_WIDTH_ADDRESS) {
      this._syncConfigFields();
      if (previousWidth !== this.screenWidth || previousHeight !== this.screenHeight) {
        this._markPreviewDirty();
      }
    }
    if (cell === CLOCK_ADDRESS && this.lastClock !== this.newClock) {
      this.lastClock = this.newClock;
      this.visibleMemory = new Map(this.memory);
      this._markPreviewDirty();
    }
    return true;
  }

  _storeCell(address, value) {
    if (address === CLOCK_ADDRESS) this.newClock = value !== 0;
    if (this.newClock && (this.visibleMemory.get(address) ?? 0) !== value) {
      this.visibleMemory.set(address, value);
      this._markPreviewDirty();
    }
    this.memory.set(address, value);
    return true;
  }

  _clearScreenMemory() {
    let hadVisiblePixels = false;
    for (const address of this.memory.keys()) {
      if (address < 1048500) this.memory.delete(address);
    }
    for (const address of this.visibleMemory.keys()) {
      if (address < 1048500) {
        this.visibleMemory.delete(address);
        hadVisiblePixels = true;
      }
    }
    if (hadVisiblePixels) this._markPreviewDirty();
  }

  _clearPixel(pixel) {
    if (this.readCell(COLOR_MODE_ADDRESS) === 1) {
      this._clearCellRange(pixel * 3, 3);
      return;
    }
    this._storeCell(pixel, 0);
  }

  _clearCellRange(start, length) {
    for (let address = start; address < start + length; address += 1) {
      this._storeCell(address, 0);
    }
  }

  sendPixel() {
    if (this.readCell(CLOCK_ADDRESS) === 0) return;
    if (
      this.pixelX < 0 ||
      this.pixelY < 0 ||
      this.pixelX >= this.screenWidth ||
      this.pixelY >= this.screenHeight
    ) {
      return;
    }
    this.writeCell(this.pixelY * this.screenWidth + this.pixelX, this.pixelG);
  }

  onInputChange(name, value) {
    if (this.luaScreen) {
      this.luaScreen.triggerInput(name);
      return;
    }
    const number = Number(value);
    if (name === "PixelX") {
      this.pixelX = Math.floor(number);
      this.sendPixel();
    } else if (name === "PixelY") {
      this.pixelY = Math.floor(number);
      this.sendPixel();
    } else if (name === "PixelG") {
      this.pixelG = Math.floor(number);
      this.sendPixel();
    } else if (name === "Clk") {
      this.writeCell(CLOCK_ADDRESS, number);
      this.sendPixel();
    } else if (name === "FillColor") {
      this.writeCell(CLEAR_SCREEN_ADDRESS, number);
    } else if (name === "ClearCol") {
      this.writeCell(CLEAR_COLUMN_ADDRESS, Math.max(0, Math.min(31, number)));
    } else if (name === "ClearRow") {
      this.writeCell(CLEAR_ROW_ADDRESS, Math.max(0, Math.min(31, number)));
    }
  }

  renderCardPreview() {
    if (this.luaScreen) {
      this.#readLuaSize();
      return this.renderLuaPicture("wire-digitalscreen-box");
    }
    const width = this.screenWidth;
    const height = this.screenHeight;
    const previewKey = `${width}x${height}:${this.previewRevision}`;

    if (!this.previewPixels) {
      const colorMode = this.visibleMemory.get(COLOR_MODE_ADDRESS) ?? 0;
      this.previewPixels = new Uint8ClampedArray(width * height * 4);
      for (let pixel = 0; pixel < width * height; pixel += 1) {
        const [r, g, b] = colorForPixel(this.visibleMemory, pixel, colorMode);
        const offset = pixel * 4;
        this.previewPixels[offset] = r;
        this.previewPixels[offset + 1] = g;
        this.previewPixels[offset + 2] = b;
        this.previewPixels[offset + 3] = 255;
      }
    }

    return {
      tag: "canvas",
      className: "wire-digitalscreen-box",
      width,
      height,
      previewKey,
      pixelData: this.previewPixels
    };
  }
}
