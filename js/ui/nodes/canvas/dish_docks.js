// js/ui/nodes/canvas/dish_docks.js
// Satellite Dishes beside the Data Transferers that they receive for, like two pieces of a puzzle. That is only an
// easy way to link them: as in the game a linked dish can stand anywhere.

import { getOppositeSide } from "../../../circuit/circuit_node.js";
import { WireDataSatelliteDishEntity } from "../../../entities/gmod_wire_data_satellitedish.js";
import { WireDataTransfererEntity } from "../../../entities/gmod_wire_data_transferer.js";
import { DISH_GAP } from "../cables/connector_shapes.js";

const SNAP_DISTANCE = 72; // as sockets have it by default
const TOLERANCE = 2;
const COLUMN_HEIGHT = 600; // several dishes stand one below the other

export const isDish = (entity) => entity instanceof WireDataSatelliteDishEntity;

export class DishDocks {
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

  /** All dishes that are linked: [{ dish, host, isDocked }] */
  getLinks() {
    return [...this.#world.entities.values()]
      .filter((entity) => isDish(entity) && entity.transmitter)
      .map((dish) => ({ dish, host: dish.transmitter, isDocked: this.#isDocked(dish) }));
  }

  /** The dishes that stand at a Transferer and are linked to it. They move together with it. */
  getDocked(host) {
    return this.getLinks().filter((link) => link.isDocked && link.host === host).map(({ dish }) => dish);
  }

  /** The Transferer that a dish is linked to and stands at, or null. */
  getHost(dish) {
    return isDish(dish) && dish.transmitter && this.#isDocked(dish) ? dish.transmitter : null;
  }

  /** Left edge of a dish at a Transferer. */
  getColumn(host, dish) {
    const { x, width } = this.#getCardBox(host.id);
    return this.#getSide(host) === "left" ? x - DISH_GAP - this.#getCardBox(dish.id).width : x + width + DISH_GAP;
  }

  /** They can stand anywhere beside it, so only the Transferer itself counts. */
  getRow(host) {
    return this.#getCardBox(host.id).y;
  }

  #getSide(entity) {
    return this.#world.nodes.get(entity.id).connectorSide;
  }

  #isDocked(dish) {
    const host = dish.transmitter;
    if (this.#getSide(dish) !== getOppositeSide(this.#getSide(host))) return false;
    const { x, y } = this.#getCardBox(dish.id);
    const below = y - this.#getCardBox(host.id).y;
    return Math.abs(x - this.getColumn(host, dish)) <= TOLERANCE && below >= -TOLERANCE && below <= COLUMN_HEIGHT;
  }

  /** The place for a dish at a Transferer: at its top, or below the dishes that are there already. */
  getPlace(host, dish) {
    const { height } = this.#getCardBox(dish.id);
    let { y } = this.#getCardBox(host.id);
    const others = this.getDocked(host)
      .filter((other) => other !== dish)
      .map((other) => this.#getCardBox(other.id))
      .sort((a, b) => a.y - b.y);
    for (const other of others) {
      if (other.y < y + height + DISH_GAP && y < other.y + other.height + DISH_GAP) y = other.y + other.height + DISH_GAP;
    }
    return { x: this.getColumn(host, dish), y };
  }

  /** The Transferer that a dish clicks onto when its card is dropped here, null: none is near. */
  findHost(dish, { x, y }) {
    const near = [...this.#world.entities.values()]
      .filter((entity) => entity instanceof WireDataTransfererEntity)
      .map((host) => ({ host, place: this.getPlace(host, dish) }))
      .map(({ host, place }) => ({ host, distance: Math.hypot(x - place.x, y - place.y) }))
      .filter(({ distance }) => distance <= SNAP_DISTANCE)
      .sort((a, b) => a.distance - b.distance);
    return near[0]?.host ?? null;
  }

  link(dish, host) {
    return dish.linkTo(host);
  }
}
