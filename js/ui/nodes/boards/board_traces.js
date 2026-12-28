// js/ui/nodes/boards/board_traces.js
// Wires as traces of a circuit board, for boards that want it ("wires" in boards.js). That is for wires between two cards which
// both stand directly on the board, all others stay curves.
//
// To find their ways takes too long for every frame, so it happens once after the cards on a board or its wires have changed. As
// long as something is on its way, traces whose ends have moved are curves again.

import { drawTrace, routeTraces } from "./trace_router.js";

const DELAY_MS = 80; // everything has to stay where it is for so long
const TOLERANCE = 1.5; // pixels, places that are measured on a zoomed canvas are not exact
const VIA_RADIUS = 3.9;
const PAD = Object.freeze({ inside: 3, outside: 8, height: 8 }); // pixels of it under the card and in front of it

/**
 * A wire with its ends on the canvas.
 * @typedef {{ id: string, fromId: string, fromPort: string, toId: string, type: string, start: WireEnd, end: WireEnd }} ShownWire
 * @typedef {{ x: number, y: number, direction: 1|-1 }} WireEnd
 */

const isNear = (a, b) => Math.abs(a - b) <= TOLERANCE;
const isSameEnd = (a, b) => isNear(a.x, b.x) && isNear(a.y, b.y) && a.direction === b.direction;
const isSameWire = (a, b) => a.type === b.type && isSameEnd(a.start, b.start) && isSameEnd(a.end, b.end);
const isSameBox = (a, b) => ["x", "y", "width", "height"].every((key) => isNear(a[key], b[key]));

/** Does a board look like before to the traces? */
function isSameScene(a, b) {
  return a.width === b.width && a.height === b.height && a.walls.length === b.walls.length && a.wires.length === b.wires.length
    && a.walls.every((wall, i) => isSameBox(wall, b.walls[i]))
    && a.wires.every((wire, i) => wire.id === b.wires[i].id && isSameWire(wire, b.wires[i]));
}

const escape = (text) => String(text).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

const drawPad = ({ x, y, direction }) => {
  const left = direction > 0 ? x - PAD.inside : x - PAD.outside;
  return `<rect class="trace-pad" x="${left}" y="${(y - PAD.height / 2).toFixed(1)}" width="${PAD.inside + PAD.outside}" height="${PAD.height}" rx="1.5"/>`;
};
const drawVia = ({ x, y }) => `<circle class="trace-via" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${VIA_RADIUS}"/>`;

/**
 * The traces as SVG: what is on the lower side of the board, then on the upper one, and what the mouse gets above them.
 * @param {import("./trace_router.js").TraceWire[]} wires
 * @param {ReturnType<typeof routeTraces>} routes
 */
export function drawTraces(wires, { lines, nets }) {
  const shown = [...Map.groupBy(wires, ({ net }) => net)].map(([net, own]) => ({ ...nets.get(net), type: own[0].type }));
  const drawSide = (side) => shown.filter((net) => net[side].length).map((net) => (
    `<path class="trace trace--${side} wire-type--${escape(net.type)}" d="${net[side].map(drawTrace).join("")}"/>`
  ));
  const ends = new Map(wires.flatMap(({ start, end }) => [start, end]).map((end) => [`${end.x},${end.y}`, end]));
  return [
    ...drawSide("bottom"),
    ...drawSide("top"),
    ...shown.flatMap(({ vias }) => vias.map(drawVia)),
    ...Array.from(ends.values(), drawPad),
    ...wires.map(({ id }) => `<path class="trace-grip" data-wire-id="${escape(id)}" d="${drawTrace(lines.get(id))}"/>`)
  ].join("");
}

export class BoardTraces {
  #options;
  #boards = new Map(); // id -> { scene, routes, lost }: what it looked like when the ways were found, and which ones are not shown
  #next = new Map(); // id of a board that has changed -> its scene now
  #timer = 0;
  #isDue = false;

  /**
   * @param {object} options
   * @param {import("../../../circuit/circuit_world.js").CircuitWorld} options.world
   * @param {import("./board_docks.js").BoardDocks} options.docks
   * @param {(id: string) => object} options.getCardBox see ReteWorldView.getCardBox()
   * @param {(id: string) => object} options.getCardOwner the entity whose card has the ports of this one
   * @param {() => boolean} options.isBusy the mouse moves something or draws a wire
   * @param {(id: string, markup: string) => void} options.show SVG for a board, its left top corner is 0, 0
   * @param {() => void} options.onDue everything stays where it is, update() should be called again
   */
  constructor(options) {
    this.#options = options;
  }

  /**
   * Shows the wires that can be traces now.
   * @param {ShownWire[]} wires all of the circuit
   * @returns {Set<string>} the ids of those that are, the others have to be drawn in another way
   */
  update(wires) {
    const scenes = this.#getScenes(wires);
    const ids = new Set(scenes.map(({ id }) => id));
    for (const id of this.#boards.keys()) {
      if (ids.has(id)) continue;
      if (this.#options.world.boards.get(id)) this.#options.show(id, "");
      this.#boards.delete(id);
    }

    const isDue = this.#isDue && !this.#options.isBusy();
    this.#isDue = false;
    const changed = new Map(scenes
      .filter((scene) => !this.#boards.has(scene.id) || !isSameScene(this.#boards.get(scene.id).scene, scene))
      .map((scene) => [scene.id, scene]));
    if (isDue) {
      for (const [id, scene] of changed) this.#boards.set(id, { scene, routes: routeTraces(scene), lost: null });
      changed.clear();
    }
    this.#wait(changed);
    return new Set(scenes.flatMap((scene) => this.#showBoard(scene)));
  }

  /** This board is gone. It may come back with the same id. */
  forget(id) {
    this.#boards.delete(id);
  }

  /** Lets the boards that have changed get their traces as soon as they stay like this. */
  #wait(changed) {
    const isMoving = [...changed].some(([id, scene]) => !this.#next.has(id) || !isSameScene(this.#next.get(id), scene));
    this.#next = changed;
    if (changed.size && this.#timer && !isMoving) return;
    clearTimeout(this.#timer);
    this.#timer = 0;
    if (!changed.size || this.#options.isBusy()) return;
    this.#timer = setTimeout(() => {
      this.#timer = 0;
      this.#isDue = true;
      this.#options.onDue();
    }, DELAY_MS);
  }

  /** Shows the traces whose ends are where they were. @returns {string[]} the ids of these wires */
  #showBoard({ id, wires }) {
    const board = this.#boards.get(id);
    if (!board) return [];
    const now = new Map(wires.map((wire) => [wire.id, wire]));
    const isThere = (wire) => now.has(wire.id) && isSameWire(wire, now.get(wire.id));
    // Wires that start at the same port are one trace
    const lost = new Set(board.scene.wires.filter((wire) => !isThere(wire)).map(({ net }) => net));
    const shown = board.scene.wires.filter(({ net }) => !lost.has(net));
    const key = [...lost].join("\n");
    if (board.lost !== key) {
      board.lost = key;
      this.#options.show(id, drawTraces(shown, board.routes));
    }
    return shown.map((wire) => wire.id);
  }

  /**
   * What stands on the boards with traces, seen from their left top corners.
   * @returns {{ id: string, width: number, height: number, walls: object[], wires: object[] }[]}
   */
  #getScenes(wires) {
    const { world, docks, getCardBox, getCardOwner } = this.#options;
    const boards = world.boards.getAll().filter((board) => board.wires === "traces");
    if (!boards.length) return [];
    const layout = docks.look();
    const boxes = new Map();
    const getBox = ({ id }) => {
      if (!boxes.has(id)) boxes.set(id, getCardBox(id));
      return boxes.get(id);
    };
    const cards = Map.groupBy(docks.getEntities(), (entity) => layout.getBoard(entity));
    const wiresOf = Map.groupBy(wires, ({ fromId, toId }) => {
      const [from, to] = [fromId, toId].map(getCardOwner);
      const isInsideOfCard = from === to && fromId !== toId; // between two parts of a contraption
      const board = isInsideOfCard ? null : layout.getBoard(from);
      return board === layout.getBoard(to) ? board : null;
    });

    return boards.map((board) => {
      const { x: left, y: top } = board.position;
      const move = ({ x, y, width, height }) => ({ x: x - left, y: y - top, width, height });
      const getEnd = (id, { y, direction }) => {
        const box = getBox(getCardOwner(id));
        return { x: (direction > 0 ? box.x + box.width : box.x) - left, y: y - top, direction };
      };
      return {
        id: board.id,
        width: board.width,
        height: board.height,
        walls: [
          ...(cards.get(board) ?? []).map(getBox).filter(({ isCableEnd }) => !isCableEnd),
          ...layout.getUpper(board).map(({ box }) => box)
        ].map(move),
        wires: (wiresOf.get(board) ?? []).map(({ id, fromId, fromPort, toId, type, start, end }) => (
          { id, type, net: `${fromId}.${fromPort}`, start: getEnd(fromId, start), end: getEnd(toId, end) }
        ))
      };
    });
  }
}
