// js/ui/nodes/component_kinds.js
// How the page sorts the components: the groups of its lists, their icons and colors.

import { parseHexColor } from "../../libs/hex_color.js";
import { getPathEnd } from "../common/folder_tree.js";

/** In the order of the lists. */
export const COMPONENT_GROUPS = Object.freeze({
  logic: "Logic", input: "Input", screen: "Screens", link: "Connections", memory: "Memory", other: "Other", part: "My parts",
  alx_pc: "ALX PC" // the parts in this folder of samples/parts/
});

/** Folders in it whose titles are not just their names. */
const FOLDER_TITLES = { cd_drives: "CD Drives", usb: "USB" };
/** What is in these folders -> icon of the parts, the innermost one counts. */
const FOLDER_ICONS = {
  alx_pc: "screen", parts: "board", devices: "screen", cd_drives: "disc", network: "radio", usb: "plug", cables: "cable", standalone: "chip", examples: "chip"
};

/** Parts that the user has saved are in the same lists. Their ids are their names after this. */
export const PART_PREFIX = "part:";
/** The same for the parts that come with the site: after it is their file in samples/parts/. */
export const SITE_PART_PREFIX = "site-part:";

const getFolderTitle = (name) => FOLDER_TITLES[name] ?? name.charAt(0).toUpperCase() + name.slice(1);
const countNodes = (nodes) => `${nodes} ${nodes === 1 ? "node" : "nodes"}`;

/**
 * path: its folders in the group and its title. The name of a part has them already.
 * @param {{ name: string, nodes: number }} part of SavedBlueprints
 */
export const describePart = ({ name, nodes }) =>
  ({ id: `${PART_PREFIX}${name}`, path: name, title: getPathEnd(name), note: countNodes(nodes) });

/** @param {import("./blueprints/site_parts.js").SitePart} part */
export const describeSitePart = ({ file, name, nodes }) =>
  ({
    id: `${SITE_PART_PREFIX}${file}`,
    path: [...file.split("/").slice(1, -1).map(getFolderTitle), name.replaceAll("/", "-")].join("/"), // "PS/2 Keyboard" is no folder
    title: name,
    note: countNodes(nodes)
  });

/** Class name or id in the library -> group, icon, what the lists say about it, and its color if that is not the one of the group. */
const KINDS = {
  gmod_wire_expression2: ["logic", "chip", "Runs E2 code", "e2"],
  starfall_processor: ["logic", "chip", "Runs Starfall code: Lua", "starfall"],
  gmod_wire_gate: ["logic", "gate", "Logic, math and more"],
  gmod_wire_value: ["logic", "value", "Fixed values of any type"],
  gmod_wire_button: ["input", "button", "Toggle or hold"],
  gmod_wire_keyboard: ["input", "keyboard", "Keys of the player"],
  gmod_wire_digitalscreen: ["screen", "screen", "Pixels, up to 512x512"],
  gmod_wire_consolescreen: ["screen", "console", "30x18 characters"],
  gmod_wire_egp: ["screen", "shapes", "Vector graphics"],
  gmod_wire_egp_hud: ["screen", "shapes", "EGP over the view of the player"],
  starfall_screen: ["screen", "screen", "For a Starfall chip", "starfall"],
  starfall_hud: ["screen", "screen", "A Starfall chip draws over the view", "starfall"],
  gmod_wire_textscreen: ["screen", "text", "Lines of text"],
  gmod_wire_screen: ["screen", "number", "One or two numbers"],
  gmod_wire_indicator: ["screen", "lamp", "Changes its color"],
  gmod_wire_plug: ["link", "plug", "Goes into a socket"],
  cable: ["link", "cable", "Two plugs with a rope"],
  gmod_wire_socket: ["link", "socket", "Takes a plug"],
  cord: ["link", "cable", "Socket with a built-in cable"],
  gmod_wire_data_transferer: ["link", "laser", "Sends data with a beam"],
  gmod_wire_data_satellitedish: ["link", "dish", "Receives for a Transferer"],
  gmod_wire_twoway_radio: ["link", "radio", "Four values without wires"],
  gmod_wire_dhdd: ["memory", "drive", "Memory with Hi-Speed"],
  gmod_wire_cd_disk: ["memory", "disc", "A disc for a CD Drive"],
  cd_drive: ["memory", "disc", "Moving parts and a laser"],
  gmod_wire_cd_ray: ["memory", "laser", ""],
  gmod_wire_cd_lock: ["memory", "socket", ""],
  prop_physics: ["other", "cube", "Only a model"],
  board: ["other", "board", "Cards stand on it"],
  motd: ["other", "message", "Shown when the circuit is opened"]
};

/** Those of the site are in a group of their own, so that none of the user's folders can be the same as one of theirs. */
function getPartKind(id) {
  if (id.startsWith(PART_PREFIX)) return ["part", "board", ""];
  if (!id.startsWith(SITE_PART_PREFIX)) return null;
  const folders = id.slice(SITE_PART_PREFIX.length).split("/").slice(0, -1);
  return [folders[0], FOLDER_ICONS[folders.findLast((name) => Object.hasOwn(FOLDER_ICONS, name))] ?? "board", "", "site"];
}

/**
 * @param {string} id class name or id in the library
 * @returns {{ group: string, icon: string, note: string, color: string }} color: the name of one of the --kind-... colors
 *   in nodes_page.css. That of a chip is its own one: it is red, as in the game. Parts of the site have that of its files
 */
export function getComponentKind(id) {
  const [group, icon, note, color = group] = getPartKind(id) ?? KINDS[id] ?? ["other", "cube", ""];
  return { group, icon, note, color };
}

const MIN_BRIGHTNESS = 110; // of the brightest part of a color, or else the icon cannot be seen

function toCardColor({ r, g, b }) {
  const missing = Math.max(0, MIN_BRIGHTNESS - Math.max(r, g, b));
  return `rgb(${[r, g, b].map((part) => Math.round(part + missing)).join(" ")})`;
}

/** The color that the user has chosen for a card, "": it has the one of its group. @param {{ color: string }} node */
export const getChosenColor = ({ color }) => (color ? toCardColor(parseHexColor(color)) : "");

/**
 * The color that a card has now: the one of its entity, which setColor() of E2 may have changed. White is the usual one in the game, every
 * upload of a chip sets it, so then it is the color that the user has chosen.
 * @param {{ color: string, entity: object }} node
 * @returns {string} "": it has the one of its group
 */
export function getCardColor(node) {
  const { color, constructor: { hasOwnColor } } = node.entity;
  const isPainted = color && !hasOwnColor && Math.min(color.r, color.g, color.b) < 255;
  return isPainted ? toCardColor(color) : getChosenColor(node);
}
