// js/libs/alx_pc/hdd_dupe.js
// Hard drives of ALX PC in dupes of the game: a chip with DHDDs at its inputs Bank1, Bank2... and all that is around them. The dupes to
// fill are those of the game, see samples/dupes/alx_pc/.

import { encodeDupeCode } from "../advdupe2.js";
import { getDhddData, isDhdd, setDhddData } from "../dhdd_dupe.js";

const CHIP_CLASS = "gmod_wire_expression2";
const CODE_FOLDER = "expression2/";
const BANK = /^Bank(\d+)$/;

const getWires = (entity) => entity?.EntityMods?.WireDupeInfo?.Wires ?? {};

/** Inputs of a chip with a DHDD and the index of that, in the order of the firmware. @returns {[string, string][]} */
function getBankWires(dupe, chip) {
  const seen = new Set();
  return Object.entries(getWires(chip))
    .filter(([input, { Src: index }]) => BANK.test(input) && isDhdd(dupe.Entities[index]))
    .sort(([a], [b]) => Number(BANK.exec(a)[1]) - Number(BANK.exec(b)[1]))
    .map(([input, { Src: index }]) => [input, String(index)])
    .filter(([, index]) => !seen.has(index) && seen.add(index));
}

const findHddChip = (dupe) => Object.values(dupe.Entities).find((entity) => entity?.Class === CHIP_CLASS && getBankWires(dupe, entity).length);

/**
 * Memories of the first hard drive of a dupe in the order of its banks, or else of all DHDDs that are there.
 * @returns {import("../dhdd_dupe.js").DhddData[]}
 */
export function readHddBanks(dupe) {
  const entities = dupe?.Entities ?? {}, chip = findHddChip({ Entities: entities });
  const banks = chip ? getBankWires({ Entities: entities }, chip).map(([, index]) => entities[index]) : Object.values(entities).filter(isDhdd);
  return banks.map(getDhddData);
}

const parseVector = (text) => text.slice(1, -1).trim().split(/\s+/).map(Number);
const addVectors = (a, b, sign = 1) => `[${parseVector(a).map((value, i) => value + sign * parseVector(b)[i]).join(" ")}]`;

/** Inputs of a chip for DHDDs, also those without a wire. */
const countBankInputs = (chip) => Object.values(chip._inputs?.[0] ?? {}).filter((input) => BANK.test(input)).length;

/**
 * One more DHDD at the next free input of the chip: a copy of the last one with its welds. It continues the row that the chip and its
 * first DHDD begin, as in the flash drive.
 */
function addBank(dupe, chip) {
  const wires = getBankWires(dupe, chip), [lastInput, lastIndex] = wires.at(-1);
  const getPos = (entity) => entity.PhysicsObjects[0].Pos;
  const step = addVectors(getPos(dupe.Entities[wires[0][1]]), getPos(chip), -1);
  const index = Math.max(...Object.keys(dupe.Entities).map(Number)) + 1;
  const bank = dupe.Entities[index] = structuredClone(dupe.Entities[lastIndex]);
  bank.PhysicsObjects[0].Pos = addVectors(getPos(bank), step);

  const chipWires = getWires(chip);
  const input = Object.values(chip._inputs[0]).filter((name) => BANK.test(name) && !chipWires[name])
    .sort((a, b) => Number(BANK.exec(a)[1]) - Number(BANK.exec(b)[1]))[0];
  chipWires[input] = { ...structuredClone(chipWires[lastInput]), Src: index };

  const constraints = Object.values(dupe.Constraints ?? {});
  const copies = constraints.flatMap((constraint) => {
    const side = Object.values(constraint.Entity ?? {}).findIndex(({ Index: other }) => String(other) === lastIndex);
    if (side < 0) return [];
    const copy = structuredClone(constraint), info = copy.BuildDupeInfo;
    Object.values(copy.Entity)[side].Index = index;
    // From the second entity to the first one
    if (info?.EntityPos) info.EntityPos = addVectors(info.EntityPos, step, side === 0 ? 1 : -1);
    return [copy];
  });
  dupe.Constraints = [...constraints, ...copies];
}

function removeEntity(dupe, index) {
  delete dupe.Entities[index];
  dupe.Constraints = Object.values(dupe.Constraints ?? {})
    .filter(({ Entity: ends }) => !Object.values(ends ?? {}).some(({ Index: other }) => String(other) === index));
  for (const entity of Object.values(dupe.Entities)) {
    const wires = getWires(entity);
    for (const [input, { Src: source }] of Object.entries(wires)) if (String(source) === index) delete wires[input];
  }
}

/** The newest codes instead of those from the day when the dupe was saved. */
function updateCode(chip, codes) {
  const { code, includes } = codes[String(chip.filepath ?? "").replace(CODE_FOLDER, "")] ?? {};
  // Keys that are tables get lost in decodeDupe(), and this has nothing else. The chip starts again after it was pasted
  if (chip._vars?.lookup) chip._vars.lookup = {};
  if (typeof code !== "string") return;
  chip._original = encodeDupeCode(code);
  chip.inc_files = includes;
}

/**
 * Puts the data of a hard drive into a dupe of one. Banks that are not needed go out of it, and those that it does not have are added while
 * its chip has inputs for them.
 * @param {object} dupe see decodeDupe(), it is changed
 * @param {import("../dhdd_dupe.js").DhddData[]} banks
 * @param {{ codes?: Record<string, { code: string, includes: Record<string, string> }>, name?: string }} [options] codes: of the chips by their
 *   paths, name: of a USB device, which is in a constant value
 */
export function fillHddDupe(dupe, banks, { codes = {}, name = "" } = {}) {
  const chip = findHddChip(dupe), limit = countBankInputs(chip);
  if (banks.length > limit) throw new Error(`This device takes up to ${limit} banks in the game, and here are ${banks.length}.`);
  while (getBankWires(dupe, chip).length < banks.length) addBank(dupe, chip);
  getBankWires(dupe, chip).forEach(([, index], i) => {
    if (banks[i]) setDhddData(dupe.Entities[index], banks[i]);
    else removeEntity(dupe, index);
  });
  for (const entity of Object.values(dupe.Entities)) {
    if (entity.Class === CHIP_CLASS) updateCode(entity, codes);
    if (entity.Class === "gmod_wire_value" && name) entity.value = [{ DataType: "STRING", Value: name }];
  }
  return dupe;
}
