// js/ui/nodes/canvas/plug_docks.js
// Where the card of a plug stands when it is in a socket. LinkDocks does the same for Satellite Dishes and Starfall screens.

import { getOppositeSide } from "../../../circuit/circuit_node.js";
import { CONNECTOR_GAP } from "../cables/connector_shapes.js";

const UNPLUG_DISTANCE = 110; // a plug farther than this from its place is pulled out
const UNPLUG_DISTANCE_CABLE = 60; // the same for the end of a cable, which is much smaller than a card

export class PlugDocks {
  #world;
  #getCardBox;

  /**
   * @param {object} options
   * @param {import("../../../circuit/circuit_world.js").CircuitWorld} options.world
   * @param {(id: string) => object} options.getCardBox see ReteWorldView.getCardBox()
   */
  constructor({ world, getCardBox }) {
    this.#world = world;
    this.#getCardBox = getCardBox;
  }

  /** Left edge of a plug in this socket, it reaches exactly into it. */
  getColumn(socket, plug) {
    const { x, width } = this.#getCardBox(socket.id);
    return this.#getSide(socket) === "left" ? x - CONNECTOR_GAP - this.#getCardBox(plug.id).width : x + width + CONNECTOR_GAP;
  }

  /** Top edge of a plug in this socket. */
  getRow(socket, plug) {
    const { y, connectorY } = this.#getCardBox(socket.id);
    const own = this.#getCardBox(plug.id);
    return own.isCableEnd ? y + connectorY - own.connectorY : y;
  }

  getPlace(socket, plug) {
    return { x: this.getColumn(socket, plug), y: this.getRow(socket, plug) };
  }

  #getSide(entity) {
    return this.#world.nodes.get(entity.id).connectorSide;
  }

  #getDistance(socket, plug, { x, y }) {
    const place = this.getPlace(socket, plug);
    return Math.hypot(x - place.x, y - place.y);
  }

  /** Whether a plug is too far away from its socket to stay in it. */
  isFar(plug) {
    const socket = this.#world.entities.get(plug.linkedSocketId);
    const own = this.#getCardBox(plug.id);
    return this.#getDistance(socket, plug, own) > (own.isCableEnd ? UNPLUG_DISTANCE_CABLE : UNPLUG_DISTANCE);
  }

  /** The socket that a plug is in and stands at, or null. */
  getHost(plug) {
    const socket = this.#world.entities.get(plug.linkedSocketId);
    if (!socket || this.#getSide(plug) !== getOppositeSide(this.#getSide(socket))) return null;
    return this.isFar(plug) ? null : socket;
  }

  /** The plug that stands at a socket, as a list. */
  getDocked(socket) {
    const plug = this.#world.entities.get(socket.linkedPlugId);
    return plug && this.getHost(plug) ? [plug] : [];
  }

  /** How far a plug is from its place in this socket. */
  getWay(socket, plug) {
    return this.#getDistance(socket, plug, this.#world.nodes.get(plug.id).position);
  }

  /**
   * The socket that a plug clicks into when its card is dropped here, null: none is near.
   * @param {(plug: object, socket: object) => boolean} [canMeet] false: not these two
   */
  findHost(plug, place, canMeet = () => true) {
    const near = [...this.#world.entities.values()]
      .filter((entity) => entity.className === "gmod_wire_socket" && entity.canLink(plug))
      .map((socket) => ({ socket, distance: this.#getDistance(socket, plug, place) }))
      .filter(({ socket, distance }) => distance <= socket.config.attachRange && canMeet(plug, socket))
      .sort((a, b) => a.distance - b.distance);
    return near[0]?.socket ?? null;
  }

  /**
   * The free plug that a socket takes when its card is dropped where it is now, null: none is near. As in
   * ENT:GetClosestPlug() it has to be the nearest one for the socket and the socket the nearest one for it.
   * @param {(plug: object, socket: object) => boolean} [canMeet] see findHost()
   */
  findPlug(socket, canMeet = () => true) {
    const near = [...this.#world.entities.values()]
      .filter((entity) => entity.className === "gmod_wire_plug" && socket.canLink(entity))
      .map((plug) => ({ plug, place: this.#world.nodes.get(plug.id).position }))
      .map(({ plug, place }) => ({ plug, place, distance: this.#getDistance(socket, plug, place) }))
      .filter(({ plug, distance }) => distance <= socket.config.attachRange && canMeet(plug, socket))
      .sort((a, b) => a.distance - b.distance);
    return near.length && this.findHost(near[0].plug, near[0].place, canMeet) === socket ? near[0].plug : null;
  }

  link(plug, socket) {
    return Boolean(this.#world.linkPlug(socket.id, plug.id));
  }
}
