// js/world/find_entities.js
// ents.Find...() of the game: which entities are somewhere or have a name. The world itself is never found.

import { length, sub } from "../libs/transform.js";
import { isValidEntity } from "./entities.js";
import { getWorldBox } from "./entity_methods.js";

const find = ({ entities }, matches) => entities.getAll().filter((ent) => isValidEntity(ent) && matches(ent));

/** How far a point is from the box of an entity, 0 if it is inside. */
function getDistance(ent, point) {
  const { min, max } = getWorldBox(ent);
  return length(point.map((x, i) => Math.max(min[i] - x, 0, x - max[i])));
}

/** Is a text this name? Small and capital letters are the same, and a star is any text. */
function makeNameFilter(name) {
  const pattern = new RegExp(`^${name.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^]*")}$`, "i");
  return (text) => pattern.test(text);
}

/** ents.FindInSphere() @param {import("./world.js").World} world @param {number[]} center */
export const findInSphere = (world, center, radius) => find(world, (ent) => getDistance(ent, center) <= radius);

/** ents.FindInBox(), its corners in any order @param {number[]} a @param {number[]} b */
export const findInBox = (world, a, b) => find(world, (ent) => {
  const { min, max } = getWorldBox(ent);
  return a.every((x, i) => min[i] <= Math.max(x, b[i]) && max[i] >= Math.min(x, b[i]));
});

/** ents.FindByClass() */
export function findByClass(world, name) {
  const isIt = makeNameFilter(name);
  return find(world, (ent) => isIt(ent.className));
}

/** ents.FindByModel() */
export function findByModel(world, name) {
  const isIt = makeNameFilter(name);
  return find(world, (ent) => isIt(ent.model));
}

/** Entities cannot get the names that ents.FindByName() looks for: those come from maps. The name of a player is another one. */
export const findByName = (world, name) => find(world, (ent) => name !== "" && !ent.isPlayer && ent.name === name);

/** E2Lib.filterList(): takes out what the filter does not want, the last one comes to its place. */
export function filterList(list, isWanted) {
  for (let i = 0; i < list.length;) {
    if (isWanted(list[i])) {
      i += 1;
      continue;
    }
    const last = list.pop();
    if (i < list.length) list[i] = last;
  }
  return list;
}
