// js/libs/model_boxes.js
// How big models are. There are no files of models here, so this only knows those whose size follows from their name, others get a usual box.

import { getColliderBounds, getPartModel } from "./cd/models.js";

const UNIT = 47.45; // what "1" in the names of the blocks and plates of PHX means
const PLATE_HEIGHT = 3;
const HOLOGRAM_SIZE = 12; // nearly all models of Wiremod for holograms fill a cube of this size

/** "025" -> 0.25, "1" -> 1, "150" -> 1.5 */
function readSize(text) {
  if (text.startsWith("0")) return Number(`0.${text.slice(1)}`);
  return text.length === 3 ? Number(text) / 100 : Number(text);
}

const around = (sizes) => ({ min: sizes.map((size) => -size / 2), max: sizes.map((size) => size / 2) });

/** @param {string} model @returns {{ min: number[], max: number[] }|null} null: its size is not known */
export function getModelBox(model) {
  const path = String(model ?? "").toLowerCase().replaceAll("\\", "/");
  if (path.startsWith("models/holograms/")) return around([HOLOGRAM_SIZE, HOLOGRAM_SIZE, HOLOGRAM_SIZE]);
  const bounds = getColliderBounds(getPartModel(path).collider);
  if (bounds) return bounds;
  const [, kind, ...sizes] = /^models\/hunter\/(?:blocks|plates)\/(cube|plate)(\d+)(?:x(\d+))?(?:x(\d+))?\.mdl$/.exec(path) ?? [];
  const [width, length = width, height = length] = sizes.filter((size) => size !== undefined).map((size) => readSize(size) * UNIT);
  if (!kind || ![width, length, height].every((size) => size > 0)) return null;
  return around(kind === "plate" ? [width, length, PLATE_HEIGHT] : [width, length, height]);
}
