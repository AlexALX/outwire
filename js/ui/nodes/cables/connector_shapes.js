// js/ui/nodes/cables/connector_shapes.js
// Pictures of connectors, as SVG: the usual one of plugs and sockets (type ""), the one of Data Transferers and Satellite Dishes
// (type "dish"), the one of Starfall chips with their screens and HUDs (type "starfall"), and those of js/libs/alx_pc/connector_types.js. The edge of the card is at x = 0 and the card is to the left
// of it. CSS mirrors the picture for a connector at the left edge.

import { CONNECTOR_TYPES } from "../../../libs/alx_pc/connector_types.js";
import { getConnectorColor } from "../../../wire/wire_colors.js";

/** How far a card with a plug stands from the one with its socket. Plugs are drawn as seen from the socket. */
export const CONNECTOR_GAP = 16;
/** The same for cards that are linked, see LinkDocks: the knob of a dish needs some of it, and the star of Starfall. */
export const LINK_GAP = 24;
const LINK_TYPES = ["dish", "starfall"];

const HOLE = "#0d0e11";
const GOLD = "#e2b84a";
const METAL = `fill="#c3c8d2" stroke="#747a88"`;
const PLASTIC = `fill="#23262d" stroke="#555a66"`;
const BOARD = "#44875f"; // the part of a circuit board that goes into a slot

/** A row of contacts, one below the other. */
function drawContacts(x, top, bottom, width, step = 5) {
  let contacts = "";
  for (let y = top; y <= bottom; y += step) {
    contacts += `<rect x="${x}" y="${y.toFixed(1)}" width="${width}" height="2.4" fill="${GOLD}"/>`;
  }
  return contacts;
}

/** Edges of a circuit board, each one with its contacts. */
const drawBoardEdges = (...edges) => edges.map(([y, height]) => (
  `<rect x="4" y="${y}" width="13" height="${height}" fill="${BOARD}"/>${drawContacts(4, y + 1.6, y + height - 3, 9, 3.8)}`
)).join("");

const SOCKETS = {
  // For two prongs
  "": (box) => `<path d="M-1,-15H10a3,3 0 0 1 3,3V-10H3V10H13V12a3,3 0 0 1 -3,3H-1z" ${box} stroke-linejoin="round"/>
    <path d="M14,-10H3V10H14" fill="${HOLE}" stroke="#5f5f9c" stroke-width="2"/><path d="M4,-4.5H8.5M4,4.5H8.5" stroke="${GOLD}" stroke-width="4.6"/>`,
  // A coaxial connector: a thread with a hole for the pin
  dish: (box) => `<path d="M-1,-13H3a2,2 0 0 1 2,2V11a2,2 0 0 1 -2,2H-1z" ${box}/><path d="M6,-7H16l1.5,1.5V5.5L16,7H6z" ${METAL}/>
    <path d="M8.5,-7v14M11,-7v14M13.5,-7v14" stroke="#747a88" stroke-width="1.2"/>
    <path d="M6.5,-4.6H16" stroke="#fff" stroke-width="1.2" opacity="0.6"/><path d="M17.5,-2H9a2,2 0 0 0 0,4H17.5z" fill="${HOLE}"/>`,
  // A notch for the tip of an arrow
  starfall: (box) => `<path d="M-1,-16H9a3,3 0 0 1 3,3V-9L3,0L12,9V13a3,3 0 0 1 -3,3H-1z" ${box} stroke-linejoin="round"/>
    <path d="M11,-5.6L5.4,0L11,5.6" fill="none" stroke="${GOLD}" stroke-width="2"/>`,
  cpu: (box, color) => `<rect x="-1" y="-35" width="14" height="70" rx="2" fill="#504d73" stroke="${color}" stroke-width="2"/>
    <rect x="4" y="-30" width="10" height="60" fill="${HOLE}"/>${drawContacts(5, -28, -5, 3, 4)}${drawContacts(5, 5, 27, 3, 4)}
    <rect x="4" y="-2" width="10" height="4" fill="${color}"/>`,
  pcie: (box, color) => `<rect x="-1" y="-35" width="14" height="70" rx="2" fill="#23262d" stroke="${color}" stroke-width="2"/>
    <rect x="4" y="-30" width="10" height="60" fill="${HOLE}"/>${drawContacts(5, -28, -17, 3, 3.6)}${drawContacts(5, -9, 26, 3, 3.6)}
    <rect x="4" y="-14" width="10" height="3" fill="${color}"/>`,
  pci: (box, color) => `<rect x="-1" y="-30" width="14" height="60" rx="2" fill="${color}" stroke="#8b8676" stroke-width="2"/>
    <rect x="4" y="-25" width="10" height="50" fill="${HOLE}"/>${drawContacts(5, -22, 5, 3)}${drawContacts(5, 13, 21, 3)}
    <rect x="4" y="8" width="10" height="3" fill="${color}"/>`,
  sata: (box) => `<rect x="-1" y="-15" width="13" height="30" rx="1.5" ${box}/><path d="M3,-11H13V11H3z" fill="${HOLE}"/>
    <path d="M4,-7.5H13M5.5,-7.5V-3.5M4,3H13" stroke="${GOLD}" stroke-width="2.6" fill="none"/>`,
  hdmi: (box) => `<path d="M-1,-13H11l4,4V9l-4,4H-1z" ${box}/><path d="M3,-7H15V7H3z" fill="${HOLE}"/>
    <rect x="5" y="-1.5" width="9" height="3" fill="${GOLD}"/>`,
  network: (box) => `<rect x="-1" y="-13" width="15" height="26" rx="2" ${box}/>
    <path d="M3,-8H15V8H3zM8,-11H15V-8H8z" fill="${HOLE}"/>${drawContacts(3, -6, 6, 5, 4)}`,
  ps2: (box) => `<path d="M-1,-14H3a12,14 0 0 1 0,28H-1z" ${box}/><path d="M1,-9H4a8,9 0 0 1 0,18H1z" fill="${HOLE}"/>
    <path d="M4,-5h.01M7.5,-2h.01M7.5,2.6h.01M4,5.4h.01" stroke="${GOLD}" stroke-width="3" stroke-linecap="round"/>`,
  usb: () => `<rect x="-1" y="-12" width="15" height="24" rx="1.5" fill="#aab0bd" stroke="#6b7180" stroke-width="2"/>
    <rect x="3" y="-8" width="12" height="16" fill="${HOLE}"/><rect x="3" y="-1" width="10" height="7" fill="#3d6fd6"/>`,
  front_usb: (box) => `<rect x="-1" y="-15" width="14" height="30" ${box}/>
    <rect x="3" y="-12" width="11" height="24" fill="${HOLE}"/>${drawContacts(3, -10, 9, 9, 4.6)}`,
  front_buttons: (box) => `<rect x="-1" y="-14" width="5" height="28" ${box}/>
    ${drawContacts(4, -10.5, -5, 10)}${drawContacts(4, 3, 9, 10)}`,
  audio: (box) => `<rect x="-1" y="-10" width="11" height="20" rx="3" ${box}/>
    <rect x="1" y="-3.2" width="10" height="6.4" fill="${HOLE}"/>`
};

const PLUGS = {
  "": () => `<path d="M2.5,-4.5H10M2.5,4.5H10" stroke="#747a88" stroke-width="4.4"/>
    <path d="M3.3,-4.5H10M3.3,4.5H10" stroke="#dfe3ea" stroke-width="2.8"/>
    <path d="M16,-8H10.5a2.5,2.5 0 0 0 -2.5,2.5V5.5a2.5,2.5 0 0 0 2.5,2.5H16z" fill="${getConnectorColor("")}" stroke="#5f5f9c"/>
    <path d="M10.8,-5V5" stroke="#d3d3fb" stroke-width="1.5" stroke-linecap="round"/>`,
  // A nut that goes over the thread, with the pin
  dish: () => `<path d="M8,0H13" stroke="${GOLD}" stroke-width="2.2" stroke-linecap="round"/><path d="M19,-6.5H23V6.5H19z" ${METAL}/>
    <path d="M11.5,-9L13,-10.5H18.5L20,-9V9L18.5,10.5H13L11.5,9z" fill="${getConnectorColor("dish")}" stroke="#8f5a30"/>
    <path d="M11.5,-4H20M11.5,4.4H20" stroke="#8f5a30" stroke-width="1.2"/>
    <path d="M13.4,-7.2H18" stroke="#ffd9b5" stroke-width="1.5" stroke-linecap="round"/>`,
  // An arrow with a star, its point is in the notch
  starfall: () => `<path d="M5.5,0L14,-8.5H21a2,2 0 0 1 2,2V6.5a2,2 0 0 1 -2,2H14z" fill="${getConnectorColor("starfall")}" stroke="#2a62a8" stroke-linejoin="round"/>
    <path d="M12.6,-5L7.6,0L12.6,5" fill="none" stroke="${GOLD}" stroke-width="1.8"/>
    <path d="M16.5,-5L17.7,-1.6L21.3,-1.5L18.4,0.6L19.4,4L16.5,2L13.6,4L14.6,0.6L11.7,-1.5L15.3,-1.6z" fill="#fff"/>`,
  cpu: () => drawBoardEdges([-29, 26], [3, 26]),
  pcie: () => drawBoardEdges([-29, 14], [-10, 39]),
  pci: () => drawBoardEdges([-24, 31], [12, 12]),
  sata: () => `<path d="M3,-10H15V10H3z" fill="#4a4f5b" stroke="#8a90a0"/>
    <path d="M4,-7H14M5.5,-7V-3" stroke="#15161a" stroke-width="2.4" fill="none"/>`,
  hdmi: () => `<path d="M4,-6H16V6H4L2,4V-4z" ${METAL}/>`,
  network: () => `<path d="M3,-7H7L9,-10.5H16V7H3z" fill="#cfd8e6" opacity="0.9"/>${drawContacts(4, -5, 5, 6, 3.3)}`,
  ps2: () => `<rect x="2" y="-8" width="14" height="16" rx="4" ${METAL}/><path d="M5,-3H13" stroke="#747a88" stroke-width="2.4"/>`,
  usb: () => `<rect x="2" y="-7.5" width="14" height="15" ${METAL}/><path d="M6,-2.8h4M6,3.1h4" stroke="#30343d" stroke-width="3.4"/>`,
  front_usb: () => `<rect x="5" y="-11" width="11" height="22" ${PLASTIC}/>`,
  front_buttons: () => `<rect x="6" y="-12" width="10" height="10.5" ${PLASTIC}/><rect x="6" y="1.5" width="10" height="10.5" ${PLASTIC}/>`,
  audio: () => `<path d="M0,0L3,-2.6H16V2.6H3z" fill="#e2c15a"/><path d="M6,-2.6v5.2M10.5,-2.6v5.2" stroke="#2a2a2a" stroke-width="1.4"/>`
};

function drawSocket(type) {
  const color = getConnectorColor(type);
  return SOCKETS[type](`fill="#30343d" stroke="${color}" stroke-width="2"`, color);
}

/** The part of a plug that goes into the socket, seen from there. */
export const drawPlugTip = (type) => PLUGS[type]();

/** A plug at the edge of its card. A board goes into a slot by itself, other plugs have a mount in their color. */
function drawPlug(type) {
  const gap = LINK_TYPES.includes(type) ? LINK_GAP : CONNECTOR_GAP;
  const mount = CONNECTOR_TYPES[type]?.isSlot ? "" : `<rect x="${gap - 2}" y="-11" width="3" height="22" fill="${getConnectorColor(type)}"/>`;
  return `<g transform="translate(${gap} 0) scale(-1 1)">${PLUGS[type]()}${mount}</g>`;
}

/** The picture for the card of a plug or a socket, or of a link: dishes and Starfall screens are plugs, Transferers and chips sockets. */
export function drawConnector(type, isPlug) {
  return `<svg class="connector-picture" width="1" height="1" aria-hidden="true">${isPlug ? drawPlug(type) : drawSocket(type)}</svg>`;
}
