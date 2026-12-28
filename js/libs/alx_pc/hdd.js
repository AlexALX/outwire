// js/libs/alx_pc/hdd.js
// What ALX PC does with DHDDs: a chip makes one hard drive out of several (alx_pc/HDD.txt),
// another one keeps the settings of the BIOS (alx_pc/BIOS_Chipset.txt).

import { readHddLayout } from "./hdd_layout.js";

const BANK = /^Bank(\d+)$/; // Bank1 to Bank4, but somebody can change the chip
const BANK_CLASS = "gmod_wire_dhdd";

const ROM_CELLS = [
  "boot drive, its number on the bus. 0 and 1 are the first one",
  "boot drive, its bus: 0 is PCIe, 1 is PCI",
  "boot drive, the number of the bus",
  "boot drive, its USB port. -1 is none"
];

const ROM_LAYOUT = {
  parts: [],
  describe: (cell) => (cell < ROM_CELLS.length ? `BIOS settings: ${ROM_CELLS[cell]}` : "The BIOS does not use this cell")
};

function getWiredDhdd(chip, input) {
  const entity = chip.inputs.get(input)?.value;
  return entity?.className === BANK_CLASS && entity.valid ? entity : null;
}

/** DHDDs of a chip in the order of its firmware: without empty inputs, repeats and other devices. */
function getBanks(chip) {
  const inputs = [...chip.inputs?.keys() ?? []].filter((name) => BANK.test(name));
  inputs.sort((a, b) => Number(BANK.exec(a)[1]) - Number(BANK.exec(b)[1]));
  const banks = new Set(inputs.map((input) => getWiredDhdd(chip, input)));
  banks.delete(null);
  return [...banks];
}

/**
 * The chip of a USB device that has this hard drive in it, null: it is a usual one. Both get the number of the controller chip.
 * @param {object} world CircuitWorld
 */
export function findUsbChip(world, chip) {
  const controller = world.getInputSource(chip.id, "InA");
  if (!controller) return null;
  return [...world.entities.values()].find(({ id, inputs }) => inputs.has("UsbBoard") && world.getInputSource(id, "ContID") === controller) ?? null;
}

/**
 * What a DHDD is used for, by the wires to the chips.
 * @returns {{ chip: object|null, isDrive: boolean, banks: object[], isSigned: boolean, readLayout: (area: object) => object|null }}
 *   isDrive: the chip makes a hard drive of the banks, banks: DHDDs of the same hard drive in their order, or only this one; isSigned: the bytes are
 *   numbers that can be below zero; readLayout: see readHddLayout(), for the memory of all banks
 */
export function findDhddUse(world, dhdd) {
  for (const chip of world.entities.values()) {
    const banks = getBanks(chip);
    if (banks.includes(dhdd)) return { chip, isDrive: true, banks, isSigned: false, readLayout: readHddLayout };
    if (getWiredDhdd(chip, "ROM") === dhdd) {
      return { chip, isDrive: false, banks: [dhdd], isSigned: true, readLayout: () => ROM_LAYOUT };
    }
  }
  return { chip: null, isDrive: false, banks: [dhdd], isSigned: false, readLayout: readHddLayout };
}
