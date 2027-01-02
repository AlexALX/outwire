// js/ui/nodes/boards/board_docks.js
// Boards with connectors at their edges. A plug or a socket that comes near the left or the right edge of its board sticks to
// it and looks outwards there. A board with a plug at its edge goes into a socket as a whole, like a card into a slot of the
// motherboard, and moves with that one from then on. Boards themselves stick to the edges of the board that they lie on, and
// then their connectors look out of both.
//
// Which board a card belongs to is written down (see js/circuit/boards.js), but nothing else: what is at an edge stands there.

import { hasBox } from "../../../circuit/boards.js";
import { getMovedNodes } from "../canvas/card_drag.js";

const SIDES = Object.freeze(["left", "right"]);
const EDGE_REACH = 36; // pixels, a card or a board that comes nearer to an edge sticks to it
const SCREEN_REACH = 14; // the same for boards on the screen: big ones are moved on a canvas that is zoomed out
const TOLERANCE = 4; // pixels, so much can be missing to the edge
/** Widths of usual sockets in nodes.css: at the right edge of a board (.is-at-edge), and the narrowest one elsewhere. */
const USUAL_WIDTHS = Object.freeze({ width: 280, narrowest: 230 });
const MINIMAL_WIDTHS = Object.freeze({ width: 200, narrowest: 120 });

const TOP = 36; // pixels from the top of a board to the first card at its edge, the strip with the name is there
const BOTTOM = 32; // from the last one to the bottom, where the mouse takes the corner
const GAP = 8; // between cards that had to make room
const CONNECTOR_HALF = 35; // pixels from the middle of the biggest connector to its end

const isPlug = ({ className }) => className === "gmod_wire_plug";
const isSocket = ({ className }) => className === "gmod_wire_socket";
const getRight = ({ position: { x }, width }) => x + width;
const isAtRight = (board, lower) => Math.abs(getRight(board) - getRight(lower)) <= TOLERANCE;
/** @param {number} zoom of the canvas */
const getReach = (zoom) => Math.max(EDGE_REACH, SCREEN_REACH / zoom);
/** The width of such a socket depends on what it shows, so it gets another one at the right edge of a board. */
const isUsualSocket = (entity) => isSocket(entity) && !entity.config.connector;

/**
 * What stands on which board, and at which edge, as it was at one moment. Cards lie on other boards for a while when boards are
 * moved, so whoever moves them needs to know it from before.
 */
export class BoardLayout {
  #docks;
  #entities = [];
  #boards = []; // from the lowest to the topmost one
  #under = new Map(); // entity or board -> the board that it stands on
  #edges = new Map(); // plug or socket -> { board, side, width, height } of its card then
  #atRight = new Set(); // boards at the right edge of the one that they lie on, without those in sockets

  /** @param {BoardDocks} docks */
  constructor(docks) {
    this.#docks = docks;
    this.#boards = docks.world.boards.getAll();
    if (!this.#boards.length) return;
    for (const board of this.#boards) this.#under.set(board, docks.findLowerBoard(board));
    this.#entities = docks.getEntities();
    for (const entity of this.#entities) this.update(entity);
    // A board in a socket is where that one is, even if it covers others that lie there
    for (const plug of this.#edges.keys()) {
      const board = this.getUnit(plug);
      if (!board) continue;
      const lower = this.#getLower(docks.plugDocks.getHost(plug));
      this.#under.set(board, docks.world.boards.findUnder(board.box, board, (other) => lower.includes(other)));
    }
    const plugged = new Set([...this.#edges.keys()].map((plug) => this.getUnit(plug)));
    for (const [item, lower] of this.#under) {
      if (lower && this.#boards.includes(item) && !plugged.has(item) && isAtRight(item, lower)) this.#atRight.add(item);
    }
  }

  /** All cards and boards that can stand on boards. */
  get items() {
    return [...this.#entities, ...this.#boards];
  }

  /** The board that an entity or a board stands on, null: none. */
  getBoard(item) {
    return this.#under.get(item) ?? null;
  }

  /** The same, and all below that one. */
  #getLower(item) {
    const lower = [];
    for (let board = this.#under.get(item); board && !lower.includes(board); board = this.#under.get(board)) lower.push(board);
    return lower;
  }

  /** The card of this entity stands somewhere else now. */
  update(entity) {
    if (!this.#boards.length) return;
    this.#under.set(entity, this.#docks.findBoard(entity));
    const edge = this.#docks.getEdge(entity);
    if (edge) this.#edges.set(entity, edge);
    else this.#edges.delete(entity);
  }

  /** @returns {{ board: object, side: "left"|"right", width: number, height: number }|null} null: it stands at no edge */
  getEdge(entity) {
    return this.#edges.get(entity) ?? null;
  }

  /** The plugs and sockets at the edges of this board, or at one of them, from the top to the bottom. */
  getCards(board, sides = SIDES) {
    const getTop = ({ id }) => this.#docks.world.nodes.get(id).position.y;
    return [...this.#edges]
      .filter(([entity, edge]) => edge.board === board && sides.includes(edge.side) && entity.valid)
      .map(([entity]) => entity)
      .sort((a, b) => getTop(a) - getTop(b));
  }

  /** The boards that lie on this one. */
  getUpper(board) {
    return this.#boards.filter((other) => this.#under.get(other) === board);
  }

  /** Those of them that stand at its right edge, but not the ones that are held by a socket. */
  getBoardsAtRight(board) {
    return this.getUpper(board).filter((other) => this.#atRight.has(other));
  }

  /** All plugs and sockets at edges. */
  getAllCards() {
    return [...this.#edges.keys()].filter(({ valid }) => valid);
  }

  /**
   * The board that goes into a socket together with a plug at its edge, null: the plug goes alone.
   * @param {object|null} [socket] by default the one that the plug is in
   */
  getUnit(plug, socket = this.#docks.plugDocks.getHost(plug)) {
    const board = this.#edges.get(plug)?.board;
    if (!board || !socket) return null;
    return this.#getLower(socket).includes(board) ? null : board; // a board cannot be plugged into itself
  }

  /**
   * What stands on these boards, also on boards that lie on them. A plug that is alone in a socket belongs to that one, and a
   * dish to its Transferer, wherever their cards are.
   * @returns {{ entities: object[], boards: object[] }} with the given boards
   */
  getContent(boards) {
    if (!boards.length) return { entities: [], boards };
    const { plugDocks, linkDocks } = this.#docks;
    const found = new Set(boards);
    // The lower ones come first, so it is already known whether they belong to it
    for (const board of this.#boards) if (found.has(this.#under.get(board))) found.add(board);
    const getHost = (entity) => {
      if (this.getUnit(entity)) return entity;
      return plugDocks.getHost(entity) ?? linkDocks.getHost(entity) ?? entity;
    };
    return { entities: this.#entities.filter((entity) => found.has(this.#under.get(getHost(entity)))), boards: [...found] };
  }

  /**
   * These entities and boards with all that moves with them: what stands on the boards, and boards that are plugged into one of
   * the sockets.
   */
  getGroup(entities, boards) {
    const found = new Set(entities);
    for (let all = boards; ;) {
      const content = this.getContent(all);
      for (const entity of content.entities) found.add(entity);
      const plugged = [...found].filter(isSocket)
        .flatMap((socket) => this.#docks.plugDocks.getDocked(socket))
        .map((plug) => this.getUnit(plug))
        .filter((board) => board && !content.boards.includes(board));
      if (!plugged.length) return { entities: [...found], boards: content.boards };
      all = [...content.boards, ...plugged];
    }
  }
}

export class BoardDocks {
  #getCardBox;

  /**
   * @param {object} options
   * @param {import("../../../circuit/circuit_world.js").CircuitWorld} options.world
   * @param {import("../canvas/plug_docks.js").PlugDocks} options.plugDocks
   * @param {import("../canvas/link_docks.js").LinkDocks} options.linkDocks
   * @param {(id: string) => object} options.getCardBox see ReteWorldView.getCardBox()
   * @param {() => object[]} options.getEntities those with a card of their own on the canvas
   */
  constructor({ world, plugDocks, linkDocks, getCardBox, getEntities }) {
    Object.assign(this, { world, plugDocks, linkDocks, getEntities });
    this.#getCardBox = getCardBox;
  }

  /** What stands where now. */
  look() {
    return new BoardLayout(this);
  }

  /**
   * The same, and from now on everything belongs to the board that it stands on. Not while something is on its way: it would
   * belong to whatever is below it just then.
   */
  remember() {
    const layout = this.look();
    for (const item of layout.items) this.#put(item, layout.getBoard(item));
    return layout;
  }

  /** These cards and boards do not belong to their boards any more, but to those that they are put on. */
  lift(items) {
    for (const item of items) this.#put(item, undefined);
  }

  /** @param {object|null|undefined} board null: on no board, undefined: where it is */
  #put(item, board) {
    const { boards, nodes } = this.world;
    const isBoard = boards.get(item.id) === item;
    const id = isBoard ? board && board.id : board?.id ?? "";
    if ((isBoard ? item : nodes.get(item.id)).board === id) return;
    if (isBoard) boards.change(item.id, { board: id });
    else this.world.updateNode(item.id, { board: id }, { isDragging: true });
  }

  /** Takes boards away. What stands on them belongs to those below them then. */
  remove(boards) {
    const layout = this.remember();
    const isRemoved = (board) => boards.includes(board);
    for (const item of layout.items) {
      let board = layout.getBoard(item);
      while (isRemoved(board)) board = layout.getBoard(board);
      this.#put(item, board);
    }
    for (const { id } of boards) this.world.boards.remove(id);
  }

  /**
   * The board that a card stands on now, or null. One that stands on none goes onto a board that comes under it.
   * @param {object} [box] by default where the card is
   */
  findBoard({ id }, box = this.#getCardBox(id)) {
    const { boards, nodes } = this.world;
    return boards.findOwn(nodes.get(id).board, box) ?? boards.findUnder(box);
  }

  /** The same for a board. One that lies on none only goes onto another one that comes under all of it, not under a part. */
  findLowerBoard(board) {
    const { boards } = this.world;
    if (board.board === undefined) return boards.findUnder(board.box, board);
    const all = boards.getAll();
    const isLower = (other) => all.indexOf(other) < all.indexOf(board);
    return boards.findOwn(board.board, board.box, isLower)
      ?? boards.findUnder(board.box, board, (other) => hasBox(other.box, board.box));
  }

  #getSide({ id }) {
    return this.world.nodes.get(id).connectorSide;
  }

  /** The box of a card if it stood at this edge, and how narrow it can be somewhere else. */
  #getBox(entity, side) {
    const box = this.#getCardBox(entity.id);
    if (side === "left" || !isUsualSocket(entity)) return { ...box, narrowest: box.width };
    return { ...box, ...(box.isMinimal ? MINIMAL_WIDTHS : USUAL_WIDTHS) };
  }

  #getColumn({ position: { x }, width }, side, cardWidth) {
    return side === "left" ? x : x + width - cardWidth;
  }

  /** @returns {{ board: object, side: string, width: number, height: number }|null} null: it does not stand at an edge now */
  getEdge(entity) {
    if (!isPlug(entity) && !isSocket(entity)) return null;
    const side = this.#getSide(entity);
    const box = this.#getBox(entity, side);
    const board = box.isCableEnd ? null : this.findBoard(entity, box);
    if (!board || Math.abs(box.x - this.#getColumn(board, side, box.width)) > TOLERANCE) return null;
    return { board, side, width: box.width, height: box.height };
  }

  /** The sockets whose width must not change: usual ones at the right edges of boards. */
  getFixedIds() {
    if (!this.world.boards.getAll().length) return new Set();
    const sockets = this.getEntities().filter((entity) => isUsualSocket(entity) && this.#getSide(entity) === "right");
    return new Set(sockets.filter((entity) => this.getEdge(entity)).map(({ id }) => id));
  }

  /**
   * Where a card would stick to an edge of its board, null: it is not near one. That is for sockets and free plugs, not for the
   * ends of cables.
   * @param {string[]} [sides] to where it can look
   * @returns {{ side: string, position: { x: number, y: number } }|null}
   */
  findEdge(entity, sides = SIDES) {
    if (!isSocket(entity) && (!isPlug(entity) || entity.linkedSocketId)) return null;
    // The width that a usual socket has now does not count: it has another one at the edge, and so it would jump between there
    // and the mouse
    const box = this.#getBox(entity, "right");
    const board = box.isCableEnd ? null : this.findBoard(entity, { ...box, width: box.narrowest });
    if (!board) return null;
    const getWay = (side) => {
      const { width, narrowest } = this.#getBox(entity, side);
      return Math.max(this.#getColumn(board, side, width) - box.x, box.x - this.#getColumn(board, side, narrowest));
    };
    const [side] = sides.filter((edge) => getWay(edge) < EDGE_REACH).sort((a, b) => getWay(a) - getWay(b));
    if (!side) return null;
    const lowest = board.position.y + board.height - BOTTOM - box.height;
    const y = Math.max(board.position.y + TOP, Math.min(lowest, box.y));
    return { side, position: { x: this.#getColumn(board, side, this.#getBox(entity, side).width), y } };
  }

  /**
   * The same for a board: it sticks to the left or the right edge of the one that it lies on.
   * @param {number} zoom of the canvas
   * @returns {{ x: number, y: number }|null} its place there, null: it is not near
   */
  findBoardPlace(board, zoom) {
    const lower = this.findLowerBoard(board);
    if (!lower) return null;
    const { position: { x, y }, width, height } = board;
    const getWay = (column) => Math.abs(column - x);
    const [column] = SIDES.map((side) => this.#getColumn(lower, side, width)).sort((a, b) => getWay(a) - getWay(b));
    if (getWay(column) >= getReach(zoom)) return null;
    const highest = lower.position.y + TOP;
    const lowest = lower.position.y + lower.height - BOTTOM - height;
    return { x: column, y: lowest < highest ? y : Math.max(highest, Math.min(lowest, y)) };
  }

  /**
   * The width of a board whose corner is in the hand: its right edge sticks to that of the board below it and to those of the
   * boards on it.
   * @param {number} width that the mouse gives it
   */
  findWidth(board, width, zoom, layout) {
    if (layout.getCards(board, ["right"]).some((plug) => layout.getUnit(plug))) return width; // a socket holds this edge
    const goAlong = layout.getBoardsAtRight(board);
    const others = [layout.getBoard(board), ...layout.getUpper(board).filter((other) => !goAlong.includes(other))];
    const widths = others.filter(Boolean).map((other) => getRight(other) - board.position.x);
    const getWay = (other) => Math.abs(other - width);
    const [nearest = Infinity] = widths.sort((a, b) => getWay(a) - getWay(b));
    return getWay(nearest) < getReach(zoom) ? nearest : width;
  }

  /**
   * A board was plugged into a socket, which holds one of its edges. If the other one is near an edge of the board with the socket,
   * it gets as wide as it has to be to end there.
   */
  fit(plug, socket, layout) {
    const board = layout.getUnit(plug, socket);
    const lower = layout.getBoard(socket);
    if (!board || !lower) return;
    const { side } = layout.getEdge(plug);
    const missing = side === "left" ? getRight(lower) - getRight(board) : board.position.x - lower.position.x;
    if (missing && Math.abs(missing) < EDGE_REACH) this.resize(board, { width: board.width + missing }, layout);
  }

  /** Moves these entities and boards with all that goes along. */
  #move({ entities, boards }, { x: dx, y: dy }) {
    if (!dx && !dy) return;
    for (const { id, position: { x, y } } of getMovedNodes(this, entities)) {
      this.world.updateNode(id, { position: { x: x + dx, y: y + dy } });
    }
    for (const { id, position: { x, y } } of boards) this.world.boards.change(id, { position: { x: x + dx, y: y + dy } });
  }

  /** How far a plug has to go to stand in its socket. */
  getWay(plug, socket) {
    const { x, y } = this.world.nodes.get(plug.id).position;
    const place = this.plugDocks.getPlace(socket, plug);
    return { x: place.x - x, y: place.y - y };
  }

  /** Puts a plug to its socket, with the board that it brings along. */
  align(plug, socket, layout) {
    const unit = layout.getUnit(plug, socket);
    if (!unit) {
      this.world.updateNode(plug.id, { position: this.plugDocks.getPlace(socket, plug) });
      return;
    }
    const group = layout.getGroup([], [unit]);
    if (!group.entities.includes(socket)) this.#move(group, this.getWay(plug, socket)); // or else they hold each other
  }

  /** What takes place at the connector of a card, above and below it: a board, a plug or only the connector. */
  #getOutside(entity, layout) {
    const { y, connectorY } = this.#getCardBox(entity.id);
    const [plug] = this.plugDocks.getDocked(entity);
    if (!plug) return { top: y + connectorY - CONNECTOR_HALF, bottom: y + connectorY + CONNECTOR_HALF };
    const unit = layout.getUnit(plug, entity);
    const { board } = layout.getEdge(entity);
    const boards = unit ? layout.getGroup([], [unit]).boards.filter((other) => other !== board) : [];
    const boxes = unit ? boards.map(({ box }) => box) : [this.#getCardBox(plug.id)];
    return { top: Math.min(...boxes.map((box) => box.y)), bottom: Math.max(...boxes.map((box) => box.y + box.height)) };
  }

  /**
   * Moves the cards at the edges of a board down until neither they nor the boards in their sockets cover each other. The board
   * gets higher for them, and if it is in a socket itself its neighbours make room too.
   * @param {Set<object>} [done] boards that have it behind them
   */
  makeRoom(board, layout, done = new Set()) {
    if (done.has(board)) return;
    done.add(board);
    const links = this.#getLinks(board, layout);
    const ways = [];
    let lowest = 0;
    for (const side of SIDES) {
      let cardsEnd = -Infinity;
      let outsideEnd = -Infinity;
      for (const entity of layout.getCards(board, [side])) {
        const { y, height } = this.#getCardBox(entity.id);
        const { top, bottom } = this.#getOutside(entity, layout);
        const way = Math.max(0, y < cardsEnd ? cardsEnd + GAP - y : 0, top < outsideEnd ? outsideEnd + GAP - top : 0);
        ways.push({ group: layout.getGroup([entity], []), way });
        cardsEnd = y + height + way;
        outsideEnd = Math.max(outsideEnd, bottom + way);
      }
      lowest = Math.max(lowest, cardsEnd - board.position.y);
    }
    for (const { group, way } of ways) this.#move(group, { x: 0, y: way });
    if (lowest + BOTTOM > board.height) this.world.boards.change(board.id, { height: lowest + BOTTOM });
    this.#settleInSocket(links, layout, done);
  }

  /** The plugs at the edges of a board that hold it in a socket. */
  #getLinks(board, layout) {
    return layout.getCards(board)
      .filter((entity) => layout.getUnit(entity))
      .map((plug) => ({ plug, socket: this.plugDocks.getHost(plug) }));
  }

  /** A board has another size, or its plug has moved: it stands at its socket again, and the ones beside it make room. */
  #settleInSocket(links, layout, done) {
    for (const { plug, socket } of links) {
      this.align(plug, socket, layout);
      const edge = layout.getEdge(socket);
      if (edge) this.makeRoom(edge.board, layout, done);
    }
  }

  /** A card was dropped or something was plugged into it: what is at its connector stands right again, and all have room. */
  settle(entity, layout) {
    const edge = layout.getEdge(entity);
    if (!edge) return;
    for (const plug of this.plugDocks.getDocked(entity)) this.align(plug, entity, layout);
    this.makeRoom(edge.board, layout);
  }

  /**
   * Cards may have got another size: those at edges stay there.
   * @param {BoardLayout} layout from before
   * @returns {boolean} have some of them moved?
   */
  holdEdges(layout) {
    let hasMoved = false;
    for (const entity of layout.getAllCards()) {
      const { board, side } = layout.getEdge(entity);
      const { x, y, width } = this.#getBox(entity, side);
      const column = this.#getColumn(board, side, width);
      if (Math.abs(x - column) <= TOLERANCE) continue;
      this.world.updateNode(entity.id, { position: { x: column, y } });
      hasMoved = true;
    }
    return hasMoved;
  }

  /** The same after everything else stands right: boards in sockets come along, and what is below a card that has grown makes room. */
  keep(layout) {
    this.holdEdges(layout);
    const cards = layout.getAllCards();
    const grown = cards.filter((entity) => this.#getCardBox(entity.id).height > layout.getEdge(entity).height);
    for (const plug of cards) if (layout.getUnit(plug)) this.align(plug, this.plugDocks.getHost(plug), layout);
    for (const board of new Set(grown.map((entity) => layout.getEdge(entity).board))) this.makeRoom(board, layout);
  }

  /** Puts a card to an edge of the board that it stands on, with the connector outwards. */
  turnTo(entity, side, layout) {
    const { board } = layout.getEdge(entity);
    const { y } = this.world.nodes.get(entity.id).position;
    this.world.updateNode(entity.id, { side, position: { x: this.#getColumn(board, side, this.#getBox(entity, side).width), y } });
    layout.update(entity);
  }

  /**
   * Gives a board another size. The cards and the boards at its right edge go along with it, and a board in a socket stays there.
   * @param {{ width?: number, height?: number }} size
   */
  resize(board, size, layout) {
    const right = getRight(board);
    const links = this.#getLinks(board, layout);
    const group = layout.getGroup(layout.getCards(board, ["right"]), layout.getBoardsAtRight(board));
    this.world.boards.change(board.id, size);
    this.#move(group, { x: getRight(board) - right, y: 0 });
    this.#settleInSocket(links, layout, new Set([board]));
  }
}
