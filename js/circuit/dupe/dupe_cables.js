// js/circuit/dupe/dupe_cables.js
// Types of connectors and cables in a dupe. The game has neither of them: there a type is only a model with a color, and a cable is a rope
// between two plugs whose ports are wired to each other.

import { canHaveCable, CONNECTOR_TYPES, normalizeConnector } from "../../libs/alx_pc/connector_types.js";
import { listEntries } from "../../libs/advdupe2.js";
import { getConnectorColor } from "../../wire/wire_colors.js";

const PLUG = "gmod_wire_plug", SOCKET = "gmod_wire_socket";
const WHITE = "#ffffff";

const toHex = ({ r, g, b }) => `#${[r, g, b].map((part) => Math.max(0, Math.min(255, Math.round(Number(part) || 0))).toString(16).padStart(2, "0")).join("")}`;
const getSide = ({ Class }) => (Class === PLUG ? "plug" : "socket");
const hasModel = (type, entity) => CONNECTOR_TYPES[type][getSide(entity)].model === String(entity.Model).toLowerCase();

/** The type that an entity looks like. @returns {{ type: string, isPainted: boolean }|null} */
function findLook(entity) {
  const color = toHex(entity.EntityMods?.colour?.Color ?? { r: 255, g: 255, b: 255 });
  const type = Object.keys(CONNECTOR_TYPES).find((id) => hasModel(id, entity)
    && CONNECTOR_TYPES[id][getSide(entity)].colors.some(({ rgb: [r, g, b] }) => toHex({ r, g, b }) === color));
  return type ? { type, isPainted: color !== WHITE } : null;
}

/** What is connected has the same type, or it would not fit here. A color says more than none: players forget to paint one of the two. */
function findType(ends) {
  const looks = ends.map(findLook).filter(Boolean), painted = looks.filter(({ isPainted }) => isPainted);
  const [type, ...others] = new Set((painted.length ? painted : looks).map((look) => look.type));
  return type && !others.length && ends.every((entity) => hasModel(type, entity)) ? type : "";
}

/** @param {[string, string][]} pairs @returns {string[][]} what is connected in any way */
function joinPairs(indices, pairs) {
  const groupOf = new Map(indices.map((index) => [index, [index]]));
  for (const [first, second] of pairs) {
    const [one, other] = [groupOf.get(first), groupOf.get(second)];
    if (one === other) continue;
    one.push(...other);
    for (const index of other) groupOf.set(index, one);
  }
  return [...new Set(groupOf.values())];
}

/** Ropes between two plugs, each plug has only one here. @returns {{ ends: [string, string], color: object|undefined }[]} */
function findRopes(dupe, entities) {
  const used = new Set();
  return listEntries(dupe.Constraints).flatMap(([, constraint]) => {
    if (constraint?.Type !== "Rope") return [];
    const ends = listEntries(constraint.Entity).map(([, end]) => String(end?.Index));
    if (ends.length !== 2 || ends[0] === ends[1] || ends.some((index) => used.has(index) || entities.get(index)?.Class !== PLUG)) return [];
    for (const index of ends) used.add(index);
    return [{ ends, color: constraint.color }];
  });
}

const isSamePort = ({ output, input }) => (output === "Out" ? "In" : output) === input;

/**
 * Gives plugs and sockets their types, and finds the cables between them.
 * @param {object} options
 * @param {object} options.dupe
 * @param {Map<string, object>} options.entities by their indices
 * @param {Map<string, object>} options.records of a blueprint by the same indices, settings of plugs and sockets change
 * @param {Map<string, import("./dupe_notes.js").EntityNote>} options.notes
 * @param {[string, string][]} options.plugged sockets and the plugs in them
 * @param {import("./dupe_circuit.js").DupedWire[]} options.wires
 * @returns {{ ends: [string, string], color: string, length?: number }[]} the look of their ropes, without a length nobody knows it
 */
export function findCables({ dupe, entities, records, notes, plugged, wires }) {
  const getPair = (first, second) => [first, second].sort().join(" ");
  const wiresOf = Map.groupBy(wires, ({ from, to }) => getPair(from, to));
  // Without a wire it is only a rope, and with others the player has made something else of it
  const ropes = findRopes(dupe, entities).filter(({ ends }) => wiresOf.get(getPair(...ends))?.every(isSamePort)
    && records.get(ends[0]).config.arrayInput === records.get(ends[1]).config.arrayInput);
  const roped = new Set(ropes.flatMap(({ ends }) => ends));

  const connectors = [...entities.keys()].filter((index) => [PLUG, SOCKET].includes(entities.get(index).Class));
  for (const group of joinPairs(connectors, [...plugged, ...ropes.map(({ ends }) => ends)])) {
    const noted = group.map((index) => notes.get(index)?.settings.connector).find((type) => typeof type === "string");
    const found = noted === undefined ? findType(group.map((index) => entities.get(index))) : normalizeConnector(noted);
    const connector = found && !canHaveCable(found) && group.some((index) => roped.has(index)) ? "" : found;
    for (const index of group) {
      const { config } = records.get(index), { socketKey } = notes.get(index)?.settings ?? {};
      // The key of the model would keep out what has the same type here
      Object.assign(config, connector ? { connector, socketKey: "default" } : {}, socketKey ? { socketKey: String(socketKey) } : {});
    }
  }
  for (const [socket, plug] of plugged) records.get(plug).config.socketKey = records.get(socket).config.socketKey;

  return ropes.map(({ ends, color }) => {
    const { rope } = notes.get(ends[0]) ?? notes.get(ends[1]) ?? {};
    if (rope) return { ends, color: rope.color ?? "", length: rope.length };
    const look = color ? toHex(color) : WHITE;
    return { ends, color: [WHITE, getConnectorColor(records.get(ends[0]).config.connector ?? "")].includes(look) ? "" : look };
  });
}
