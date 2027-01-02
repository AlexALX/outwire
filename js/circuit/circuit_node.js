// js/circuit/circuit_node.js
// A node is what the user sees and arranges on the canvas. It has properties of its own, which
// are only about the page. The work is done by the entity in it, and that one does not know
// about its node: it is only told where it stands in the 3D world. A node can do without an entity.

import { normalizeHexColor } from "../libs/hex_color.js";

const DEFAULT_COORDINATE = 120;

// The 3D world is the canvas seen from above. The scale leaves enough room for the biggest disc
// (radius 104) between two cards, so that a beam or a CD Lock does not reach a neighbour
export const UNITS_PER_PIXEL = 2;
const PLACE_HEIGHT = 64; // the same for everything, and nothing stands in the origin of the map
const PLACE_LIMIT = 16000; // the map ends at 16384 units, see js/world/entities.js

const clampPlace = (value) => Math.max(-PLACE_LIMIT, Math.min(PLACE_LIMIT, value));

/** The place in the 3D world, in units, of a point on the canvas. Down on the canvas is back on the map. */
export const toWorldPlace = ({ x, y }) => [clampPlace(x * UNITS_PER_PIXEL), clampPlace(-y * UNITS_PER_PIXEL), PLACE_HEIGHT];
/** The point on the canvas that a place in the 3D world is above of. */
export const toCanvasPoint = ([x, y]) => ({ x: x / UNITS_PER_PIXEL, y: -y / UNITS_PER_PIXEL });

/** How much of a card is shown: all ports, the used ones or none. The first one is the default. */
export const CARD_VIEW_IDS = Object.freeze(["full", "compact", "minimal"]);

/** A known view, also for damaged or missing values in blueprints. */
export function normalizeCardView(view) {
  return CARD_VIEW_IDS.includes(view) ? view : CARD_VIEW_IDS[0];
}

/** The edge of a card where another one has to stand to fit to this one. */
export const getOppositeSide = (side) => (side === "left" ? "right" : "left");

/** Coordinates end up in SVG/HTML markup, so they must always be finite numbers. */
function normalizeCoordinate(value) {
  const number = Number(value ?? DEFAULT_COORDINATE);
  return Number.isFinite(number) ? number : DEFAULT_COORDINATE;
}

/** A valid place on the canvas of anything. */
export const normalizePosition = (value) => ({ x: normalizeCoordinate(value?.x), y: normalizeCoordinate(value?.y) });

const SCENE_LIMIT = 100000; // units, nobody finds anything so far away

/**
 * Where something stands in the scene, null: it is not there. x, y: its left top corner, how high it is follows from its width.
 * @returns {{ x: number, y: number, width: number }|null}
 */
function normalizeScenePlace(value) {
  const [x, y, width] = ["x", "y", "width"].map((key) => Number(value?.[key] ?? NaN));
  if (![x, y].every((number) => Math.abs(number) <= SCENE_LIMIT) || !(width >= 8 && width <= SCENE_LIMIT)) return null;
  return Object.freeze({ x, y, width });
}

const getText = (value) => (typeof value === "string" ? value : "");

/**
 * @returns {{ pos: number[], angles: number[], id: string, base: string, file: string }|null} in units and degrees, null: it does not come from the game.
 *   id: what it was called in the dupe, base: the same of what it lies on, which can be a prop without a card. file: which dupe that was, see
 *   dupe_file.js. "": nobody knows
 */
function normalizeGamePlace(value) {
  const [pos, angles] = [value?.pos, value?.angles].map((list) => (Array.isArray(list) ? list.slice(0, 3).map(Number) : []));
  if (![pos, angles].every((list) => list.length === 3 && list.every(Number.isFinite))) return null;
  return Object.freeze({ pos: Object.freeze(pos), angles: Object.freeze(angles), id: getText(value.id), base: getText(value.base), file: getText(value.file) });
}

/**
 * Properties of every node: name -> function that makes a valid value of anything, and the
 * default one of undefined. Blueprints save whatever is listed here.
 */
const NODE_PROPS = Object.freeze({
  /** Left top corner of the card on the canvas, in pixels. Cards inside of another card ignore it. */
  position: normalizePosition,
  /** Only for the page, E2 does not see it. "": the node is called like its entity. */
  name: (value) => (typeof value === "string" ? value.trim() : ""),
  /** "#rrggbb" of its card. "": the usual one of its component. Its entity gets it too, see CircuitWorld.updateNode(). */
  color: normalizeHexColor,
  /** How much of the card is shown, see CARD_VIEW_IDS. */
  cardView: normalizeCardView,
  /** The edge with the connector of a plug, a socket..., "left" or "right". "": the usual one of its entity. */
  side: (value) => (value === "left" || value === "right" ? value : ""),
  /** Shows the connector of an entity with `static hasOptionalConnector`: Starfall chips, screens and HUDs.
   *  CircuitWorld sets it for whatever is linked. */
  linkConnector: (value) => value === true,
  /** "right": the laser or the dish of an entity with beams stands at the right corner of its card, and so does the entity. */
  beamSide: (value) => (value === "right" ? value : ""),
  /** The id of the board that the card stands on, see boards.js. "": none, or nobody has looked yet. */
  board: (value) => (typeof value === "string" ? value : ""),
  /** Its place in the scene of the circuit, see js/ui/nodes/scene/scene.js. */
  scene: normalizeScenePlace,
  /** Where its entity stood in the game, if it comes from a dupe. Nothing moves there. */
  gamePlace: normalizeGamePlace
});

export class CircuitNode {
  /**
   * @param {object} options
   * @param {string} options.id
   * @param {object|null} [options.entity]
   * @param {{ x: number, y: number }} [options.anchor] where the entity stands, from the corner of the card
   * @param {{ x: number, y: number }|null} [options.rightAnchor] the same for beamSide "right"
   * @param {object} [options.props] see NODE_PROPS
   */
  constructor({ id, entity = null, anchor = { x: 0, y: 0 }, rightAnchor = null, props = {} }) {
    this.id = id;
    this.entity = entity;
    this.leftAnchor = anchor;
    this.rightAnchor = rightAnchor;
    for (const [key, normalize] of Object.entries(NODE_PROPS)) this[key] = normalize(props?.[key]);
  }

  /** Changes the given properties, the other ones stay. */
  setProps(props) {
    for (const [key, normalize] of Object.entries(NODE_PROPS)) {
      if (Object.hasOwn(props, key)) this[key] = normalize(props[key]);
    }
  }

  /** The position and whatever is not the default value, the constructor takes them back. */
  getSavedProps() {
    const saved = Object.entries(NODE_PROPS).filter(([key, normalize]) => this[key] !== normalize(undefined));
    return Object.fromEntries(saved.map(([key]) => [key, this[key]]));
  }

  /** Where the entity stands, from the left top corner of the card. */
  get anchor() {
    return (this.beamSide === "right" && this.rightAnchor) || this.leftAnchor;
  }

  /** Where the entity stands in the 3D world: [x, y, z] in units. */
  getWorldPlace() {
    return toWorldPlace({ x: this.position.x + this.anchor.x, y: this.position.y + this.anchor.y });
  }

  /** The edge of the card that has the connector: "left" or "right", null: it has none, or nobody has added it. */
  get connectorSide() {
    const { connectorSide: usual = null, hasOptionalConnector = false } = this.entity?.constructor ?? {};
    if (hasOptionalConnector && !this.linkConnector) return null;
    return usual && (this.side || usual);
  }

  /** Its own name or else the one of the entity, which for an E2 chip is its @name. */
  get displayName() {
    return this.name || this.entity?.getTipName() || this.id;
  }

  /** Its name and the number of its entity apart, for lists: several can have the same name, and some names end with the number. */
  get nameParts() {
    const { displayName, entity } = this;
    if (!entity) return { name: displayName, number: "" };
    const number = `[${entity.entIndex}]`;
    return { name: displayName.endsWith(` ${number}`) ? displayName.slice(0, -number.length - 1) : displayName, number };
  }

  get numberedName() {
    const { name, number } = this.nameParts;
    return number ? `${name} ${number}` : name;
  }
}
