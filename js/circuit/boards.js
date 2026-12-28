// js/circuit/boards.js
// Boards are surfaces on the canvas that cards lie on, such as the motherboard of a computer. They are only there for the
// user: a board is no entity and has no node, and nothing that works knows about it.
//
// What the user puts down is on the topmost board that has its middle, and boards lie on bigger ones in the same way. From
// then on it belongs to that board ("board" of a card and of a board) and stays there until it is moved by itself, whatever
// comes under or over it. That is for the user interface to do: a circuit without a page only keeps it for blueprints.

import { normalizePosition } from "./circuit_node.js";

export const BOARD_LOOKS = Object.freeze(["pcb", "metal", "plain"]);
/** How wires between cards on a board look: like everywhere, or like the traces of a circuit board that go around the cards. */
export const BOARD_WIRES = Object.freeze(["curves", "traces"]);

/** Pixels of the canvas */
export const BOARD_SIZE = Object.freeze({ width: 520, height: 320, minWidth: 120, minHeight: 80, max: 20000 });

const normalizeSize = (value, usual, min) => {
  const number = Math.round(Number(value ?? usual));
  return Number.isFinite(number) ? Math.max(min, Math.min(BOARD_SIZE.max, number)) : usual;
};

/** Properties of a board: name -> function that makes a valid value of anything, and the default one of undefined. */
const BOARD_PROPS = Object.freeze({
  /** Left top corner */
  position: normalizePosition,
  width: (value) => normalizeSize(value, BOARD_SIZE.width, BOARD_SIZE.minWidth),
  height: (value) => normalizeSize(value, BOARD_SIZE.height, BOARD_SIZE.minHeight),
  name: (value) => (typeof value === "string" ? value.trim() : ""),
  color: (value) => (/^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : "#2f7a4d"),
  look: (value) => (BOARD_LOOKS.includes(value) ? value : BOARD_LOOKS[0]),
  wires: (value) => (BOARD_WIRES.includes(value) ? value : BOARD_WIRES[0]),
  /** The id of the board that it lies on, null: none. Undefined: nobody has looked yet. */
  board: (value) => (typeof value === "string" || value === null ? value : undefined)
});

export class Board {
  /** @param {number} index the later of two boards of the same size lies on the other one */
  constructor(index, props = {}) {
    this.index = index;
    this.id = `board_${index}`; // entities have the name of their class there, so it is not one of theirs
    for (const [key, normalize] of Object.entries(BOARD_PROPS)) this[key] = normalize(props[key]);
  }

  /** What makes the same board again, for blueprints and for undo. */
  getProps() {
    const known = Object.keys(BOARD_PROPS).filter((key) => this[key] !== undefined);
    return structuredClone(Object.fromEntries(known.map((key) => [key, this[key]])));
  }

  /** Place and size on the canvas. */
  get box() {
    return { ...this.position, width: this.width, height: this.height };
  }

  get displayName() {
    return this.name || "Board";
  }
}

const getMiddle = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 });
const hasPoint = ({ x, y, width, height }, point) => (
  point.x >= x && point.x <= x + width && point.y >= y && point.y <= y + height
);

/** Is the inner box completely in the outer one? */
export const hasBox = (outer, { x, y, width, height }) => hasPoint(outer, { x, y }) && hasPoint(outer, { x: x + width, y: y + height });

/** All boards of a circuit. Tells it when one is added, changed or removed. */
export class Boards {
  #boards = new Map(); // id -> Board
  #nextIndex = 1;
  #emit;

  /** @param {(event: { type: string, board: Board }) => void} emit */
  constructor(emit) {
    this.#emit = emit;
  }

  get(id) {
    return this.#boards.get(id) ?? null;
  }

  /** From the lowest to the topmost one: a smaller board lies on a bigger one. */
  getAll() {
    return [...this.#boards.values()].sort((a, b) => b.width * b.height - a.width * a.height || a.index - b.index);
  }

  /**
   * @param {object} [props] see BOARD_PROPS
   * @param {string|null} [oldId] the id that it had before it was removed, to get it back
   */
  add(props, oldId = null) {
    const oldIndex = Number(/^board_(\d+)$/.exec(oldId)?.[1]);
    const board = new Board(oldIndex && !this.#boards.has(oldId) ? oldIndex : this.#nextIndex, props);
    this.#nextIndex = Math.max(this.#nextIndex, board.index + 1);
    this.#boards.set(board.id, board);
    this.#emit({ type: "board:added", board });
    return board;
  }

  /** Changes the given properties, the other ones stay. */
  change(id, props) {
    const board = this.get(id);
    if (!board) return;
    for (const [key, normalize] of Object.entries(BOARD_PROPS)) {
      if (Object.hasOwn(props, key)) board[key] = normalize(props[key]);
    }
    this.#emit({ type: "board:changed", board });
  }

  /** Takes a board away, and what lies on it stays. */
  remove(id) {
    const board = this.get(id);
    if (!board) return;
    this.#boards.delete(id);
    this.#emit({ type: "board:removed", board });
  }

  /**
   * The board that a card or another board lies on, null: none.
   * @param {{ x: number, y: number, width: number, height: number }} box of it
   * @param {Board|null} [board] what is asked for, if it is one: it cannot lie on a smaller one
   * @param {(board: Board) => boolean} [canBe] false: it is not this one, but maybe one below it
   */
  findUnder(box, board = null, canBe = () => true) {
    const boards = this.getAll();
    const lower = board ? boards.slice(0, boards.indexOf(board)) : boards;
    return lower.findLast((other) => hasPoint(other.box, getMiddle(box)) && canBe(other)) ?? null;
  }

  /**
   * The board that something belongs to: the one that it was put on, or if it is not there any more the next one below that.
   * @param {string|null|undefined} id of the board that it was put on
   * @param {{ x: number, y: number, width: number, height: number }} box of it
   * @param {(board: Board) => boolean} [canBe]
   * @returns {Board|null} null: none of them has its middle
   */
  findOwn(id, box, canBe = () => true) {
    const seen = new Set(); // in a damaged blueprint two boards may lie on each other
    for (let board = this.get(id); board && !seen.has(board); board = this.get(board.board)) {
      if (hasPoint(board.box, getMiddle(box)) && canBe(board)) return board;
      seen.add(board);
    }
    return null;
  }
}

/**
 * The nearest place for something new that touches none of these boxes, or it would lie on what is there, or the other way round.
 * @param {{ x: number, y: number, width: number, height: number }} box where it should be, and its size
 * @param {{ x: number, y: number, width: number, height: number }[]} boxes
 * @param {number} [gap] pixels between them
 */
export function findFreePlace({ x, y, width, height }, boxes, gap = 20) {
  const touches = (place, box) => (
    place.x < box.x + box.width + gap - 1 && box.x < place.x + width + gap - 1
    && place.y < box.y + box.height + gap - 1 && box.y < place.y + height + gap - 1
  );
  const goBeside = {
    right: (box) => ({ x: box.x + box.width + gap }),
    left: (box) => ({ x: box.x - width - gap }),
    down: (box) => ({ y: box.y + box.height + gap }),
    up: (box) => ({ y: box.y - height - gap })
  };
  const places = Object.values(goBeside).map((go) => {
    let place = { x, y };
    for (let box; (box = boxes.find((other) => touches(place, other)));) place = { ...place, ...go(box) };
    return place;
  });
  const getWay = (place) => Math.hypot(place.x - x, place.y - y);
  const nearest = places.sort((a, b) => getWay(a) - getWay(b))[0];
  return { x: Math.round(nearest.x), y: Math.round(nearest.y) };
}
