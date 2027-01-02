// js/wire/wire_colors.js
// Colors of wires by the types of their values, and those of connectors, which cables have too: pages and the game show the same ones.

/** The colors of .wire-type--... in css/nodes.css. */
const TYPE_COLORS = Object.freeze({
  n: "#f0f0a0", // --e2-directive
  s: "#4ac274", // --e2-eventname
  xwl: "#f0a0f0" // --e2-constant
});
const OTHER_TYPES = "#a0a0f0"; // --accent

const CONNECTOR_COLORS = Object.freeze({
  "": "#a0a0f0", // --accent of the page
  dish: "#f0a060", // --e2-typename
  starfall: "#4f9ff5", // --kind-starfall
  cpu: "#b2abff",
  pcie: "#d9a441",
  pci: "#d9d4c4",
  sata: "#e03131",
  hdmi: "#4b5060",
  network: "#8f97a8",
  ps2: "#8b35ff",
  usb: "#d5d7de",
  front_usb: "#8f95ff",
  front_buttons: "#ff8585",
  audio: "#55dede"
});

/** @param {string} type of the output @returns {string} "#rrggbb" */
export const getWireColor = (type) => TYPE_COLORS[type] ?? OTHER_TYPES;

/** @param {string} type "": the usual one of plugs and sockets, "dish": Data Transferers and Satellite Dishes, "starfall": Starfall chips and screens, or one of ALX PC */
export const getConnectorColor = (type) => CONNECTOR_COLORS[type];
