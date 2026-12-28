// js/ui/nodes/cables/cable_shapes.js
// Pictures of cables, as SVG: the rope and the connector at its end, which is a plug that a hand can hold. As in
// connector_shapes.js they are drawn as seen from the socket: its edge is at x = 0 and the rope leaves to the right.

import { getConnectorColor } from "../../../wire/wire_colors.js";
import { CONNECTOR_GAP, drawPlugTip } from "./connector_shapes.js";

/** By the type of the connector. back: where the rope begins, width: of the rope, both in pixels. */
const LOOKS = {
  "": { back: 40, width: 6 },
  sata: { back: 35, width: 9, style: "flat" },
  hdmi: { back: 48, width: 8 },
  network: { back: 44, width: 5.5 },
  ps2: { back: 44, width: 5.5 },
  usb: { back: 50, width: 5.5 },
  front_usb: { back: 42, width: 8, style: "ribbon" },
  front_buttons: { back: 42, width: 5, style: "twisted" },
  audio: { back: 48, width: 4 }
};

/** Colors for the rope, any other one can be chosen too. */
export const CABLE_COLORS = Object.freeze([
  "#4b5060", "#8f97a8", "#d5d7de", "#e03131", "#ff8585", "#e8893a", "#f2cc60", "#3fae6a", "#55dede", "#8f95ff", "#8b35ff"
]);

/** Mixes a color "#rrggbb" with white or black, amount: 0 to 1. */
function mix(color, target, amount) {
  const channels = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const mixed = channels.map((value) => Math.round(value + (target - value) * amount));
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}
const lighten = (color, amount) => mix(color, 255, amount);
const darken = (color, amount) => mix(color, 0, amount);

/** The soft part of a connector where the rope begins. */
const drawRelief = (color, back) => `<path d="M${back - 12},-5.5h7l5,2v7l-5,2h-7z" fill="${darken(color, 0.5)}"/>
  <path d="M${back - 8.5},-5v10M${back - 5},-5v10" stroke="${color}" stroke-width="1.2"/>`;

const BODIES = {
  "": (color, edge, relief) => `${relief}<path d="M15,-12H24a6,6 0 0 1 6,6V6a6,6 0 0 1 -6,6H15z" fill="${color}" ${edge}/>
    <path d="M18.5,-7v14M22,-7v14M25.5,-6v12" stroke="${darken(color, 0.3)}" stroke-width="1.6" stroke-linecap="round"/>`,
  sata: (color, edge) => `<path d="M15,-13H30l4,5V8l-4,5H15z" fill="${color}" ${edge}/>
    <path d="M12,-15.5H25l3,2.5" stroke="#c3c8d2" stroke-width="2.4" fill="none"/>`,
  hdmi: (color, edge, relief) => `<rect x="15" y="-11" width="23" height="22" rx="4" fill="${color}" ${edge}/>
    <path d="M20,-6.5H33" stroke="${lighten(color, 0.3)}" stroke-width="2" stroke-linecap="round" opacity="0.7"/>${relief}`,
  network: (color, edge, relief) => `<rect x="15" y="-10" width="19" height="20" rx="3" fill="${color}" ${edge}/>
    <path d="M18,-10.5V-13.5L29,-10.5z" fill="${lighten(color, 0.3)}"/>${relief}`,
  ps2: (color, edge, relief) => `<path d="M15,-11.5H22a13,11.5 0 0 1 0,23H15z" fill="${color}" ${edge}/>
    <path d="M18,-7v14M21.5,-7v14" stroke="${darken(color, 0.35)}" stroke-width="1.6"/>${relief}`,
  usb: (color, edge, relief) => `<rect x="15" y="-10" width="25" height="20" rx="4" fill="${color}" ${edge}/>
    <path d="M21,0H33M29,-3l4,3l-4,3" stroke="${darken(color, 0.5)}" stroke-width="1.6" fill="none"/>${relief}`,
  front_usb: (color) => `<rect x="15" y="-13" width="20" height="26" rx="1.5" fill="#23262d" stroke="${color}" stroke-width="1.5"/>
    <path d="M19,-8h11M19,-4h11M19,0h11M19,4h11M19,8h11" stroke="${color}" stroke-width="1.6"/>
    <path d="M35,-9L43,-4V4L35,9z" fill="${color}"/>`,
  front_buttons: (color, edge) => `<path d="M32,-7C38,-7 37,0 43,0M32,7C38,7 37,0 43,0" stroke="${color}" stroke-width="3" fill="none"/>
    <path d="M15,-12.5h17v11.5h-17zM15,1h17v11.5h-17z" fill="#23262d" ${edge}/>`,
  audio: (color, edge) => `<rect x="15" y="-6" width="24" height="12" rx="3" fill="${color}" ${edge}/>
    <path d="M20,-6v12" stroke="${darken(color, 0.4)}" stroke-width="2"/>
    <path d="M39,-3.5h7l3,1.5v4l-3,1.5h-7z" fill="${darken(color, 0.5)}"/>`
};

/** Width of the card of a plug that is only the end of a cable. Its tip is outside of the card. */
export const getCableEndWidth = (type) => LOOKS[type].back - CONNECTOR_GAP;

/** The picture for such a card, see drawConnector(). */
export function drawCableEnd(type) {
  const color = getConnectorColor(type);
  const body = BODIES[type](color, `stroke="${lighten(color, 0.2)}" stroke-width="1.5"`, drawRelief(color, LOOKS[type].back));
  return `<svg class="connector-picture" width="1" height="1" aria-hidden="true">
    <g transform="translate(${CONNECTOR_GAP} 0) scale(-1 1)">${drawPlugTip(type)}${body}</g></svg>`;
}

/** Where a cord comes out of a card, drawn as if the card was at the left. */
export function drawCordRoot(type, color) {
  const own = color || getConnectorColor(type);
  const height = LOOKS[type].width + 9;
  return `<g class="cable-root"><rect x="-6" y="${-height / 2}" width="14" height="${height}" rx="3" fill="${darken(own, 0.45)}"
    stroke="${lighten(own, 0.25)}" stroke-width="1.5"/></g>`;
}

/**
 * The rope of a cable: lines that all get the same path.
 * @param {string} type of its connectors
 * @param {string} color "#rrggbb", "": the one of its connectors
 */
export function drawRope(type, color, isSelected) {
  const { width, style } = LOOKS[type];
  const own = color || getConnectorColor(type);
  const line = (stroke, lineWidth, more = "") => `<path class="cable-line" stroke="${stroke}" stroke-width="${lineWidth.toFixed(1)}" ${more}/>`;
  const details = {
    flat: () => line(darken(own, 0.3), width * 0.34) + line(lighten(own, 0.4), 1, `transform="translate(0 ${-width * 0.36})" opacity="0.7"`),
    ribbon: () => line(darken(own, 0.55), 4.4) + line(own, 2),
    twisted: () => line(darken(own, 0.55), width * 0.8, `stroke-dasharray="1 9"`)
      + line(lighten(own, 0.5), 1.2, `stroke-dasharray="4 6" stroke-dashoffset="4"`),
    round: () => line(lighten(own, 0.45), width * 0.26, `transform="translate(0 ${-width * 0.2})" opacity="0.55"`)
  };
  return [
    line("#000", width + 5, `stroke-opacity="0.36" transform="translate(2 5)"`),
    line(lighten(own, isSelected ? 0.75 : 0.26), width + 2),
    line(own, width),
    details[style ?? "round"](),
    `<path class="cable-line cable-grip"/>`
  ].join("");
}
