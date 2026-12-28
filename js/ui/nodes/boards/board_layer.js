// js/ui/nodes/boards/board_layer.js
// Draws the boards below the wires and the cards. The mouse only gets the strip with the name of a board, its corner and its
// traces. All the rest is like the empty canvas: a big board would be in the hand all the time otherwise.

import { drawBrushedMetal, drawTraces } from "./board_shapes.js";

const HEADER = 30; // pixels, the usual height of the strip with the name, see nodes.css
const GAP = 8; // that stays free above it

/**
 * How much higher the strip of a board can get before it covers another board: one above it, or the name of the one that it
 * lies on.
 * @param {{ x: number, y: number, width: number, height: number }} box
 * @param {{ x: number, y: number, width: number, height: number }[]} boxes of all boards
 * @returns {number} pixels, Infinity: nothing is there
 */
export function getRoomAbove(box, boxes) {
  const ends = boxes
    .filter((other) => other !== box && other.y <= box.y && other.x < box.x + box.width && box.x < other.x + other.width)
    .map(({ y, height }) => (y + height <= box.y ? y + height : Math.min(y + HEADER, box.y)));
  return Math.max(0, box.y - Math.max(...ends) - GAP);
}

export class BoardLayer {
  #options;
  #boards = new Map(); // id -> { el, nameEl, tracesEl }
  #marked = null;

  /**
   * @param {object} options
   * @param {() => import("../../../circuit/boards.js").Board[]} options.getBoards from the lowest to the topmost one
   * @param {(id: string) => boolean} options.isSelected
   * @param {(board: object, event: Event) => boolean} options.leavesToCanvas this is no event for the board
   * @param {(board: object, event: PointerEvent) => void} options.onPress the mouse has taken a board
   * @param {(board: object, event: PointerEvent) => void} options.onResize the mouse has taken its corner
   * @param {(board: object) => void} options.onOpen it was clicked twice
   */
  constructor(options) {
    this.#options = options;
    this.el = document.createElement("div");
    this.el.className = "board-layer";
    this.setZoom(1);

    const bind = (type, handler) => this.el.addEventListener(type, (e) => {
      const id = e.target.closest("[data-board-id]")?.dataset.boardId;
      const board = options.getBoards().find((item) => item.id === id);
      if (!board || e.button !== 0 || options.leavesToCanvas(board, e)) return;
      e.stopPropagation(); // the canvas stays where it is
      handler(board, e);
    });
    bind("pointerdown", (board, e) => (e.target.closest(".board-grip") ? options.onResize(board, e) : options.onPress(board, e)));
    bind("dblclick", (board) => options.onOpen(board));
  }

  /** What the mouse can take stays big enough on the screen. */
  setZoom(zoom) {
    this.el.style.setProperty("--canvas-zoom", String(zoom));
  }

  /** The boards or the selection have changed. */
  update() {
    const boards = this.#options.getBoards();
    const ids = new Set(boards.map(({ id }) => id));
    for (const [id, { el, tracesEl }] of this.#boards) {
      if (ids.has(id)) continue;
      el.remove();
      tracesEl.remove();
      this.#boards.delete(id);
    }
    const boxes = boards.map(({ box }) => box);
    boards.forEach((board, level) => this.#updateBoard(board, level, getRoomAbove(boxes[level], boxes)));
  }

  #updateBoard(board, level, room) {
    const { id, position: { x, y }, width, height, color, look, displayName } = board;
    const { el, nameEl, tracesEl } = this.#boards.get(id) ?? this.#createBoard(id);
    if (look !== "plain") this.#drawPictures();
    el.className = `board board--${look}`;
    el.classList.toggle("is-selected", this.#options.isSelected(id));
    el.classList.toggle("is-target", id === this.#marked);
    el.style.width = `${width}px`;
    el.style.setProperty("--board-height", `${height}px`); // it is a bit higher on a canvas that is zoomed out, see nodes.css
    el.style.setProperty("--board-room", `${Math.min(room, height)}px`);
    // Boards that lie on this one also cover its traces
    for (const part of [el, tracesEl]) {
      part.style.transform = `translate(${x}px, ${y}px)`;
      part.style.zIndex = String(level);
      part.style.setProperty("--board-color", color);
    }
    if (nameEl.textContent !== displayName) nameEl.textContent = displayName;
  }

  #createBoard(id) {
    const el = document.createElement("div");
    el.dataset.boardId = id;
    el.innerHTML = `
      <div class="board-header"><span></span></div>
      <div class="board-grip" data-hint="Drag to change the size"></div>`;
    const tracesEl = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    tracesEl.classList.add("board-traces");
    this.el.append(el, tracesEl);
    const parts = { el, nameEl: el.querySelector("span"), tracesEl };
    this.#boards.set(id, parts);
    return parts;
  }

  /** Shows wires on a board as SVG, 0, 0 is its left top corner. */
  showTraces(id, markup) {
    const { tracesEl } = this.#boards.get(id);
    tracesEl.replaceChildren();
    tracesEl.insertAdjacentHTML("afterbegin", markup);
  }

  /** They are the same for all boards, whatever their color is. */
  #drawPictures() {
    if (this.el.style.getPropertyValue("--board-traces")) return;
    this.el.style.setProperty("--board-traces", `url(${drawTraces()})`);
    this.el.style.setProperty("--board-metal", `url(${drawBrushedMetal()})`);
  }

  /** Marks the board that would get what is dragged, null: none. */
  mark(board) {
    const id = board?.id ?? null;
    if (id === this.#marked) return;
    this.#marked = id;
    for (const [other, { el }] of this.#boards) el.classList.toggle("is-target", other === id);
  }
}
