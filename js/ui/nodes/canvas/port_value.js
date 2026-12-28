// js/ui/nodes/canvas/port_value.js
// Values of ports as texts for the cards and their hints.

import { formatE2Table } from "../../../expression2/core/table.js";
import { isE2Table } from "../../../wire/types.js";
import { isAngle } from "../../../world/angle.js";
import { isEntityValue } from "../../../world/tostring.js";
import { isVec, isVec2, isVec4 } from "../../../world/vector.js";

const MAX_ITEMS = 2000; // the memory of a DHDD has up to 262144, and nobody reads so many

const isObject = (value) => typeof value === "object" && value !== null;

export function formatPortValue(value) {
  if (Array.isArray(value)) {
    if (value.length > MAX_ITEMS + 1) return `${formatPortValue(value.slice(0, MAX_ITEMS + 1)).slice(0, -1)},...]`;
    // Arrays of E2 start at 1, only matrices have something at 0
    const items = value[0] === undefined ? value.slice(1) : value;
    if (!items.some(isObject)) return JSON.stringify(items); // much faster for long lists, and cards do this all the time
    return `[${Array.from(items, (item) => (isObject(item) ? formatPortValue(item) : JSON.stringify(item ?? null))).join(",")}]`;
  }
  if (isObject(value)) {
    if (isE2Table(value)) return formatE2Table(value);
    if (isEntityValue(value)) return `${value.className} [${value.entIndex}]`;

    const list = (keys) => `(${[...keys].map((key) => value[key].toFixed(1).replace(/\.0$/, "")).join(", ")})`;
    if (isVec(value)) return list("xyz");
    if (isVec2(value)) return list("xy");
    if (isVec4(value)) return list("xyzw");
    if (isAngle(value)) return `ang${list("pyr")}`;
  }
  return JSON.stringify(value ?? "");
}
