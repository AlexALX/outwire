// js/ui/nodes/canvas/card_drag.js
// Cards that the mouse takes along: what goes with them, and what holds them back.

import { UNITS_PER_PIXEL } from "../../../circuit/circuit_node.js";
import { isCord, ROPE_STRETCH } from "../../../libs/alx_pc/cables.js";
import { isNearPress } from "../../common/pointers.js";

const RECOIL = 36; // pixels that a plug springs back when its rope has pulled it out, or it would look as if it was still in

const getDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** How far apart the ends of a rope can be, in pixels. */
export const getRopeReach = ({ length }) => length / UNITS_PER_PIXEL * ROPE_STRETCH;

/** The plugs on the cords of these sockets. */
const getCordPlugs = (world, entities) => entities.map(({ id }) => world.cables.getCordPlug(id)).filter(Boolean);

/**
 * The nodes of these entities and of what goes with their cards: a plug goes with its socket, also a loose one on its cord, and a
 * dish or a Starfall screen with what it is linked to.
 */
export function getMovedNodes({ world, linkDocks }, entities) {
  const linked = entities.flatMap((entity) => linkDocks.getDocked(entity));
  const loose = getCordPlugs(world, entities).filter(({ linkedSocketId }) => !linkedSocketId);
  const ids = new Set([
    ...[...linked, ...loose].map(({ id }) => id), ...entities.flatMap(({ id, linkedPlugId }) => [linkedPlugId, id])
  ]);
  return [...ids].map((id) => world.nodes.get(id)).filter(Boolean);
}

/** One way of the mouse, from the press of its button on. */
export class CardDrag {
  #options;
  #press;
  #grabbed; // the place on the canvas that the mouse holds
  #start; // of the held card
  #way = { x: 0, y: 0 }; // until now
  #nodes; // all that have moved, also those that did not come along to the end
  #boardPlaces; // Board -> where it was
  #endChange = null;
  #stopped = new Set();
  #lost = new Map();
  #cordPlaces = new Map(); // node of a lost plug on a cord -> { place, recoil }: where it was in its socket

  hasMoved = false;
  isClick = true; // the mouse has never been farther away than a hand moves it in a click

  /**
   * @param {object} options
   * @param {import("../../../circuit/circuit_world.js").CircuitWorld} options.world
   * @param {import("./plug_docks.js").PlugDocks} options.plugDocks
   * @param {import("./link_docks.js").LinkDocks} options.linkDocks
   * @param {(clientX: number, clientY: number) => { x: number, y: number }} options.toCanvas
   * @param {(id: string) => object} options.getCardBox see ReteWorldView.getCardBox()
   * @param {(id: string) => { x: number, y: number }} options.getRopeEnd where the rope of a plug or a socket begins
   * @param {(ids: string[]) => (() => void)|undefined} options.onStart these nodes and boards start to move, returns what to call when
   *   that is over
   * @param {object[]} options.entities the ones to drag
   * @param {import("../../../circuit/boards.js").Board[]} [options.boards] they are dragged too, nothing holds them back
   * @param {import("../boards/board_docks.js").BoardLayout} [options.layout] what stands on which board, for the one who drags
   * @param {object|null} options.held the one that is under the mouse, null: it holds a rope or a board
   * @param {boolean} options.mayBeClick a short way is only a click, nothing moves
   * @param {boolean} options.ropesHold false: they get as long as they have to be
   * @param {{ clientX: number, clientY: number, pointerType: string }} press
   */
  constructor(options, { clientX, clientY, pointerType }) {
    this.#options = options;
    this.#press = { clientX, clientY, pointerType };
    this.#grabbed = options.toCanvas(clientX, clientY);
    this.#start = options.held && options.world.nodes.get(options.held.id).position;
    this.#nodes = new Set(this.#getNodes());
    this.#boardPlaces = new Map((options.boards ?? []).map((board) => [board, board.position]));
  }

  get entities() {
    return this.#options.entities;
  }

  get boards() {
    return [...this.#boardPlaces.keys()];
  }

  get layout() {
    return this.#options.layout;
  }

  get ids() {
    return [...this.#nodes].map(({ id }) => id);
  }

  /** The same without what has stayed somewhere on the way. */
  get movedIds() {
    return this.#getNodes().map(({ id }) => id);
  }

  /** The plugs that their ropes do not let come to the mouse now. */
  get stopped() {
    return this.#stopped;
  }

  /** The plugs that ropes have pulled out on this way, with the sockets that they were in. @returns {Map<object, object>} */
  get lost() {
    return this.#lost;
  }

  /** Nodes that move now. */
  #getNodes() {
    return getMovedNodes(this.#options, this.entities);
  }

  /**
   * The mouse is here now.
   * @returns {boolean} false: nothing has moved yet
   */
  moveTo({ clientX, clientY }) {
    const { world, toCanvas, mayBeClick, onStart } = this.#options;
    this.isClick &&= isNearPress(this.#press, { clientX, clientY });
    if (!this.hasMoved) {
      if (mayBeClick && this.isClick) return false;
      const others = [...getCordPlugs(world, this.entities), ...this.boards].map(({ id }) => id);
      this.#endChange = onStart([...new Set([...this.ids, ...others])]);
      this.hasMoved = true;
    }

    this.#stopped = new Set();
    // On the canvas and not on the screen: it may be zoomed on the way
    const mouse = toCanvas(clientX, clientY);
    this.#goTo({ x: Math.round(mouse.x - this.#grabbed.x), y: Math.round(mouse.y - this.#grabbed.y) }, true);
    return true;
  }

  /** Everything goes so much farther than the mouse, e.g. to the edge of a board. The next move of the mouse forgets it. */
  shift({ x, y }) {
    if (x || y) this.#goTo({ x: this.#way.x + x, y: this.#way.y + y }, false);
  }

  /** @param {boolean} isInHand the held card comes to the mouse, even if a rope has kept it back until now */
  #goTo(way, isInHand) {
    const { world, held, ropesHold } = this.#options;
    const places = new Map(this.#getNodes().map((node) => {
      const { x, y } = node.position;
      return [node, { x: x + way.x - this.#way.x, y: y + way.y - this.#way.y }];
    }));
    if (held && isInHand) places.set(world.nodes.get(held.id), { x: this.#start.x + way.x, y: this.#start.y + way.y });
    this.#way = way;
    if (ropesHold) this.#holdByRopes(places);
    for (const [node, { x, y }] of places) {
      this.#nodes.add(node);
      world.updateNode(node.id, { position: { x: Math.round(x), y: Math.round(y) } }, { isDragging: true });
    }
    for (const [board, { x, y }] of this.#boardPlaces) world.boards.change(board.id, { position: { x: x + way.x, y: y + way.y } });
    this.#unplugFar(places);
  }

  /**
   * As in the game a rope does not get longer. A plug in the hand stops there, and one in a socket is pulled out of it.
   * @param {Map<object, { x: number, y: number }>} places nodes and where they go
   */
  #holdByRopes(places) {
    const { world, getRopeEnd, entities, held } = this.#options;
    for (const rope of world.cables.getAll()) {
      const nodes = rope.ents.map(({ id }) => world.nodes.get(id));
      if (isCord(rope) && places.has(nodes[1]) && (!places.has(nodes[0]) || this.#cordPlaces.has(nodes[0]))) {
        this.#pullCord(rope, nodes, places);
        continue;
      }
      const moved = nodes.filter((node) => places.has(node));
      if (moved.length !== 1) continue;
      const [node] = moved;
      const other = nodes.find((end) => end !== node);
      const [end, fixed] = [node, other].map(({ id }) => getRopeEnd(id));
      const place = places.get(node);
      const offset = { x: end.x - node.position.x, y: end.y - node.position.y };
      const next = { x: place.x + offset.x, y: place.y + offset.y };
      const distance = getDistance(next, fixed);
      const reach = getRopeReach(rope);
      // A rope that was too short before, e.g. since a card was turned, can always get nearer
      if (distance <= reach || distance <= getDistance(end, fixed)) continue;

      const goTo = (point, part) => places.set(node, {
        x: fixed.x + (point.x - fixed.x) * part - offset.x,
        y: fixed.y + (point.y - fixed.y) * part - offset.y
      });
      const isPulledOut = places.has(world.nodes.get(node.entity.linkedSocketId));
      const recoil = isPulledOut ? this.#pullOut(node.entity) : 0;
      if (isPulledOut && !entities.includes(node.entity)) {
        goTo(end, Math.min(1, (reach - recoil) / getDistance(end, fixed))); // it stays there
        continue;
      }
      this.#stopped.add(node.entity);
      goTo(next, (reach - (node.entity === held ? 0 : recoil)) / distance);
    }
  }

  /**
   * The plug of a cord comes along when its own socket is dragged too far away, wherever it was plugged in, and it goes back
   * when that comes back.
   */
  #pullCord(rope, [plug, socket], places) {
    const { getRopeEnd } = this.#options;
    const [end, root] = [plug, socket].map(({ id }) => getRopeEnd(id));
    const { x, y } = places.get(socket);
    const next = { x: root.x + x - socket.position.x, y: root.y + y - socket.position.y };
    const lost = this.#cordPlaces.get(plug) ?? { place: plug.position, recoil: 0 };
    const start = { x: end.x + lost.place.x - plug.position.x, y: end.y + lost.place.y - plug.position.y };
    const distance = getDistance(next, start);
    const missing = distance - getRopeReach(rope);
    if (!this.#cordPlaces.has(plug)) {
      if (missing <= 0 || distance <= getDistance(root, end)) return;
      lost.recoil = this.#pullOut(plug.entity);
      this.#cordPlaces.set(plug, lost);
    }
    const part = Math.max(missing, lost.recoil) / distance;
    places.set(plug, { x: lost.place.x + (next.x - start.x) * part, y: lost.place.y + (next.y - start.y) * part });
  }

  /**
   * A rope is stronger than the weld between a plug and its socket.
   * @returns {number} how far the plug springs back, still near enough for the socket to take it again
   */
  #pullOut(plug) {
    const { world } = this.#options;
    const socket = world.entities.get(plug.linkedSocketId);
    if (!socket) return 0;
    world.unlinkPlugByPlugId(plug.id);
    socket.cooldownUntil = 0; // the rope keeps them apart, and it can have the plug again when it comes back
    this.#lost.set(plug, socket);
    return Math.min(RECOIL, socket.config.attachRange / 2);
  }

  /** Pulls plugs out that are too far from their sockets now. */
  #unplugFar(places) {
    const { world, plugDocks } = this.#options;
    for (const { id, entity } of places.keys()) {
      const socket = world.nodes.get(entity.linkedSocketId);
      if (socket && !places.has(socket) && plugDocks.isFar(entity)) world.unlinkPlugByPlugId(id);
    }
  }

  /** Plugs that were not pulled out go back into their sockets, they do not hang in between. One that was far away stays there. */
  settlePlugs() {
    const { world, plugDocks } = this.#options;
    for (const { id, entity } of this.#getNodes()) {
      const socket = world.entities.get(entity.linkedSocketId);
      if (socket && !plugDocks.isFar(entity)) world.updateNode(id, { position: plugDocks.getPlace(socket, entity) });
    }
  }

  /** The way is over, the entities can follow their cards. */
  end() {
    const { world } = this.#options;
    for (const { id, position } of this.#nodes) world.updateNode(id, { position });
    this.#endChange?.();
  }
}
