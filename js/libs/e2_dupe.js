// js/libs/e2_dupe.js
// E2 chips in dupes of the game, see MakeWireExpression2() and ENT:ResetContext() in lua/entities/gmod_wire_expression2/init.lua. The tables
// look like in advdupe2.js.

import { encodeDupeCode, readDupeCode } from "./advdupe2.js";

const CLASS_NAME = "gmod_wire_expression2";

/**
 * @typedef {object} DupedChip
 * @property {string} name
 * @property {string} path of its main file, as the game has it: "expression2/chip.txt". "": it was not saved, or the dupe is an old one
 * @property {string} code
 * @property {Map<string, string>} includes paths as in #include -> codes
 */

const getText = (value) => (typeof value === "string" ? value : "");

/** All chips of a dupe with a code: the game saves none for those with errors. @param {object} dupe see decodeDupe() @returns {object[]} its entities */
export const listChips = (dupe) => Object.values(dupe?.Entities ?? {}).filter((entity) => entity?.Class === CLASS_NAME && getText(entity._original));

/** @param {object} entity see listChips() @returns {DupedChip} */
export const readChip = ({ _original: original, _name: name, filepath, inc_files: includes }) => ({
  name: getText(name).trim() || "generic",
  path: getText(filepath),
  code: readDupeCode(original),
  includes: new Map(Object.entries(includes ?? {}).filter(([, code]) => typeof code === "string"))
});

/** Inputs of a chip that have a wire. */
export const listWiredInputs = (entity) => Object.keys(entity.EntityMods?.WireDupeInfo?.Wires ?? {});

/**
 * Keys that are tables get lost in decodeDupe(). Chips only have them in "lookup", which says what variables have a table as their value: it is
 * filled again when the chip runs. Do it before a dupe is encoded again.
 */
export function dropLostKeys(dupe) {
  for (const { _vars: vars } of listChips(dupe)) if (vars?.lookup) vars.lookup = {};
}

/** @param {{ name: string, type: string }[]} ports type: as the game calls it, "NORMAL" for numbers */
const listPorts = (ports) => [ports.map(({ name }) => name), ports.map(({ type }) => type)];

/**
 * Another code for a chip.
 * @param {object} entity see listChips(), it is changed
 * @param {object} chip
 * @param {string} chip.code @param {Map<string, string>} chip.includes @param {string} chip.name
 * @param {{ name: string, type: string }[]} [chip.inputs] without them they stay as they are, the chip makes them again in the game
 * @param {{ name: string, type: string }[]} [chip.outputs]
 * @param {boolean} chip.keepVars without it the chip starts as if it was uploaded
 */
export function updateChip(entity, { code, includes, name, inputs, outputs, keepVars }) {
  entity._original = encodeDupeCode(code);
  entity.inc_files = Object.fromEntries(includes);
  entity._name = name;
  if (entity.DT?.InstanceName !== undefined) entity.DT.InstanceName = name;
  if (inputs) entity._inputs = listPorts(inputs);
  if (outputs) entity._outputs = listPorts(outputs);
  if (!keepVars) entity._vars = {};
}
