// js/circuit/dupe/dupe_bases.js
// What lies on what in a dupe. The tools of the game weld what they make to what the player has aimed at, in this order. A plug is welded to the
// socket that it is in too, which says nothing of this.

import { listEntries } from "../../libs/advdupe2.js";
import { getSocketKey } from "../../wire/plug_models.js";

const SOCKET = "gmod_wire_socket", PLUG = "gmod_wire_plug";
const isProp = ({ Class }) => Class.startsWith("prop_") && !Class.startsWith("prop_vehicle_");

/** Both ends of every weld, the one that was made later first. @param {Map<string, object>} entities by their indices */
function listWelds(dupe, entities) {
  return listEntries(dupe.Constraints).flatMap(([, constraint]) => {
    if (constraint?.Type !== "Weld") return [];
    const [first, second] = listEntries(constraint.Entity).map(([, end]) => String(end?.Index));
    return first !== second && entities.has(first) && entities.has(second) ? [[first, second]] : [];
  });
}

/** Sockets also stand on plugs: those are the edges of boards. Only of the same kind one can be in the other. */
function isConnection(first, second) {
  return [first, second].some(({ Class }) => Class === SOCKET) && [first, second].some(({ Class }) => Class === PLUG)
    && getSocketKey(first.Model) === getSocketKey(second.Model);
}

/** Older dupes do not say which plug is in a socket, but both are welded. @returns {Map<string, string>} index of a socket -> its plug */
export function findPluggedIn(dupe, entities) {
  const found = new Map();
  for (const ends of listWelds(dupe, entities)) {
    if (!isConnection(...ends.map((index) => entities.get(index)))) continue;
    const [socket, plug] = entities.get(ends[0]).Class === SOCKET ? ends : ends.toReversed();
    if (!entities.get(socket).EntityMods?.WireDupeInfo?.Socket) found.set(socket, plug);
  }
  return found;
}

/** @returns {Map<string, string>} index of an entity -> what it lies on, of props too */
export function findBases(dupe, entities) {
  const bases = new Map(), holders = new Map();
  for (const [first, second] of listWelds(dupe, entities)) {
    const [thing, base] = [entities.get(first), entities.get(second)];
    if (isConnection(thing, base)) continue;
    if (!bases.has(first)) bases.set(first, second);
    if (isProp(thing) && !isProp(base) && !holders.has(second)) holders.set(second, first); // welded by hand, the other way round
  }
  for (const [index, { BuildDupeInfo: info }] of entities) {
    const other = [holders.get(index), String(info?.DupeParentID)].find((base) => base !== index && entities.has(base));
    if (!bases.has(index) && other) bases.set(index, other);
  }
  return bases;
}
