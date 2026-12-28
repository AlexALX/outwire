// js/ui/nodes/cd/disc_save_modal.js
// Window "Save Disc to File", and what an image of a disc does not have.

import { getImageLosses } from "../../../libs/alx_pc/disc.js";
import { findAlxDiscType } from "../../../libs/alx_pc/drives.js";
import { getDiscGeometry, hasDiscData } from "../../../libs/cd/disc.js";
import { createDeviceSaveModal } from "../device_save_modal.js";
import { writeDisc } from "../device_tasks.js";

/** What an image of this disc would not have, or "". */
export function describeLosses({ settings, memory }) {
  const geometry = getDiscGeometry(settings);
  const losses = getImageLosses(geometry, findAlxDiscType(geometry, getDiscGeometry), memory);
  const parts = [];
  if (losses.sectors) parts.push(`written sectors that ALX PC does not use: ${losses.sectors}`);
  if (losses.numbers) parts.push(`numbers cut to 4 bytes: ${losses.numbers}`);
  return parts.length ? `Lost in the image: ${parts.join(", ")}.` : "";
}

export function createDiscSaveModal() {
  const modal = createDeviceSaveModal({
    title: "Save Disc to File",
    optionsKey: "e2nodes.discSaveOptions",
    fallback: "disc",
    imageHint: ", only the bytes of all sectors in the order of ALX PC. The disc type is found again by the size, color and skin are not saved"
  });
  return {
    /** @param {{ name: string, settings: object, memory: Map<string, number[]> }} disc */
    open: (disc) => modal.open([{
      name: disc.name,
      write: (format) => writeDisc(disc, format),
      note: hasDiscData(disc.memory) ? describeLosses(disc) : "This disc is empty: the image will be filled with zeros."
    }]),
    openArchive: modal.openArchive
  };
}
