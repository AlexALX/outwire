// js/ui/nodes/cd/disc_entries.js
// A disc in a list: how the disc window and "Insert Disc" show it.

import { getAlxSize } from "../../../libs/alx_pc/disc.js";
import { findAlxDiscType } from "../../../libs/alx_pc/drives.js";
import { DISC_DEFAULTS, getDiscGeometry, normalizeDiscSettings } from "../../../libs/cd/disc.js";
import { renderLibraryItem } from "./cd_library.js";

/** The disc of Wiremod. */
export const BLANK_DISC = Object.freeze({ name: "Blank disc", settings: { ...DISC_DEFAULTS } });

/**
 * @typedef {{ name: string, settings: object, sectors?: number, key?: string }} DiscEntry sectors: how many are written, key: only of a
 *   disc with data, where it is from
 */

/**
 * @param {DiscEntry} entry
 * @param {{ item: string, active?: boolean, group?: string, problem?: string }} options item, group: see renderLibraryItem(), problem: why
 *   it cannot be picked
 */
export function drawDiscEntry(entry, { item, active = false, group = "", problem = "" }) {
  const { color } = normalizeDiscSettings(entry.settings);
  const geometry = getDiscGeometry(entry.settings);
  const type = entry === BLANK_DISC ? null : findAlxDiscType(geometry, getDiscGeometry);
  const size = type ? getAlxSize(type.sectors) : `${geometry.sectors} sectors`;
  const used = entry.sectors ? `${getAlxSize(entry.sectors)} used` : type?.name ?? "";
  return renderLibraryItem({
    item,
    name: entry.name,
    note: problem || (entry.key ? used : size),
    icon: `<svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="${color}" /></svg>`,
    active,
    group,
    isDisabled: Boolean(problem)
  });
}
