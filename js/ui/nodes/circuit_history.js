// js/ui/nodes/circuit_history.js
// Undo and redo of what the user does on the canvas: cards that are moved, new, pasted and removed
// nodes, wires, plugs in sockets, ropes of cables, discs in drives, which gate a gate is, where a beam goes, what a dish or a
// Starfall screen is linked to, the views and colors of cards, the sides and types of connectors, which Starfall cards have one, the sides of lasers and dishes, boards, and what is in the scene, also its labels and panels. Settings, names and code are not in it.
//
// A step holds only what is needed to go back, so the history costs nothing while chips run. Going
// back is a change as any other one, and what it has changed is the step for the way forward.

import { exportBlueprintNode, exportBoards, exportConstraints } from "../../circuit/blueprint.js";
import { exportMarks } from "../../circuit/scene_marks.js";
import { canWireTypes } from "../../wire/types.js";
import { getColor, setColor } from "../../world/entity_methods.js";
import { cloneData } from "./node_clipboard.js";

const MAX_STEPS = 50; // a step that removes a whole computer keeps some megabytes

/** A rope by its ends: one that comes back is another constraint. */
const getRopeId = ({ entities }) => entities.join("<=>");

/** What a dish or a Starfall screen is linked to, by its id and not the entity: undo brings a removed one back under its number. */
const getLinkedTo = ({ transmitterId, link }) => transmitterId ?? link?.id ?? null;

function linkAgain(entity, hostId, world) {
  if (!entity) return;
  if ("transmitterId" in entity) entity.transmitterId = hostId;
  else entity.linkTo(world.entities.get(hostId) ?? null);
}

/**
 * What a step can bring back, without the entities themselves.
 * @param {Set<string>|null} ids only these nodes with their plugs and ropes, null: everything
 */
function look(world, ids = null) {
  const nodes = new Map();
  for (const { id, position, side, linkConnector, beamSide, cardView, color, board, scene, entity } of world.nodes.values()) {
    if (ids && !ids.has(id)) continue;
    const direction = entity.turnTo && entity.config.direction;
    const { hostNodeId: hostId = null, config: { connector } } = entity;
    nodes.set(id, {
      id, position, side, linkConnector, beamSide, cardView, color, painted: { ...getColor(entity) }, board, scene, hostId, gate: entity.gate?.id, direction,
      linkedTo: getLinkedTo(entity), connector
    });
  }
  return {
    nodes,
    wires: new Map(ids ? [] : world.wires),
    links: new Map([...world.plugLinks].filter(([, { socketId, plugId }]) => !ids || ids.has(socketId) || ids.has(plugId))),
    ropes: new Map(exportConstraints(world)
      .filter(({ entities }) => !ids || entities.some((id) => ids.has(id)))
      .map((rope) => [getRopeId(rope), { id: getRopeId(rope), ...rope }])),
    boards: new Map(exportBoards(world.boards.getAll())
      .filter(({ id }) => !ids || ids.has(id))
      .map((board) => [board.id, board])),
    marks: new Map(Object.entries(exportMarks(world))
      .flatMap(([list, marks]) => marks.map((mark) => [mark.id, { list, ...mark }]))
      .filter(([id]) => !ids || ids.has(id)))
  };
}

/**
 * The step that leads from `after` back to `before`, null: they are the same.
 * @param {object|null} copy of the entities that may have been removed, from copyEntities()
 */
function compare(before, after, copy = null) {
  const isGone = (id) => before.nodes.has(id) && !after.nodes.has(id);
  const isNew = (id) => after.nodes.has(id) && !before.nodes.has(id);
  const getLost = (key) => [...before[key].values()].filter(({ id }) => !after[key].has(id));
  const getAdded = (key) => [...after[key].values()].filter(({ id }) => !before[key].has(id));
  const isWireOf = ({ fromId, toId }, test) => test(fromId) || test(toId);
  const isLinkOf = ({ socketId, plugId }, test) => test(socketId) || test(plugId);
  const isRopeOf = (rope, test) => rope.entities.some(test);
  const isOtherRope = (a, b) => a.color !== b.color || a.length !== b.length;
  const isOtherScenePlace = (a, b) => a?.x !== b?.x || a?.y !== b?.y || a?.width !== b?.width;
  const isOtherBoard = (a, b) => JSON.stringify({ ...a, board: null }) !== JSON.stringify({ ...b, board: null });

  const wires = getLost("wires");
  const links = getLost("links");
  const ropes = getLost("ropes");
  const entities = copy?.entities.filter(({ id }) => isGone(id)) ?? [];
  const step = {
    // They take their wires and plugs with them
    removeIds: [...after.nodes.keys()].filter(isNew),
    dropWires: getAdded("wires").filter((wire) => !isWireOf(wire, isNew)),
    dropLinks: getAdded("links").filter((link) => !isLinkOf(link, isNew)),
    dropRopes: getAdded("ropes").filter((rope) => !isRopeOf(rope, isNew)),
    // The rest of a blueprint: chips start only when their wires, plugs and ropes are there
    restore: entities.length ? {
      entities,
      wires: wires.filter((wire) => isWireOf(wire, isGone)),
      plugLinks: links.filter((link) => isLinkOf(link, isGone)),
      constraints: ropes.filter((rope) => isRopeOf(rope, isGone))
    } : null,
    addWires: wires.filter((wire) => !isWireOf(wire, isGone)),
    addLinks: links.filter((link) => !isLinkOf(link, isGone)),
    addRopes: ropes.filter((rope) => !isRopeOf(rope, isGone)),
    ropeLooks: [...before.ropes.values()].filter((rope) => after.ropes.has(rope.id) && isOtherRope(rope, after.ropes.get(rope.id))),
    places: [...before.nodes.values()].filter(({ id, position, side, linkConnector, beamSide, hostId }) => {
      const now = after.nodes.get(id);
      if (!now) return hostId !== null; // a disc that was removed out of a drive goes back into it
      const isMoved = now.position.x !== position.x || now.position.y !== position.y;
      return isMoved || now.side !== side || now.linkConnector !== linkConnector || now.beamSide !== beamSide || now.hostId !== hostId;
    }),
    // Another gate has other ports, so it comes before the wires
    gates: [...before.nodes.values()].filter(({ id, gate }) => gate && after.nodes.has(id) && after.nodes.get(id).gate !== gate),
    turns: [...before.nodes.values()].filter(({ id, direction }) => (after.nodes.get(id)?.direction ?? direction) !== direction),
    relinks: [...before.nodes.values()].filter(({ id, linkedTo }) => (
      after.nodes.has(id) && after.nodes.get(id).linkedTo !== linkedTo
    )),
    connectors: [...before.nodes.values()].filter(({ id, connector }) => (
      after.nodes.has(id) && after.nodes.get(id).connector !== connector
    )),
    views: [...before.nodes.values()].filter(({ id, cardView }) => (after.nodes.get(id)?.cardView ?? cardView) !== cardView),
    colors: [...before.nodes.values()].filter(({ id, color }) => (after.nodes.get(id)?.color ?? color) !== color),
    scenes: [...before.nodes.values()].filter(({ id, scene }) => after.nodes.has(id) && isOtherScenePlace(after.nodes.get(id).scene, scene)),
    dropBoards: getAdded("boards"),
    addBoards: getLost("boards"),
    boardLooks: [...before.boards.values()].filter((board) => (
      after.boards.has(board.id) && isOtherBoard(board, after.boards.get(board.id))
    )),
    dropMarks: getAdded("marks"),
    addMarks: getLost("marks"),
    markLooks: [...before.marks.values()].filter((mark) => (
      after.marks.has(mark.id) && JSON.stringify(mark) !== JSON.stringify(after.marks.get(mark.id))
    )),
    // On which boards cards and boards were. What was on none finds its place by itself
    stands: ["nodes", "boards"].flatMap((key) => [...before[key].values()].filter(({ id, board }) => (
      board && after[key].has(id) && after[key].get(id).board !== board
    )))
  };
  return Object.values(step).some((part) => (Array.isArray(part) ? part.length : part)) ? step : null;
}

/** With the parts of contraptions, which are removed together with them. */
const withParts = (entities) => new Set(entities.flatMap((entity) => [entity, ...(entity.parts ?? [])]));

function copyEntities(world, entities) {
  const copied = withParts(entities);
  if (!copied.size) return null;
  return cloneData({
    // In the order of the circuit, as in a blueprint
    entities: [...world.nodes.values()]
      .filter(({ entity }) => copied.has(entity))
      .map((node) => ({ ...exportBlueprintNode(node), entIndex: node.entity.entIndex }))
  });
}

export class CircuitHistory {
  #undoSteps = [];
  #redoSteps = [];
  #changes = 0; // how often the user has changed something

  /**
   * @param {object} options
   * @param {import("../../circuit/circuit_world.js").CircuitWorld} options.world
   * @param {(blueprint: object) => Promise} options.restore puts entities back under their old numbers,
   *   see keepNumbers of importBlueprint()
   */
  constructor({ world, restore }) {
    this.world = world;
    this.restore = restore;
    this.onChange = null; // canUndo or canRedo may be different
    this.onStep = null; // the user has changed the circuit, also by undo and redo
  }

  get canUndo() {
    return this.#undoSteps.length > 0;
  }

  get canRedo() {
    return this.#redoSteps.length > 0;
  }

  /**
   * Makes a change that is one step. Only what it does at once counts, not what follows later.
   * @param {() => any} change its result is returned
   * @param {object[]} [removed] entities that it removes
   */
  track(change, removed = []) {
    const copy = copyEntities(this.world, removed);
    const before = look(this.world);
    try {
      return change();
    } finally {
      this.#record(compare(before, look(this.world), copy));
    }
  }

  /**
   * For a change of some nodes that takes its time, such as a card that is dragged.
   * @param {string[]|null} [ids] of the nodes and boards, by default all that are there now
   * @returns {(created?: object[]) => void} has to be called when it is over, with the entities and boards that are new
   */
  begin(ids = null) {
    const { nodes, boards } = this.world;
    const all = ids ?? [...nodes.keys(), ...boards.getAll().map(({ id }) => id)];
    const before = look(this.world, new Set(all));
    return (created = []) => {
      const newIds = [...withParts(created)].map(({ id }) => id);
      this.#record(compare(before, look(this.world, new Set([...all, ...newIds]))));
    };
  }

  /** These entities and boards are new, and that is one step. */
  addCreated(entities) {
    this.begin([])(entities);
  }

  /** Another circuit is on the canvas. */
  clear() {
    this.#undoSteps = [];
    this.#redoSteps = [];
    this.#changes += 1;
    this.onChange?.();
  }

  /** @returns {Promise<object[]|null>} the entities and boards that have changed or are back, null: there was nothing to do */
  undo() {
    return this.#go(this.#undoSteps, this.#redoSteps);
  }

  redo() {
    return this.#go(this.#redoSteps, this.#undoSteps);
  }

  #record(step) {
    if (!step) return;
    this.#undoSteps.push(step);
    if (this.#undoSteps.length > MAX_STEPS) this.#undoSteps.shift();
    this.#redoSteps.length = 0;
    this.#changes += 1;
    this.onChange?.();
    this.onStep?.();
  }

  async #go(from, to) {
    try {
      const changed = await this.#goStep(from, to);
      if (changed) this.onStep?.();
      return changed;
    } finally {
      this.onChange?.();
    }
  }

  async #goStep(from, to) {
    // Chips change the circuit as well, so a step may have nothing left to do: then it is the one before
    while (from.length) {
      const step = from.pop();
      const changes = this.#changes;
      const back = await this.#apply(step);
      if (!back) continue;
      if (changes === this.#changes) to.push(back); // or the user has gone another way in the meantime
      const { places, gates, turns, relinks, connectors, views, colors, scenes, addRopes, ropeLooks, addBoards, boardLooks } = step;
      const nodes = [...(step.restore?.entities ?? []), ...places, ...gates, ...turns, ...relinks, ...connectors, ...views, ...colors, ...scenes];
      const plugIds = [...addRopes, ...ropeLooks, ...(step.restore?.constraints ?? [])].flatMap((rope) => rope.entities);
      const boards = [...addBoards, ...boardLooks].map(({ id }) => this.world.boards.get(id));
      const entities = [...new Set([...nodes.map(({ id }) => id), ...plugIds])].map((id) => this.world.entities.get(id));
      return [...entities, ...boards].filter(Boolean);
    }
    return null;
  }

  /** Goes a step and returns the opposite one, null: nothing has changed. */
  async #apply(step) {
    const { world } = this;
    const { removeIds, dropWires, dropLinks, dropRopes, restore, addWires, addLinks, addRopes } = step;
    const { places, gates, turns, relinks, connectors, views, colors, scenes, ropeLooks, dropBoards, addBoards, boardLooks, stands } = step;
    const { dropMarks, addMarks, markLooks } = step;
    const removed = removeIds.map((id) => world.entities.get(id)).filter(Boolean);
    const copy = copyEntities(world, removed);
    const before = look(world);

    for (const { id } of dropWires) world.disconnect(id);
    for (const { id } of dropLinks) world.unlinkPlug(id);
    for (const { entities: [plugId] } of dropRopes) world.cables.disconnect(plugId);
    for (const { id } of removed) world.removeEntity(id);
    for (const { id, gate } of gates) world.entities.get(id)?.setAction(gate);
    // Before the plugs, which only go into sockets of their type
    for (const { id, connector } of connectors) world.entities.get(id)?.updateConfig({ connector }, world);

    if (restore) {
      restore.plugLinks.forEach((link) => this.#freeSocket(link));
      await this.restore({ ...restore, wires: restore.wires.filter((wire) => this.#hasPorts(wire)) });
    }
    for (const { id, cardView } of views) world.updateNode(id, { cardView }); // it can move others, so their places come after it
    // Discs that go out make room for those that go in
    for (const { id, hostId } of places) {
      const { hostNodeId = null } = world.entities.get(id) ?? {};
      if (hostNodeId && hostNodeId !== hostId) world.entities.get(hostNodeId)?.ejectDisc?.(world);
    }
    for (const place of places) this.#putBack(place);
    for (const { id, color, painted } of colors) {
      world.updateNode(id, { color });
      const entity = world.entities.get(id); // maybe E2 had given it another color before the user did
      if (entity && !entity.constructor.hasOwnColor) setColor(entity, painted.r, painted.g, painted.b, painted.a);
    }
    for (const { id, scene } of scenes) world.updateNode(id, { scene });
    for (const { id, direction } of turns) world.entities.get(id)?.turnTo(direction);
    for (const { id, linkedTo } of relinks) linkAgain(world.entities.get(id), linkedTo, world);
    for (const wire of addWires) {
      const hasEnds = world.entities.has(wire.fromId) && world.entities.has(wire.toId);
      if (hasEnds && !world.wires.has(wire.id) && this.#hasPorts(wire)) {
        world.connect(wire.fromId, wire.fromPort, wire.toId, wire.toPort);
      }
    }
    for (const link of addLinks) {
      this.#freeSocket(link);
      world.linkPlug(link.socketId, link.plugId);
    }
    for (const { entities: [plugId, otherId], ...fields } of addRopes) world.cables.connect(plugId, otherId, fields);
    for (const { entities: [plugId], color, length } of ropeLooks) world.cables.setLook(plugId, { color, length });
    for (const { id } of dropBoards) world.boards.remove(id);
    for (const board of addBoards) world.boards.add(board, board.id);
    for (const board of boardLooks) world.boards.change(board.id, board);
    for (const { id, board } of stands) {
      if (world.boards.get(id)) world.boards.change(id, { board });
      else world.updateNode(id, { board });
    }
    for (const { list, id } of dropMarks) world[list].remove(id);
    for (const { list, ...mark } of addMarks) world[list].add(mark, mark.id);
    for (const { list, ...mark } of markLooks) world[list].change(mark.id, mark);
    world.propagateWires();
    return compare(before, look(world), copy);
  }

  /**
   * The ports of a wire may have gone meanwhile, or they have another type. Entities that are not there yet will
   * have theirs.
   */
  #hasPorts({ fromId, fromPort, toId, toPort }) {
    const [source, target] = [fromId, toId].map((id) => this.world.entities.get(id));
    const [output, input] = [source?.outputs.get(fromPort), target?.inputs.get(toPort)];
    if ((source && !output) || (target && !input)) return false;
    return !output || !input || canWireTypes(output.type, input.type);
  }

  /** A socket does not take a plug for a while after one was pulled out. That is only for the mouse. */
  #freeSocket({ socketId }) {
    const socket = this.world.entities.get(socketId);
    if (socket) socket.cooldownUntil = 0;
  }

  /** Puts a card where it was, on the canvas or in a contraption. */
  #putBack({ id, position, side, linkConnector, beamSide, hostId }) {
    const { world } = this;
    const entity = world.entities.get(id);
    if (!entity) return;
    if ((entity.hostNodeId ?? null) !== hostId) {
      const host = world.entities.get(hostId);
      if (host?.canTake?.(entity)) host.take(entity, world);
    }
    world.updateNode(id, { position, side, linkConnector, beamSide });
  }
}
