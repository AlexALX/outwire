// js/ui/nodes/canvas/link_docks.js
// Cards beside those that they are linked to, like two pieces of a puzzle: Satellite Dishes at Data Transferers, Starfall screens and
// HUDs at their chips. That is only an easy way to link them: as in the game what is linked can stand anywhere.

import { getOppositeSide } from "../../../circuit/circuit_node.js";
import { WireDataSatelliteDishEntity } from "../../../entities/gmod_wire_data_satellitedish.js";
import { WireDataTransfererEntity } from "../../../entities/gmod_wire_data_transferer.js";
import { StarfallComponentEntity } from "../../../entities/starfall_component.js";
import { StarfallProcessorEntity } from "../../../entities/starfall_processor.js";
import { LINK_GAP } from "../cables/connector_shapes.js";

const SNAP_DISTANCE = 72; // as sockets have it by default
const TOLERANCE = 2;

/**
 * Kinds of links: one host can have many linked cards, and each of these only one host.
 * type: of their connectors, see connector_shapes.js. columnHeight: several cards stand one below the other.
 */
const KINDS = Object.freeze([
  {
    type: "dish", Linked: WireDataSatelliteDishEntity, Host: WireDataTransfererEntity, columnHeight: 600,
    getHost: (dish) => dish.transmitter,
    setHost: (dish, host) => (host ? dish.linkTo(host) : dish.unlink())
  },
  {
    type: "starfall", Linked: StarfallComponentEntity, Host: StarfallProcessorEntity, columnHeight: 2600, // screens are big
    getHost: (component) => component.link,
    setHost: (component, host) => component.linkTo(host)
  }
]);

const findKind = (entity) => KINDS.find(({ Linked }) => entity instanceof Linked);

/** The type of the connector of such a card, null: it is no such card. */
export const getLinkType = (entity) => KINDS.find(({ Linked, Host }) => entity instanceof Linked || entity instanceof Host)?.type ?? null;

/** Is it a card that can be linked to others, and not the one that they are linked to? */
export const isLinkable = (entity) => Boolean(findKind(entity));

export class LinkDocks {
  #world;
  #getCardBox;

  /**
   * @param {object} options
   * @param {import("../../../circuit/circuit_world.js").CircuitWorld} options.world
   * @param {(id: string) => { x: number, y: number, width: number, height: number }} options.getCardBox
   */
  constructor({ world, getCardBox }) {
    this.#world = world;
    this.#getCardBox = getCardBox;
  }

  /** Can its card click onto another one? Only with a connector, which Starfall cards do not have from the start. */
  isDockable(entity) {
    return isLinkable(entity) && Boolean(this.#getSide(entity));
  }

  /** What an entity is linked to, wherever it stands, or null. */
  getLinked(entity) {
    return findKind(entity)?.getHost(entity) ?? null;
  }

  /** All links between two connectors: [{ linked, host, isDocked, type }] */
  getLinks() {
    const links = [];
    for (const linked of this.#world.entities.values()) {
      const host = this.getLinked(linked);
      if (!host || !this.#getSide(linked) || !this.#getSide(host)) continue;
      links.push({ linked, host, isDocked: this.#isDocked(linked, host), type: findKind(linked).type });
    }
    return links;
  }

  /** The cards that stand at this one and are linked to it. They move together with it. */
  getDocked(host) {
    return this.getLinks().filter((link) => link.isDocked && link.host === host).map(({ linked }) => linked);
  }

  /** The entity that this one is linked to and stands at, or null. */
  getHost(linked) {
    const host = this.getLinked(linked);
    return host && this.#isDocked(linked, host) ? host : null;
  }

  /** Left edge of a card at its host. */
  getColumn(host, linked) {
    const { x, width } = this.#getCardBox(host.id);
    return this.#getSide(host) === "left" ? x - LINK_GAP - this.#getCardBox(linked.id).width : x + width + LINK_GAP;
  }

  /** They can stand anywhere beside it, so only the host itself counts. */
  getRow(host) {
    return this.#getCardBox(host.id).y;
  }

  #getSide({ id }) {
    return this.#world.nodes.get(id)?.connectorSide ?? null;
  }

  #isDocked(linked, host) {
    const side = this.#getSide(linked), hostSide = this.#getSide(host);
    if (!side || !hostSide || side !== getOppositeSide(hostSide)) return false;
    const { x, y } = this.#getCardBox(linked.id);
    const below = y - this.#getCardBox(host.id).y;
    return Math.abs(x - this.getColumn(host, linked)) <= TOLERANCE && below >= -TOLERANCE && below <= findKind(linked).columnHeight;
  }

  /** The place for a card at a host: at its top, or below those that are there already. */
  getPlace(host, linked) {
    const { height } = this.#getCardBox(linked.id);
    let { y } = this.#getCardBox(host.id);
    const others = this.getDocked(host)
      .filter((other) => other !== linked)
      .map((other) => this.#getCardBox(other.id))
      .sort((a, b) => a.y - b.y);
    for (const other of others) {
      if (other.y < y + height + LINK_GAP && y < other.y + other.height + LINK_GAP) y = other.y + other.height + LINK_GAP;
    }
    return { x: this.getColumn(host, linked), y };
  }

  /** The host that a card clicks onto when it is dropped here, null: none of its kind is near. */
  findHost(linked, { x, y }) {
    const { Host } = findKind(linked);
    const near = [...this.#world.entities.values()]
      .filter((entity) => entity instanceof Host && this.#getSide(entity))
      .map((host) => ({ host, place: this.getPlace(host, linked) }))
      .map(({ host, place }) => ({ host, distance: Math.hypot(x - place.x, y - place.y) }))
      .filter(({ distance }) => distance <= SNAP_DISTANCE)
      .sort((a, b) => a.distance - b.distance);
    return near[0]?.host ?? null;
  }

  /** @returns {boolean} are they linked now? */
  link(linked, host) {
    findKind(linked).setHost(linked, host);
    return this.getLinked(linked) === host;
  }

  unlink(linked) {
    findKind(linked)?.setHost(linked, null);
  }
}
