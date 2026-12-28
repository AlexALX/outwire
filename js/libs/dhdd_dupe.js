// js/libs/dhdd_dupe.js
// Memories of DHDDs in dupes of the game, see ENT:BuildDupeInfo() in lua/entities/gmod_wire_dhdd.lua. The tables look like in advdupe2.js.

const CLASS_NAME = "gmod_wire_dhdd";
const INDEX = 1;
const MODEL = "models/bull/gates/microcontroller2_mini.mdl";
const HEIGHT = 1; // above the ground
const MAX_CELLS = 262144; // of a DHDD, the game does not read more either

/**
 * @typedef {{ cells: Float64Array, allowWrite: boolean, rom: boolean }} DhddData cells: all numbers from the first cell on, those after the
 *   end are 0
 */

export const isDhdd = (entity) => entity?.Class === CLASS_NAME;

/** @param {object} entity of a dupe, it is changed @param {DhddData} data */
export function setDhddData(entity, { cells, allowWrite, rom }) {
  const memory = {};
  cells.forEach((value, cell) => {
    if (value) memory[cell] = value;
  });
  const mods = entity.EntityMods ??= {};
  mods.WireDupeInfo = { ...mods.WireDupeInfo, DHDD: { Memory: memory, AllowWrite: allowWrite }, ROM: rom };
}

/** @param {object} entity of a dupe @returns {DhddData} */
export function getDhddData(entity) {
  const { DHDD: { Memory: memory = {}, AllowWrite: allowWrite = true } = {}, ROM: rom = false } = entity.EntityMods?.WireDupeInfo ?? {};
  // JSON has an array for the keys 1, 2, 3...
  const entries = (Array.isArray(memory) ? memory.map((value, i) => [i + 1, value]) : Object.entries(memory).map(([key, value]) => [Number(key), value]))
    .filter(([cell, value]) => Number.isInteger(cell) && cell >= 0 && Number.isFinite(value) && value !== 0);
  const cells = new Float64Array(Math.min(entries.reduce((size, [cell]) => Math.max(size, cell + 1), 0), MAX_CELLS));
  for (const [cell, value] of entries) if (cell < cells.length) cells[cell] = value;
  return { cells, allowWrite: Boolean(allowWrite), rom: Boolean(rom) };
}

/** Dupe with one DHDD. @param {DhddData} data @param {string} [name] of the tool "Wire Namer" */
export function createDhddDupe(data, name = "") {
  const entity = {
    Class: CLASS_NAME,
    Model: MODEL,
    CollisionGroup: 0,
    PhysicsObjects: { 0: { Pos: "[0 0 0]", Angle: "{0 0 0}", Frozen: true } },
    BuildDupeInfo: { IsNPC: false, IsVehicle: false },
    EntityMods: name ? { WireName: { name } } : {}
  };
  setDhddData(entity, data);
  return { Entities: { [INDEX]: entity }, Constraints: [], HeadEnt: { Index: INDEX, Pos: "[0 0 0]", Z: HEIGHT }, Description: "" };
}
