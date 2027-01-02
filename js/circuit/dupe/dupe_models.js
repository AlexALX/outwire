// js/circuit/dupe/dupe_models.js
// Models for entities that get into a dupe from here: those that the tools of Wiremod take, or ones that dupes of players often have. Screens
// are plates, as they lie flat.

import { CONNECTOR_TYPES } from "../../libs/alx_pc/connector_types.js";
import { findSocketModel, getPlugModel } from "../../wire/plug_models.js";

const SCREEN = "models/hunter/plates/plate1x1.mdl";

const DISH = "models/props_rooftop/satellitedish02.mdl";
/** What the tool of the game takes for a dish if nobody chooses a model. It is a lamp that lies on its face, so new dishes get a real one. */
const LAMP = "models/props_wasteland/prison_lamp001c.mdl";

const MODELS = Object.freeze({
  gmod_wire_expression2: "models/beer/wiremod/gate_e2.mdl",
  starfall_processor: "models/spacecode/sfchip.mdl",
  starfall_screen: "models/hunter/plates/plate2x2.mdl",
  starfall_hud: "models/bull/dynamicbuttonsf.mdl",
  gmod_wire_gate: "models/jaanus/wiretool/wiretool_gate.mdl",
  gmod_wire_value: "models/kobilica/value.mdl",
  gmod_wire_button: "models/cheeze/buttons2/go.mdl",
  gmod_wire_indicator: "models/led2.mdl",
  gmod_wire_screen: SCREEN,
  gmod_wire_textscreen: SCREEN,
  gmod_wire_digitalscreen: SCREEN,
  gmod_wire_consolescreen: SCREEN,
  gmod_wire_egp: SCREEN,
  gmod_wire_egp_hud: "models/bull/dynamicbutton.mdl",
  gmod_wire_keyboard: "models/beer/wiremod/keyboard.mdl",
  gmod_wire_dhdd: "models/bull/gates/microcontroller2.mdl",
  gmod_wire_data_transferer: "models/jaanus/wiretool/wiretool_range.mdl",
  gmod_wire_data_satellitedish: DISH,
  gmod_wire_twoway_radio: "models/props_lab/binderblue.mdl",
  gmod_wire_hydraulic: "models/beer/wiremod/hydraulic_mini.mdl",
  gmod_wire_cd_lock: "models/venompapa/wirecdlock.mdl",
  gmod_wire_cd_ray: "models/jaanus/wiretool/wiretool_beamcaster.mdl",
  prop_physics: "models/hunter/blocks/cube025x025x025.mdl"
});

/** Materials that the tools of the game give to new entities, or that players do: a lamp of an indicator is too dark without it. */
const MATERIALS = Object.freeze({ gmod_wire_indicator: "models/debug/debugwhite" });

/** Boxes of the models: from x, y, z to x, y, z. */
const BOXES = Object.freeze({
  [MODELS.gmod_wire_expression2]: [-3.3, -3.3, -0.25, 3.3, 3.3, 0.95],
  [MODELS.gmod_wire_gate]: [-4.17, -4.17, -0.25, 4.17, 4.17, 1.25],
  [MODELS.gmod_wire_value]: [-4.95, -2.75, -0.25, 4.95, 2.75, 1.25],
  [MODELS.gmod_wire_button]: [-3.59, -3.59, -0.25, 3.59, 3.59, 1.81],
  [MODELS.gmod_wire_indicator]: [-1.06, -1.17, -0.96, 1.06, 1.18, 0.74],
  [MODELS.gmod_wire_keyboard]: [-6.55, -13.15, -0.25, 7.45, 13.15, 1.81],
  [MODELS.gmod_wire_dhdd]: [-1.83, -4.75, -0.25, 1.83, 4.75, 1.38],
  [MODELS.gmod_wire_data_transferer]: [-4.13, -4.13, -4.13, 4.13, 4.13, 4.13], // it lies on its side
  [MODELS.gmod_wire_hydraulic]: [-2.13, -2.13, -0.25, 2.13, 2.13, 3.38],
  [MODELS.prop_physics]: [-5.93, -5.93, -5.93, 5.93, 5.93, 5.93],
  [DISH]: [-20, -20, -20.4, 20, 20, 20], // about, only the height above the ground is known from builds
  [MODELS.starfall_screen]: [-47.45, -47.45, -1.55, 47.45, 47.45, 1.55],
  [SCREEN]: [-23.73, -23.73, -1.55, 23.73, 23.73, 1.55],
  "models/props_lab/tpplugholder_single.mdl": [0, 0, 0, 6, 26, 20],
  "models/props_lab/tpplug.mdl": [-6, -8, -8, 14, 8, 8],
  "models/wingf0x/ethernetsocket.mdl": [-0.45, -1.65, -0.25, 2.55, 1.65, 2.25],
  "models/wingf0x/ethernetplug.mdl": [-4.15, -1.35, 0, 1.75, 1.35, 1.95],
  "models/wingf0x/hdmisocket.mdl": [-1.15, -2.85, -0.25, 1.85, 2.85, 3.25],
  "models/wingf0x/hdmiplug.mdl": [-9.65, -2.85, -0.05, 0.4, 2.85, 3.25],
  "models/wingf0x/altisasocket.mdl": [-0.73, -7.85, -0.25, 0.73, 7.85, 4.01],
  "models/wingf0x/isasocket.mdl": [-0.73, -7.85, -0.25, 0.73, 7.85, 1.55],
  "models/wingf0x/isaplug.mdl": [-0.55, -12.65, 0, 0.55, 9.85, 11.75],
  "models/hammy/pci_slot.mdl": [-1.87, -4.25, -0.31, 1.91, 4.29, 1.09],
  "models/hammy/pci_card.mdl": [-0.32, -3.69, -0.02, 0.31, 3.54, 4.32],
  "models/bull/various/usb_socket.mdl": [-0.25, -3.45, -2.05, 1.25, 3.45, 2.05],
  "models/bull/various/usb_stick.mdl": [-9.54, -2.85, -1.45, 7.55, 2.85, 1.65],
  "models/venompapa/wirecdlock.mdl": [-7.2, -7.2, -0.47, 7.2, 7.2, 5.83],
  "models/venompapa/wirecd_small.mdl": [-20.4, -20.49, 0, 20.4, 20.49, 3.08],
  "models/venompapa/wirecd_medium.mdl": [-35.31, -35.46, 0, 35.31, 35.46, 3.09],
  "models/venompapa/wirecd_large.mdl": [-50.24, -50.45, 0, 50.24, 50.45, 3.13],
  "models/venompapa/wirecd_huge.mdl": [-100.36, -100.78, 0, 100.36, 100.78, 3.13]
});
const USUAL_BOX = Object.freeze([-10, -10, 0, 10, 10, 10]);

/** @returns {number[]} for models that nobody knows here only a guess */
export const getModelBox = (model) => BOXES[String(model).toLowerCase()] ?? USUAL_BOX;

/** Another color, and another material if there is one, as the tools of the game write them. @param {{ material?: string, color?: number[]|null }} look */
export const createLook = ({ material, color }) => ({
  ...(material ? { material: { MaterialOverride: material } } : {}),
  ...(color ? { colour: { Color: { r: color[0], g: color[1], b: color[2], a: 255 }, RenderMode: 0, RenderFX: 0 } } : {})
});

/**
 * What a new plug or socket looks like: it has to fit to what it is connected to, and the game only knows that by the models.
 * @param {string} className @param {{ connector?: string, socketKey?: string }} config
 * @param {string} [other] model of the socket or the plug that it is connected to
 * @returns {{ model: string, color: number[]|null }}
 */
function getConnectorLook(className, { connector, socketKey }, other) {
  const isPlug = className === "gmod_wire_plug";
  const look = CONNECTOR_TYPES[connector]?.[isPlug ? "plug" : "socket"];
  const isFitting = look && (isPlug ? getPlugModel(other) === look.model : getPlugModel(look.model) === other?.toLowerCase());
  if (other && !isFitting) return { model: isPlug ? getPlugModel(other) : findSocketModel((_socket, plug) => plug === other.toLowerCase()), color: null };
  if (look) {
    const { rgb } = look.colors[0];
    return { model: look.model, color: rgb.every((part) => part === 255) ? null : rgb };
  }
  const socket = findSocketModel((_socket, plug, key) => key === socketKey);
  return { model: isPlug ? getPlugModel(socket) : socket, color: null };
}

/** @param {{ className: string, config: object }} record @param {string} [other] see getConnectorLook() @returns {{ model: string, color: number[]|null, material?: string }} */
export function getNewLook({ className, config }, other) {
  if (["gmod_wire_plug", "gmod_wire_socket"].includes(className)) return getConnectorLook(className, config, other);
  return { model: config.model && config.model !== LAMP ? config.model : MODELS[className], color: null, material: MATERIALS[className] };
}
