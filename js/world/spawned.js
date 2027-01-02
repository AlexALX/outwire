// js/world/spawned.js
// Entities that chips make while they run: props, seats and holograms. They are in the world and everything can find and move them, but not in the
// circuit: they have no card and no ports, and blueprints do not know them. This is no simulator of the game: an entity is only a place, an owner and the
// name of a model, so that chips go on as they would there. Nothing falls, collides or is drawn, and there are no files of the game.

import { getPartModel } from "../libs/cd/models.js";
import { getModelBox } from "../libs/model_boxes.js";
import { Entity, SOLID_TYPES } from "./entities.js";
import { hasPhysics } from "./entity_methods.js";

export const PROP_CLASS = "prop_physics";
export const SEAT_CLASS = "prop_vehicle_prisoner_pod";
export const HOLOGRAM_CLASS = "gmod_wire_hologram";
const HOLOGRAM_CLASSES = new Set([HOLOGRAM_CLASS, "starfall_hologram"]);

/** Types of seats that seatSpawn() knows, only their names: the chip says which model it wants. */
export const SEAT_TYPES = new Set(["Chair_Office1", "Chair_Office2", "Chair_Plastic", "Chair_Wood", "Seat_Airboat", "Seat_Jalopy", "Seat_Jeep"]);

/** util.IsValidProp(): without the files of the game every name that looks like a model is one. */
export const isModel = (model) => /^models\/.+\.mdl$/i.test(String(model ?? "").replaceAll("\\", "/"));

/** Entity:SetModel(). Cards know by themselves how big they are. */
export function setModel(ent, model) {
  ent.model = model;
  if (!ent.isSpawned) return;
  const { min, max } = getModelBox(model) ?? { min: [-8, -8, -8], max: [8, 8, 8] };
  ent.boundsMin = min;
  ent.boundsMax = max;
}

/**
 * ents.Create()
 * @param {import("./world.js").World} world
 * @param {object} options those of Entity
 * @param {boolean} [isLocal] only the side of the player knows it, see EntityWorld.addLocal()
 */
export function spawnEntity({ entities }, options, isLocal = false) {
  const { className, model = "" } = options, isHologram = HOLOGRAM_CLASSES.has(className);
  const ent = new Entity({ mass: getPartModel(model).mass, ...options });
  Object.assign(ent, { isSpawned: true, isVehicle: className === SEAT_CLASS, hasNoPhysics: isHologram });
  if (isHologram) ent.solid = SOLID_TYPES.SOLID_NONE;
  setModel(ent, ent.model);
  return isLocal ? entities.addLocal(ent) : entities.add(ent);
}

/** The object that stands for the physics of an entity, its only bone. Two of the same entity are the same one. Null: it has none. */
export const getBone = (ent, index = 0) => (index === 0 && hasPhysics(ent) ? (ent.physicsObject ??= Object.freeze({ entity: ent, index })) : null);

/** The entity of a bone, null: it is no valid bone. */
export const getBoneEntity = (bone) => (hasPhysics(bone?.entity) ? bone.entity : null);

/** Takes all of them out of the world. */
export function removeSpawned({ entities }) {
  for (const ent of entities.getAll()) if (ent.isSpawned) entities.remove(ent);
}
