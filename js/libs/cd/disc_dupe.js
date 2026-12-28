// js/libs/cd/disc_dupe.js
// CD Disks in dupes of the game, see ENT:BuildDupeInfo() in lua/entities/gmod_wire_cd_disk.lua.
// The tables look like in libs/advdupe2.js. The colour and the name are the ones that the
// Colour tool and the Wire Namer tool save.

import { BYTES_PER_BLOCK, normalizeDiscSettings, unpackSectors } from "./disc.js";

const CLASS_NAME = "gmod_wire_cd_disk";
const INDEX = 1;
// A disc that lies on the ground, as the game saves it
const POSITION = "[0 0 -2.873]";
const HEIGHT = 1.9111;

/** Table of the game with number keys -> [key, value]. JSON has an array for keys 1, 2, 3... */
const getCells = (table) =>
  Array.isArray(table) ? table.map((value, i) => [i + 1, value]) : Object.entries(table ?? {});

function readColor(color) {
  const parts = [color?.r, color?.g, color?.b].map(Number);
  // White is no colour at all
  if (parts.some((part) => !(part >= 0 && part <= 255)) || parts.every((part) => part === 255)) {
    return null;
  }
  return `#${parts.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;
}

/** One CD Disk of a dupe, see readDupeDiscs(). */
export function readDisc(entity) {
  const { WireDupeInfo: info = {}, colour, WireName } = entity.EntityMods ?? {};
  const sectors = Object.entries(info.DiskMemory ?? {}).map(([key, index]) => {
    const block = new Array(BYTES_PER_BLOCK).fill(0);
    for (const [cell, value] of getCells(info[`DiskData${index}`])) {
      if (Number(cell) < BYTES_PER_BLOCK && typeof value === "number") block[Number(cell)] = value;
    }
    return [key, block];
  });
  const { color, ...settings } = normalizeDiscSettings({
    model: entity.Model,
    precision: info.Precision ?? entity.Precision,
    iradius: info.IRadius ?? entity.IRadius,
    skin: info.Skin ?? entity.Skin
  });
  return {
    name: String(WireName?.name ?? "").trim(),
    settings,
    color: readColor(colour?.Color),
    memory: unpackSectors(Object.fromEntries(sectors))
  };
}

/**
 * All CD Disks of a dupe.
 * @param {object} dupe see decodeDupe()
 * @returns {{ name: string, settings: object, color: string|null, memory: Map<string, number[]> }[]}
 *   name: "" if it has none, color: null if it was not painted
 */
export function readDupeDiscs(dupe) {
  return Object.values(dupe?.Entities ?? {})
    .filter((entity) => entity?.Class === CLASS_NAME)
    .map(readDisc);
}

/** Only the cells that are not 0, like the CD Ray keeps them. */
function createCells(block) {
  return Object.fromEntries([...block.entries()].filter(([, value]) => value));
}

/**
 * Dupe with one CD Disk.
 * @param {{ name: string, settings: object, color: string|null, memory: Map<string, number[]> }} disc
 *   color: null to leave the disc as its skin is
 */
export function createDiscDupe({ name, settings, color, memory }) {
  const { model, precision: Precision, iradius: IRadius, skin: Skin } = normalizeDiscSettings(settings);
  const keys = [...memory.keys()];
  const mods = {
    WireDupeInfo: {
      Precision,
      IRadius,
      Skin,
      DiskMemory: Object.fromEntries(keys.map((key, i) => [key, i])),
      ...Object.fromEntries(keys.map((key, i) => [`DiskData${i}`, createCells(memory.get(key))]))
    }
  };
  if (name) mods.WireName = { name };
  if (color) {
    const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
    mods.colour = { Color: { r, g, b, a: 255 }, RenderMode: 0, RenderFX: 0 };
  }
  const entity = {
    Class: CLASS_NAME,
    Model: model,
    Precision,
    IRadius,
    Skin,
    CollisionGroup: 0,
    PhysicsObjects: { 0: { Pos: POSITION, Angle: "{0 0 0}", Frozen: true } },
    BuildDupeInfo: { IsNPC: false, IsVehicle: false },
    EntityMods: mods
  };
  return {
    Entities: { [INDEX]: entity },
    Constraints: [],
    HeadEnt: { Index: INDEX, Pos: "[0 0 0]", Z: HEIGHT },
    Description: ""
  };
}
