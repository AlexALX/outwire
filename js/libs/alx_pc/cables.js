// js/libs/alx_pc/cables.js
// Ropes that hold plugs, an extension that Wiremod does not have. As in the game a rope is a constraint of the world.
// - A cable is a rope between two plugs. In the game the player would wire every output of one plug to the same input of
//   the other one. Here the rope does that by itself, and it also passes on the cells that somebody writes into the socket
//   of a plug.
// - A cord is a rope between a plug and a socket, for a keyboard or a speaker whose cable cannot be taken off: nothing else
//   can be plugged into that socket, and it has everything that the plug at the other end has. In the game such a plug hangs
//   on the keyboard itself and is wired to its chip.

import { canHaveCable } from "./connector_types.js";

const PLUG_CLASS = "gmod_wire_plug";
const SOCKET_CLASS = "gmod_wire_socket";
const ROPE = "Rope"; // type of the constraint

/** In units of the world. A rope that is longer than the way hangs down. The longest one goes from corner to corner of a map. */
export const ROPE_LENGTH = Object.freeze({ min: 200, max: 56756, usual: 2000 });

/** How far apart the ends of a rope can be, in its lengths: it gives way a bit and is a smooth line then. */
export const ROPE_STRETCH = 1.1;

// Pixels between the two ends of a new rope
const PLUG_DISTANCE = Object.freeze({ x: 290, y: 16 });
const CORD_DISTANCE = Object.freeze({ x: 440, y: 23 });

function normalizeLength(length) {
  const number = Number(length ?? ROPE_LENGTH.usual);
  if (!Number.isFinite(number)) return ROPE_LENGTH.usual;
  return Math.round(Math.max(ROPE_LENGTH.min, Math.min(ROPE_LENGTH.max, number)));
}

/** "#rrggbb", or "" for the usual color of its connectors. It ends up in the markup of the page. */
const normalizeColor = (color) => (/^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : "");

const normalizeLook = ({ color, length }) => ({ color: normalizeColor(color), length: normalizeLength(length) });

/** The input that gets what comes out of the other plug. */
const toInputName = (output) => (output === "Out" ? "In" : output);

const isPlug = (entity) => entity?.className === PLUG_CLASS;
const isSocket = (entity) => entity?.className === SOCKET_CLASS;

/** What a rope looks like. @typedef {{ color: string, length: number }} RopeLook */
/**
 * The constraint of a cable or a cord, see js/world/constraints.js. The first entity is always a plug.
 * @typedef {{ id: number, ents: [object, object] } & RopeLook} Rope
 */

/** Is this rope a cord? Otherwise it is a cable. */
export const isCord = ({ ents }) => isSocket(ents[1]);

export class Cables {
  #world;
  #byEnd = new Map(); // id of a plug or a socket -> its rope

  /** @param {object} world the circuit, see js/circuit/circuit_world.js */
  constructor(world) {
    this.#world = world;
    const { onAdd, onChange, onRemove } = world.constraintGraph;
    onAdd.add((rope) => this.#add(rope));
    onChange.add((rope) => this.#has(rope) && world.emit({ type: "cable:changed", rope }));
    onRemove.add((rope) => this.#has(rope) && this.#remove(rope));
  }

  /** @returns {Rope[]} */
  getAll() {
    return [...new Set(this.#byEnd.values())];
  }

  /** The rope of a plug or a socket, null: it has none. */
  get(id) {
    return this.#byEnd.get(id) ?? null;
  }

  /** What is at the other end of the rope: a plug, or the socket of a cord. Null: there is no rope. */
  getPartner(endId) {
    return this.get(endId)?.ents.find(({ id }) => id !== endId) ?? null;
  }

  /** The plug at the other end of a cable, null: there is none. */
  getOther(plugId) {
    const rope = this.get(plugId);
    return rope && !isCord(rope) ? this.getPartner(plugId) : null;
  }

  /** The plug on the cord of a socket, null: it has no cord. */
  getCordPlug(socketId) {
    const partner = this.getPartner(socketId);
    return partner && isSocket(this.#world.entities.get(socketId)) ? partner : null;
  }

  /** Can a plug or a socket get a rope? It has only one, boards have none, and a cord takes the place of what is plugged in. */
  canHaveRope(entity) {
    if (!isPlug(entity) && !(isSocket(entity) && !entity.linkedPlugId)) return false;
    return !this.#byEnd.has(entity.id) && canHaveCable(entity.config.connector);
  }

  /** Two plugs of the same kind can be the ends of a cable, a plug and a socket that fit together those of a cord. */
  canConnect(first, second) {
    const [plug, other] = isPlug(first) ? [first, second] : [second, first];
    if (plug === other || !isPlug(plug) || ![plug, other].every((end) => this.canHaveRope(end))) return false;
    if (isSocket(other) && plug.config.socketKey !== other.config.socketKey) return false;
    return plug.config.arrayInput === other.config.arrayInput && plug.config.connector === other.config.connector;
  }

  /**
   * Makes a cable of two plugs, or a cord of a plug and a socket.
   * @param {Partial<RopeLook>} [look]
   * @returns {Rope|null} null: they do not fit
   */
  connect(plugId, otherId, { color, length } = {}) {
    const ends = [plugId, otherId].map((id) => this.#world.entities.get(id));
    return this.canConnect(...ends) ? this.#world.constraintGraph.addConstraint(ROPE, ...ends, { color, length }) : null;
  }

  /**
   * Makes a plug for a rope: on the canvas it is only the end of the rope, as soon as it has one.
   * @param {object} config settings of the plug
   * @param {{ position: object, side: string, cardView?: string }} node properties of its node
   */
  spawnPlug(config, node) {
    return this.#world.spawnEntity(PLUG_CLASS, { config: { ...config }, node: { cardView: "minimal", ...node } });
  }

  /**
   * Makes a new cable with two plugs of its own.
   * @param {{ x: number, y: number }} position of the left plug
   * @param {object} [config] settings of the plugs
   * @returns {Promise<object[]>} the plugs
   */
  async create({ x, y }, config = {}) {
    const plugs = [
      await this.spawnPlug(config, { position: { x, y }, side: "left" }),
      await this.spawnPlug(config, { position: { x: x + PLUG_DISTANCE.x, y: y + PLUG_DISTANCE.y }, side: "right" })
    ];
    this.connect(...plugs.map(({ id }) => id));
    return plugs;
  }

  /**
   * Makes a new socket with a cord.
   * @param {{ x: number, y: number }} position of the socket
   * @returns {Promise<object[]>} the socket and the plug
   */
  async createCord({ x, y }) {
    const socket = await this.#world.spawnEntity(SOCKET_CLASS, { node: { position: { x, y } } });
    const plug = await this.spawnPlug({}, { position: { x: x + CORD_DISTANCE.x, y: y + CORD_DISTANCE.y }, side: "right" });
    this.connect(plug.id, socket.id);
    return [socket, plug];
  }

  /** @param {Partial<RopeLook>} look */
  setLook(id, look) {
    const rope = this.get(id);
    if (!rope) return;
    const next = normalizeLook({ ...rope, ...look });
    if (next.color !== rope.color || next.length !== rope.length) this.#world.constraintGraph.changeConstraint(rope, next);
  }

  /** Takes the rope away. Both ends stay, and what the rope has brought is gone. */
  disconnect(id) {
    const rope = this.get(id);
    if (rope) this.#world.constraintGraph.removeConstraint(rope);
  }

  #has(rope) {
    return this.#byEnd.get(rope.ent1?.id) === rope;
  }

  #add(rope) {
    if (rope.type !== ROPE || !this.canConnect(rope.ent1, rope.ent2)) return;
    // Whoever has made it
    const ents = isPlug(rope.ent1) ? [rope.ent1, rope.ent2] : [rope.ent2, rope.ent1];
    Object.assign(rope, normalizeLook(rope), { ent1: ents[0], ent2: ents[1], ents });
    for (const { id } of ents) this.#byEnd.set(id, rope);
    this.sync(rope);
    this.#world.emit({ type: "cable:added", rope });
  }

  #remove(rope) {
    const inputs = [...this.#getInputs(rope)];
    for (const { id } of rope.ents) this.#byEnd.delete(id);
    for (const [id, name] of inputs) this.#world.clearInput(id, name);
    if (isCord(rope)) rope.ents[1].resetValues();
    this.#world.emit({ type: "cable:removed", rope });
  }

  /** Both ends get what is at the other one now. */
  sync(rope) {
    for (const [id, name] of [...this.#getInputs(rope)]) this.passToInput(id, name);
    if (!isCord(rope)) return;
    const [plug, socket] = rope.ents;
    for (const [name, { value }] of plug.outputs) if (socket.inputs.has(toInputName(name))) socket.setOutput(name, value);
  }

  /** An input of a plug gets what the rope brings, unless the user has wired it: that counts more. */
  passToInput(plugId, name) {
    if (this.#world.getInputWire(plugId, name)) return;
    this.#world.entities.get(plugId)?.triggerInput(name, this.getInputValue(plugId, name), this.#world);
  }

  /** The inputs that a rope brings something to: [id of the plug, name]. */
  * #getInputs(rope) {
    for (const { id, inputs } of isCord(rope) ? [rope.ents[0]] : rope.ents) {
      for (const name of inputs.keys()) if (!this.#world.getInputWire(id, name)) yield [id, name];
    }
  }

  /** What the output of a plug goes to by its cable: { toId, toPort }, or null. */
  getTarget(plugId, output) {
    const other = this.getOther(plugId);
    const toPort = toInputName(output);
    // An input has only one wire, and the one that the user has made counts more
    if (!other?.inputs.has(toPort) || this.#world.getInputWire(other.id, toPort)) return null;
    return { toId: other.id, toPort };
  }

  /** What an input of a plug gets by its rope, undefined: nothing. The inputs of a socket with a cord are those of its plug. */
  getInputValue(plugId, input) {
    const rope = this.get(plugId);
    if (!rope) return undefined;
    const partner = this.getPartner(plugId);
    if (isCord(rope)) return isSocket(partner) ? partner.inputs.get(input)?.value : undefined;
    return partner.outputs.get(input === "In" ? "Out" : input)?.value;
  }

  /**
   * What the rope brings from one of its ends to the other one now, also zeros.
   * @returns {[string, any][]} names of the ports where it comes out, and the values
   */
  getSentValues(endId) {
    const [from, to] = [this.#world.entities.get(endId), this.getPartner(endId)];
    if (!to) return [];
    if (isSocket(to)) {
      return [...from.outputs].filter(([name]) => to.inputs.has(toInputName(name))).map(([name, { value }]) => [name, value]);
    }
    return [...to.inputs.keys()].filter((name) => !this.#world.getInputWire(to.id, name))
      .map((name) => [name, this.getInputValue(to.id, name)]);
  }

  /** The wires that all cables stand for, as those in CircuitWorld.wires but without an id. */
  * getWires() {
    for (const { id: fromId, outputs } of this.getAll().flatMap(({ ents }) => ents)) {
      for (const fromPort of outputs.keys()) {
        const target = this.getTarget(fromId, fromPort);
        if (target) yield { fromId, fromPort, ...target };
      }
    }
  }
}
