// js/ui/nodes/cd/disc_loader.js
// The discs of ALX PC, which come from samples/discs/. Their list is made by scripts/manifests.mjs.

import { normalizeDiscSettings } from "../../../libs/cd/disc.js";
import { download, readDiscs } from "../device_tasks.js";

const DISCS_URL = "./samples/discs/";

/**
 * Discs that come with the project, without their data.
 * @returns {Promise<{ file: string, name: string, settings: object }[]>}
 */
export async function loadDiscList() {
  const list = JSON.parse(new TextDecoder().decode(await download(`${DISCS_URL}manifest.json`)));
  return list.map(({ file, name, ...settings }) => ({
    file,
    name,
    settings: normalizeDiscSettings(settings)
  }));
}

/** A disc from the list with its data. */
export async function loadDisc(file) {
  const [disc] = await readDiscs(new Uint8Array(await download(`${DISCS_URL}${encodeURIComponent(file)}`)), file);
  return disc;
}
