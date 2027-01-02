// js/ui/nodes/rete_adapter.js
import { NodeEditor, ClassicPreset, Area, Connection } from "../../vendor/rete-bundle.js";
import { clampZoom } from "../../circuit/blueprint.js";
import { getOppositeSide, UNITS_PER_PIXEL } from "../../circuit/circuit_node.js";
import { CONNECTOR_TYPES } from "../../libs/alx_pc/connector_types.js";
import { isCord, ROPE_LENGTH } from "../../libs/alx_pc/cables.js";
import { getConnectedEnds } from "../../libs/alx_pc/connectors.js";
import { canWireTypes, getTypeName } from "../../wire/types.js";
import { BoardDocks } from "./boards/board_docks.js";
import { BoardLayer } from "./boards/board_layer.js";
import { BoardTraces } from "./boards/board_traces.js";
import { BEAM_HINT, BeamKnob, drawBeams, getBeamTexts } from "./canvas/beam_knob.js";
import { CABLE_HINT, getCableTexts } from "./cables/cable_hint.js";
import { CableLayer } from "./cables/cable_layer.js";
import { createCablePull, followMouse } from "./cables/cable_pull.js";
import { getCurve } from "./cables/cable_rope.js";
import { drawCableEnd, getCableEndWidth } from "./cables/cable_shapes.js";
import { CanvasDrag } from "./canvas/canvas_drag.js";
import { CanvasZoom } from "./canvas/canvas_zoom.js";
import { getScreenMatrix } from "./canvas/screen_matrix.js";
import { CardDrag, getRopeReach } from "./canvas/card_drag.js";
import { CardMirrors } from "./canvas/card_mirrors.js";
import { CardReadouts, toPortTypeId } from "./canvas/card_readouts.js";
import { PortFilter, placePortHint } from "./canvas/card_view.js";
import { drawConnector } from "./cables/connector_shapes.js";
import { getLinkType, isLinkable, LinkDocks } from "./canvas/link_docks.js";
import { OffScreenCards } from "./canvas/off_screen_cards.js";
import { PlugDocks } from "./canvas/plug_docks.js";
import { PortPopups } from "./canvas/port_popups.js";
import { formatPortValue } from "./canvas/port_value.js";
import { attachSelectionFrame, isAddingToSelection, TapWatch } from "./canvas/selection_frame.js";
import { isTouch } from "../common/pointers.js";
import { showAtWholePixels } from "./canvas/whole_pixels.js";
import { createHintView, WIRE_HINT, WireHint } from "./canvas/wire_hint.js";
import { getCardColor, getComponentKind } from "./component_kinds.js";
import { createValueModal } from "./windows/value_modal.js";
import { drawIcon } from "../common/icons.js";

const { AreaPlugin } = Area;
const { ConnectionPlugin, Presets: ConnectionPresets } = Connection;
const MAX_SHORT_VALUE = 120; // letters: what is longer has a window of its own
const SCREEN_MARGIN = 8; // pixels from a hint to the edges of the screen
const POPUP_HEADER_HEIGHT = 48; // of the value of a port that was clicked: this part of it is at the height of the port
const READOUT_INTERVAL_MS = 50; // the cards do not show the values of every tick, nobody can read them so fast
const SAME_PLACE = 0.05; // pixels of the screen: browsers measure a port a bit differently after every step of the canvas
const REFRESH_TURNS = 20; // only one of so many refreshes does everything, see _refreshValues()

const CONNECTOR_Y = 40; // height of a connector, see .connector-picture in nodes.css
const MIN_PULL = 30; // pixels between the ends of a new cable, one that is let go sooner was not wanted
const PULL_SLACK = 1.06; // the rope of a new cable gets as long as it has to be while it is pulled out of a socket
const ROPE_WAY = 200; // pixels from a plug that gets a rope to the new plug at its other end
const ROPE_SLACK = 1.2; // how much longer than the way it is, so that it hangs down and its ends can still be moved

const WIRES = "path[data-wire-id], path[data-plug-link-id], path[data-linked-id]";
const FINGER_RINGS = [6, 12]; // pixels around a finger where a wire is looked for

const isPlug = ({ className }) => className === "gmod_wire_plug";
const isSocket = ({ className }) => className === "gmod_wire_socket";

export class ReteWorldView {
  constructor(container, world) {
    this.container = container;
    this.world = world;

    this.editor = new NodeEditor();
    this.area = new AreaPlugin(container);
    this.area.area.setDragHandler(new CanvasDrag());
    this.area.area.setZoomHandler(new CanvasZoom());
    showAtWholePixels(this.area.area);
    this.connection = new ConnectionPlugin();

    this.connection.addPreset(ConnectionPresets.classic.setup());
    this.editor.use(this.area);
    this.area.use(this.connection);

    this.entityToReteId = new Map();
    this.reteToEntityId = new Map();
    this.cardEls = new Map();
    this._readouts = new Map(); // id of an entity -> what its card shows, see CardReadouts
    this._portPlaces = new WeakMap(); // dot of a port -> its middle on the canvas
    this._readoutsShownAt = 0;
    this._readoutsTurn = 0; // see REFRESH_TURNS
    this._fixedIds = new Set(); // sockets at the edges of boards, see .is-at-edge in nodes.css
    this._offScreenCards = this._createOffScreenCards();
    this._taps = new TapWatch(); // of fingers on what can be selected
    this._beamKnobs = new Map(); // id of an entity with a beam or a target of beams -> BeamKnob
    this._plugDocks = new PlugDocks({ world, getCardBox: (id) => this.getCardBox(id) });
    this._linkDocks = new LinkDocks({ world, getCardBox: (id) => this.getCardBox(id) });
    this._boardDocks = new BoardDocks({
      world,
      plugDocks: this._plugDocks,
      linkDocks: this._linkDocks,
      getCardBox: (id) => this.getCardBox(id),
      getEntities: () => this.getCanvasEntities()
    });
    this._portFilter = new PortFilter();
    this._mirrors = this._createMirrors(); // of cards in windows and in the scene
    this._isSceneShown = false; // see isSceneShown
    this._windowIds = new Set(); // of entities that are in a window, see setInWindow()
    this._revealedId = null; // card shown in full while a wire is dragged over it
    this._hintRow = null; // row of the port under the cursor
    this._portPopups = this._createPortPopups();
    this._wireHints = []; // of wires, cables and beams, see WireHint
    this._showBeamHint = createHintView(BEAM_HINT, () => this.container.getBoundingClientRect());
    this._nodeQueues = new Map();
    this.coveredWidth = 0; // pixels at its left edge that are below the library of the page
    this.selectedIds = new Set(); // of entities and boards. More than one: only cards on the canvas, not those inside of other cards

    this.onSelect = null; // gets the entity if exactly one is selected, otherwise null
    this.onOpenEntity = null;
    this._isSelecting = false; // see isSelecting
    this.onEntityAction = null;
    this.onToggleWindow = null; // the button on a card for its window was pressed
    this.getShownWindows = null; // returns ShownWindows of js/circuit/blueprint.js, for blueprints
    this.onOpenBoard = null; // a board was clicked twice
    this.history = null; // CircuitHistory of the page, gets what the user does here

    // Depth counter (not a boolean): several async view operations may mutate
    // Rete connections at once, and the first one to finish must not re-enable
    // world wire events while another is still adding/removing connections.
    this._wireEventsSuppressed = 0;
    this._wireSyncPromise = null;
    this._wireSyncQueued = false;
    this._overlayHost = this._resolveOverlayHost();
    this._wiresLayer = this._createWiresLayer();
    this._cableLayer = this._createCableLayer();
    this._boardLayer = this._createBoardLayer();
    this._boardTraces = this._createBoardTraces();
    this._isDragging = false; // the mouse has cards or boards
    this._isPullingCable = false; // out of a socket, which is one step of the history with the new cable
    this._draftWire = null;
    this._draftPath = this._createDraftPath();
    this._snapGuide = this._createSnapGuide("plug-snap-guide");
    this._blockedGuide = this._createSnapGuide("plug-snap-guide plug-snap-guide--blocked");
    this._snapCandidate = null;
    this._wireRafId = 0;
    this._readoutsRafId = 0;
    this._hintRafId = 0;
    this._wirePaths = ""; // markup of the wires and links, without the beams
    this._wiresMarkup = null; // what is shown of both

    this._limitZoom();
    this._bindReteEvents();
    this._bindWorldEvents();
    this._bindAreaTransformSync();
    this._bindSelection();
    this._bindPortWiring();
    this._bindWireRemoval();
    this._bindPortValueClicks();
    this._bindPortHints();
    this._wireHints = this._createWireHints();
  }

  _resolveOverlayHost() {
    return this.area?.area?.content?.holder || this.area?.container || this.container;
  }

  _getZoom() {
    const k = this.area?.area?.transform?.k;
    return Number.isFinite(k) && k > 0 ? k : 1;
  }

  // Returns the zoom factor of the area (1 when unknown).
  getZoom() {
    return this._getZoom();
  }

  // Converts container-relative screen pixels to world (canvas) coordinates,
  // accounting for the current area pan and zoom.
  screenToWorld(sx, sy) {
    const t = this.area?.area?.transform;
    const tx = Number.isFinite(t?.x) ? t.x : 0;
    const ty = Number.isFinite(t?.y) ? t.y : 0;
    const k = this._getZoom();
    return { x: (sx - tx) / k, y: (sy - ty) / k };
  }

  /** The place on the canvas below a place on the screen. */
  toCanvas(clientX, clientY) {
    return this._clientToArea(clientX, clientY);
  }

  // Returns the currently visible part of the area in world coordinates.
  getViewportWorldRect() {
    const el = this.area?.container || this.container;
    const w = el?.clientWidth || 0;
    const h = el?.clientHeight || 0;
    const topLeft = this.screenToWorld(this.coveredWidth, 0);
    const bottomRight = this.screenToWorld(w, h);
    return {
      x: topLeft.x,
      y: topLeft.y,
      width: bottomRight.x - topLeft.x,
      height: bottomRight.y - topLeft.y
    };
  }

  // True when a world point lies inside the visible part of the area.
  isWorldPointVisible(pos, margin = 0) {
    if (!pos) return false;
    const r = this.getViewportWorldRect();
    return (
      pos.x >= r.x + margin &&
      pos.y >= r.y + margin &&
      pos.x <= r.x + r.width - margin &&
      pos.y <= r.y + r.height - margin
    );
  }

  /** Moves the canvas until the middle of this box is on the screen. */
  async showBox({ x, y, width, height }) {
    const middle = { x: x + width / 2, y: y + height / 2 };
    if (this.isWorldPointVisible(middle)) return;
    const { clientWidth, clientHeight } = this.area.container;
    const zoom = this._getZoom();
    await this.area.area.translate((this.coveredWidth + clientWidth) / 2 - middle.x * zoom, clientHeight / 2 - middle.y * zoom);
  }

  _scheduleRedrawWires() {
    if (this._wireRafId) return;
    this._wireRafId = requestAnimationFrame(() => this.redrawWires());
  }

  /** For changes that come many at a time, such as the wires of an import. */
  _scheduleReadouts() {
    this._readoutsRafId ||= requestAnimationFrame(() => this.refreshReadouts());
  }

  _enqueueNodeOp(entityId, fn) {
    const key = String(entityId);
    const prev = this._nodeQueues.get(key) ?? Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(fn)
      .finally(() => {
        if (this._nodeQueues.get(key) === next) {
          this._nodeQueues.delete(key);
        }
      });
    this._nodeQueues.set(key, next);
    return next;
  }

  /** Waits for the cards of new entities, without them nobody knows how big they are. */
  async waitForCards() {
    await Promise.allSettled([...this._nodeQueues.values()]);
  }

  _removeDuplicateCards(entityId, keepEl = null) {
    const selector = `.entity-card[data-entity-id="${CSS.escape(String(entityId))}"]`;
    const roots = new Set([this._overlayHost, this.area?.container, this.container].filter(Boolean));
    for (const root of roots) {
      for (const node of root.querySelectorAll(selector)) {
        if (node !== keepEl) node.remove();
      }
    }
  }

  _createWiresLayer() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("node-wires-svg");
    this._overlayHost.prepend(svg);
    return svg;
  }

  _createCableLayer() {
    const layer = new CableLayer({
      getRopes: () => this.world.cables.getAll(),
      getEnds: ({ ents }) => (ents.every(({ id }) => this.cardEls.has(id)) ? ents.map(({ id }) => this._getCableEnd(id)) : null),
      getLook: (rope) => ({
        type: rope.ents[0].config.connector,
        isCord: isCord(rope),
        isSelected: rope.ents.some(({ id }) => this.selectedIds.has(id))
      }),
      leavesToCanvas: ({ ents }, e) => this._isOnlyForTap(ents.filter(isPlug), e),
      onPress: ({ ents }, e) => this._takeItems(ents.filter(isPlug), e),
      onRemove: (rope) => isCord(rope) || this.removeCable(rope) // a cord cannot be taken off
    });
    this._wiresLayer.after(layer.el);
    return layer;
  }

  _createBoardLayer() {
    const layer = new BoardLayer({
      getBoards: () => this.world.boards.getAll(),
      isSelected: (id) => this.selectedIds.has(id),
      leavesToCanvas: (board, e) => this._isOnlyForTap([board], e),
      onPress: (board, e) => this._takeItems([board], e),
      onResize: (board, e) => this._resizeBoard(board, e),
      onOpen: (board) => this.onOpenBoard?.(board)
    });
    this._wiresLayer.before(layer.el);
    return layer;
  }

  _createBoardTraces() {
    return new BoardTraces({
      world: this.world,
      docks: this._boardDocks,
      getCardBox: (id) => this.getCardBox(id),
      getCardOwner: (id) => this._getCardOwner(this.world.entities.get(id)),
      isBusy: () => this._isDragging || Boolean(this._draftWire), // a card under a new wire shows all its ports for a while
      show: (id, markup) => this._boardLayer.showTraces(id, markup),
      onDue: () => this.redrawWires()
    });
  }

  _createDraftPath() {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.classList.add("wire-path", "wire-path--draft");
    path.style.display = "none";
    this._wiresLayer.appendChild(path);
    return path;
  }

  _createSnapGuide(className) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("class", className);
    this._wiresLayer.appendChild(path);
    return path;
  }

  _clearSnapHighlights() {
    this._snapCandidate = null;
    for (const guide of [this._snapGuide, this._blockedGuide]) guide.setAttribute("d", "");
    for (const el of this.cardEls.values()) {
      el.classList.remove("is-snap-ready", "is-rope-short");
    }
  }

  /** What finds a place for a dragged card: a plug clicks into a socket, a Satellite Dish onto a Transferer, a Starfall screen onto its chip. */
  _getDocks(entity) {
    return isLinkable(entity) ? this._linkDocks : this._plugDocks;
  }

  /** Is the rope of a plug long enough for this socket? */
  _canReach(plug, socket) {
    const rope = this.world.cables.get(plug.id);
    if (!rope || this._isPullingCable) return true;
    const place = this._plugDocks.getPlace(socket, plug);
    const { width, connectorY } = this.getCardBox(plug.id);
    const isRopeAtRight = this.world.nodes.get(socket.id).connectorSide === "right";
    const other = this._getCableEnd(this.world.cables.getPartner(plug.id).id);
    const [dx, dy] = [place.x + (isRopeAtRight ? width : 0) - other.x, place.y + connectorY - other.y];
    return Math.hypot(dx, dy) <= getRopeReach(rope);
  }

  /** Can a plug go into this socket with the board that it brings along? It cannot turn there. */
  _canBring(plug, socket, layout) {
    const [side, socketSide] = [plug, socket].map(({ id }) => this.world.nodes.get(id).connectorSide);
    return !layout.getUnit(plug, socket) || side === getOppositeSide(socketSide);
  }

  /**
   * What would click together if this card was dropped here: a plug into a socket, a dish onto a Transferer, or as in the
   * game a socket takes a plug that is near. The plug of a cord goes along with its socket, so it is the one that counts.
   * @param {import("./boards/board_docks.js").BoardLayout} layout
   * @param {boolean} [isBlocked] true: what does not click together, but only because the rope of the plug is too short
   * @returns {{ docked: object, host: object }|null}
   */
  _findSnap(entity, layout, isBlocked = false) {
    const own = this.world.cables.getCordPlug(entity.id) ?? entity;
    const canMeet = (plug, socket) => (
      this._canReach(plug, socket) !== isBlocked && (plug === entity || this._canBring(plug, socket, layout))
    );
    if (isSocket(own)) {
      const plug = this._plugDocks.findPlug(own, canMeet);
      return plug && { docked: plug, host: own };
    }
    if (isBlocked && isLinkable(own)) return null;
    const host = this._getDocks(own).findHost(own, this.world.nodes.get(own.id).position, canMeet);
    return host && { docked: own, host };
  }

  /**
   * The same for boards and groups of cards that are dragged: a plug at the edge of a board goes into a socket that is near,
   * and the sockets on the boards take plugs. Every end of a cable that is held by its rope goes into a socket of its own. Without
   * any of that sockets only take back what they have lost on this way.
   * @returns {{ docked: object, host: object }[]} the nearest ones first
   */
  _findGroupSnaps({ movedIds, entities, boards, layout, lost }, isBlocked = false) {
    const isRope = this._isOnlyRope(entities);
    if (!boards.length && !isRope && !lost.size) return [];
    if (isBlocked && !this.world.cables.getAll().length) return [];
    const moved = new Set(movedIds);
    const canMeet = (plug, socket) => (
      (boards.length > 0 || isRope || lost.get(plug) === socket) && moved.has(plug.id) !== moved.has(socket.id)
      && this._canReach(plug, socket) !== isBlocked && (isRope || this._canBring(plug, socket, layout))
    );
    const findPartner = (entity) => {
      const own = this.world.cables.getCordPlug(entity.id) ?? entity;
      if (isSocket(own)) {
        const plug = own.linkedPlugId ? null : this._plugDocks.findPlug(own, canMeet);
        return plug && { docked: plug, host: own };
      }
      if (!isPlug(own) || own.linkedSocketId) return null;
      if (own === entity && !isRope && !boards.includes(layout.getEdge(own)?.board)) return null;
      const host = this._plugDocks.findHost(own, this.world.nodes.get(own.id).position, canMeet);
      return host && { docked: own, host };
    };
    const getWay = ({ docked, host }) => this._plugDocks.getWay(host, docked);
    return entities.map(findPartner).filter(Boolean).sort((a, b) => getWay(a) - getWay(b));
  }

  /** Marks the card that a dragged one would click together with, and draws a line between their connectors. */
  _showSnap(entity, { docked, host }) {
    this.cardEls.get((docked === entity ? host : docked).id)?.classList.add("is-snap-ready");
    this._snapGuide.setAttribute("d", this._getSnapLine(docked, host));
  }

  _getSnapLine(docked, host) {
    const end = this._getConnector(host.id);
    const start = this._getConnector(docked.id, end.direction < 0 ? "right" : "left"); // where it will be then
    return `M${start.x},${start.y}L${end.x},${end.y}`;
  }

  /**
   * Marks the plugs whose ropes are too short, with lines to the sockets that they do not reach: plugs that cannot come to the
   * mouse, those that were pulled out of their sockets until these are near enough again, and those that would click together.
   * @param {{ docked: object, host: object }[]} blocked see _findSnap()
   */
  _showShortRopes({ stopped, lost }, blocked) {
    const links = new Map(blocked.map(({ docked, host }) => [docked, host]));
    for (const [plug, socket] of lost) {
      if (!plug.linkedSocketId && !this._canReach(plug, socket)) links.set(plug, socket);
    }
    const stuck = [...stopped].filter((plug) => plug !== this._snapCandidate?.docked); // or else it is where it should be
    for (const { id } of [...stuck, ...links.keys()]) this.cardEls.get(id)?.classList.add("is-rope-short");
    const lines = [...links].map(([plug, socket]) => {
      const [start, end] = [plug, socket].map(({ id }) => this._getConnector(id));
      return `M${start.x},${start.y}L${end.x},${end.y}`;
    });
    this._blockedGuide.setAttribute("d", lines.join(""));
  }

  /**
   * Links a plug, a dish or a Starfall screen and puts its card in place, with the connector to that of the host.
   * @param {import("./boards/board_docks.js").BoardLayout|null} [layout] with it a plug brings its board along
   */
  _dock(entity, host, layout = null) {
    const docks = this._getDocks(entity);
    const isLinked = docks.link(entity, host);
    if (isLinked && layout?.getUnit(entity, host)) {
      this._boardDocks.align(entity, host, layout);
      this._boardDocks.fit(entity, host, layout);
    } else if (isLinked) {
      this.world.setConnectorSide(entity.id, getOppositeSide(this.world.nodes.get(host.id).connectorSide));
      this.world.updateNode(entity.id, { position: docks.getPlace(host, entity) });
    }
    if (this.selectedId === entity.id) this.onSelect?.(entity); // it has another button now
  }

  /** Puts plugs beside the sockets that they are in. */
  placeDocked(plugs) {
    for (const plug of plugs) {
      const host = this.world.entities.get(plug.linkedSocketId);
      this.world.setConnectorSide(plug.id, getOppositeSide(this.world.nodes.get(host.id).connectorSide));
      this.world.updateNode(plug.id, { position: this._getDocks(plug).getPlace(host, plug) });
    }
    if (!plugs.length) return;
    this.fitRopes(plugs);
    this.refreshReadouts();
    this.redrawWires();
  }

  /** Boards or groups were dropped: a board that is near a socket goes into it, and one that was not pulled out goes back. */
  _dropGroup(drag) {
    const { layout, entities, boards } = drag;
    const snap = this._snapCandidate;
    this._clearSnapHighlights();
    if (this._isOnlyRope(entities)) {
      for (const { docked: end } of this._findGroupSnaps(drag)) {
        // The first one may have taken the socket of the other one or have pulled the rope away from it
        const { host } = this._findGroupSnaps(drag).find(({ docked }) => docked === end) ?? {};
        if (host) this._dock(end, host);
      }
      return;
    }
    const isInHand = (entity) => entities.includes(entity);
    const isPluggedIn = (entity) => boards.includes(layout.getUnit(entity)) && !isInHand(this._plugDocks.getHost(entity));
    const plug = snap?.docked ?? entities.find(isPluggedIn);
    if (plug) {
      const host = snap?.host ?? this._plugDocks.getHost(plug);
      if (!isInHand(plug)) this._dock(plug, host, layout);
      else if (!snap || this._plugDocks.link(plug, host)) {
        drag.shift(this._boardDocks.getWay(plug, host));
        this._boardDocks.fit(plug, host, layout);
      }
      this._boardDocks.settle(host, layout);
    }
    // Everything stands where it stays now, and other plugs can go in too, if they do not bring a board
    for (const { docked, host } of this._findGroupSnaps(drag)) {
      if (!isInHand(docked) && !layout.getUnit(docked, host)) this._dock(docked, host);
    }
  }

  /**
   * A plug or a socket in the hand that comes near an edge of its board goes there and looks outwards. A slot in the middle of a
   * board goes to where the board in it ends at that edge.
   */
  _stickToEdge(entity, drag) {
    const { layout } = drag;
    const { connectorSide } = this.world.nodes.get(entity.id);
    const group = this._getDockGroup(entity) ?? { host: entity, docked: [] };
    const canTurn = !group.docked.some((other) => layout.getUnit(other, group.host)); // a board that hangs at it does not
    const edge = this._boardDocks.findEdge(entity, canTurn ? undefined : [connectorSide]);
    if (!edge) {
      const board = group.docked.map((plug) => layout.getUnit(plug, entity)).find(Boolean);
      const place = isSocket(entity) && board && this._boardDocks.findBoardPlace(board, this._getZoom());
      if (place) drag.shift({ x: place.x - board.position.x, y: 0 });
      return;
    }
    if (edge.side !== connectorSide) this._turnDockGroup(group, edge.side);
    const { x, y } = this.world.nodes.get(entity.id).position;
    drag.shift({ x: edge.position.x - x, y: edge.position.y - y });
  }

  /**
   * A board in the hand that comes near an edge of the one below it goes there. A plug at its own edge that can go into a socket
   * comes first.
   * @returns {boolean} has it moved?
   */
  _stickBoardToEdge(board, drag) {
    const { boards, layout } = drag;
    const isHeld = (plug) => layout.getEdge(plug)?.board === board;
    if (!boards.includes(board) || (this._snapCandidate && isHeld(this._snapCandidate.docked))) return false;
    if (layout.getCards(board).some((plug) => layout.getUnit(plug))) return false; // it is still in its socket
    const place = this._boardDocks.findBoardPlace(board, this._getZoom());
    if (!place) return false;
    const way = { x: place.x - board.position.x, y: place.y - board.position.y };
    drag.shift(way);
    return Boolean(way.x || way.y);
  }

  /**
   * A socket, a Transferer or a Starfall chip with all that stands at it, for any of these cards. Null: nothing does.
   * @returns {{ docks: PlugDocks|LinkDocks, host: object, docked: object[] }|null}
   */
  _getDockGroup(entity) {
    for (const docks of [this._plugDocks, this._linkDocks]) {
      const host = docks.getHost(entity) ?? entity;
      const docked = docks.getDocked(host);
      if (docked.length) return { docks, host, docked };
    }
    return null;
  }

  /** Turns the cards of _getDockGroup(). What stands at the host stands on its other side then. */
  _turnDockGroup({ docks, host, docked }, hostSide) {
    this.world.setConnectorSide(host.id, hostSide);
    for (const { id } of docked) this.world.setConnectorSide(id, getOppositeSide(hostSide));
    for (const other of docked) {
      const { y } = this.world.nodes.get(other.id).position;
      this.world.updateNode(other.id, { position: { x: docks.getColumn(host, other), y } });
    }
  }

  /**
   * Puts the connector of a card on the other edge. What stands at it turns too and stands on the other side then. A card at the
   * edge of a board goes to the other edge of it.
   */
  turnConnector(entity, side) {
    const layout = this._boardDocks.remember();
    const group = this._getDockGroup(entity) ?? { host: entity, docked: [] };
    const { host, docked } = group;
    const hostSide = host === entity ? side : getOppositeSide(side);
    if (this.world.nodes.get(host.id).connectorSide === hostSide) return;
    const units = docked.filter((other) => layout.getUnit(other, host));
    const atEdge = [host, ...units].filter((other) => layout.getEdge(other));
    if (layout.getEdge(host)) this._boardDocks.turnTo(host, hostSide, layout);
    for (const plug of units) this._boardDocks.turnTo(plug, getOppositeSide(hostSide), layout);
    this.refreshReadouts();
    this._turnDockGroup({ ...group, docked: docked.filter((other) => !units.includes(other)) }, hostSide);
    for (const plug of units) this._boardDocks.align(plug, host, layout);
    for (const other of atEdge) this._boardDocks.settle(other, layout);
    this.redrawWires();
  }

  /** Puts the laser or the dish of a card at its left or its right corner, and the entity with it. @param {"left"|"right"} side */
  setBeamSide(entity, side) {
    this.world.updateNode(entity.id, { beamSide: side });
    this.refreshReadouts();
    const group = this._getDockGroup(entity); // the card can have another width now
    if (group) this._turnDockGroup(group, this.world.nodes.get(group.host.id).connectorSide);
    this.redrawWires();
  }

  /** Gives a plug or a socket another type of connector, see connector_types.js, and also what is connected to it. */
  changeConnector(entity, type) {
    const layout = this._boardDocks.remember();
    const docked = getConnectedEnds(entity, this.world).filter((end) => end.linkedSocketId && this._plugDocks.getHost(end));
    entity.updateConfig({ connector: type }, this.world);
    this.refreshReadouts();
    this._holdEdges(layout);
    // The cards have another width now
    for (const plug of docked) this._boardDocks.align(plug, this.world.entities.get(plug.linkedSocketId), layout);
    this._boardDocks.keep(layout);
    this.redrawWires();
  }

  /** Cards at the edges of boards may have another size now, but they stay there. */
  _holdEdges(layout) {
    if (this._boardDocks.holdEdges(layout)) this.refreshReadouts(); // see .is-at-edge in nodes.css
  }

  /** Changes the properties of a board. What stands at its right edge goes along when it gets another size. */
  changeBoard(board, props) {
    if ("width" in props || "height" in props) {
      this._boardDocks.resize(board, props, this._boardDocks.remember());
      this._boardDocks.remember();
    } else {
      this.world.boards.change(board.id, props);
    }
  }

  /**
   * Adds a board under these cards and boards: they belong to it then. Others that are there stay on their boards.
   * @param {object} props see BOARD_PROPS in boards.js
   */
  addBoardUnder(items, props) {
    this._boardDocks.remember();
    const board = this.world.boards.add(props);
    this._boardDocks.lift(items);
    this._boardDocks.remember();
    return board;
  }

  /** Takes boards away and leaves what stands on them. */
  removeBoards(boards) {
    this._boardDocks.remove(boards);
  }

  /**
   * Makes a cable of a plug: ties it with a rope to another one, or to a new one like it. A socket gets a cord with a new plug.
   * @param {object|null} [partner] the other plug, null: a new one
   */
  async addRope(entity, partner = null) {
    const { cables } = this.world;
    if (!(partner ? cables.canConnect(entity, partner) : cables.canHaveRope(entity))) return;
    const endStep = this.history?.begin([entity, partner].filter(Boolean).map(({ id }) => id));
    const other = partner ?? await this._spawnRopeEnd(entity);
    if (!this._keepCableEnds(() => cables.connect(entity.id, other.id))) {
      if (!partner) this.world.removeEntity(other.id); // a second click was faster than the new plug
      return;
    }
    if (!partner) this._placeRopeEnd(other, entity);
    cables.setLook(entity.id, { length: this._getNewLength([entity, other]) });
    this.redrawWires();
    endStep?.(partner ? [] : [other]);
    this.select(isPlug(entity) ? [entity, other] : [entity]);
  }

  /** A new plug with the same settings as this plug or socket. That of a cable also has the same view. */
  async _spawnRopeEnd(entity) {
    const { position, cardView } = this.world.nodes.get(entity.id);
    const side = this._getCableEnd(entity.id).direction > 0 ? "right" : "left";
    const plug = await this.world.cables.spawnPlug(entity.config, { position, side, ...(isPlug(entity) ? { cardView } : {}) });
    await this.addEntityNode(plug);
    return plug;
  }

  /** Puts the new end of a rope where it comes out of the other card. */
  _placeRopeEnd(plug, other) {
    const { x, y, direction } = this._getCableEnd(other.id);
    const { width, connectorY } = this.getCardBox(plug.id);
    const position = { x: Math.round(direction > 0 ? x + ROPE_WAY : x - ROPE_WAY - width), y: Math.round(y - connectorY) };
    this.world.updateNode(plug.id, { position });
  }

  /** Changes the rope of a plug or a socket. It has to be long enough for the way between its ends. */
  setRopeLook(entity, look) {
    const { cables } = this.world;
    const rope = cables.get(entity.id);
    if (!rope) return;
    const [start, end] = rope.ents.map(({ id }) => this._getCableEnd(id));
    const shortest = Math.ceil(Math.hypot(end.x - start.x, end.y - start.y) / getRopeReach({ length: 1 }));
    cables.setLook(entity.id, "length" in look ? { ...look, length: Math.max(shortest, look.length) } : look);
  }

  /** Takes the rope of a plug away, and both plugs stay. */
  removeRope(plug) {
    this._change(() => this.world.cables.disconnect(plug.id));
  }

  /** Takes a cable or a cord away. Plugs that are only the ends of the rope go with it, what has a card of its own stays. */
  removeCable({ ents }) {
    const ends = ents.filter(({ id }) => this.getCardBox(id).isCableEnd);
    const remove = () => {
      this.world.cables.disconnect(ents[0].id);
      for (const { id } of ends) this.world.removeEntity(id);
    };
    this._change(remove, ends);
    this.onSelect?.(this.world.entities.get(this.selectedId) ?? null);
  }

  /** Is nothing selected but the two ends of a cable? */
  _isOnlyCable() {
    const plugs = this.world.cables.get([...this.selectedIds][0])?.ents ?? [];
    return this.selectedIds.size === plugs.length && plugs.every(({ id }) => this.selectedIds.has(id));
  }

  /** Are these only ends of one rope? Then it is the rope that is dragged. */
  _isOnlyRope(entities) {
    const { ents } = this.world.cables.get(entities[0]?.id) ?? {};
    return Boolean(ents) && entities.every((entity) => isPlug(entity) && ents.includes(entity));
  }

  /** These entities and the other ends of their cables, which are nothing without them. A socket and its cord are one thing. */
  withCableEnds(entities) {
    const { cables } = this.world;
    const others = entities.map(({ id }) => cables.getPartner(id))
      .filter((other) => other && (isCord(cables.get(other.id)) || this.getCardBox(other.id).isCableEnd));
    return [...new Set([...entities, ...others])];
  }

  /** Where the rope of a plug begins: at the edge of the card without the connector. A socket has its cord instead of it. */
  _getCableEnd(id) {
    const { entity, connectorSide } = this.world.nodes.get(id);
    return this._getConnector(id, isPlug(entity) ? getOppositeSide(connectorSide) : connectorSide);
  }

  /** How long a rope between two plugs has to be, in units of the world. */
  _getRopeWay(plugs) {
    return getCurve(...plugs.map(({ id }) => this._getCableEnd(id))).length * UNITS_PER_PIXEL;
  }

  /** The length of a new rope between two plugs. */
  _getNewLength(plugs) {
    return Math.max(ROPE_LENGTH.usual, this._getRopeWay(plugs) * ROPE_SLACK);
  }

  /** Makes the ropes of these plugs longer if they do not reach: nobody has pulled their ends to where they are now. */
  fitRopes(entities) {
    const { cables } = this.world;
    for (const rope of new Set(entities.map(({ id }) => cables.get(id)).filter(Boolean))) {
      const [start, end] = rope.ents.map(({ id }) => this._getCableEnd(id));
      if (Math.hypot(end.x - start.x, end.y - start.y) > getRopeReach(rope)) cables.setLook(rope.ents[0].id, { length: this._getNewLength(rope.ents) });
    }
  }

  /** A new cable comes out of a socket: one of its plugs stays there, the mouse has the other one. */
  async _pullCable(socket, event) {
    if (this._isPullingCable) return;
    this._isPullingCable = true;
    let plugs = null; // null: they are not there yet
    const setLength = (length) => this.world.cables.setLook(plugs[0].id, { length });
    const followWay = () => setLength(this._getRopeWay(plugs) * PULL_SLACK);
    const finish = () => {
      this._isPullingCable = false;
      const [start, end] = plugs.map(({ id }) => this._getCableEnd(id));
      if (Math.hypot(end.x - start.x, end.y - start.y) < MIN_PULL) {
        for (const { id } of plugs) this.world.removeEntity(id);
        this.select([socket]);
        return;
      }
      setLength(this._getNewLength(plugs));
      this.history?.addCreated(plugs);
      this.select(plugs);
    };
    const mouse = followMouse(event, {
      onMove: () => plugs && followWay(),
      onEnd: () => plugs && finish()
    });

    const { connector, socketKey, arrayInput } = socket.config;
    const created = await this.world.cables.create(this._clientToArea(event.clientX, event.clientY), { connector, socketKey, arrayInput });
    await Promise.all(created.map((plug) => this.addEntityNode(plug)));
    const [first, last] = created;
    socket.cooldownUntil = 0; // somebody may just have pulled another plug out
    this._dock(first, socket);
    const { x, y } = this._clientToArea(mouse.clientX, mouse.clientY);
    const { width, height } = this.getCardBox(last.id);
    this.world.updateNode(last.id, { position: { x: Math.round(x - width / 2), y: Math.round(y - height / 2) } });
    this._turnCableEnd(last);
    plugs = created;
    followWay();
    if (!mouse.isDown) {
      finish();
      return;
    }
    // The card goes on with the mouse, as if it was pressed there
    const { pointerId, clientX, clientY } = mouse;
    const press = new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId, clientX, clientY });
    this.cardEls.get(last.id).querySelector(".entity-card-header").dispatchEvent(press);
  }

  /** The dragged end of a rope looks away from the other one, or to the socket that it would click into. */
  _turnCableEnd(plug, socket = null) {
    const [own, other] = [plug, this.world.cables.getPartner(plug.id)].map(({ id }) => this.getCardBox(id));
    const isAtRight = own.x + own.width / 2 > other.x + other.width / 2;
    const side = socket ? getOppositeSide(this.world.nodes.get(socket.id).connectorSide) : isAtRight ? "right" : "left";
    if (this.world.nodes.get(plug.id).connectorSide !== side) this.world.setConnectorSide(plug.id, side);
  }

  /** The middle of a connector on this edge of a card, and where lines leave it: 1 to the right, -1 to the left. */
  _getConnector(id, side = this.world.nodes.get(id).connectorSide) {
    const { x, y, width, connectorY } = this.getCardBox(id);
    const isLeft = side === "left";
    return { x: isLeft ? x : x + width, y: y + connectorY, direction: isLeft ? -1 : 1 };
  }

  /**
   * Where wires leave the ports of a card: 1 to the right, -1 to the left. With a type of connector all ports are at the
   * other edge, or the wires would cover it.
   */
  _getPortDirection(id, isOutput) {
    const { connectorSide, entity } = this.world.nodes.get(id);
    if (entity.config.connector) return connectorSide === "left" ? 1 : -1;
    return isOutput ? 1 : -1;
  }

  /** The entity whose card holds this one: its contraption or the entity itself. */
  _getCardOwner(entity) {
    return this.world.entities.get(entity?.hostNodeId) ?? entity;
  }

  /** Parts look like the card of their contraption. */
  _getShownView(entity) {
    const owner = this._getCardOwner(entity);
    return owner.id === this._revealedId ? "full" : this.world.nodes.get(owner.id).cardView;
  }

  /** Shows a node with another name or view, see world.updateNode(). */
  _updateNodeCard({ entity }) {
    const layout = this._boardDocks.look();
    const { docks, host, docked: all } = (entity && this._getDockGroup(entity)) ?? { docked: [] };
    const docked = all.filter((other) => !layout.getUnit(other, host)); // boards have their own places
    const getPlaces = () => docked.map((other) => ({ x: docks.getColumn(host, other), y: docks.getRow(host, other) }));
    const before = getPlaces();
    this.refreshReadouts();
    this._holdEdges(layout);

    // The card may have another size now, and what is docked keeps its distance
    getPlaces().forEach((place, i) => {
      const [dx, dy] = [place.x - before[i].x, place.y - before[i].y];
      if (!dx && !dy) return;
      const { id, position: { x, y } } = this.world.nodes.get(docked[i].id);
      this.world.updateNode(id, { position: { x: dx ? Math.round(x + dx) : x, y: dy ? Math.round(y + dy) : y } });
    });
    this._boardDocks.keep(layout);
    if (docked.length || layout.getAllCards().length) this.redrawWires();
  }

  /** Shows all ports of the card under a dragged wire, or of none (null). */
  _revealCard(entityId) {
    if (this._revealedId === entityId) return;
    this.cardEls.get(this._revealedId)?.classList.remove("is-revealed");
    this._revealedId = entityId;
    this.cardEls.get(entityId)?.classList.add("is-revealed");
    this.refreshReadouts();
  }

  _findCardOwnerAt(clientX, clientY) {
    for (const node of document.elementsFromPoint?.(clientX, clientY) || []) {
      const card = node?.closest?.(".entity-card");
      if (card) return this._getCardOwner(this.world.entities.get(card.dataset.entityId)) ?? null;
    }
    return null;
  }

  _syncEntityCardPosition(entityId) {
    const entity = this.world.entities.get(entityId);
    const el = this.cardEls.get(entityId);
    if (!entity || !el) return;

    this._placeCard(entity, el);
    const reteId = this.entityToReteId.get(entityId);
    if (reteId) this.area.translate(reteId, this.world.nodes.get(entityId).position);
  }

  /** Puts a card on the canvas or, for a part, into the card of its contraption. */
  _placeCard(entity, el) {
    const { hostNodeId } = entity;
    el.classList.toggle("entity-card--part", Boolean(hostNodeId));
    if (hostNodeId) {
      el.style.transform = "";
      const host = this.world.entities.get(hostNodeId);
      if (!this._arrangeParts(host)) el.remove(); // the card of the host will take it
      return;
    }
    const { x, y } = this.world.nodes.get(entity.id).position;
    el.style.transform = `translate(${x}px, ${y}px)`;
    if (el.parentElement !== this._overlayHost) this._overlayHost.appendChild(el);
  }

  /** The parts of a contraption and its disc, in its own order. */
  _getHostedEntities(host) {
    return (host.getHostedEntities?.() ?? []).filter((part) => part.hostNodeId === host.id);
  }

  /** Puts the cards of the parts into that of the contraption. */
  _arrangeParts(host) {
    const slot = this.cardEls.get(host?.id)?.querySelector(".card-parts-slot");
    if (!slot) return false;
    const cards = this._getHostedEntities(host)
      .map((part) => this.cardEls.get(part.id))
      .filter(Boolean);
    const same = cards.length === slot.children.length && cards.every((el, i) => slot.children[i] === el);
    if (!same) slot.replaceChildren(...cards);
    return true;
  }

  /** The contraption under the cursor that takes this entity (a disc for a CD drive). */
  _findDropHost(entity, clientX, clientY) {
    for (const node of document.elementsFromPoint?.(clientX, clientY) || []) {
      const card = node?.closest?.(".entity-card");
      const target = this.world.entities.get(card?.dataset.entityId);
      const host = this.world.entities.get(target?.hostNodeId) ?? target;
      if (host !== entity && host?.canTake?.(entity)) return host;
    }
    return null;
  }

  _markDropHost(host, entity) {
    for (const el of this._overlayHost.querySelectorAll(".is-drop-ready, .is-drop-refused")) {
      el.classList.remove("is-drop-ready", "is-drop-refused");
    }
    const el = this.cardEls.get(host?.id);
    el?.classList.add(host.findProblem(entity) ? "is-drop-refused" : "is-drop-ready");
  }

  _limitZoom() {
    this.area.addPipe((ctx) => {
      if (ctx?.type !== "zoom") return ctx;
      if (ctx.data.source === "dblclick") return undefined; // that opens the palette of the page
      return { ...ctx, data: { ...ctx.data, zoom: clampZoom(ctx.data.zoom) } };
    });
  }

  /** The wires are a part of the canvas and move with it, only the hint and the open values of ports are not. */
  _bindAreaTransformSync() {
    new ResizeObserver(() => this._updateOffScreenCards()).observe(this.container);
    this.area.addPipe((ctx) => {
      if (ctx?.type === "zoomed") this._boardLayer?.setZoom(this._getZoom());
      if (ctx?.type === "zoomed" || ctx?.type === "translated") {
        this._updateOffScreenCards();
        if (this._hintRow || this._portPopups.size) {
          this._hintRafId ||= requestAnimationFrame(() => {
            this._hintRafId = 0;
            this._updatePortHint();
          });
        }
      } else if (ctx?.type === "resized" || ctx?.type === "nodetranslated") {
        this._scheduleRedrawWires();
      }
      return ctx;
    });
  }

  _bindReteEvents() {
    this.editor.addPipe((context) => {
      if (this._wireEventsSuppressed > 0) return context;

      if (context.type === "connectioncreated") {
        const c = context.data;
        const fromId = this.reteToEntityId.get(c.source);
        const toId = this.reteToEntityId.get(c.target);
        if (fromId && toId) {
          this.world.connect(fromId, c.sourceOutput, toId, c.targetInput);
        }
      } else if (context.type === "connectionremoved") {
        const c = context.data;
        const fromId = this.reteToEntityId.get(c.source);
        const toId = this.reteToEntityId.get(c.target);
        if (fromId && toId) {
          this.world.disconnect(`${fromId}.${c.sourceOutput}->${toId}.${c.targetInput}`);
        }
      }
      return context;
    });
  }

  _bindWorldEvents() {
    this.world.subscribe((ev) => {
      if (ev.type === "entity:added") {
        this._enqueueNodeOp(ev.entity.id, () => this._addEntityNodeNow(ev.entity)).catch((err) => {
          console.error("[rete] addEntityNode failed:", err);
        });
      } else if (ev.type === "entity:removed") {
        this.selectedIds.delete(ev.entityId);
        this._enqueueNodeOp(ev.entityId, () => this._removeEntityNodeNow(ev.entityId)).catch((err) => {
          console.error("[rete] removeEntityNode failed:", err);
        });
      } else if (ev.type === "wire:added" || ev.type === "wire:removed") {
        Promise.resolve(this.syncConnectionsFromWorld()).catch((err) => {
          console.error("[rete] syncConnectionsFromWorld failed:", err);
        });
        this._scheduleReadouts();
      } else if (["plug:linked", "plug:unlinked", "cable:added", "cable:removed", "entity:error", "entity:linked"].includes(ev.type)) {
        this.refreshReadouts();
      } else if (ev.type === "cable:changed") {
        this._cableLayer.update();
      } else if (["board:added", "board:changed", "board:removed"].includes(ev.type)) {
        if (ev.type === "board:removed") {
          this.selectedIds.delete(ev.board.id);
          this._boardTraces.forget(ev.board.id);
        }
        this._boardLayer.update();
        if (ev.type !== "board:changed") this._scheduleReadouts(); // see .is-at-edge in nodes.css
        else this._scheduleRedrawWires(); // the board may have traces now, or other ones
      } else if (ev.type === "world:tick") {
        if (performance.now() - this._readoutsShownAt >= READOUT_INTERVAL_MS) this._refreshValues();
      } else if (ev.type === "entity:ports-changed") {
        const entity = this.world.entities.get(ev.entityId) || ev.entity;
        if (entity) {
          Promise.resolve(this.rebuildEntityNode(entity))
            .then(() => this.syncConnectionsFromWorld())
            .then(() => this.refreshReadouts())
            .catch((err) => {
              console.error("[rete] rebuildEntityNode on ports-changed failed:", err);
            });
        }
      } else if (ev.type === "entity:host-changed") {
        const el = this.cardEls.get(ev.entity.id);
        if (!el) return;
        this._placeCard(ev.entity, el);
        const headerRight = el.querySelector(".entity-header-right");
        if (headerRight) this._renderHeaderActions(headerRight, ev.entity);
        this._renderWindowButton(el.querySelector(".entity-what"), ev.entity);
        this.refreshReadouts();
      } else if (ev.type === "node:changed") {
        const { position, side, board, scene, color, ...rest } = ev.props;
        if (position) this._syncEntityCardPosition(ev.node.id);
        if (side !== undefined) this.refreshReadouts();
        else if (color !== undefined) this._scheduleReadouts(); // of many nodes at once
        if (Object.keys(rest).length) this._updateNodeCard(ev.node);
      } else if (ev.type === "entity:renamed") {
        this._updateNodeCard(ev.node);
      } else if (ev.type === "contraption:changed") {
        this._arrangeParts(ev.entity);
        this.refreshReadouts();
      }
    });
  }

  _clientToArea(clientX, clientY) {
    return this._createAreaMapper()(clientX, clientY);
  }

  /** Makes places on the canvas of those on the screen, until the canvas moves: for many at once. */
  _createAreaMapper() {
    let matrix = null;
    try {
      if (this._wiresLayer?.getScreenCTM) matrix = getScreenMatrix(this._wiresLayer);
    } catch {} // the canvas is not on the screen
    if (matrix) {
      const { a, b, c, d, e, f } = matrix;
      if ([a, b, c, d, e, f].every(Number.isFinite)) {
        return (x, y) => ({ x: a * x + c * y + e, y: b * x + d * y + f });
      }
    }

    const hostRect = this._overlayHost.getBoundingClientRect();
    const zoom = this._getZoom();
    return (x, y) => ({ x: (x - hostRect.left) / zoom, y: (y - hostRect.top) / zoom });
  }

  _getPortCenter(entityId, side, portName, toArea = this._createAreaMapper()) {
    const dot = this._readouts.get(entityId)?.getDot(side, portName);
    if (!dot) return null;

    const r = dot.getBoundingClientRect();
    const place = toArea(r.left + r.width / 2, r.top + r.height / 2);
    const last = this._portPlaces.get(dot);
    // Or else all wires would be made again and again while the canvas moves
    if (last && Math.hypot(place.x - last.x, place.y - last.y) * this._getZoom() < SAME_PLACE) return { ...last };
    this._portPlaces.set(dot, place);
    return { ...place };
  }

  /** @param {number} [startDirection] where the line leaves its ends: 1 to the right, -1 to the left */
  _bezier(x1, y1, x2, y2, startDirection = 1, endDirection = -1) {
    const dx = Math.max(48, Math.abs(x2 - x1) * 0.45);
    return `M ${x1} ${y1} C ${x1 + dx * startDirection} ${y1}, ${x2 + dx * endDirection} ${y2}, ${x2} ${y2}`;
  }

  _clearPortHighlights() {
    for (const el of this.cardEls.values()) {
      el.querySelectorAll(".port-row.is-drop-target, .port-row.is-drop-invalid").forEach((n) => {
        n.classList.remove("is-drop-target", "is-drop-invalid");
      });
    }
  }

  _findInputPortAt(clientX, clientY) {
    const stack = document.elementsFromPoint?.(clientX, clientY) || [];
    for (const node of stack) {
      const inRow = node?.closest?.(".port-row--in[data-port-in]");
      if (!inRow) continue;
      const inCard = inRow.closest(".entity-card");
      const toId = inCard?.dataset.entityId;
      const toPort = inRow.getAttribute("data-port-in");
      if (toId && toPort) return { inRow, toId, toPort };
    }
    return null;
  }

  _bindPortWiring() {
    const areaEl = this.area.container;

    const onPointerDownCapture = (e) => {
      if (e.button !== 0) return;
      const path = e.composedPath?.() || [];
      const outDot =
        e.target?.closest?.(".port-row--out .port-dot") ||
        path.find((n) => n?.classList?.contains?.("port-dot") && n?.closest?.(".port-row--out"));
      if (!outDot) return;

      const row = outDot.closest("[data-port-out]");
      const card = outDot.closest(".entity-card");
      const fromId = card?.dataset.entityId;
      const fromPort = row?.getAttribute("data-port-out");
      const entity = fromId ? this.world.entities.get(fromId) : null;
      const port = entity?.outputs.get(fromPort);
      if (!fromId || !fromPort || !port) return;

      e.stopPropagation();
      e.preventDefault();

      const { x, y } = this.world.nodes.get(fromId).position;
      const start = this._getPortCenter(fromId, "out", fromPort) || { x: x + card.offsetWidth, y: y + 44 };
      const cur = this._clientToArea(e.clientX, e.clientY);
      const portType = toPortTypeId(port.type, "n");

      const direction = this._getPortDirection(fromId, true);
      this._draftWire = {
        fromId,
        direction,
        fromPort,
        portType,
        x1: start.x,
        y1: start.y,
        x2: cur.x,
        y2: cur.y
      };

      this._draftPath.setAttribute(
        "class",
        `wire-path wire-path--draft wire-type--${this._esc(portType)}`
      );
      this._draftPath.setAttribute("d", this._bezier(start.x, start.y, cur.x, cur.y, direction));
      this._draftPath.style.display = "";
    };

    const onWindowPointerMove = (e) => {
      if (!this._draftWire) return;
      const cur = this._clientToArea(e.clientX, e.clientY);
      this._draftWire.x2 = cur.x;
      this._draftWire.y2 = cur.y;
      this._draftPath.setAttribute(
        "d",
        this._bezier(this._draftWire.x1, this._draftWire.y1, cur.x, cur.y, this._draftWire.direction)
      );

      this._clearPortHighlights();
      const owner = this._findCardOwnerAt(e.clientX, e.clientY);
      const source = this._getCardOwner(this.world.entities.get(this._draftWire.fromId));
      this._revealCard(owner && owner !== source ? owner.id : null);
      const hit = this._findInputPortAt(e.clientX, e.clientY);
      if (!hit || hit.toId === this._draftWire.fromId) return;

      const dst = this.world.entities.get(hit.toId);
      const inPort = dst?.inputs.get(hit.toPort);
      if (!inPort) return;

      hit.inRow.classList.add(
        canWireTypes(this._draftWire.portType, inPort.type)
          ? "is-drop-target"
          : "is-drop-invalid"
      );
    };

    const finishWire = (e) => {
      if (!this._draftWire) return;
      const draft = this._draftWire;
      this._draftWire = null;
      this._draftPath.style.display = "none";
      this._clearPortHighlights();

      const hit = e.type === "pointerup" ? this._findInputPortAt(e.clientX, e.clientY) : null;
      this._revealCard(null);
      if (!hit || hit.toId === draft.fromId) return;

      const dst = this.world.entities.get(hit.toId);
      const inPort = dst?.inputs.get(hit.toPort);
      if (!inPort || !canWireTypes(draft.portType, inPort.type)) return;

      this._change(() => this.world.connect(draft.fromId, draft.fromPort, hit.toId, hit.toPort));
      this.refreshReadouts();
    };

    areaEl.addEventListener("pointerdown", onPointerDownCapture, true);
    window.addEventListener("pointermove", onWindowPointerMove);
    window.addEventListener("pointerup", finishWire);
    window.addEventListener("pointercancel", finishWire);
  }

  _bindSelection() {
    attachSelectionFrame({
      container: this.area.container,
      layer: this._overlayHost,
      toCanvas: (clientX, clientY) => this._clientToArea(clientX, clientY),
      getZoom: () => this._getZoom(),
      getBoxes: () => this.getBoxes(),
      getSelected: () => [...this.selectedIds],
      onSelect: (ids) => this.select(ids.map((id) => this.world.entities.get(id) ?? this.world.boards.get(id)).filter(Boolean)),
      isSelecting: () => this.isSelecting,
      isHandle: (el) => this._isHandle(el),
      onPick: (el) => this._pick(this.findAt(el)?.items ?? [])
    });
  }

  /** Taps and frames add to the selection, as a click with Ctrl. For fingers, which have no keys. */
  get isSelecting() {
    return this._isSelecting;
  }

  set isSelecting(isSelecting) {
    this._isSelecting = isSelecting;
    this.container.classList.toggle("is-selecting", isSelecting);
  }

  /** Is this where something that is selected can be dragged? */
  _isHandle(el) {
    if (el.closest("button")) return false;
    const card = el.closest(".entity-card-header")?.closest(".entity-card") ?? el.closest(".entity-card--cable");
    if (card) return this.selectedIds.has(card.dataset.entityId) && this.getCardAt(card).id === card.dataset.entityId; // not a part
    return this.selectedIds.has(el.closest(".board-header, .board-grip")?.closest("[data-board-id]")?.dataset.boardId);
  }

  /** These entities or boards were clicked: they are selected and nothing else, or in the mode added or taken out. */
  _pick(items) {
    if (!this.isSelecting) {
      this.select(items);
      return;
    }
    if (!items.length) return;
    const picked = items.map((item) => this._getCardOwner(item));
    const selected = this.getSelected().map((item) => this._getCardOwner(item));
    const isIn = picked.every((item) => selected.includes(item));
    this.select([...new Set(isIn ? selected.filter((item) => !picked.includes(item)) : [...selected, ...picked])]);
  }

  /**
   * What an element of the canvas stands for, null: the empty canvas.
   * @returns {{ items?: object[], rope?: object|null, wire?: DOMStringMap }|null} items: entities and boards that can be selected, rope: a
   *   cable with its plugs as items, null: a cord, which cannot be taken off, wire: see removeWire()
   */
  findAt(el) {
    const wire = el.closest(WIRES);
    if (wire) return { wire: wire.dataset };
    const entity = this.getCardAt(el);
    if (entity) return { items: [entity] };
    const ropeId = Number(el.closest("[data-rope-id]")?.dataset.ropeId);
    const rope = this.world.cables.getAll().find(({ id }) => id === ropeId);
    if (rope) return { rope: isCord(rope) ? null : rope, items: rope.ents.filter(isPlug) };
    const board = this.world.boards.get(el.closest("[data-board-id]")?.dataset.boardId);
    return board ? { items: [board] } : null;
  }

  /** The same for a finger, which cannot hit a wire exactly. */
  findNear(el, { x, y }) {
    const found = this.findAt(el);
    if (found?.wire || found?.items?.some(({ id }) => this.world.entities.has(id))) return found;
    for (const distance of FINGER_RINGS) {
      for (let angle = 0; angle < 360; angle += 45) {
        const [dx, dy] = [Math.cos, Math.sin].map((get) => distance * get((angle * Math.PI) / 180));
        const near = document.elementFromPoint(x + dx, y + dy);
        const other = near && this.container.contains(near) ? this.findAt(near) : null;
        if (other && (other.wire || "rope" in other)) return other;
      }
    }
    return found;
  }

  /** Places and sizes of all cards on the canvas and of all boards, which are the big ones for the frame. */
  getBoxes() {
    return [
      ...this.getCanvasEntities().map(({ id }) => ({ id, ...this.getCardBox(id) })),
      ...this.world.boards.getAll().map(({ id, box }) => ({ id, ...box, isBig: true }))
    ];
  }

  /** The id of what is selected, null: nothing or more than one. */
  get selectedId() {
    return this.selectedIds.size === 1 ? [...this.selectedIds][0] : null;
  }

  getSelectedEntities() {
    return [...this.selectedIds].map((id) => this.world.entities.get(id)).filter(Boolean);
  }

  getSelectedBoards() {
    return this.world.boards.getAll().filter(({ id }) => this.selectedIds.has(id));
  }

  /** Entities and boards */
  getSelected() {
    return [...this.getSelectedEntities(), ...this.getSelectedBoards()];
  }

  /** Entities with a card of their own on the canvas, not inside of another one. */
  getCanvasEntities() {
    return [...this.world.entities.values()].filter((entity) => this._getCardOwner(entity) === entity);
  }

  /** The entity whose card on the canvas has this element, null: there is none. */
  getCardAt(el) {
    const id = el.closest(".entity-card")?.dataset.entityId;
    return id ? this._getCardOwner(this.world.entities.get(id)) ?? null : null;
  }

  /** The board that an entity stands on, null: there is none. */
  getBoardOf(entity) {
    return this._boardDocks.findBoard(entity);
  }

  /**
   * Place and size of a card on the canvas.
   * @returns {{ x: number, y: number, width: number, height: number, isMinimal: boolean, isCableEnd: boolean,
   *   connectorY: number }} isCableEnd: the card is only the connector of a cable, connectorY: height of the middle of
   *   its connector
   */
  getCardBox(entityId) {
    const { position } = this.world.nodes.get(entityId);
    const el = this.cardEls.get(entityId);
    const height = el?.offsetHeight ?? 0;
    const isMinimal = el?.classList.contains("entity-card--minimal") ?? false;
    const isCableEnd = el?.classList.contains("entity-card--cable") ?? false;
    return {
      ...position, width: el?.offsetWidth ?? 0, height, isMinimal, isCableEnd, connectorY: isCableEnd ? height / 2 : CONNECTOR_Y
    };
  }

  /** Selects these entities and boards and nothing else. Of several entities inside of a card the card is selected. */
  select(items) {
    const selected = items.length > 1 ? items.map((item) => this._getCardOwner(item)) : items;
    this.selectedIds = new Set(selected.map(({ id }) => id));
    for (const [id, el] of this.cardEls.entries()) {
      el.classList.toggle("is-selected", this.selectedIds.has(id));
    }
    this._cableLayer?.update();
    this._boardLayer?.update();
    this.onSelect?.(this.world.entities.get(this.selectedId) ?? null);
  }

  /** Adds the card of an entity to the selection or takes it out. */
  _toggleSelected(entity) {
    const owners = new Set(this.getSelectedEntities().map((item) => this._getCardOwner(item)));
    const owner = this._getCardOwner(entity);
    if (!owners.delete(owner)) owners.add(owner);
    this.select([...owners, ...this.getSelectedBoards()]);
  }

  /** These entities and boards without those that move with one of the boards: they belong to it anyway. */
  withoutBoardContent(items) {
    const layout = this._boardDocks.look();
    const content = items.filter(({ id }) => this.world.boards.get(id)).flatMap((board) => {
      const { entities, boards } = layout.getGroup([], [board]);
      return [...entities, ...boards.filter((other) => other !== board)];
    });
    return items.filter((item) => !content.includes(item));
  }

  /**
   * What stands on these boards, for a copy or to remove it: without boards in their sockets and cables that lead somewhere else,
   * but with the plugs of their own cords.
   * @returns {{ entities: object[], boards: object[] }} with the given boards
   */
  getWholeBoardContent(boards) {
    const { cables } = this.world;
    const content = this._boardDocks.look().getContent(boards);
    const inside = new Set(content.entities);
    const isWhole = (entity) => {
      const rope = isPlug(entity) && cables.get(entity.id);
      return !rope || inside.has(cables.getPartner(entity.id)) || !(isCord(rope) || this.getCardBox(entity.id).isCableEnd);
    };
    return { ...content, entities: this.withCableEnds(content.entities.filter(isWhole)) };
  }

  /** Marks the board that a dragged card would stand on, if it is another one than before. */
  _markBoard(entity, startBoard) {
    const board = this._boardDocks.findBoard(entity);
    this._boardLayer?.mark(board === startBoard ? null : board);
  }

  /**
   * Something that the user can undo.
   * @param {object[]} [removed] entities that it removes
   */
  _change(change, removed = []) {
    const run = () => this._keepCableEnds(change);
    return this.history ? this.history.track(run, removed) : run();
  }

  /**
   * The plug of a cable gets a card with its first wire and loses it with the last one. In a socket it has another place then.
   * Cards at the edges of boards stay there, with wires they can have another size too.
   */
  _keepCableEnds(change) {
    const layout = this._boardDocks.remember();
    const isCableEnd = ({ id }) => this.getCardBox(id).isCableEnd;
    const docked = [...this.world.plugLinks.values()]
      .map(({ plugId }) => this.world.entities.get(plugId))
      .filter((plug) => this._plugDocks.getHost(plug))
      .map((plug) => ({ plug, socketId: plug.linkedSocketId, wasCableEnd: isCableEnd(plug) }));
    const result = change();
    this.refreshReadouts();
    this._holdEdges(layout);
    for (const { plug, socketId, wasCableEnd } of docked) {
      if (!plug.valid || plug.linkedSocketId !== socketId || isCableEnd(plug) === wasCableEnd) continue;
      this.world.updateNode(plug.id, { position: this._plugDocks.getPlace(this.world.entities.get(socketId), plug) });
    }
    this._boardDocks.keep(layout);
    return result;
  }

  _unlinkCard(id) {
    const entity = this.world.entities.get(id);
    if (!entity) return;
    this._linkDocks.unlink(entity);
    this.refreshReadouts();
    if (this.selectedId === id) this.onSelect?.(entity); // it has another button now
  }

  /**
   * Removes a wire, pulls a plug out of its socket or unlinks a card, see LinkDocks.
   * @param {{ wireId?: string, plugLinkId?: string, linkedId?: string }} wire one of them
   */
  removeWire({ wireId, plugLinkId, linkedId }) {
    this._change(() => {
      if (wireId) this.world.disconnect(wireId);
      if (plugLinkId) this.world.unlinkPlug(plugLinkId);
      if (linkedId) this._unlinkCard(linkedId);
    });
  }

  /** Between which nodes a wire goes, for the user. */
  describeWire({ wireId, plugLinkId, linkedId }) {
    if (wireId) {
      const { from = "", to = "" } = this._getWireTexts(wireId) ?? {};
      return `${from} → ${to}`;
    }
    const { plugId, socketId } = this.world.plugLinks.get(plugLinkId) ?? {};
    const linked = this.world.entities.get(linkedId);
    const ends = plugId ? [plugId, socketId].map((id) => this.world.entities.get(id)) : [linked, linked && this._linkDocks.getLinked(linked)];
    return ends.map((entity) => this.world.getDisplayName(entity)).join(" → ");
  }

  /** A double click does it. */
  _bindWireRemoval() {
    for (const el of [this._wiresLayer, this._boardLayer?.el]) { // traces are on their boards
      el?.addEventListener("dblclick", (e) => {
        const wire = e.target.closest(WIRES)?.dataset;
        if (!wire) return;
        e.preventDefault();
        e.stopPropagation();
        this.removeWire(wire);
      });
    }
  }

  /** A click on a port shows its value, and another one closes it again. */
  _bindPortValueClicks() {
    this._overlayHost.addEventListener("click", (e) => {
      const row = e.target?.closest?.(".port-row--out[data-port-out], .port-row--in[data-port-in]");
      if (!row || e.target?.closest?.(".port-dot") || isAddingToSelection(e)) return;

      e.preventDefault();
      e.stopPropagation();
      const port = this._describePort(row);
      if (port?.value === undefined) return;
      const { name, value, entity } = port;
      const texts = this._getPortTexts(port);
      const ref = { id: entity.id, side: port.isOutput ? "out" : "in", name };
      if (value.length > MAX_SHORT_VALUE && !this._portPopups.has(ref)) this.showValueWindow(texts);
      else this._toggleValuePopup({ ...ref, ...texts });
    });
  }

  /** What there is to say about the port of a row, null: there is no such port. */
  _describePort(row) {
    const entity = this.world.entities.get(row?.closest(".entity-card")?.dataset.entityId);
    if (!entity) return null;
    const isOutput = row.dataset.portOut !== undefined;
    return this._describePortOf(entity, isOutput, isOutput ? row.dataset.portOut : row.dataset.portIn);
  }

  _describePortOf(entity, isOutput, name) {
    const type = toPortTypeId((isOutput ? entity.outputs : entity.inputs).get(name)?.type);
    const value = this._readouts.get(entity.id)?.getText(isOutput ? "out" : "in", name);
    return { entity, isOutput, name, type, kind: `${getTypeName(type)} ${isOutput ? "output" : "input"}`, value };
  }

  /** For a window with the value of a port, see createValueModal(). */
  _getPortTexts({ entity, name, type, kind, value }) {
    return { name, type, value, note: `${kind} of ${this.world.getDisplayName(entity) || entity.id}` };
  }

  /** The port under the cursor is described in a hint: the minimal view has only its dot. */
  _bindPortHints() {
    const setRow = (row) => {
      this._hintRow = row;
      this._updatePortHint();
    };
    this._overlayHost.addEventListener("pointerover", (e) => setRow(e.target?.closest?.(".port-row") ?? null));
    this._overlayHost.addEventListener("pointerout", () => setRow(null));
  }

  _createWireHints() {
    const getArea = () => this.container.getBoundingClientRect();
    return [
      new WireHint(this._overlayHost, {
        attribute: "data-wire-id", getTexts: (id) => this._getWireTexts(id), show: createHintView(WIRE_HINT, getArea)
      }),
      new WireHint(this._overlayHost, {
        attribute: "data-beam-knob",
        getTexts: (id) => (this._beamKnobs.has(id) ? getBeamTexts(this._beamKnobs.get(id).entity) : null),
        show: this._showBeamHint
      }),
      // Not the whole canvas: what presses the mouse on a cable does not get there
      new WireHint(this._cableLayer.el, {
        attribute: "data-rope-id", getTexts: (id) => this._getCableTexts(Number(id)), show: createHintView(CABLE_HINT, getArea)
      })
    ];
  }

  /** What the hint of a wire says, null: there is no such wire. */
  _getWireTexts(id) {
    const wire = this.world.wires.get(id);
    if (!wire) return null;
    const { fromId, fromPort, toId, toPort } = wire;
    const [from, to] = [fromId, toId].map((entityId) => this.world.entities.get(entityId));
    return {
      from: `${this.world.getDisplayName(from)}: ${fromPort}`,
      fromType: getTypeName(toPortTypeId(from.outputs.get(fromPort)?.type)),
      to: `${this.world.getDisplayName(to)}: ${toPort}`,
      toType: getTypeName(toPortTypeId(to.inputs.get(toPort)?.type)),
      value: this._shorten(this._getPortText(from, "out", fromPort) ?? "")
    };
  }

  /** The same for a cable or a cord. Most sockets are called like their type, so it also needs their boards. */
  _getCableTexts(id) {
    const { world } = this;
    const rope = world.cables.getAll().find((item) => item.id === id);
    return rope ? getCableTexts(rope, {
      world,
      getName: (socket) => {
        const board = this._boardDocks.findBoard(this._getCardOwner(socket));
        return [board?.name, world.getDisplayName(socket)].filter(Boolean).join(": ");
      },
      format: (value) => this._shorten(formatPortValue(value))
    }) : null;
  }

  /** A value for a hint. */
  _shorten(value) {
    return value.length > MAX_SHORT_VALUE ? `${value.slice(0, MAX_SHORT_VALUE)}…` : value;
  }

  _createPortHint() {
    const hint = document.createElement("div");
    hint.className = "hint port-hint";
    hint.innerHTML = `<div class="port-hint-name"><i></i><strong></strong><small></small></div><code></code><small></small>`;
    document.body.appendChild(hint);
    const [mark, name, kind, value, note] = hint.querySelectorAll("i, strong, small, code");
    return { el: hint, mark, name, kind, value, note };
  }

  /**
   * Where something about a port stands: beside its card, or beside the dot of a card in the minimal view, which sticks out of it.
   * @param {{ entity: object, isOutput: boolean, name: string }} port if its card does not show it, this is beside the header
   * @param {{ width: number, height: number }} size
   * @param {{ left: number, right: number }} area
   */
  _placeAtPort({ entity, isOutput, name }, size, area) {
    const card = this.cardEls.get(this._getCardOwner(entity).id).getBoundingClientRect();
    const dotEl = this._readouts.get(entity.id)?.getDot(isOutput ? "out" : "in", name);
    const isShown = Boolean(dotEl?.getClientRects().length);
    const { left, right, top, bottom } = isShown ? dotEl.getBoundingClientRect() : { ...card.toJSON(), bottom: card.top };
    const isDotOnly = isShown && dotEl.closest(".entity-card").classList.contains("entity-card--minimal");
    const box = isDotOnly ? { left, right } : card;
    return placePortHint({ left: box.left, right: box.right, top, bottom }, size, area, this._getPortDirection(entity.id, isOutput) > 0);
  }

  /** Follows the port under the cursor and its value, and those that were clicked. */
  _updatePortHint() {
    this._portPopups.update();
    const row = this._hintRow?.isConnected ? this._hintRow : null;
    const port = this._describePort(row);
    if (!port) this._hintRow = null;
    if (!port || this._portPopups.has({ id: port.entity.id, side: port.isOutput ? "out" : "in", name: port.name })) { // it says the same
      if (this._portHint) this._portHint.el.hidden = true;
      return;
    }

    const { entity, name, type, kind, value = "" } = port;
    const isCustom = (entity.constructor.customPorts ?? []).includes(name);
    const isLong = value.length > MAX_SHORT_VALUE;
    const isMinimal = row.closest(".entity-card").classList.contains("entity-card--minimal");
    const texts = {
      name, kind,
      value: this._shorten(value),
      note: [
        isCustom && "Added by e2_js, there is no such port in Wiremod",
        isLong && !isMinimal && "Click to view the full value"
      ].filter(Boolean).join(". ")
    };
    const hint = (this._portHint ??= this._createPortHint());
    hint.mark.className = `port-mark port-type--${type}`;
    for (const [key, text] of Object.entries(texts)) {
      if (hint[key].textContent !== text) hint[key].textContent = text;
    }
    hint.el.hidden = false;
    const { left, top } = this._placeAtPort(
      port, { width: hint.el.offsetWidth, height: hint.el.offsetHeight },
      { left: SCREEN_MARGIN, right: window.innerWidth - SCREEN_MARGIN } // it may cover the panels beside the canvas for a moment
    );
    hint.el.style.left = `${left}px`;
    hint.el.style.top = `${top}px`;
  }

  /** The value of a port, undefined: there is no such port. The card has the text already if it can be seen and shows the port. */
  _getPortText(entity, side, name) {
    const port = (side === "out" ? entity?.outputs : entity?.inputs)?.get(name);
    if (!port) return undefined;
    const shown = this._isOffScreen(entity) ? undefined : this._readouts.get(entity.id)?.getText(side, name);
    return shown ?? formatPortValue(port.value);
  }

  /** The values stay beside their cards until the user closes them, or there is no such entity or port any more. */
  _createPortPopups() {
    const find = ({ id, side, name }) => ({ entity: this.world.entities.get(id), name, isOutput: side === "out" });
    return new PortPopups({
      getValue: ({ id, side, name }) => (this.cardEls.has(id) ? this._getPortText(this.world.entities.get(id), side, name) : undefined),
      getPlace: (ref, { width }) => {
        const { left, right } = this._getVisibleArea();
        return this._placeAtPort(find(ref), { width, height: POPUP_HEADER_HEIGHT }, { left: left + SCREEN_MARGIN, right: right - SCREEN_MARGIN });
      },
      getArea: () => this._getVisibleArea()
    });
  }

  /** The part of the canvas that nothing covers, in pixels of the screen. */
  _getVisibleArea() {
    const { left, top, right, bottom } = this.container.getBoundingClientRect();
    return { left: left + this.coveredWidth, top, right, bottom };
  }

  /** The canvas has another size, or something else covers it. */
  updatePortPopups() {
    this._portPopups.update();
  }

  _toggleValuePopup(port) {
    this._portPopups.toggle(port);
    this._updatePortHint();
  }

  /** @param {{ name: string, note: string, value: string }} texts */
  showValueWindow(texts) {
    this._valueModal ??= createValueModal();
    this._valueModal.open(texts);
  }

  async addEntityNode(entity) {
    return this._enqueueNodeOp(entity.id, () => this._addEntityNodeNow(entity));
  }

  async _addEntityNodeNow(entity) {
    if (!this.world.entities.has(entity.id)) return;
    if (this.entityToReteId.has(entity.id)) return;

    const circuitNode = this.world.nodes.get(entity.id);
    const node = new ClassicPreset.Node(entity.id);
    for (const [name, port] of entity.inputs.entries()) {
      const typeId = toPortTypeId(port.type, "n");
      node.addInput(name, new ClassicPreset.Input(new ClassicPreset.Socket(typeId), name));
    }
    for (const [name, port] of entity.outputs.entries()) {
      const typeId = toPortTypeId(port.type, "n");
      node.addOutput(name, new ClassicPreset.Output(new ClassicPreset.Socket(typeId), name));
    }

    await this.editor.addNode(node);
    this.entityToReteId.set(entity.id, node.id);
    this.reteToEntityId.set(node.id, entity.id);
    await this.area.translate(node.id, circuitNode.position);
    // Removed in the meantime: the next operation cleans up
    if (!this.world.entities.has(entity.id)) return;

    this._renderOverlayCard(entity, node.id);
    await this.syncConnectionsFromWorld();
    this._scheduleRedrawWires();
    if (this.world.boards.getAll().length) this._scheduleReadouts(); // see .is-at-edge in nodes.css
  }

  async removeEntityNode(entityId) {
    return this._enqueueNodeOp(entityId, () => this._removeEntityNodeNow(entityId));
  }

  async _removeEntityNodeNow(entityId) {
    this._removeDuplicateCards(entityId);

    const el = this.cardEls.get(entityId);
    if (el) {
      el.remove();
      this.cardEls.delete(entityId);
      this._readouts.delete(entityId);
      this._beamKnobs.delete(entityId);
    }

    const reteId = this.entityToReteId.get(entityId);
    this.entityToReteId.delete(entityId);

    if (reteId) {
      this.reteToEntityId.delete(reteId);
      this._wireEventsSuppressed++;
      try {
        const conns = this.editor
          .getConnections()
          .filter((c) => c.source === reteId || c.target === reteId);
        for (const c of conns) {
          const stillExists = this.editor.getConnections().some((item) => item.id === c.id);
          if (!stillExists) continue;
          try {
            await this.editor.removeConnection(c.id);
          } catch (err) {
            const msg = String(err?.message || err);
            if (!msg.includes("cannot find connection")) {
              throw err;
            }
          }
        }
        if (this.editor.getNode(reteId)) {
          await this.editor.removeNode(reteId);
        }
      } finally {
        this._wireEventsSuppressed--;
      }
    }

    this._scheduleRedrawWires();
  }

  async rebuildEntityNode(entity) {
    await this._enqueueNodeOp(entity.id, async () => {
      await this._removeEntityNodeNow(entity.id);
      if (this.world.entities.has(entity.id)) {
        await this._addEntityNodeNow(entity);
      }
    });
  }

  /**
   * Mirror world wires into Rete connections. Calls are serialized: a call made
   * while a sync is running schedules one more pass instead of being dropped,
   * so the view never ends up missing connections added in the meantime.
   */
  syncConnectionsFromWorld() {
    if (this._wireSyncPromise) {
      this._wireSyncQueued = true;
      return this._wireSyncPromise;
    }
    this._wireSyncPromise = (async () => {
      try {
        do {
          this._wireSyncQueued = false;
          await this._syncConnectionsFromWorldNow();
        } while (this._wireSyncQueued);
      } finally {
        this._wireSyncPromise = null;
      }
    })();
    return this._wireSyncPromise;
  }

  async _syncConnectionsFromWorldNow() {
    this._wireEventsSuppressed++;

    try {
      const desired = new Set();
      for (const w of this.world.wires.values()) {
        const srcRete = this.entityToReteId.get(w.fromId);
        const dstRete = this.entityToReteId.get(w.toId);
        const srcNode = srcRete ? this.editor.getNode(srcRete) : null;
        const dstNode = dstRete ? this.editor.getNode(dstRete) : null;
        if (!srcNode || !dstNode) continue;
        if (!srcNode.outputs?.[w.fromPort] || !dstNode.inputs?.[w.toPort]) continue;

        const key = `${srcRete}:${w.fromPort}->${dstRete}:${w.toPort}`;
        desired.add(key);

        const exists = this.editor.getConnections().some(
          (c) =>
            c.source === srcRete &&
            c.sourceOutput === w.fromPort &&
            c.target === dstRete &&
            c.targetInput === w.toPort
        );
        // A node may have been removed by a concurrent rebuild during an earlier await.
        const nodesAlive = this.editor.getNode(srcRete) && this.editor.getNode(dstRete);
        if (!exists && nodesAlive) {
          await this.editor.addConnection(
            new ClassicPreset.Connection(srcNode, w.fromPort, dstNode, w.toPort)
          );
        }
      }

      for (const c of Array.from(this.editor.getConnections())) {
        const key = `${c.source}:${c.sourceOutput}->${c.target}:${c.targetInput}`;
        if (desired.has(key)) continue;
        const stillExists = this.editor.getConnections().some((item) => item.id === c.id);
        if (!stillExists) continue;
        try {
          await this.editor.removeConnection(c.id);
        } catch (err) {
          const msg = String(err?.message || err);
          if (!msg.includes("cannot find connection")) {
            throw err;
          }
        }
      }
    } finally {
      this._wireEventsSuppressed--;
    }
  }

  _buildPreviewEl(spec, entity = null) {
    if (!spec || typeof spec !== "object") return null;
    const el = document.createElement(spec.tag || "div");
    if (spec.className) el.className = spec.className;
    if (spec.attrs && typeof spec.attrs === "object") {
      for (const [k, v] of Object.entries(spec.attrs)) {
        if (v !== undefined && v !== null) el.setAttribute(k, String(v));
      }
    }
    if (spec.dataset) {
      for (const [k, v] of Object.entries(spec.dataset)) {
        el.dataset[k] = String(v);
      }
    }
    if (typeof spec.text === "string") {
      el.textContent = spec.text;
    }
    if (Array.isArray(spec.children)) {
      for (const child of spec.children) {
        const childEl = this._buildPreviewEl(child, entity);
        if (childEl) el.appendChild(childEl);
      }
    }
    if (spec.style && typeof spec.style === "object") {
      for (const [k, v] of Object.entries(spec.style)) {
        if (v !== undefined && v !== null && k in el.style) {
          el.style[k] = String(v);
        }
      }
    }
    if (spec.events && typeof spec.events === "object" && entity) {
      for (const [eventName, handler] of Object.entries(spec.events)) {
        if (typeof handler !== "function") continue;
        el.addEventListener(eventName, (e) => {
          handler(e, { entity, world: this.world, view: this });
        });
      }
    }
    if (el instanceof HTMLCanvasElement && spec.pixelData) {
      el.width = Number(spec.width);
      el.height = Number(spec.height);
      const context = el.getContext("2d");
      const image = context.createImageData(el.width, el.height);
      image.data.set(spec.pixelData);
      context.putImageData(image, 0, 0);
    }
    return el;
  }

  _triggerCardAction(entity, action) {
    if (typeof this.onEntityAction === "function") {
      this.onEntityAction(entity, action);
    } else if (action.actionId === "openCodeModal") {
      this.onOpenEntity?.(entity);
    } else {
      entity.performAction?.(action.actionId, null, { world: this.world, view: this });
    }
  }

  /** @param {boolean} [isInScene] somebody only uses it there */
  _renderHeaderActions(headerRightEl, entity, isInScene = false) {
    headerRightEl.querySelectorAll(".card-action-btn, .card-edit-btn").forEach((n) => n.remove());
    const actions = (isInScene && entity.getSceneActions?.()) || (entity.getCardHeaderActions?.() ?? []);

    for (const act of actions) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "card-edit-btn card-action-btn";
      btn.textContent = act.label;
      btn.disabled = Boolean(act.disabled);
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this._triggerCardAction(entity, act);
      });
      headerRightEl.appendChild(btn);
    }
  }

  /** Some buttons of the scene work only at times. They stay the same elements, so the focus is not lost. */
  _updateSceneActions(headerRightEl, entity) {
    const actions = entity.getSceneActions?.();
    if (!actions) return;
    headerRightEl.querySelectorAll(".card-action-btn").forEach((btn, i) => {
      btn.disabled = Boolean(actions[i]?.disabled);
    });
  }

  /** A double click on some cards does something else, so they get a button that shows them in a window. */
  _renderWindowButton(whatEl, entity) {
    whatEl.querySelector(".card-window-btn")?.remove();
    if (entity.hostNodeId || !entity.getCardHeaderActions?.().length) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card-window-btn";
    btn.innerHTML = drawIcon("float");
    btn.ariaLabel = btn.dataset.hint = "Show in a window";
    btn.setAttribute("aria-pressed", String(this._windowIds.has(entity.id)));
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.onToggleWindow?.(entity);
    });
    whatEl.append(btn);
  }

  /** The window of an entity was opened or closed: its button shows that. */
  setInWindow(id, isOpen) {
    if (isOpen) this._windowIds.add(id);
    else this._windowIds.delete(id);
    this.cardEls.get(id)?.querySelector(":scope > .entity-card-header .card-window-btn")?.setAttribute("aria-pressed", String(isOpen));
  }

  /** Makes a card of an empty element. */
  _createReadouts(entity, el, isInScene = false) {
    const { title, customPorts, isContraption, isScreen, isHud } = entity.constructor;
    const { icon, color } = getComponentKind(entity.className);
    el.className = `entity-card entity-card--${entity.className}`;
    el.classList.toggle("entity-card--screen", Boolean(isScreen));
    el.classList.toggle("entity-card--hud", Boolean(isHud));
    el.dataset.kind = color;
    const readouts = new CardReadouts(el, {
      className: entity.className, label: title, customPorts, hasParts: isContraption, format: formatPortValue
    });
    readouts.headerEl.insertAdjacentHTML("afterbegin", drawIcon(icon));
    this._renderHeaderActions(readouts.headerRightEl, entity, isInScene);
    return readouts;
  }

  _createMirrors() {
    return new CardMirrors({
      createReadouts: (entity, el, isInScene) => this._createReadouts(entity, el, isInScene),
      getParts: (entity) => this._getHostedEntities(entity),
      onParts: (entity, { headerRightEl }, isInScene) => this._renderHeaderActions(headerRightEl, entity, isInScene),
      onRefresh: (entity, { headerRightEl }, isInScene) => isInScene && this._updateSceneActions(headerRightEl, entity),
      onChange: (id) => {
        const entity = this.world.entities.get(id);
        const ids = [entity, ...(entity ? this._getHostedEntities(entity) : [])].map((other) => other?.id).filter((other) => this._readouts.has(other));
        for (const other of ids) delete this._readouts.get(other).previewSlot.dataset.previewKey;
        this._refreshCards(ids);
      }
    });
  }

  _renderOverlayCard(entity, reteNodeId) {
    const el = document.createElement("div");
    const readouts = this._createReadouts(entity, el);
    el.dataset.entityId = entity.id;
    this._renderWindowButton(readouts.whatEl, entity);

    el.classList.toggle("is-selected", this.selectedIds.has(entity.id));

    el.addEventListener("pointerdown", (e) => {
      if (isTouch(e) && !e.target.closest(".beam-knob--turns, .cable-pull")) { // nodes.css: only of a selected card
        if (!e.defaultPrevented) this._taps.await(e, () => this.select([entity])); // or else the card needs the tap for itself
        return; // the canvas moves, see _isOnlyForTap()
      }
      e.stopPropagation();
      if (isAddingToSelection(e)) this._toggleSelected(entity);
      else this.select([entity]);
    });

    el.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      if (isAddingToSelection(e) || e.target.closest("button, .port-value")) return; // that was pressed twice
      if (this.getCardBox(entity.id).isCableEnd) this._change(() => this.world.unlinkPlugByPlugId(entity.id));
      else this.onOpenEntity?.(entity);
    });

    this._removeDuplicateCards(entity.id, el);
    this.cardEls.set(entity.id, el);
    this._readouts.set(entity.id, readouts);
    this._enableCardDrag(el, entity);
    if (entity.constructor.receivesBeams) this._addBeamKnob(el, entity);
    if (entity.className === "gmod_wire_socket") el.append(createCablePull((e) => this._pullCable(entity, e)));
    if (entity.constructor.isContraption) this._arrangeParts(entity);
    this._placeCard(entity, el);
    this._refreshCard(entity.id, this._collectWiredPorts());
  }

  _addBeamKnob(el, entity) {
    const knob = new BeamKnob(entity, {
      toCanvas: (clientX, clientY) => this._clientToArea(clientX, clientY),
      findTarget: (clientX, clientY) => {
        const target = this._findCardOwnerAt(clientX, clientY);
        return target !== entity && target?.constructor.receivesBeams ? target : null;
      },
      onStart: () => {
        const endChange = this.history?.begin([entity.id]);
        const marked = [[el, "is-aiming"], ...entity.getTargets().map(({ id }) => [this._beamKnobs.get(id)?.el, "is-beam-target"])];
        for (const [markedEl, name] of marked) markedEl?.classList.add(name);
        return () => {
          for (const [markedEl, name] of marked) markedEl?.classList.remove(name);
          this._showBeamHint(null);
          endChange?.();
          if (this.selectedId === entity.id) this.onSelect?.(entity); // its settings have changed
        };
      },
      onTurn: (mouse) => {
        this.refreshReadouts();
        this._showBeamHint(getBeamTexts(entity, true), mouse);
      }
    });
    this._beamKnobs.set(entity.id, knob);
    el.append(knob.el);
    if (!entity.turnTo) this._bindCardDrag(knob.el, true, el, entity); // the mouse can take the card by its dish
  }

  _enableCardDrag(el, entity) {
    const header = el.querySelector(".entity-card-header") || el;
    // A screen without a header is dragged by its picture
    const handles = new Set([header, el.querySelector(".entity-card-body") || header]);
    for (const handle of handles) this._bindCardDrag(handle, handle === header, el, entity);
  }

  /**
   * What the mouse takes along. Of a cable alone an end in a socket stays there, unless it is the held one or nothing is loose.
   * Boards bring everything that stands on them, and sockets the boards that are plugged into them. A plug that is alone in a
   * socket is not in the list, it goes with that one as far as it can.
   * @returns {{ entities: object[], boards: object[] }}
   */
  _getDragged(held, layout) {
    const selected = this.getSelectedEntities().filter(({ hostNodeId }) => !hostNodeId);
    if (this._isOnlyCable()) {
      const loose = selected.filter((end) => end === held || !end.linkedSocketId);
      return { entities: loose.length ? loose : selected, boards: [] };
    }
    const { entities, boards } = layout.getGroup(selected, this.getSelectedBoards());
    const goesAlong = (entity) => this._plugDocks.getHost(entity) && !layout.getUnit(entity);
    return { entities: entities.filter((entity) => selected.includes(entity) || !goesAlong(entity)), boards };
  }

  /**
   * The mouse takes along what is selected.
   * @param {object|null} held the entity under the mouse, null: it holds a rope or a board
   * @param {object} [options] others for CardDrag
   */
  _startDrag(event, held = null, options = {}) {
    // A socket may take one of them
    const plugIds = held && isSocket(held) ? [...this.world.entities.values()].filter(isPlug).map(({ id }) => id) : [];
    const hasBoards = this.world.boards.getAll().length > 0; // then anything may have to make room
    const layout = this._boardDocks.remember();
    const dragged = this._getDragged(held, layout);
    const isAlone = (item) => !dragged.boards.includes(layout.getBoard(item));
    const drag = new CardDrag({
      world: this.world,
      plugDocks: this._plugDocks,
      linkDocks: this._linkDocks,
      toCanvas: (clientX, clientY) => this._clientToArea(clientX, clientY),
      getCardBox: (id) => this.getCardBox(id),
      getRopeEnd: (id) => this._getCableEnd(id),
      onStart: (ids) => {
        const endStep = this._isPullingCable ? undefined : this.history?.begin(hasBoards ? null : [...ids, ...plugIds]);
        this._boardDocks.lift([...dragged.entities, ...dragged.boards].filter(isAlone));
        return () => {
          this._boardDocks.remember();
          endStep?.();
        };
      },
      ...dragged,
      layout,
      held,
      mayBeClick: !held || this.selectedIds.size > 1 || isTouch(event),
      ropesHold: !this._isPullingCable,
      ...options
    }, event);
    this._markDragged(drag, true);
    return drag;
  }

  /** Shows what would click together if the dragged boards or cards were dropped here, and which ropes are too short. */
  _showGroupSnaps(drag) {
    this._clearSnapHighlights();
    const snaps = this._findGroupSnaps(drag);
    if (this._isOnlyRope(drag.entities)) this._showRopeSnaps(drag.entities, snaps);
    else {
      const [snap = null, ...others] = snaps;
      this._snapCandidate = snap;
      if (snap) this._showSnap(drag.entities.includes(snap.docked) ? snap.docked : snap.host, snap);
      for (const { docked } of others) this.cardEls.get(docked.id)?.classList.add("is-snap-ready");
    }
    this._showShortRopes(drag, this._findGroupSnaps(drag, true));
  }

  /** The same for a rope: its loose ends turn to the sockets that they would click into, and a line goes to each of them. */
  _showRopeSnaps(ends, snaps) {
    const hosts = new Map(snaps.map(({ docked, host }) => [docked, host]));
    for (const end of ends) {
      if (!end.linkedSocketId && this.getCardBox(end.id).isCableEnd) this._turnCableEnd(end, hosts.get(end));
    }
    for (const { id } of hosts.values()) this.cardEls.get(id)?.classList.add("is-snap-ready");
    this._snapGuide.setAttribute("d", snaps.map(({ docked, host }) => this._getSnapLine(docked, host)).join(""));
  }

  /**
   * The keys take what is selected, as if the mouse had it. But nothing sticks to the edges of boards: small steps would never lead
   * away from there.
   * @returns {{ move: (dx: number, dy: number) => void, end: () => void }|null} null: there is nothing that can be moved now
   */
  startKeyMove() {
    const items = this.getSelected().filter(({ hostNodeId }) => !hostNodeId);
    if (!items.length || this._isDragging) return null;
    const isSingle = items.length === 1 && this.world.entities.has(items[0].id);
    const held = isSingle ? items[0] : null;
    const canDock = isSingle && this._canDock(held);
    const place = { clientX: 0, clientY: 0 }; // of a mouse that is on the canvas and not on the screen
    const drag = this._startDrag({ ...place }, held, { toCanvas: (x, y) => ({ x, y }), mayBeClick: false });
    return {
      move: (dx, dy) => {
        place.clientX += dx;
        place.clientY += dy;
        drag.moveTo(place);
        if (canDock) {
          const edge = drag.layout.getEdge(held)?.side;
          drag.layout.update(held);
          if (drag.layout.getEdge(held)?.side !== edge) this.refreshReadouts(); // see .is-at-edge in nodes.css
          this._clearSnapHighlights();
          this._showCardSnap(held, drag, this._findSnap(held, drag.layout));
        } else {
          this._showGroupSnaps(drag);
        }
        this.redrawWires();
      },
      end: () => {
        this._markDragged(drag, false);
        if (canDock) this._dropCard(held, drag);
        else {
          this._dropGroup(drag);
          drag.settlePlugs();
        }
        drag.end();
        this.redrawWires();
      }
    };
  }

  /** Can this card click together with another one? */
  _canDock(entity) {
    return isPlug(entity) || isSocket(entity) || this._linkDocks.isDockable(entity);
  }

  /** Shows what a single plug, socket, dish or Starfall screen would click together with if it was dropped here. */
  _showCardSnap(entity, drag, snap) {
    if (!entity.linkedSocketId && this.getCardBox(entity.id).isCableEnd) this._turnCableEnd(entity, snap?.host);
    this._snapCandidate = snap;
    const blocked = snap ? null : this._findSnap(entity, drag.layout, true);
    if (snap) this._showSnap(entity, snap);
    this._showShortRopes(drag, blocked ? [blocked] : []);
  }

  /** It was dropped. */
  _dropCard(entity, drag) {
    const snap = this._snapCandidate;
    this._clearSnapHighlights();
    // A plug in the hand leaves its board, any other one brings it along
    if (snap) this._dock(snap.docked, snap.host, snap.docked === entity ? null : drag.layout);
    drag.settlePlugs();
    drag.layout.update(entity);
    this._boardDocks.settle(snap?.docked === entity ? snap.host : entity, drag.layout);
  }

  _markDragged({ ids }, isDragged) {
    this._isDragging = isDragged;
    for (const id of ids) this.cardEls.get(id)?.classList.toggle("is-dragging", isDragged);
  }

  /**
   * The mouse takes something that has no card there: the plugs of a cable or of a cord by the rope, or a board by the strip
   * with its name. If it is a part of what is selected, all of that goes along.
   */
  _takeItems(items, event) {
    const isAdding = isAddingToSelection(event);
    const isInGroup = items.every(({ id }) => this.selectedIds.has(id));
    if (isAdding || !isInGroup) {
      const others = isAdding ? this.getSelected().filter((item) => !items.includes(item)) : [];
      this.select(isInGroup ? others : [...others, ...items]);
      if (isInGroup) return; // it was taken out
    }
    const drag = this._startDrag(event);
    const mouse = followMouse(event, {
      onMove: () => {
        if (!drag.moveTo(mouse)) return;
        this._showGroupSnaps(drag);
        if (this.selectedIds.size === 1 && this._stickBoardToEdge(items[0], drag)) this._showGroupSnaps(drag);
        this.redrawWires();
      },
      onEnd: () => {
        this._markDragged(drag, false);
        if (drag.hasMoved) {
          this._dropGroup(drag);
          drag.settlePlugs();
          drag.end();
          this.redrawWires();
        } else if (isInGroup && !mouse.isCancelled) {
          this._pick(items);
        }
      }
    });
  }

  /** The mouse has the lower right corner of a board. */
  _resizeBoard(board, event) {
    this.select([board]);
    const { width, height } = board;
    const start = this._clientToArea(event.clientX, event.clientY);
    const layout = this._boardDocks.remember();
    const endStep = this.history?.begin();
    const mouse = followMouse(event, {
      onMove: () => {
        const { x, y } = this._clientToArea(mouse.clientX, mouse.clientY);
        const newWidth = this._boardDocks.findWidth(board, width + x - start.x, this._getZoom(), layout);
        this._boardDocks.resize(board, { width: newWidth, height: height + y - start.y }, layout);
      },
      onEnd: () => {
        this._boardDocks.remember();
        endStep?.();
      }
    });
  }

  /**
   * Something is everywhere under a finger, so it moves the canvas, and only a tap is for these entities or boards. A finger can
   * take what is selected.
   */
  _isOnlyForTap(items, event) {
    if (!isTouch(event) || items.every(({ id }) => this.selectedIds.has(id))) return false;
    this._taps.await(event, () => this.select(items));
    return true;
  }

  /** The card is dragged, and all selected ones go with it if it is one of them. */
  _bindCardDrag(handle, isHeader, el, entity) {
    let canDock = false; // Starfall cards can get their connectors at any time
    let activePointerId = null;
    let drag = null;
    let start = null; // place of the card and its board, as properties of its node
    let startBoard = null; // that it stands on
    let wasAtEdge = false; // of this board
    let canBePut = false; // into something: only a single card, or the held end of a cable
    let dropHost = null;
    let selectsOnClick = false;

    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button, .port-dot")) return;
      if (!isHeader && (isTouch(e) || !el.classList.contains("entity-card--bare"))) return;
      if (entity.hostNodeId) return; // a part does not move on its own
      if (isTouch(e) && !this.selectedIds.has(entity.id)) return; // see _isOnlyForTap()
      e.stopPropagation();
      const isAdding = isAddingToSelection(e);
      const isInGroup = this.selectedIds.size > 1 && this.selectedIds.has(entity.id);
      if (isAdding) this._toggleSelected(entity);
      else if (!isInGroup) this.select([entity]);
      if (!this.selectedIds.has(entity.id)) return;

      selectsOnClick = isInGroup && !isAdding; // or else the group could not be dragged by this card
      canBePut = this.selectedIds.size === 1 || this._isOnlyCable();
      canDock = this._canDock(entity);
      drag = this._startDrag(e, entity);
      const { position, board } = this.world.nodes.get(entity.id);
      start = { position, board };
      startBoard = drag.layout.getBoard(entity);
      wasAtEdge = Boolean(drag.layout.getEdge(entity));
      activePointerId = e.pointerId;
      handle.setPointerCapture?.(e.pointerId);
    });

    handle.addEventListener("pointermove", (e) => {
      if (activePointerId === null || e.pointerId !== activePointerId || !drag.moveTo(e)) return;
      this._markBoard(entity, startBoard);
      if (!canBePut) {
        this._showGroupSnaps(drag);
        this.redrawWires();
        return;
      }

      if (canDock) {
        this._clearSnapHighlights();
        const { layout } = drag;
        const edge = layout.getEdge(entity)?.side;
        // A socket goes to the edge first and takes a plug there, a plug goes into a socket or else to the edge
        let snap = isSocket(entity) ? null : this._findSnap(entity, layout);
        if (!snap && (wasAtEdge || !drag.isClick)) this._stickToEdge(entity, drag);
        layout.update(entity);
        if (layout.getEdge(entity)?.side !== edge) this.refreshReadouts(); // see .is-at-edge in nodes.css
        if (isSocket(entity)) snap = this._findSnap(entity, layout);
        this._showCardSnap(entity, drag, snap);
      } else {
        const host = this._findDropHost(entity, e.clientX, e.clientY);
        if (host !== dropHost) this._markDropHost(host, entity);
        dropHost = host;
      }

      this.redrawWires();
    });

    const stopDrag = (e) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      activePointerId = null;
      this._markDragged(drag, false);
      this._boardLayer?.mark(null);
      if (handle.hasPointerCapture?.(e.pointerId)) {
        handle.releasePointerCapture(e.pointerId);
      }
      if (!drag.hasMoved) {
        if ((selectsOnClick || this.isSelecting) && e.type === "pointerup") this._pick([entity]);
        return;
      }

      if (canBePut && canDock) {
        this._dropCard(entity, drag);
      } else {
        if (!canBePut) this._dropGroup(drag);
        drag.settlePlugs();
      }

      if (dropHost) {
        const host = dropHost;
        dropHost = null;
        this._markDropHost(null);
        // Too big, or the place is taken: the card goes back to where it was
        if (e.type !== "pointerup" || !host.take(entity, this.world)) {
          this.world.updateNode(entity.id, start);
        }
        this.refreshReadouts();
      }

      drag.end();
      this.redrawWires();
    };

    handle.addEventListener("pointerup", stopDrag);
    handle.addEventListener("pointercancel", stopDrag);
  }

  _collectWiredPorts() {
    const wiredIn = new Set();
    const wiredOut = new Set();
    for (const w of this.world.wires.values()) {
      wiredOut.add(`${w.fromId}:${w.fromPort}`);
      wiredIn.add(`${w.toId}:${w.toPort}`);
    }
    return { wiredIn, wiredOut };
  }

  refreshReadouts() {
    cancelAnimationFrame(this._readoutsRafId);
    this._readoutsRafId = 0;
    this._readoutsShownAt = performance.now();
    this._fixedIds = this._boardDocks.getFixedIds();
    this._refreshCards(this._readouts.keys());
    this.redrawWires();
  }

  /**
   * The same for the values after a tick, the most work of the page. Cards that are off the screen have to wait for their turn, about
   * once per second. They cannot be left out: wires that can be seen may end there, and values bring ports with them. Wires are only
   * measured again if a card has changed, or also once per second.
   */
  _refreshValues() {
    this._readoutsShownAt = performance.now();
    this._readoutsTurn = (this._readoutsTurn + 1) % REFRESH_TURNS;
    const isFirst = this._readoutsTurn === 0;
    if (isFirst) this._fixedIds = this._boardDocks.getFixedIds();
    const haveOtherRows = this._refreshCards([...this._readouts.keys()].filter((id, i) =>
      i % REFRESH_TURNS === this._readoutsTurn || this._mirrors.has(id) || !this._isOffScreen(this.world.entities.get(id))));
    if (this._isSceneShown) return;
    const haveOtherSizes = this._offScreenCards.measure();
    if (isFirst || haveOtherRows || haveOtherSizes) this.redrawWires();
    else this._showWires();
  }

  /** @returns {boolean} whether one of the cards has other rows now */
  _refreshCards(ids) {
    const facts = { ...this._collectWiredPorts(), fixedIds: this._fixedIds };
    let haveOtherRows = false;
    for (const id of ids) haveOtherRows = this._refreshCard(id, facts) || haveOtherRows;
    return haveOtherRows;
  }

  _createOffScreenCards() {
    return new OffScreenCards({
      getCards: () => this.cardEls,
      getPosition: (id) => {
        const entity = this.world.entities.get(id);
        return entity && this._getCardOwner(entity) === entity ? this.world.nodes.get(id).position : null;
      },
      // Also what is below the library: it may slide away at any time
      getArea: () => {
        const { clientWidth, clientHeight } = this.container;
        const zoom = this._getZoom();
        return { ...this.screenToWorld(0, 0), width: clientWidth / zoom, height: clientHeight / zoom };
      },
      isInUse: (el) => el.classList.contains("is-dragging") || el.contains(document.activeElement)
    });
  }

  /** The scene covers the canvas, so nobody can see its cards. */
  get isSceneShown() {
    return this._isSceneShown;
  }

  set isSceneShown(isShown) {
    this._isSceneShown = isShown;
    if (!isShown) this.refreshReadouts();
  }

  /** The card of an entity, or the one that it is a part of. */
  _isOffScreen(entity) {
    return this._isSceneShown || this._offScreenCards.isHidden(this.cardEls.get(this._getCardOwner(entity)?.id));
  }

  /** The canvas or the cards have moved. */
  _updateOffScreenCards() {
    const shown = new Set(this._offScreenCards.update());
    if (!shown.size) return;
    this._refreshCards([...this._readouts.keys()].filter((id) => shown.has(this._getCardOwner(this.world.entities.get(id))?.id)));
    this._scheduleRedrawWires();
  }

  /** @returns {boolean} whether it has other rows now */
  _refreshCard(id, { wiredIn, wiredOut, fixedIds }) {
    const entity = this.world.entities.get(id);
    if (!entity) return false;

    const isLinked = Boolean(
      (entity.className === "gmod_wire_plug" && entity.linkedSocketId) ||
      (entity.className === "gmod_wire_socket" && entity.linkedPlugId)
    );
    // A contraption shows only the main ports of its parts, and the wired ones
    const host = this.world.entities.get(entity.hostNodeId);
    const cardView = this._getShownView(entity);
    const node = this.world.nodes.get(id), { connectorSide } = node;
    const isMinimal = cardView === "minimal";
    const getShownPorts = (ports, side, wiredPorts, view) => Array.from(ports, ([name, { type, value }]) => ({
      name, type, value, wired: wiredPorts.has(`${id}:${name}`)
    })).filter((port) => {
      if (!port.wired && host?.isPartPortVisible && !host.isPartPortVisible(entity, port.name)) return false;
      const isBusy = (side === "out" && entity.inUse === true) || this._portPopups.has({ id, side, name: port.name });
      return this._portFilter.isShown(view, `${id}:${side}:${port.name}`, port, isBusy);
    });
    const getPorts = (view) => ({
      inputs: getShownPorts(entity.inputs, "in", wiredIn, view),
      outputs: getShownPorts(entity.outputs, "out", wiredOut, view)
    });
    const isHidden = ({ inputs, outputs }) =>
      Boolean(host?.isPartCardVisible) && !host.isPartCardVisible(entity, inputs.length + outputs.length);
    const ports = getPorts(cardView), { inputs, outputs } = ports;
    const { connector } = entity.config;
    // A plug with wires of its own needs a card, any other one can be only the connector of its cable
    const hasRope = Boolean(this.world.cables.get(id));
    const isCableEnd = isMinimal && !inputs.length && !outputs.length && hasRope && isPlug(entity);
    const hasCord = hasRope && !isPlug(entity);

    const readouts = this._readouts.get(id);
    const texts = { title: this.world.getDisplayName(entity), error: String(entity.lastError ?? ""), color: getCardColor(node) };
    const hasOtherRows = readouts.show({
      ...texts,
      view: cardView,
      classes: {
        "is-linked": isLinked,
        "is-snapped": isLinked,
        // Compile or runtime error (e.g. a chip that hit its quota): red frame like a linked plug's.
        "is-error": Boolean(entity.lastError),
        "connector-left": connectorSide === "left",
        "connector-right": connectorSide === "right",
        "beam-right": node.beamSide === "right" && Boolean(node.rightAnchor),
        "has-connector": Boolean(connector),
        "has-link-connector": node.linkConnector && Boolean(connectorSide),
        "has-cord": hasCord,
        "has-slot": Boolean(CONNECTOR_TYPES[connector]?.isSlot),
        "ports-inward": Boolean(connector),
        "is-at-edge": Boolean(fixedIds?.has(id)),
        "entity-card--minimal": isMinimal && !isCableEnd,
        "entity-card--cable": isCableEnd,
        "entity-card--bare": isMinimal && entity.hasBarePicture,
        "shows-hud": entity.constructor.isHud && entity.hasBarePicture
      },
      isHidden: isHidden(ports),
      ...ports,
      // One below the other, with a line between inputs and outputs
      ...(connector ? { portRows: inputs.length + outputs.length + (inputs.length && outputs.length ? 0.5 : 0) } : {})
    });
    this._mirrors.refresh(entity, cardView, (view) => {
      const shown = getPorts(view);
      const isBare = view === "minimal"; // see getMirrorView() in card_mirrors.js
      const classes = { "is-error": Boolean(entity.lastError), "entity-card--minimal": isBare, "entity-card--bare": isBare };
      return { ...texts, classes, isHidden: isHidden(shown), ...shown };
    });
    this._beamKnobs.get(id)?.place(node);
    this._refreshPreview(entity, readouts);
    this._refreshConnector(entity, readouts.el, { isCableEnd, hasCord });
    return hasOtherRows;
  }

  /** The picture of the connector. A socket with a cord has none: the cord comes out there, see cable_layer.js. */
  _refreshConnector(entity, el, { isCableEnd, hasCord }) {
    const type = getLinkType(entity) ?? entity.config.connector;
    const kind = isCableEnd ? "cable" : isPlug(entity) || isLinkable(entity) ? "plug" : "socket";
    const shown = hasCord || !this.world.nodes.get(entity.id).connectorSide ? "" : `${kind} ${type}`;
    if ((el.dataset.connector ?? "") === shown) return;
    el.dataset.connector = shown;
    el.querySelector(":scope > .connector-picture")?.remove();
    if (!shown) return;
    if (isCableEnd) el.style.setProperty("--cable-end-width", `${getCableEndWidth(type)}px`);
    el.insertAdjacentHTML("beforeend", isCableEnd ? drawCableEnd(type) : drawConnector(type, kind === "plug"));
  }

  /**
   * Shows the picture of an entity in another element instead of on its card. The card keeps the last one meanwhile, see .is-in-window
   * in nodes.css.
   * @param {HTMLElement} slot
   * @returns {() => void} puts it on the card again
   */
  showPictureIn(id, slot) {
    return this._mirrors.addPicture(id, slot);
  }

  /**
   * Shows a card once more, with all of its values. A click on one of these opens it in a window.
   * @param {HTMLElement} parent
   * @param {boolean} [isInScene] with the buttons of getSceneActions(), for who only uses it
   * @returns {() => void} removes it
   */
  mirrorCard(entity, parent, isInScene = false) {
    const showValue = ({ target }) => {
      const row = target.closest(".port-row");
      if (!row) return;
      const { id, isOutput, name } = CardMirrors.findPort(row);
      const owner = this.world.entities.get(id), port = (isOutput ? owner?.outputs : owner?.inputs)?.get(name);
      if (port) this.showValueWindow(this._getPortTexts({ ...this._describePortOf(owner, isOutput, name), value: formatPortValue(port.value) }));
    };
    parent.addEventListener("click", showValue);
    const remove = this._mirrors.add(entity, parent, isInScene);
    return () => {
      parent.removeEventListener("click", showValue);
      remove();
    };
  }

  /** The picture on a card, or where showPictureIn() and mirrorCard() want it. */
  _refreshPreview(entity, { el, previewSlot: cardSlot }) {
    const spec = entity.renderCardPreview?.() ?? null;
    const key = spec ? spec.previewKey ?? JSON.stringify(spec) : "";
    const slots = this._mirrors.getPictureSlots(entity.id, cardSlot, Boolean(spec?.mount));
    const isElsewhere = !slots.includes(cardSlot);
    el.classList.toggle("is-in-window", isElsewhere);
    // A card that was made again meanwhile needs something of the same size
    if (isElsewhere && spec && !cardSlot.firstChild) cardSlot.append(this._buildPreviewEl(spec));
    for (const slot of slots) {
      if (slot.dataset.previewKey === key) continue;
      const previewEl = this._buildPreviewEl(spec, entity);
      slot.replaceChildren(...(previewEl ? [previewEl] : []));
      slot.dataset.previewKey = key;
      // Lets an entity keep the element and repaint it itself (EGP canvas)
      if (previewEl) spec.mount?.(previewEl, { entity, world: this.world, view: this });
    }
  }

  /** The line between the connectors of a card and one that is or was docked there, "": one of them is not there yet. */
  _drawLink(hostId, dockedId, attributes, className = "") {
    const ids = [hostId, dockedId];
    if (!ids.every((id) => this.cardEls.has(id) && this.world.nodes.has(id))) return "";
    const [host, docked] = ids.map((id) => this._getConnector(id));
    const isNear = Math.hypot(docked.x - host.x, docked.y - host.y) <= 40;
    const d = isNear
      ? `M ${host.x} ${host.y} L ${docked.x} ${docked.y}`
      : this._bezier(host.x, host.y, docked.x, docked.y, host.direction, docked.direction);
    return `<path class="plug-link-path ${isNear ? "is-docked" : "is-detached"} ${className}" ${attributes} d="${d}" />`;
  }

  /** The wires between ports that are shown. @returns {import("./boards/board_traces.js").ShownWire[]} */
  _getShownWires() {
    const toArea = this._createAreaMapper();
    const shown = [];
    for (const { id, fromId, fromPort, toId, toPort } of this.world.wires.values()) {
      const src = this.world.entities.get(fromId);
      if (!src || !this.world.entities.has(toId)) continue;
      const start = this._getPortCenter(fromId, "out", fromPort, toArea);
      const end = this._getPortCenter(toId, "in", toPort, toArea);
      if (!start || !end) continue;
      start.direction = this._getPortDirection(fromId, true);
      end.direction = this._getPortDirection(toId, false);
      shown.push({ id, fromId, fromPort, toId, type: toPortTypeId(src.outputs.get(fromPort)?.type, "n"), start, end });
    }
    return shown;
  }

  /** Cards have moved or look different: looks where the ends of all wires are now. */
  redrawWires() {
    if (!this._wiresLayer) return;
    cancelAnimationFrame(this._wireRafId);
    this._wireRafId = 0;
    this._cableLayer.update();
    const paths = [];

    const wires = this._getShownWires();
    this._offScreenCards.measure();
    this._updateOffScreenCards();
    const traces = this._boardTraces.update(wires);
    for (const { id, type, start, end } of wires) {
      if (traces.has(id)) continue;
      const d = this._bezier(start.x, start.y, end.x, end.y, start.direction, end.direction);
      paths.push(`<path class="wire-path wire-type--${this._esc(type)}" data-wire-id="${this._esc(id)}" d="${d}" />`);
    }

    for (const { id, socketId, plugId } of this.world.plugLinks.values()) {
      paths.push(this._drawLink(socketId, plugId, `data-plug-link-id="${this._esc(id)}"`));
    }
    for (const { host, linked, type } of this._linkDocks.getLinks()) {
      paths.push(this._drawLink(host.id, linked.id, `data-linked-id="${this._esc(linked.id)}"`, `plug-link-path--${type}`));
    }

    this._wirePaths = paths.join("");
    this._showWires();
  }

  /** The wires, and what goes with the values: beams and hints. */
  _showWires() {
    const markup = drawBeams([...this._beamKnobs.values()]) + this._wirePaths;
    if (markup !== this._wiresMarkup) this._replaceWires(markup);
    this._updatePortHint(); // its card may have moved
    for (const hint of this._wireHints) hint.update();
  }

  _replaceWires(markup) {
    this._wiresMarkup = markup;
    for (const n of Array.from(this._wiresLayer.children)) {
      if (![this._draftPath, this._snapGuide, this._blockedGuide].includes(n)) {
        n.remove();
      }
    }
    if (markup) {
      this._wiresLayer.insertAdjacentHTML("afterbegin", markup);
    }
  }

  _esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}