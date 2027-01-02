import { canWireTypes, createDefaultValue } from "../wire/types.js";
import { getQuotas } from "../expression2/chip/quotas.js";
import { ConstraintGraph } from "../world/constraints.js";
import { setColor } from "../world/entity_methods.js";
import { removeSpawned } from "../world/spawned.js";
import { parseHexColor } from "../libs/hex_color.js";
import { Cables } from "../libs/alx_pc/cables.js";
import { Boards } from "./boards.js";
import { CircuitAccess } from "./circuit_access.js";
import { CircuitNode } from "./circuit_node.js";
import { createLabels, createPanels } from "./scene_marks.js";

// TriggerLimit of WireLib, for one port in one tick: wires in a circle come to an end
const MAX_OUTPUT_TRIGGERS = 8;
const MAX_INPUT_TRIGGERS = 9;

const SAME_COLUMN = 200; // pixels between the left edges of two cards, less than any of them is wide

/** The user paints the entity of a node, as with the Color tool of the game: E2 sees it, and may paint it in another color later. */
function paintEntity({ entity, color }) {
  if (entity.constructor.hasOwnColor) return;
  const { r, g, b } = parseHexColor(color || "#ffffff");
  setColor(entity, r, g, b);
}

// js/circuit/circuit_world.js
export class CircuitWorld {
  #targets = null; // wires by the id of the entity and the name of the output that they come from, null: not known yet
  #inputWires = null; // the wire of every input that has one, by "entity.port", null: not known yet
  #round = 0; // changes when the ports may trigger again, see #canTrigger()

  /**
   * With E2 it lives in the time of its world, otherwise somebody has to call step().
   * @param {Map<string, Function>} entityClasses by the class names of the game
   * @param {object} [options]
   * @param {{ registry: object, loadInclude: Function, includeCache?: Map }|null} [options.e2] what chips need:
   *   the functions of E2 with their world, from createCoreRegistry(), and how to get their include files,
   *   see readProgram(). Without it the circuit has no chips that run, and no 3D world unless one is given
   * @param {import("../starfallex/starfall.js").Starfall|null} [options.starfall] runs the Starfall chips, null: they only keep their code
   * @param {import("../wiremod/wiremod.js").Wiremod|null} [options.wiremod] runs the E2 chips with the original code, null: E2 of this project does it
   * @param {object|null} [options.playerInput] keyboard of the page for devices that the player uses
   */
  constructor(entityClasses, {
    e2 = null,
    starfall = null,
    wiremod = null,
    playerInput = null,
    entityWorld = e2?.registry.world.entities ?? null,
    localPlayer = e2?.registry.world.localPlayer ?? null,
    playerWorld = e2?.registry.world.players ?? null,
    constraintGraph = e2?.registry.world.constraints ?? new ConstraintGraph()
  } = {}) {
    this.entityClasses = entityClasses;
    this.e2 = e2;
    this.starfall = starfall;
    this.wiremod = wiremod;
    this.entityWorld = entityWorld;
    this.localPlayer = localPlayer; // player entity used as the "User" of input devices
    this.playerWorld = playerWorld; // player events (use, keys, ...) for the E2 player library
    this.constraintGraph = constraintGraph; // welds, ropes and other constraints seen by E2
    this.convars = e2?.registry.world.convars ?? null;
    this.getScreenSize = e2?.registry.world.getScreenSize ?? (() => [1280, 720]); // of the player
    this.playerInput = playerInput; // see platform/keyboard.js
    /** The message of the day is open or will come, see motd.js. The page gives its own function. @type {() => boolean} */
    this.isMessageOpen = () => false;
    this.entities = new Map(); // id -> BaseEntity
    this.nodes = new Map();    // id -> CircuitNode, the node of an entity has the same id
    this.wires = new Map();    // wireId -> { id, fromId, fromPort, toId, toPort }
    this.listeners = new Set();
    this.plugLinks = new Map();
    this.cables = new Cables(this);
    this.boards = new Boards((event) => this.emit(event)); // what cards lie on
    this.labels = createLabels((event) => this.emit(event)); // both are only in the scene
    this.panels = createPanels((event) => this.emit(event));
    /** The AdvDupe2 file that the circuit was made of, null: there is none. @type {import("./dupe/dupe_file.js").DupeFile|null} */
    this.dupeFile = null;
    this._seq = 1;
    if (entityWorld) entityWorld.circuit = new CircuitAccess(this); // for the libraries of E2
    e2?.registry.world.clock.onThink((deltaMs) => this.step(deltaMs));
  }

  /**
   * Changes what runs the E2 chips, all of them start again. Those with an error have it in lastError.
   * @param {import("../wiremod/wiremod.js").Wiremod|null} wiremod see the option of the constructor
   * @param {(done: number, total: number) => Promise<void>|void} [onProgress]
   */
  async setWiremod(wiremod, onProgress = () => {}) {
    if (wiremod === this.wiremod) return;
    const old = this.wiremod;
    this.wiremod = wiremod;
    const chips = [...this.entities.values()].filter((entity) => entity.changeRuntime);
    for (const entity of chips) entity.chip?.stop(); // no chip may hear of others that run in another way
    old?.close();
    if (this.e2) removeSpawned(this.e2.registry.world); // nobody would know any more which chip has made them
    for (const entity of this.entities.values()) entity.clearScreen?.();
    for (const [i, entity] of chips.entries()) {
      await onProgress(i, chips.length);
      await entity.changeRuntime(this).catch(() => {});
    }
    await this.#startOriginal([...this.entities.values()]); // a circuit can have screens without a chip
    this.propagateWires();
  }

  /** Lua starts if one of these entities has its class there. */
  async #startOriginal(entities) {
    if (!this.wiremod) return;
    if (this.e2) getQuotas(this.e2.registry); // their convars with our descriptions, before Lua makes them
    await this.wiremod.startFor(entities);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event) {
    if (event.type === "entity:linked") this.#showLink(event.entity); // before anybody draws it
    for (const fn of this.listeners) fn(event);
  }

  setDupeFile(file) {
    if (file === this.dupeFile) return;
    this.dupeFile = file;
    this.emit({ type: "dupe:changed", file });
  }

  /**
   * @param {object} [opts] options of the entity; node: properties of its node,
   *   oldIndex: the number that it had before it was removed, to get it back
   */
  async spawnEntity(className, { node: nodeProps, oldIndex = null, ...opts } = {}) {
    const Cls = this.entityClasses.get(className);
    if (!Cls) throw new Error(`Unknown entity class: ${className}`);
    if (this.getSingle(className)) throw new Error(`There can be only one: ${Cls.title}`);

    // One number for everything: "Wire Socket [5]" on the card, in the id and for E2
    const wanted = this.entities.has(`${className}_${oldIndex}`) ? null : oldIndex;
    const entIndex = this.entityWorld?.takeIndex(wanted) ?? wanted ?? this._seq++;
    const id = opts.id ?? `${className}_${entIndex}`;
    const node = new CircuitNode({ id, anchor: Cls.cardAnchor, rightAnchor: Cls.rightCardAnchor, props: nodeProps });
    const entity = new Cls({ worldOrigin: node.getWorldPlace(), ...opts, id, entIndex });
    node.entity = entity;
    if (node.color) paintEntity(node);
    this.entities.set(id, entity);
    this.nodes.set(id, node);
    entity.initialize(this);

    this.#startOriginal([entity]); // nobody waits for it: to start Lua takes more than a second
    if (this[Cls.runtime] && !opts.deferCompile) await entity.compile(this);

    this.emit({ type: "entity:added", entity });
    return entity;
  }

  /** The one of a class that can be there only once, see isSingle of BaseEntity. Null: there is none, or there can be several. */
  getSingle(className) {
    if (!this.entityClasses.get(className)?.isSingle) return null;
    return [...this.entities.values()].find((entity) => entity.className === className) ?? null;
  }

  removeEntity(entityId) {
    const entity = this.entities.get(entityId);
    if (!entity) return;

    for (const [wireId, w] of Array.from(this.wires.entries())) {
      if (w.toId === entityId) {
        this.#dropWire(wireId);
      } else if (w.fromId === entityId) {
        this.disconnect(wireId);
      }
    }

    this.unlinkPlugByEntityId(entityId);
    this.constraintGraph.removeAll(entity);

    entity.destroy(this);
    this.entities.delete(entityId);
    this.nodes.delete(entityId);

    this.emit({ type: "entity:removed", entityId });
  }

  /**
   * Changes properties of a node, see CircuitNode.
   * @param {{ isDragging?: boolean }} [options] isDragging: the card is still on its way. Its
   *   entity follows with the last call, or a disc would be caught by every CD Lock on the way. Entities
   *   with movesWhileDragged follow at once
   */
  updateNode(nodeId, props, { isDragging = false } = {}) {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    node.setProps(props);
    const { entity } = node;
    if (entity && "color" in props) paintEntity(node);
    // A part stands where its contraption does
    const isMoved = !isDragging || entity?.constructor.movesWhileDragged;
    if (entity && !entity.hostNodeId && isMoved) entity.moveTo(node.getWorldPlace());
    this.emit({ type: "node:changed", node, props });
  }

  /** Gives an entity the name that E2 sees, or takes it away (null). */
  setWireName(entityId, name) {
    const node = this.nodes.get(entityId);
    if (!node?.entity) return;
    node.entity.wireName = name;
    this.emit({ type: "entity:renamed", node });
  }

  /** Puts an entity that has left a contraption next to its card. */
  placeBeside(entityId, contraptionId) {
    const { x, y } = this.nodes.get(contraptionId).position;
    // To the left of it: the card of a disc is 384 pixels wide
    this.updateNode(entityId, { position: { x: x - 400, y: y + 40 }, board: "" });
  }

  /** Puts the connector of a card on this edge, see CircuitNode.connectorSide. */
  setConnectorSide(nodeId, side) {
    const usual = this.nodes.get(nodeId)?.entity?.constructor.connectorSide;
    this.updateNode(nodeId, { side: side === usual ? "" : side });
  }

  /**
   * A Starfall link is never hidden, whoever has made it: a dupe, a blueprint, the code of a chip or the user. Connectors that are new
   * look at each other, or both to the left if one card is above the other: the line would go below them otherwise.
   */
  #showLink({ id, link }) {
    const nodes = [link?.id, id].map((nodeId) => this.nodes.get(nodeId));
    if (!nodes.every(Boolean)) return;
    const added = nodes.filter(({ linkConnector }) => !linkConnector);
    for (const node of added) this.updateNode(node.id, { linkConnector: true });
    this.#turnToLink(...nodes, added);
  }

  /** @param {CircuitNode[]} turned only these of both */
  #turnToLink(host, node, turned) {
    const way = host.position.x - node.position.x, isAbove = Math.abs(way) < SAME_COLUMN;
    if (turned.includes(host)) this.setConnectorSide(host.id, isAbove || way > 0 ? "left" : "right");
    if (turned.includes(node)) this.setConnectorSide(node.id, !isAbove && way > 0 ? "right" : "left");
  }

  /** The cards of these entities have got other places: their Starfall connectors look at each other again. Of many cards the first one counts. */
  turnLinks(entities) {
    const turned = new Set(entities.map(({ id }) => this.nodes.get(id)));
    for (const { id, link } of entities) {
      const nodes = link ? [link.id, id].map((nodeId) => this.nodes.get(nodeId)) : [];
      if (!nodes.length) continue;
      this.#turnToLink(...nodes, nodes.filter((node) => turned.has(node)));
      turned.delete(nodes[0]);
    }
  }

  /** Adds the connector of a Starfall card or removes it, together with its links, as setSpecialOutput() does it with wires. */
  setLinkConnector(nodeId, enabled) {
    const entity = this.entities.get(nodeId);
    if (!entity?.constructor.hasOptionalConnector) return;
    if (!enabled) {
      for (const other of [...this.entities.values()]) {
        if (other.link && (other === entity || other.link === entity)) other.linkTo(null);
      }
    }
    this.updateNode(nodeId, { linkConnector: enabled });
  }

  /** How the page calls an entity: like its node. */
  getDisplayName(entity) {
    return this.nodes.get(entity?.id)?.displayName ?? "";
  }

  /** The same without a number: the name that somebody has given it, or what it is. */
  getShortName(entity) {
    return this.nodes.get(entity.id)?.name || entity.wireName || entity.getDebugName();
  }

  /** Takes a wire away and leaves the value of its input. */
  #dropWire(wireId) {
    this.wires.delete(wireId);
    this.#forgetPlaces();
    this.emit({ type: "wire:removed", wireId });
  }

  /**
   * WireLib.Link_End(): an input has only one wire, so a new one takes the place of the old one. The input gets the
   * value at once, also when it is the same.
   */
  connect(fromId, fromPort, toId, toPort) {
    const id = `${fromId}.${fromPort}->${toId}.${toPort}`;
    const wire = { id, fromId, fromPort, toId, toPort };
    const old = this.getInputWire(toId, toPort);
    if (old) this.#dropWire(old.id);
    this.wires.set(id, wire);
    this.#forgetPlaces();

    const output = this.entities.get(fromId)?.outputs.get(fromPort);
    if (output) this.entities.get(toId)?.triggerInput(toPort, output.value, this);
    this.emit({ type: "wire:added", wire });
    return wire;
  }

  /** WireLib.Link_Clear() */
  disconnect(wireId) {
    const wire = this.wires.get(wireId);
    if (!wire) return;
    this.wires.delete(wireId);
    this.#forgetPlaces();
    this.clearInput(wire.toId, wire.toPort);
    this.emit({ type: "wire:removed", wireId });
  }

  /** An input has lost its wire: it goes back to the empty value of its type, or to what a cable brings. */
  clearInput(entityId, port) {
    const entity = this.entities.get(entityId);
    const input = entity?.inputs?.get(port);
    if (!input) return;
    entity.triggerInput(port, this.cables.getInputValue(entityId, port) ?? createDefaultValue(input.type), this);
  }

  /** Value of the wire feeding `toId.toPort`, or undefined when the input is not wired. */
  getWiredInputValue(toId, toPort) {
    const wire = this.getInputWire(toId, toPort);
    return this.entities.get(wire?.fromId)?.outputs.get(wire.fromPort)?.value;
  }

  /** Does anything get the values of this output? */
  isOutputWired(entityId, name) {
    return this.#getTargets(entityId, name).length > 0;
  }

  /** The wire of an input, null: it has none. */
  getInputWire(toId, toPort) {
    if (!this.#inputWires) {
      this.#inputWires = new Map(Array.from(this.wires.values(), (wire) => [`${wire.toId}.${wire.toPort}`, wire]));
    }
    return this.#inputWires.get(`${toId}.${toPort}`) ?? null;
  }

  /** The entity that an input is wired to, null: none. */
  getInputSource(toId, toPort) {
    return this.entities.get(this.getInputWire(toId, toPort)?.fromId) ?? null;
  }

  /** The wires have changed. */
  #forgetPlaces() {
    this.#targets = null;
    this.#inputWires = null;
  }

  #getTargets(fromId, fromPort) {
    if (!this.#targets) {
      this.#targets = new Map();
      for (const wire of this.wires.values()) {
        if (!this.#targets.has(wire.fromId)) this.#targets.set(wire.fromId, new Map());
        const outputs = this.#targets.get(wire.fromId);
        outputs.set(wire.fromPort, [...(outputs.get(wire.fromPort) ?? []), wire]);
      }
    }
    return this.#targets.get(fromId)?.get(fromPort) ?? [];
  }

  #canTrigger(port, limit) {
    if (port.round !== this.#round) Object.assign(port, { round: this.#round, triggersLeft: limit });
    if (port.triggersLeft <= 0) return false;
    port.triggersLeft -= 1;
    return true;
  }

  /** May an output get one more value in this tick? */
  canTriggerOutput(port) {
    return this.#canTrigger(port, MAX_OUTPUT_TRIGGERS);
  }

  /** May an entity react to one more value of its input in this tick? The input gets it anyway. */
  canTriggerInput(port) {
    return this.#canTrigger(port, MAX_INPUT_TRIGGERS);
  }

  /** WireLib.TriggerOutput(): the inputs that are wired to an output get its new value at once. */
  triggerOutput(entity, name, value) {
    for (const target of this.#getTargets(entity.id, name)) this.#triggerTarget(target, value);
    const cabled = this.cables.getTarget(entity.id, name);
    if (cabled) this.#triggerTarget(cabled, value);
  }

  #triggerTarget({ toId, toPort }, value) {
    try {
      this.entities.get(toId)?.triggerInput(toPort, value, this);
    } catch (err) {
      console.error(`[Circuit] ${toId}.${toPort}`, err);
    }
  }

  /**
   * For changes that the user makes, also while no time goes by: every wire that has another value than its input.
   * Each change may trigger and cost as much as a tick.
   */
  propagateWires() {
    this.#round += 1;
    if (this.e2 && !this.e2.registry.world.clock.isRunning) {
      for (const entity of this.entities.values()) entity.onChangeInPause();
    }
    for (const w of [...this.wires.values(), ...this.cables.getWires()]) {
      const src = this.entities.get(w.fromId);
      const dst = this.entities.get(w.toId);
      if (!src || !dst) continue;
      const outPort = src.outputs.get(w.fromPort);
      if (!outPort) continue;
      dst.setInput(w.toPort, outPort.value, this);
    }
  }

  /** One tick */
  step(dtMs) {
    this.#round += 1;
    for (const ent of this.entities.values()) {
      if (ent.valid) ent.think(dtMs, this);
    }
    this.emit({ type: "world:tick" });
  }

  /** An input of a plug or a socket has changed: the other one, if there is any, gets it at its outputs. */
  sendToPartner(entity) {
    const partner = this.entities.get(entity.linkedSocketId ?? entity.linkedPlugId);
    if (partner) this._transferBetweenPlugAndSocket(entity, partner);
  }

  _transferBetweenPlugAndSocket(src, dst) {
    if (!src || !dst) return;
    const srcArr = Boolean(src.config?.arrayInput);
    const dstArr = Boolean(dst.config?.arrayInput);
    const letters = ["A", "B", "C", "D", "E", "F", "G", "H"];

    if (srcArr && dstArr) {
      const val = src.inputs.get("In")?.value;
      dst.setOutput("Out", Array.isArray(val) ? val.slice() : []);
      return;
    }

    if (srcArr && !dstArr) {
      const arr = Array.isArray(src.inputs.get("In")?.value) ? src.inputs.get("In").value : [];
      for (let i = 0; i < letters.length; i++) {
        const v = arr[i + 1]; // arrays of E2 start with 1
        if (typeof v === "number" && Number.isFinite(v)) {
          dst.setOutput(letters[i], v);
        }
      }
      return;
    }

    if (!srcArr && dstArr) {
      const cur = Array.isArray(dst.outputs.get("Out")?.value)
        ? dst.outputs.get("Out").value.slice()
        : [];
      for (let i = 0; i < letters.length; i++) {
        const port = src.inputs.get(letters[i]);
        if (port !== undefined) cur[i + 1] = port.value;
      }
      dst.setOutput("Out", cur);
      return;
    }

    for (const letter of letters) {
      const port = src.inputs.get(letter);
      if (port !== undefined) dst.setOutput(letter, port.value);
    }
  }

  linkPlug(socketId, plugId) {
    const socket = this.entities.get(socketId);
    const plug = this.entities.get(plugId);
    if (!socket || !plug || !socket.canLink?.(plug)) return null;

    this.unlinkPlugBySocketId(socketId);
    this.unlinkPlugByPlugId(plugId);

    const id = `${socketId}<->${plugId}`;
    const link = { id, socketId, plugId };
    this.plugLinks.set(id, link);

    socket.linkedPlugId = plugId;
    plug.linkedSocketId = socketId;

    if (!socket.takePlug?.(plug)) this.syncPlugPair(socket, plug);
    this.emit({ type: "plug:linked", link, socket, plug });
    return link;
  }

  unlinkPlug(linkId, { cooldownMs = 600 } = {}) {
    const link = this.plugLinks.get(linkId);
    if (!link) return;
    this.plugLinks.delete(linkId);

    const socket = this.entities.get(link.socketId);
    const plug = this.entities.get(link.plugId);
    const until = Date.now() + cooldownMs;

    if (socket) {
      socket.linkedPlugId = null;
      socket.cooldownUntil = until;
    }
    if (plug) plug.linkedSocketId = null;
    if (!socket?.losePlug?.(plug)) for (const end of [socket, plug]) end?.resetValues?.();

    this.emit({ type: "plug:unlinked", link, socketId: link.socketId, plugId: link.plugId });
  }

  unlinkPlugBySocketId(socketId) {
    for (const [id, link] of Array.from(this.plugLinks.entries())) {
      if (link.socketId === socketId) this.unlinkPlug(id);
    }
  }

  unlinkPlugByPlugId(plugId) {
    for (const [id, link] of Array.from(this.plugLinks.entries())) {
      if (link.plugId === plugId) this.unlinkPlug(id);
    }
  }

  unlinkPlugByEntityId(entityId) {
    this.unlinkPlugBySocketId(entityId);
    this.unlinkPlugByPlugId(entityId);
  }

  syncPlugPair(socket, plug) {
    this._transferBetweenPlugAndSocket(plug, socket);
    this._transferBetweenPlugAndSocket(socket, plug);
  }

  /** Removes wires of ports that an entity does not have any more, or that have another type now. */
  dropDanglingWires(entityId) {
    const entity = this.entities.get(entityId);
    if (!entity) return;
    for (const wire of Array.from(this.wires.values())) {
      if (wire.fromId !== entityId && wire.toId !== entityId) continue;
      const output = this.entities.get(wire.fromId)?.outputs.get(wire.fromPort);
      const input = this.entities.get(wire.toId)?.inputs.get(wire.toPort);
      if (!output || !input || !canWireTypes(output.type, input.type)) this.disconnect(wire.id);
    }
  }

  /** Adds one of SPECIAL_OUTPUTS to an entity or removes it, together with its wires. */
  setSpecialOutput(entityId, name, enabled) {
    const entity = this.entities.get(entityId);
    if (!entity) return false;
    if (!enabled && entity.hasSpecialOutput(name)) {
      for (const wire of Array.from(this.wires.values())) {
        if (wire.fromId === entityId && wire.fromPort === name) this.disconnect(wire.id);
      }
    }
    entity.setSpecialOutput(name, enabled);
    this.propagateWires();
    this.emit({ type: "entity:ports-changed", entityId, entity });
    return true;
  }
}
