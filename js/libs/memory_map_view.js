// js/libs/memory_map_view.js
// Picture of a memory: boxes of one or more blocks of cells, the brighter the fuller they are.

import { CELLS_PER_BLOCK } from "./cell_memory.js";

const BANK_GAP = 3; // pixels between two banks
const MAX_ROW = 24; // pixels: a small memory does not fill the whole height
const MAX_BOXES = 1600; // more of them are too small to be seen
const MIN_LIGHT = 0.7; // of a box with a single cell in use
const MIN_SPLIT = 3; // pixels of a box that has a line between it and the next one

/** Columns and blocks in a box for a memory of `blocks`: the boxes are about as wide as high. */
export function getMapGrid(blocks, width, height) {
  const perBox = Math.ceil(blocks / MAX_BOXES);
  const boxes = Math.ceil(blocks / perBox);
  return { perBox, columns: Math.max(1, Math.round(Math.sqrt((boxes * width) / height))) };
}

/**
 * Where the boxes are. Every bank starts in a row of its own.
 * @param {{ area: object, columns: number, perBox: number }} scene
 * @param {{ width: number, height: number, scale?: number }} size of the canvas, scale: its pixels
 *   in one of the page
 */
export function createMapLayout({ area, columns, perBox }, { width, height, scale = 1 }) {
  const blocks = Math.ceil(area.bankLength / CELLS_PER_BLOCK); // of a bank, as all of these
  const boxes = Math.ceil(blocks / perBox);
  const rows = Math.ceil(boxes / columns);
  const banks = Math.round(area.length / area.bankLength);
  const gap = BANK_GAP * scale;
  const step = Math.min(MAX_ROW * scale, (height - gap * (banks - 1)) / (rows * banks));
  const getTop = (bank, row) => (bank * rows + row) * step + bank * gap;
  const getLeft = (column) => Math.round((column * width) / columns);
  const [lineX, lineY] = [width / columns, step].map((size) =>
    size < MIN_SPLIT * scale ? 0 : Math.round(scale)
  );
  return {
    count: banks * boxes,

    /** The box that a block is in. */
    getBox: (block) => Math.floor(block / blocks) * boxes + Math.floor((block % blocks) / perBox),

    /** @returns {number[]} blocks of a box */
    getBlocks(box) {
      const first = (box % boxes) * perBox;
      const start = Math.floor(box / boxes) * blocks + first;
      return Array.from({ length: Math.min(perBox, blocks - first) }, (_, i) => start + i);
    },

    /** @returns {[number, number, number, number]} left, top, width and height */
    getRect(box) {
      const bank = Math.floor(box / boxes);
      const column = (box % boxes) % columns;
      const row = Math.floor((box % boxes) / columns);
      const x = getLeft(column);
      const [y, bottom] = [row, row + 1].map((edge) => Math.round(getTop(bank, edge)));
      return [x, y, getLeft(column + 1) - x - lineX, bottom - y - lineY];
    },

    /** The box at a point; outside of all of them the nearest one. */
    getBoxAt(x, y) {
      let bank = 0;
      while (bank < banks - 1 && y >= getTop(bank + 1, 0)) bank += 1;
      const row = Math.max(0, Math.min(rows - 1, Math.floor((y - getTop(bank, 0)) / step)));
      const column = Math.max(0, Math.min(columns - 1, Math.floor((x / width) * columns)));
      return bank * boxes + Math.min(boxes - 1, row * columns + column);
    }
  };
}

export class MemoryMapView {
  /**
   * The colours are those of the styles: "color" of the canvas is a block in use,
   * "border-color" an empty one, "outline-color" the part that is on the screen.
   * @param {HTMLCanvasElement} canvas
   * @param {{ onPick?: (block: number) => void, drag?: boolean }} [options]
   *   onPick: a block was clicked, drag: also when the cursor moves over it with the button down
   */
  constructor(canvas, { onPick = null, drag = false } = {}) {
    this.canvas = canvas;
    this.scene = null;
    if (!onPick) return;
    const pick = (e) => {
      const block = this.getBlockAt(e.offsetX, e.offsetY);
      if (block !== null) onPick(block);
    };
    if (!drag) {
      canvas.addEventListener("click", pick);
      return;
    }
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      pick(e);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (canvas.hasPointerCapture(e.pointerId)) pick(e);
    });
  }

  /** The block at a point of the canvas. Of a box with several blocks it is the first one in use. */
  getBlockAt(x, y) {
    if (!this.scene) return null;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const { getBoxAt, getBlocks } = createMapLayout(this.scene, { width, height });
    const blocks = getBlocks(getBoxAt(x, y));
    return blocks.find((block) => this.scene.area.getUsed(block)) ?? blocks[0];
  }

  /**
   * @param {{ area: { length: number, bankLength: number, getUsed: (block: number) => number },
   *   columns?: number, perBox?: number, current?: [number, number]|null }} scene
   *   area: e.g. MemoryArea, columns: boxes in a row, perBox: blocks in a box, without them see
   *   getMapGrid(), current: the first and the last block on the screen
   */
  draw({ area, columns, perBox = 1, current = null }, scale = Math.min(2, window.devicePixelRatio || 1)) {
    const { canvas } = this;
    const width = Math.round(canvas.clientWidth * scale);
    const height = Math.round(canvas.clientHeight * scale);
    if (!width || !height) return;
    const grid = columns ? { columns, perBox } : getMapGrid(area.length / CELLS_PER_BLOCK, width, height);
    this.scene = { area, ...grid };
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const { color, borderTopColor: empty, outlineColor } = getComputedStyle(canvas);
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);
    const layout = createMapLayout(this.scene, { width, height, scale });
    for (let box = 0; box < layout.count; box += 1) {
      const blocks = layout.getBlocks(box);
      const used = blocks.reduce((sum, block) => sum + area.getUsed(block), 0);
      ctx.fillStyle = used ? color : empty;
      ctx.globalAlpha = used ? MIN_LIGHT + (1 - MIN_LIGHT) * (used / (CELLS_PER_BLOCK * blocks.length)) : 1;
      ctx.fillRect(...layout.getRect(box));
    }
    ctx.globalAlpha = 1;
    if (!current) return;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 2;
    const [first, last] = current.map(layout.getBox);
    for (let box = first; box <= last; box += 1) ctx.strokeRect(...layout.getRect(box));
  }
}
