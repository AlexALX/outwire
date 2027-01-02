// js/circuit/dupe/dupe_circuit.js
// Any dupe of the game as a blueprint: what exists here works, everything else gets a card with its class, its model and its wires, see
// js/entities/foreign_entity.js. The way back is dupe_export.js.

import { listEntries } from "../../libs/advdupe2.js";
import { normalizePortName } from "../../wire/wire_entity.js";
import { ENTITY_OUTPUT_NAME, WIRELINK_OUTPUT_NAME } from "../../wire/wirelib.js";
import { findDrives } from "./dupe_drives.js";
import { findBases, findPluggedIn } from "./dupe_bases.js";
import { findCables } from "./dupe_cables.js";
import { listDupedWires, readGamePlace } from "./dupe_fields.js";
import { MOTD_OUTPUTS, readMotd } from "./dupe_motd.js";
import { forgetOldSockets, readNotes } from "./dupe_notes.js";
import { readChipPorts, readDupedEntity } from "./dupe_records.js";
import { isNewPlate } from "./dupe_plate.js";
import { CIRCUIT_BASE, findGroups, layoutGraph } from "../graph_layout.js";

const PROP = "prop_physics", PLUG = "gmod_wire_plug", SOCKET = "gmod_wire_socket", VALUE = "gmod_wire_value";
const BELOW = 300; // pixels, from cards whose places the file has to those that need one
const SPECIAL = Object.freeze({
  entity: { name: ENTITY_OUTPUT_NAME, type: "e", option: "entityOutput", mod: "CreateEntityOutput" },
  wirelink: { name: WIRELINK_OUTPUT_NAME, type: "xwl", option: "wirelinkOutput", mod: "CreateWirelinkOutput" }
});

// About as big as the cards are, in pixels. Nobody knows that before they are on the page, which can arrange them again then
const CARD = Object.freeze({ width: 310, head: 90, row: 26 });
const SCREEN = Object.freeze({ width: 536, height: 560 });
const HUD = Object.freeze({ width: 536, height: 360 }); // with its picture, which it gets when the player uses it
const DRIVE = Object.freeze({ width: 360, height: 420 });

const isTable = (value) => value !== null && typeof value === "object";

/** Is this what decodeDupe() gives, or the same as JSON? */
export const isDupe = (data) => isTable(data?.Entities) && listEntries(data.Entities).some(([, entity]) => typeof entity?.Class === "string");

/** @typedef {{ from: string, output: string, to: string, input: string }} DupedWire from, to: indices of the entities */

/** @param {Map<string, object>} entities @returns {DupedWire[]} those to something that is not in the dupe are left out, as in the game */
function listWires(entities) {
  return [...entities].flatMap(([to, entity]) => listDupedWires(entity)
    .filter(([, wire]) => entities.has(String(wire?.Src)) && wire.SrcId !== undefined)
    .map(([input, { Src: from, SrcId: output }]) => ({ from: String(from), output: String(output), to, input })));
}

/** One entity of the dupe on its way into the blueprint. */
class Item {
  constructor(index, entity, { className, isForeign, record }, entityClasses) {
    Object.assign(this, { index, entity, className, isForeign, record });
    /** Names of its ports and their types, for a foreign one those that its wires have. */
    this.ports = { inputs: new Map(), outputs: new Map() };
    this.wires = 0;
    /** What the outputs of a Constant Value are called here, by their numbers in the game. @type {Map<string, string>} */
    this.outputNames = new Map();
    for (const { option, mod } of Object.values(SPECIAL)) if (entity.EntityMods?.[mod]) this.record.config[option] = true;
    const Cls = entityClasses.get(record.className);
    this.picture = Cls.isContraption ? DRIVE : Cls.isScreen ? SCREEN : Cls.isHud ? HUD : null;
    this.kindName = isForeign ? className : Cls.title;
    if (isForeign) {
      this.#addChipPorts();
      return;
    }
    // Only an entity knows its ports
    const sample = new Cls({ id: record.id, ...Cls.dupeSpawnOptions(record) });
    for (const kind of ["inputs", "outputs"]) for (const [name, { type }] of sample[kind]) this.ports[kind].set(name, type);
    this.#addChipPorts();
  }

  /** Only chips have their ports in the dupe, whether there is a wire or not. Include files of E2 can have some of them, and nobody has read these yet. */
  #addChipPorts() {
    for (const kind of ["inputs", "outputs"]) for (const [name, type] of readChipPorts(this.entity[`_${kind}`])) this.ports[kind].set(name, type);
  }

  /** The output of a wire: every entity can have two more ones. */
  useOutput(name) {
    if (this.outputNames.has(name)) return this.outputNames.get(name);
    const special = Object.hasOwn(SPECIAL, name) ? SPECIAL[name] : null;
    if (!special) return this.#use("outputs", normalizePortName(name));
    // Some have it from the start, or an own output with this name
    if (!this.ports.outputs.has(special.name)) {
      this.record.config[special.option] = true;
      this.ports.outputs.set(special.name, special.type);
    }
    return special.name;
  }

  useInput(name) {
    return this.#use("inputs", normalizePortName(name));
  }

  /** @returns {string|null} null: it has no such port */
  #use(kind, name) {
    if (this.isForeign && !this.ports[kind].has(name)) this.ports[kind].set(name, null);
    return this.ports[kind].has(name) ? name : null;
  }

  /** The ports of a foreign entity, by their names: that is not their order in the game, which nobody knows. */
  finish() {
    if (!this.isForeign) return;
    const isSpecial = (name) => Object.values(SPECIAL).some((special) => special.name === name && this.record.config[special.option]);
    for (const kind of ["inputs", "outputs"]) {
      this.record.config[kind] = [...this.ports[kind]]
        .filter(([name]) => kind === "inputs" || !isSpecial(name))
        .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
        .map(([name, type]) => ({ name, type: type ?? "n" }));
    }
  }

  /** @param {{ inputs: Set<string>, outputs: Set<string> }} used names of the ports with wires */
  getBox({ inputs, outputs }) {
    const { width, head, row } = CARD, rows = row * Math.max(inputs.size, outputs.size);
    const { picture } = this;
    return { id: this.record.id, ...(picture ? { width: picture.width, height: picture.height + rows } : { width, height: head + rows }) };
  }
}

/** Ports of foreign entities have the types of what is at the other end of their wires. */
function findTypes(items, wires) {
  for (let isNew = true; isNew;) {
    isNew = false;
    for (const { fromId, fromPort, toId, toPort } of wires) {
      const output = items.get(fromId).ports.outputs, input = items.get(toId).ports.inputs;
      const types = [output.get(fromPort), input.get(toPort)];
      if (Boolean(types[0]) === Boolean(types[1])) continue;
      if (types[0]) input.set(toPort, types[0]);
      else output.set(fromPort, types[1]);
      isNew = true;
    }
  }
}

/**
 * The parts of CD drives go into their contraptions, see dupe_drives.js.
 * @param {Map<string, { entity: object, record: object }>} reads by their indices in the dupe, their records change
 * @param {Map<string, import("./dupe_notes.js").EntityNote>} notes
 * @returns {{ records: object[], ownerOf: Map<string, string> }} records of the drives, ownerOf: id of a part -> that of its drive
 */
function buildDrives(dupe, reads, notes, wires, idOf) {
  const ownerOf = new Map();
  const items = new Map([...reads].map(([index, { entity, record }]) => [index, { record, place: readGamePlace(entity) }]));
  const records = findDrives({ dupe, items, wires }).map(({ index, parts, disc }, i, { length }) => {
    const id = `dupe_drive_${index}`;
    for (const { index: part, name, config } of parts) {
      const { record } = reads.get(part);
      record.config = config;
      for (const end of ["ent1", "ent2"]) if (config[end]) config[end] = idOf(config[end]);
      record.node = { name: record.wireName ?? name, ...record.node };
      ownerOf.set(record.id, id);
    }
    if (disc) ownerOf.set(idOf(disc), id);
    const { drive } = notes.get(index) ?? {};
    return {
      id,
      className: "cd_drive",
      config: drive?.config ?? {},
      node: { name: length > 1 ? `CD Drive ${i + 1}` : "CD Drive", ...drive?.node, gamePlace: items.get(index).place },
      dupeInfo: { parts: parts.map((part) => idOf(part.index)), disc: disc && idOf(disc) }
    };
  });
  return { records, ownerOf };
}

/** Gives a Constant Value the names of its outputs, in the game they only have numbers. @returns {Map<string, string>} the names by these numbers */
function nameOutputs({ config: { values } }, names) {
  const found = new Map();
  for (const [i, value] of values.entries()) {
    const name = normalizePortName(String(names[i] ?? ""));
    if (!name || values.some((other) => other !== value && normalizePortName(other.name) === name)) continue;
    found.set(value.name, name);
    value.name = name;
  }
  return found;
}

/**
 * Sockets and the plugs in them. A plug is only in one of them.
 * @param {Map<string, object>} records by their indices, those of sockets lose a plug that cannot be there
 * @param {(id: string) => string} indexOf
 * @returns {[string, string][]}
 */
function findPlugged(records, indexOf) {
  const plugged = new Map();
  for (const [index, record] of records) {
    const id = record.dupeInfo?.Socket?.Plug;
    if (!id) continue;
    const plug = indexOf(id);
    if (records.get(plug)?.className !== PLUG || plugged.has(plug)) delete record.dupeInfo;
    else plugged.set(plug, index);
  }
  return [...plugged].map(([plug, socket]) => [socket, plug]);
}

/** @param {string[]} titles @returns {{ title: string, count: number }[]} the most first */
const countTitles = (titles) => [...Map.groupBy(titles, (title) => title)]
  .map(([title, { length: count }]) => ({ title, count }))
  .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, "en"));

/**
 * The cards and wires of a blueprint for layoutGraph(), plugs stand in their sockets.
 * @param {{ entities: object[], wires: object[], constraints?: object[] }} blueprint
 * @returns {{ links: [string, string][], docks: [string, string][] }}
 */
export function listLinks({ entities, wires, constraints = [] }) {
  const docks = [], links = [...wires.map(({ fromId, toId }) => [fromId, toId]), ...constraints.map(({ entities: ends }) => ends)];
  for (const { id, dupeInfo } of entities) {
    if (dupeInfo?.Socket) docks.push([id, dupeInfo.Socket.Plug]);
    if (dupeInfo?.SFLink) links.push([dupeInfo.SFLink.link, id]);
    if (dupeInfo?.Transmitter) links.push([dupeInfo.Transmitter, id]);
    if (dupeInfo?.Other && dupeInfo.Other > id) links.push([id, dupeInfo.Other]);
  }
  return { links, docks };
}

/**
 * @typedef {object} DupeSummary
 * @property {{ title: string, count: number }[]} known what works here
 * @property {{ title: string, count: number }[]} foreign classes that have only a card
 * @property {number} props without a wire, whether they are in the blueprint or not
 * @property {number} wires in the blueprint
 * @property {number} cables their wires are not in the blueprint, here a cable does without them
 * @property {string[]} lostWires wires of ports that do not exist here
 */

/**
 * @param {object} dupe see isDupe()
 * @param {Map<string, Function>} entityClasses
 * @param {{ name?: string, withProps?: boolean, file?: string }} [options] withProps: also props without a wire, which do nothing here, file: id of
 *   the DupeFile
 * @returns {{ blueprint: object, summary: DupeSummary, wires: object[], cables: [string, string][] }} blueprint: with "arrange" if its cards are only about
 *   where they should be, a list of ids if the file has the places of the others. wires: all of the dupe as they are there, also those that the
 *   blueprint has cables for, cables: the ids of their plugs
 */
export function readDupeCircuit(dupe, entityClasses, { name = "", withProps = false, file = "" } = {}) {
  const entities = new Map(listEntries(dupe.Entities).filter(([, entity]) => typeof entity?.Class === "string"));
  const idOf = (index) => `dupe_${index}`;
  const getId = (index) => (entities.has(String(index)) ? idOf(index) : null);
  /** @type {Map<string, Item>} */
  const items = new Map();
  const pluggedIn = findPluggedIn(dupe, entities);
  const { notes, canvas } = readNotes(entities), outputNames = new Map();
  const reads = new Map([...entities].map(([index, entity]) => {
    const read = { entity, ...readDupedEntity(entity, getId) }, note = notes.get(index), motd = readMotd(read.record, note?.message);
    if (motd) Object.assign(read, { className: motd.className, record: motd });
    const { record } = read;
    record.id = idOf(index);
    if (pluggedIn.has(index)) record.dupeInfo = { Socket: { Plug: idOf(pluggedIn.get(index)) } };
    if (note) {
      record.node = note.node;
      Object.assign(record.config, note.settings);
    }
    if (motd) outputNames.set(record.id, new Map(MOTD_OUTPUTS));
    if (note && record.className === VALUE) outputNames.set(record.id, nameOutputs(record, note.names));
    return [index, read];
  }));
  const dupedWires = listWires(entities), records = new Map([...reads].map(([index, { record }]) => [index, record]));
  const indexById = new Map([...records].map(([index, { id }]) => [id, index]));
  const plugged = findPlugged(records, (id) => indexById.get(id));
  forgetOldSockets(notes, plugged);
  const cables = findCables({ dupe, entities, records, notes, plugged, wires: dupedWires });
  const { records: drives, ownerOf } = buildDrives(dupe, reads, notes, dupedWires, idOf);
  const addItem = (index, entity, read) => items.set(read.record.id, new Item(index, entity, read, entityClasses));
  for (const record of drives) addItem("", {}, { className: record.className, isForeign: false, record });
  for (const [index, { entity, ...read }] of reads) addItem(index, entity, read);
  for (const [id, names] of outputNames) items.get(id).outputNames = names;

  const otherPlug = new Map(cables.flatMap(({ ends }) => [ends, ends.toReversed()]).map((ends) => ends.map(idOf)));
  const constraints = cables.map(({ ends, color, length }) => ({ type: "Rope", entities: ends.map(idOf), color, ...(length === undefined ? {} : { length }) }));
  // A cord hangs on the thing itself in the game. Here it is that of a socket, which has the wires of the plug
  const cordOf = new Map();
  for (const [index, { cord, rope = {} }] of notes) {
    const id = idOf(index), plug = records.get(index);
    if (!cord || plug.className !== PLUG || otherPlug.has(id)) continue;
    const record = { id: `${id}_cord`, className: SOCKET, ...(cord.name ? { wireName: String(cord.name) } : {}), config: { ...plug.config }, node: cord.node };
    addItem("", {}, { className: SOCKET, isForeign: false, record });
    cordOf.set(id, record.id);
    constraints.push({ type: "Rope", entities: [id, record.id], color: rope.color, length: rope.length });
  }

  const wires = [], gameWires = [], lostWires = [];
  const used = new Map([...items.keys()].map((id) => [id, { inputs: new Set(), outputs: new Set() }]));
  for (const { from, output, to, input } of dupedWires) {
    const [source, target] = [from, to].map((index) => items.get(cordOf.get(idOf(index)) ?? idOf(index)));
    const toPort = target.useInput(input), fromPort = source.useOutput(output);
    if (!fromPort || !toPort) {
      lostWires.push(`${source.kindName}: ${output} → ${target.kindName}: ${input}`);
      continue;
    }
    const [fromId, toId] = [source.record.id, target.record.id];
    gameWires.push({ fromId: idOf(from), fromPort: source.outputNames.has(output) ? normalizePortName(output) : fromPort, toId: idOf(to), toPort });
    if (otherPlug.get(fromId) === toId) continue; // the cable does that
    wires.push({ id: `wire_${wires.length + 1}`, fromId, fromPort, toId, toPort });
    // Ports of a part are in the card of its drive
    used.get(ownerOf.get(fromId) ?? fromId).outputs.add(`${fromId} ${fromPort}`);
    used.get(ownerOf.get(toId) ?? toId).inputs.add(`${toId} ${toPort}`);
  }
  findTypes(items, wires);

  const isIdleProp = ({ className, record: { id } }) => className === PROP && !ownerOf.has(id) && !used.get(id).inputs.size && !used.get(id).outputs.size;
  const props = [...items.values()].filter(isIdleProp).length;
  const shown = [...items.values()].filter((item) => withProps || !isIdleProp(item));
  for (const item of shown) item.finish();
  const { nodes: pageNodes, ...drawn } = canvas;
  const pageRecords = pageNodes.filter(({ className }) => entityClasses.get(className)?.isInWorld === false).map((record, i) => ({ ...record, id: `dupe_page_${i}` }));
  const blueprint = {
    ...(name ? { info: { name } } : {}),
    entities: [...shown.map(({ record }) => record), ...pageRecords],
    wires,
    ...Object.fromEntries(Object.entries({ constraints, ...drawn }).filter(([, list]) => list.length))
  };
  const { links, docks } = listLinks(blueprint);
  const cards = shown.filter(({ record: { id } }) => !ownerOf.has(id));
  const ownLinks = links.map((ids) => ids.map((id) => ownerOf.get(id) ?? id));
  // Everything of a drive is one card, and that lies on whatever its parts lie on
  const partsOf = Map.groupBy(ownerOf.keys(), (id) => ownerOf.get(id));
  const allBases = new Map([...findBases(dupe, entities)].map((pair) => pair.map(idOf)));
  const baseOf = new Map(cards.flatMap(({ record: { id } }) => {
    const base = [id, ...(partsOf.get(id) ?? [])].map((part) => allBases.get(part)).map((part) => ownerOf.get(part) ?? part).find((other) => other && other !== id);
    return base ? [[id, base]] : [];
  }));
  // Everything on the plate of an export is welded to it. There a circuit is what is wired or plugged together, as a card in its slot, and a cable goes
  // from one to the next
  const cardIds = new Set(cards.map(({ record: { id } }) => id)), areCards = (pair) => pair.every((id) => cardIds.has(id));
  const wiredIds = wires.map(({ fromId, toId }) => [fromId, toId].map((id) => ownerOf.get(id) ?? id));
  const isOnPlate = (id) => entities.has(baseOf.get(id)?.replace(/^dupe_/, "")) && isNewPlate(entities.get(baseOf.get(id).replace(/^dupe_/, "")));
  for (const [i, group] of findGroups([...cardIds], [...wiredIds, ...docks].filter(areCards)).entries()) {
    if (group.some(isOnPlate)) for (const id of group) baseOf.set(id, `${CIRCUIT_BASE}${group.length > 1 ? i : "rest"}`);
  }
  const isPlaced = ({ record: { node } }) => Boolean(node?.position), placed = cards.filter(isPlaced), loose = cards.filter((item) => !isPlaced(item));
  const looseIds = new Set(loose.map(({ record: { id } }) => id)), areLoose = (pair) => pair.every((id) => looseIds.has(id));
  if (loose.length) blueprint.arrange = placed.length ? [...looseIds] : true;
  const places = layoutGraph(loose.map((item) => item.getBox(used.get(item.record.id))), ownLinks.filter(areLoose), {
    docks: docks.filter(areLoose), bases: baseOf, spots: new Map(loose.map(({ record, entity }) => [record.id, (record.node?.gamePlace ?? readGamePlace(entity))?.pos]).filter(([, pos]) => pos))
  });
  const top = placed.length ? BELOW + Math.max(...placed.map(({ record: { node } }) => Number(node.position.y) || 0)) + SCREEN.height : 0;
  for (const spot of places.values()) spot.y += top;
  for (const { entity, record } of shown) {
    const { id } = record, { gamePlace = readGamePlace(entity), ...node } = record.node ?? {}, owner = ownerOf.get(id), { inputs, outputs } = used.get(id);
    // A plug that is only the end of a cable
    const cardView = otherPlug.has(id) && !inputs.size && !outputs.size ? "minimal" : "compact";
    record.node = {
      ...(owner ? {} : { cardView }),
      position: places.get(owner ?? id) ?? items.get(owner)?.record.node.position,
      ...node,
      gamePlace: gamePlace && { ...gamePlace, id, base: baseOf.get(id) ?? "", file }
    };
  }

  const real = cards.filter((item) => !isIdleProp(item));
  return {
    blueprint,
    summary: {
      known: countTitles(real.filter(({ isForeign }) => !isForeign).map(({ kindName }) => kindName)),
      foreign: countTitles(real.filter(({ isForeign }) => isForeign).map(({ kindName }) => kindName)),
      props,
      wires: wires.length,
      cables: cables.length,
      lostWires
    },
    wires: gameWires,
    cables: cables.map(({ ends }) => ends.map(idOf))
  };
}
