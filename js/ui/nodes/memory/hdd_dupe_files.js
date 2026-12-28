// js/ui/nodes/memory/hdd_dupe_files.js
// What a dupe of a hard drive of ALX PC is made of: the one of the game from samples/dupes/ and the codes of its chips.

import { readIncludeFiles } from "../../editor/expression2/include_files.js";
import { download } from "../device_tasks.js";

const DUPES_URL = "./samples/dupes/alx_pc/";

/** What a hard drive can be in the game. mains: codes of its chips */
export const HDD_DEVICES = Object.freeze({
  hdd: { title: "Hard drive", file: "hdd.txt", mains: ["alx_pc/HDD.txt"] },
  flash: { title: "USB flash drive", file: "flash_drive.txt", mains: ["alx_pc/HDD.txt", "alx_pc/HDD_Controller.txt", "alx_pc/USB_Device.txt"] }
});

/**
 * @param {keyof typeof HDD_DEVICES} id
 * @param {(path: string) => Promise<string|null>} readCode code of a file, null: there is none, and the one in the dupe stays
 * @returns {Promise<{ template: Uint8Array, codes: object }>} see writeDhdds()
 */
export async function loadHddDevice(id, readCode) {
  const { file, mains } = HDD_DEVICES[id];
  const readMain = async (path) => {
    const code = await readCode(path).catch(() => null);
    return code === null ? [] : [[path, { code, includes: Object.fromEntries(await readIncludeFiles(code, readCode)) }]];
  };
  const [template, ...codes] = await Promise.all([download(`${DUPES_URL}${file}`), ...mains.map(readMain)]);
  return { template: new Uint8Array(template), codes: Object.fromEntries(codes.flat()) };
}
