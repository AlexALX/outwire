// js/ui/nodes/memory/memory_dump.js
// Cells of a memory as columns of text: HEX and the characters of the same bytes, or numbers.
// Each column is selected and copied on its own, as in a HEX editor. Only the rows on the
// screen are in the page, so the memory can be as long as a hard drive.

import { BYTES_PER_CELL as CELL, fitsCell, getCellBytes } from "../../../libs/alx_pc/cells.js";

const BYTES_PER_ROW = 16;
export const CELLS_PER_ROW = BYTES_PER_ROW / CELL;
const ROW_HEIGHT = 18; // pixels, the same as in the styles
const HEAD_HEIGHT = 26; // of the line with the names of the columns
const SPARE_ROWS = 40; // above and below the visible ones: the browser scrolls before the script runs
const NUMBER_WIDTH = 11; // characters of the longest 32-bit number
const NUMBERS_WIDTH = 68; // characters of a row of numbers, to fill the window as HEX does

export const toHex = (value, length) => value.toString(16).toUpperCase().padStart(length, "0");

const isPrintable = (byte) => byte >= 32 && byte < 127;
const isLineCharacter = (byte) => byte === 9 || byte === 10 || byte === 13;
const escapeText = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/**
 * The bytes from..to as they are copied from the column `pane`.
 * @param {(cell: number) => number} read
 */
export function getCopyText(read, pane, from, to) {
  const first = Math.floor(from / CELL);
  const cells = Array.from({ length: Math.floor(to / CELL) - first + 1 }, (_, i) => read(first + i));
  if (pane === "raw") return cells.join(", ");
  const bytes = cells.flatMap(getCellBytes).slice(from - first * CELL, to + 1 - first * CELL);
  if (pane === "hex") return bytes.map((byte) => toHex(byte, 2)).join(" ");
  // Files of text keep their lines
  return bytes
    .map((byte) => (isPrintable(byte) || isLineCharacter(byte) ? String.fromCharCode(byte) : "."))
    .join("");
}

/**
 * How a column places its items: bytes of an item, characters of it, between two items and,
 * in addition, between two cells.
 */
export function createGrid({ bytes, width, gap = 0, cellGap = 0 }) {
  const perRow = BYTES_PER_ROW / bytes;
  return {
    bytes,
    width,
    perRow,
    cellSpace: " ".repeat(gap + cellGap),
    /** The first character of an item in its row. */
    getStart: (item) => item * (width + gap) + Math.floor((item * bytes) / CELL) * cellGap
  };
}

/** Rectangles over the items from..to of a column, in characters and rows. */
export function getMarkBoxes({ perRow, width, getStart }, from, to) {
  const [top, bottom] = [from, to].map((item) => Math.floor(item / perRow));
  const box = (row, rows, first, last) => ({
    row,
    rows,
    column: getStart(first),
    columns: getStart(last) + width - getStart(first)
  });
  const start = from % perRow;
  const end = to % perRow;
  if (top === bottom) return [box(top, 1, start, end)];
  const boxes = [box(top, 1, start, perRow - 1)];
  if (bottom - top > 1) boxes.push(box(top + 1, bottom - top - 1, 0, perRow - 1));
  boxes.push(box(bottom, 1, 0, end));
  return boxes;
}

/** What each column shows of a cell: the pieces of its text and what is between them. */
const FORMATS = {
  hex: { space: " ", getPieces: (value) => getCellBytes(value).map((byte) => toHex(byte, 2)) },
  text: {
    space: "",
    getPieces: (value) => getCellBytes(value).map((byte) => (isPrintable(byte) ? String.fromCharCode(byte) : "."))
  },
  raw: { space: "", getPieces: (value, width) => [String(value).padStart(width)] }
};

/** Which bytes of a cell are not the same. If only the numbers differ, e.g. in their sign, all of them. */
export function getChangedBytes(value, old) {
  const before = getCellBytes(old);
  const changed = getCellBytes(value).map((byte, i) => byte !== before[i]);
  return changed.includes(true) ? changed : changed.fill(value !== old);
}

export class MemoryDump {
  /**
   * @param {HTMLElement} el an empty element that scrolls and can have the focus
   * @param {{ onHover?: (cell: number|null) => void, onSelect?: () => void, onScroll?: () => void }} [events]
   */
  constructor(el, { onHover, onSelect, onScroll } = {}) {
    this.el = el;
    this.onHover = onHover;
    this.onSelect = onSelect;
    this.source = null;
    this.selection = null; // { pane, from, to }: bytes of the memory, `to` is the last one
    this.hovered = null; // cell under the cursor
    this.isHalfTyped = false; // the first of the two digits of the selected byte was typed
    this.drag = null; // { pane, anchor, x, y, frame }
    this.panes = new Map(); // name -> { el, rows, grid }
    this.addresses = null; // element with the rows of the left column
    this.partLines = null; // element with the lines between the parts
    this.drawn = null; // { top, end }: rows that are in the page
    el.addEventListener("pointerdown", (e) => this._startDrag(e));
    el.addEventListener("pointermove", (e) => this._onMove(e));
    el.addEventListener("pointerup", () => this._stopDrag());
    el.addEventListener("pointercancel", () => this._stopDrag());
    el.addEventListener("pointerleave", () => this._setHovered(null));
    el.addEventListener("scroll", () => {
      if (!this.source) return;
      this._drawRows();
      onScroll?.();
    });
    new ResizeObserver(() => this._drawRows()).observe(el);
  }

  /**
   * @param {{ length: number, first?: number, part?: number, read: (cell: number) => number,
   *   getOld?: (cell: number) => number|null }} source
   *   length: cells, a multiple of a row; first: address of the first one, for the left column;
   *   part: cells between two lines, e.g. a sector; getOld: the number of a cell before a change
   *   that has to be marked, null if there is none
   * @param {"hex"|"raw"} mode
   */
  show(source, mode) {
    this.source = source;
    this.mode = mode;
    // Of a longer memory before
    if (this.hovered >= source.length) this.hovered = null;
    if (this.selection?.to >= source.length * CELL) this.selection = null;
    this.numberWidth = NUMBER_WIDTH;
    this._build();
  }

  /** Shows what was written since. */
  refresh() {
    this._drawRows({ force: true });
  }

  /** The columns without their rows. */
  _build() {
    const { el, mode, numberWidth: width } = this;
    const isHex = mode === "hex";
    const grids = isHex
      ? { hex: createGrid({ bytes: 1, width: 2, gap: 1, cellGap: 1 }), text: createGrid({ bytes: 1, width: 1 }) }
      : { raw: createGrid({ bytes: CELL, width, gap: Math.max(3, Math.floor((NUMBERS_WIDTH - 4 * width) / 3)) }) };
    const heads = {
      hex: (cell) => [0, 1, 2, 3].map((byte) => toHex(cell * CELL + byte, 2)).join(" "),
      raw: (cell) => `+${cell}`.padStart(width)
    };
    const getHead = (name) =>
      name === "text"
        ? "Text"
        : Array.from({ length: CELLS_PER_ROW }, (_, cell) => heads[name](cell)).join(grids[name].cellSpace);
    const names = Object.keys(grids);
    const { length, first = 0 } = this.source;
    const height = (length / CELLS_PER_ROW) * ROW_HEIGHT;
    const getStyle = (characters) => `style="width:${characters}ch;height:${height}px"`;
    const columns = names.map((name) => {
      const { getStart, perRow, width: item } = grids[name];
      return (
        `<pre data-pane="${name}" ${getStyle(getStart(perRow - 1) + item)}>` +
        `<i class="is-hover"></i><i class="is-selection"></i><span class="memory-rows"></span></pre>`
      );
    });
    const addressWidth = isHex ? 8 : String(first + length).length;
    const { scrollTop } = el;
    el.innerHTML =
      `<div class="memory-dump is-${mode}">` +
      [isHex ? "Byte" : "Cell", ...names.map(getHead)].map((text) => `<b>${text}</b>`).join("") +
      `<pre class="memory-address" ${getStyle(addressWidth)}><span class="memory-rows"></span></pre>` +
      `${columns.join("")}<div class="memory-parts"></div></div>`;
    el.scrollTop = scrollTop;
    this.partLines = el.querySelector(".memory-parts");
    this.addresses = el.querySelector(".memory-address .memory-rows");
    this.panes = new Map(
      names.map((name) => {
        const pane = el.querySelector(`[data-pane="${name}"]`);
        return [name, { el: pane, rows: pane.querySelector(".memory-rows"), grid: grids[name] }];
      })
    );
    this.drawn = null;
    this._drawRows();
    // The same bytes stay selected in the other mode, numbers only whole
    if (this.selection && !grids[this.selection.pane]) {
      const { from, to } = this.selection;
      const { bytes } = grids[names[0]];
      this.selection = { pane: names[0], from: from - (from % bytes), to: to - (to % bytes) + bytes - 1 };
    }
    this._drawSelection();
    this._drawHover();
  }

  /** @param {{ force?: boolean }} [options] force: also when all visible rows are in the page */
  _drawRows({ force = false } = {}) {
    if (!this.source || !this.el.clientHeight) return;
    const { length, first = 0, read, getOld = () => null } = this.source;
    const count = length / CELLS_PER_ROW;
    const from = Math.floor(this.el.scrollTop / ROW_HEIGHT);
    const to = Math.min(count, from + Math.ceil((this.el.clientHeight - HEAD_HEIGHT) / ROW_HEIGHT) + 1);
    const { drawn } = this;
    const near = (row, edge, limit) => edge !== limit && Math.abs(row - edge) < SPARE_ROWS / 4;
    const isInside =
      drawn && from >= drawn.top && to <= drawn.end && !near(from, drawn.top, 0) && !near(to, drawn.end, count);
    if (isInside && !force) return;
    const top = Math.max(0, from - SPARE_ROWS);
    const end = Math.min(count, to + SPARE_ROWS);

    const getRows = (get) =>
      Array.from({ length: Math.max(0, end - top) }, (_, row) =>
        Array.from({ length: CELLS_PER_ROW }, (_, cell) => get((top + row) * CELLS_PER_ROW + cell))
      );
    const rows = getRows(read);
    const oldRows = getRows(getOld);
    const isHex = this.mode === "hex";
    if (!isHex) {
      const longest = rows.flat().reduce((max, value) => Math.max(max, String(value).length), 0);
      if (longest > this.numberWidth) {
        this.numberWidth = longest;
        this._build();
        return;
      }
    }
    this.drawn = { top, end };
    const write = (el, lines) => {
      const html = lines.join("\n");
      el.style.top = `${top * ROW_HEIGHT}px`;
      if (el.memoryHtml === html) return;
      el.memoryHtml = html;
      el.innerHTML = html;
    };
    const starts = rows.map((_, row) => first + (top + row) * CELLS_PER_ROW);
    write(this.addresses, starts.map((start) => (isHex ? toHex(start * CELL, 8) : start)));
    const getClass = (value) => (!value ? "is-zero" : fitsCell(value) ? "" : "is-lossy");
    for (const [name, { rows: el, grid }] of this.panes) {
      const { space, getPieces } = FORMATS[name];
      const mark = (text, cls) => (cls ? `<span class="${cls}">${escapeText(text)}</span>` : escapeText(text));
      const format = (value, old) => {
        const pieces = getPieces(value, this.numberWidth);
        const cls = getClass(value);
        if (old === null) return mark(pieces.join(space), cls);
        const changed = getChangedBytes(value, old);
        // A number is one piece, so it is marked whole
        const isChanged = (i) => (pieces.length > 1 ? changed[i] : true);
        return pieces.map((piece, i) => mark(piece, isChanged(i) ? "is-changed" : cls)).join(space);
      };
      write(el, rows.map((values, row) => values.map((value, i) => format(value, oldRows[row][i])).join(grid.cellSpace)));
    }
    this._drawPartLines();
  }

  _drawPartLines() {
    if (!this.source.part) return;
    const { top, end } = this.drawn;
    const rows = this.source.part / CELLS_PER_ROW;
    const lines = [];
    for (let row = Math.max(1, Math.ceil(top / rows)) * rows; row < end; row += rows) {
      lines.push(`<i style="top:${row * ROW_HEIGHT}px"></i>`);
    }
    this.partLines.innerHTML = lines.join("");
  }

  get selectedCell() {
    return this.selection ? Math.floor(this.selection.from / CELL) : null;
  }

  /** The first cell of the topmost visible row. */
  getTopCell() {
    return Math.round(this.el.scrollTop / ROW_HEIGHT) * CELLS_PER_ROW;
  }

  /** The last cell of the lowest visible row. */
  getBottomCell() {
    const rows = Math.floor((this.el.clientHeight - HEAD_HEIGHT) / ROW_HEIGHT);
    return Math.min(this.source.length, this.getTopCell() + rows * CELLS_PER_ROW) - 1;
  }

  /** The selected cell, or null if it was scrolled away. */
  getVisibleSelected() {
    const { selectedCell: cell } = this;
    return cell !== null && cell >= this.getTopCell() && cell <= this.getBottomCell() ? cell : null;
  }

  /** Makes the row of a cell the topmost one. */
  scrollToCell(cell) {
    this.el.scrollTop = Math.floor(cell / CELLS_PER_ROW) * ROW_HEIGHT;
    this._drawRows();
  }

  clear() {
    this._stopDrag();
    this.source = null;
    this.el.replaceChildren();
    this.panes.clear();
    this.hovered = null;
    this.selection = null;
    this.isHalfTyped = false;
  }

  select(selection, { isHalfTyped = false } = {}) {
    this.selection = selection;
    this.isHalfTyped = isHalfTyped;
    this._drawSelection();
    this.onSelect?.();
  }

  /** Selects the item with a byte in the current column and scrolls to it. */
  selectAt(byte, options) {
    const pane = this.selection?.pane ?? this.panes.keys().next().value;
    const { bytes } = this.panes.get(pane).grid;
    const last = this.source.length * CELL - bytes;
    const from = Math.max(0, Math.min(last, byte - (byte % bytes)));
    this.select({ pane, from, to: from + bytes - 1 }, options);
    const row = Math.floor(from / BYTES_PER_ROW);
    const visible = Math.floor((this.el.clientHeight - HEAD_HEIGHT) / ROW_HEIGHT);
    const top = Math.max(row - visible + 1, Math.min(row, this.el.scrollTop / ROW_HEIGHT));
    if (top * ROW_HEIGHT !== this.el.scrollTop) this.el.scrollTop = top * ROW_HEIGHT;
  }

  /** Moves the selection by items to the side and by rows. */
  moveSelection(items, rows = 0) {
    const { pane, from } = this.selection;
    const { bytes } = this.panes.get(pane).grid;
    const target = from + items * bytes + rows * BYTES_PER_ROW;
    if (target >= 0 && target < this.source.length * CELL) this.selectAt(target);
  }

  /** The part on the screen; the next time, or if there are no parts, everything. */
  selectAll() {
    const { selection } = this;
    const { length, part = length } = this.source;
    const pane = selection?.pane ?? this.panes.keys().next().value;
    const cell = this.getVisibleSelected() ?? this.getTopCell();
    const from = (cell - (cell % part)) * CELL;
    const to = from + part * CELL - 1;
    const isSelected = selection?.from === from && selection.to === to;
    this.select({ pane, ...(isSelected ? { from: 0, to: length * CELL - 1 } : { from, to }) });
  }

  getSelectedText() {
    if (!this.selection) return "";
    const { pane, from, to } = this.selection;
    return getCopyText(this.source.read, pane, from, to);
  }

  // --- Marks ---------------------------------------------------------------------

  /** Marks bytes in every column. `active`: the column that would be copied. */
  _draw(layer, range, active = null) {
    for (const [name, { el, grid }] of this.panes) {
      const boxes = range ? getMarkBoxes(grid, ...range.map((byte) => Math.floor(byte / grid.bytes))) : [];
      const layerEl = el.querySelector(layer);
      layerEl.classList.toggle("is-active", name === active);
      layerEl.innerHTML = boxes
        .map(
          ({ row, rows, column, columns }) =>
            `<i style="top:${row * ROW_HEIGHT}px;height:${rows * ROW_HEIGHT}px;left:${column}ch;width:${columns}ch"></i>`
        )
        .join("");
    }
  }

  _drawSelection() {
    const { pane, from, to } = this.selection ?? {};
    this._draw(".is-selection", pane ? [from, to] : null, pane);
    for (const { el } of this.panes.values()) {
      el.querySelector(".is-selection").classList.toggle("is-half", this.isHalfTyped);
    }
  }

  _drawHover() {
    const { hovered } = this;
    this._draw(".is-hover", hovered === null ? null : [hovered * CELL, hovered * CELL + CELL - 1]);
  }

  _setHovered(cell) {
    if (cell === this.hovered) return;
    this.hovered = cell;
    this._drawHover();
    this.onHover?.(cell);
  }

  // --- Mouse ---------------------------------------------------------------------

  /** The first byte of the item at a point; outside of the column it is the nearest one. */
  _getByteAt(name, x, y) {
    const { el, grid } = this.panes.get(name);
    const { bytes, perRow, width, getStart } = grid;
    const box = el.getBoundingClientRect();
    const clamp = (value, max) => Math.max(0, Math.min(max, Math.floor(value)));
    const row = clamp((y - box.top) / ROW_HEIGHT, this.source.length / CELLS_PER_ROW - 1);
    const character = ((x - box.left) / box.width) * (getStart(perRow - 1) + width);
    let item = 0;
    // The space between two items belongs half to each of them
    while (item < perRow - 1 && character >= (getStart(item) + width + getStart(item + 1)) / 2) item += 1;
    return (row * perRow + item) * bytes;
  }

  _startDrag(e) {
    const pane = e.target.closest("[data-pane]")?.dataset.pane;
    if (!pane || e.button !== 0) return;
    const byte = this._getByteAt(pane, e.clientX, e.clientY);
    const { selection } = this;
    const extend = e.shiftKey && selection?.pane === pane;
    this.drag = { pane, anchor: extend ? selection.anchor ?? selection.from : byte, x: e.clientX, y: e.clientY };
    this._extend();
    if (e.pointerType === "touch") {
      this.drag = null; // a finger scrolls
      return;
    }
    this.el.setPointerCapture(e.pointerId);
    this.drag.frame = requestAnimationFrame(() => this._scrollDrag());
  }

  _onMove(e) {
    if (this.drag) {
      Object.assign(this.drag, { x: e.clientX, y: e.clientY });
      this._extend();
      return;
    }
    const pane = e.target.closest?.("[data-pane]")?.dataset.pane;
    this._setHovered(pane ? Math.floor(this._getByteAt(pane, e.clientX, e.clientY) / CELL) : null);
  }

  _extend() {
    const { pane, anchor, x, y } = this.drag;
    const byte = this._getByteAt(pane, x, y);
    const from = Math.min(anchor, byte);
    const to = Math.max(anchor, byte) + this.panes.get(pane).grid.bytes - 1;
    const { selection } = this;
    if (selection?.pane === pane && selection.from === from && selection.to === to) return;
    this._setHovered(null);
    this.select({ pane, anchor, from, to });
  }

  /** Scrolls while the cursor is held above or below the visible part. */
  _scrollDrag() {
    if (!this.drag) return;
    const { top, bottom } = this.el.getBoundingClientRect();
    const beyond = Math.min(0, this.drag.y - top - HEAD_HEIGHT) + Math.max(0, this.drag.y - bottom);
    if (beyond) {
      this.el.scrollTop += Math.sign(beyond) * Math.ceil(Math.abs(beyond) / 5);
      this._extend();
    }
    this.drag.frame = requestAnimationFrame(() => this._scrollDrag());
  }

  _stopDrag() {
    if (this.drag) cancelAnimationFrame(this.drag.frame);
    this.drag = null;
  }
}
