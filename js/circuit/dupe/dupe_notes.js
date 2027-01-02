// js/circuit/dupe/dupe_notes.js
// What the game has no place for: where the cards stand on the canvas, their names and views, boards, the scene. The export writes it into the
// entities of the dupe as an "entity modifier" with a name that the game does not know: it does nothing with it, but keeps it when a player
// copies the build again. The import takes it back, so a circuit looks here as it did before.

import { listEntries } from "../../libs/advdupe2.js";
import { MotdNode } from "../../contraptions/motd.js";
import { MARK_LISTS } from "../scene_marks.js";
import { openTable } from "./dupe_writers.js";

const MODS = "EntityMods", NOTE = "E2Nodes";
const PLUG = "gmod_wire_plug", SOCKET = "gmod_wire_socket", VALUE = "gmod_wire_value";

/** Settings that only the entities here have. */
const OWN_SETTINGS = Object.freeze({
  [PLUG]: ["connector", "socketKey"],
  [SOCKET]: ["connector", "socketKey"],
  gmod_wire_button: ["color", "text"],
  gmod_wire_keyboard: ["layout", "leaveKey"]
});
const pick = (source, keys) => Object.fromEntries(keys.filter((key) => Object.hasOwn(source, key)).map((key) => [key, source[key]]));

const isTable = (value) => value !== null && typeof value === "object";
const toList = (value) => (isTable(value) ? listEntries(value).map(([, item]) => item) : []);
/** Without what a dupe cannot have, as null. */
const toPlain = (value) => JSON.parse(JSON.stringify(value, (_key, item) => item ?? undefined));

/** Properties of a node, see circuit_node.js. What is in another card has no place of its own. */
function describeNode(node) {
  const { gamePlace, position, ...props } = node.getSavedProps(), { cardView } = node; // the import has another usual view
  return node.entity.hostNodeId ? props : { position, cardView, ...props };
}

/**
 * What only the circuit knows of an entity.
 * @param {object} node @param {import("../circuit_world.js").CircuitWorld} world
 */
function describeEntity(node, { nodes, cables }) {
  const { entity } = node, { className, config } = entity, note = { id: entity.id, node: describeNode(node) };
  if (entity instanceof MotdNode) note.message = pick(config, ["title", "text"]);
  if (className === VALUE) note.names = config.values.map(({ name }) => name);
  if (OWN_SETTINGS[className]) note.settings = pick(config, OWN_SETTINGS[className]);
  if (className === SOCKET) note.plug = entity.linkedPlugId ?? "";
  const rope = className === PLUG ? cables.get(entity.id) : null;
  if (rope) {
    note.rope = { color: rope.color, length: rope.length };
    const partner = cables.getPartner(entity.id);
    if (partner.className === SOCKET) note.cord = { node: describeNode(nodes.get(partner.id)), name: partner.wireName };
  }
  return note;
}

/**
 * Writes the notes of a whole circuit, those that are in the dupe already are replaced.
 * @param {import("../circuit_world.js").CircuitWorld} world
 * @param {{ target: object, node: object }[]} cards target: the entity in the dupe
 */
export function writeNotes(world, cards) {
  const targets = new Map(cards.map(({ target, node }) => [node.id, target])), notes = new Map(cards.map(({ target, node }) => [target, describeEntity(node, world)]));
  for (const node of world.nodes.values()) {
    const lock = notes.get(targets.get(node.entity?.layout?.lock?.id));
    if (lock) lock.drive = { node: describeNode(node), config: node.entity.config };
  }
  // These belong to no entity
  const [first] = notes.values();
  if (first) {
    first.canvas = {
      boards: world.boards.getAll().map((board) => ({ id: board.id, ...board.getProps() })),
      ...Object.fromEntries(MARK_LISTS.map((list) => [list, world[list].getAll()]))
    };
  }
  for (const [target, note] of notes) openTable(target, MODS)[NOTE] = toPlain(note);
}

/** A copy that was made in the game would stand exactly on its original. */
function forgetPlace(props) {
  if (!isTable(props)) return {};
  const { position, scene, board, ...rest } = props;
  return rest;
}

/**
 * @typedef {object} EntityNote
 * @property {object} node properties of its node, without a position the page has to find a place for it
 * @property {object} settings those of OWN_SETTINGS that it has
 * @property {string} [id] what the entity was called in the circuit @property {string} [plug] the same of the plug in this socket
 * @property {string[]} [names] of the outputs of a Constant Value
 * @property {{ title: string, text: string }} [message] the message of the day that this Constant Value stands for, only the first one: a circuit has only one
 * @property {{ color: string, length: number }} [rope] of a plug
 * @property {{ node: object, name?: string }} [cord] the socket whose cord ends with this plug
 * @property {{ node: object, config: object }} [drive] the CD Drive around a CD Lock
 */

/**
 * @param {Map<string, object>} entities of the dupe by their indices
 * @returns {{ notes: Map<string, EntityNote>, canvas: { boards: object[], labels: object[], panels: object[], nodes: object[] } }} nodes: those that
 *   only the page has, older exports wrote the message of the day there. notes: by the same indices. Anybody can have written them, so whoever uses them has to look what they are
 */
export function readNotes(entities) {
  const notes = new Map(), ids = new Set();
  let canvas = {}, hasMessage = false;
  for (const [index, { Class: className, EntityMods: mods }] of entities) {
    if (!isTable(mods?.[NOTE])) continue;
    const note = structuredClone(mods[NOTE]); // whoever reads it changes it
    const isCopy = ids.has(note.id), readNode = (props) => (isCopy || !isTable(props) ? forgetPlace(props) : props);
    ids.add(note.id);
    const message = !hasMessage && isTable(note.message) ? note.message : undefined;
    hasMessage ||= Boolean(message);
    if (!isCopy && isTable(note.canvas) && !Object.keys(canvas).length) canvas = note.canvas;
    notes.set(index, {
      ...note,
      node: readNode(note.node),
      settings: isTable(note.settings) ? pick(note.settings, OWN_SETTINGS[className] ?? []) : {},
      names: toList(note.names),
      message,
      rope: isTable(note.rope) ? note.rope : undefined,
      cord: isTable(note.cord) ? { ...note.cord, node: readNode(note.cord.node) } : undefined,
      drive: isTable(note.drive) ? { config: isTable(note.drive.config) ? note.drive.config : {}, node: readNode(note.drive.node) } : undefined
    });
  }
  return { notes, canvas: Object.fromEntries(["boards", ...MARK_LISTS, "nodes"].map((list) => [list, toList(canvas[list]).filter(isTable)])) };
}

/** Plugs that are in another socket since then have to go to that one. @param {Map<string, EntityNote>} notes they change @param {[string, string][]} plugged sockets and their plugs */
export function forgetOldSockets(notes, plugged) {
  for (const [socketIndex, plugIndex] of plugged) {
    const socket = notes.get(socketIndex), plug = notes.get(plugIndex);
    if (!plug || (socket?.node.position && socket.plug === plug.id)) continue;
    for (const name of ["position", "side", "board"]) delete plug.node[name];
  }
}
