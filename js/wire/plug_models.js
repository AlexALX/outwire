// js/wire/plug_models.js
// Which plug fits into which socket: the list "Wire_Socket_Models" of lua/wire/sh_modelplug.lua.

const USUAL_PLUG = "models/props_lab/tpplug.mdl";

/** Model of a socket -> model of its plug */
const SOCKETS = Object.freeze({
  "models/props_lab/tpplugholder_single.mdl": USUAL_PLUG,
  "models/bull/various/usb_socket.mdl": "models/bull/various/usb_stick.mdl",
  "models/hammy/pci_slot.mdl": "models/hammy/pci_card.mdl",
  "models/wingf0x/altisasocket.mdl": "models/wingf0x/isaplug.mdl",
  "models/wingf0x/ethernetsocket.mdl": "models/wingf0x/ethernetplug.mdl",
  "models/wingf0x/hdmisocket.mdl": "models/wingf0x/hdmiplug.mdl",
  "models/wingf0x/isasocket.mdl": "models/wingf0x/isaplug.mdl",
  "models/fasteroid/plugs/usb_c_socket.mdl": "models/fasteroid/plugs/usb_c_plug.mdl",
  "models/fasteroid/plugs/sd_card_socket.mdl": "models/fasteroid/plugs/sd_card.mdl",
  "models/fasteroid/plugs/microusb_socket.mdl": "models/fasteroid/plugs/microusb_plug.mdl"
});

/** Where the plug is in its socket, if that is not where the socket stands: ENT:GetLinkPos() */
const LINK_PLACES = Object.freeze({
  "models/props_lab/tpplugholder_single.mdl": [5, 13, 10],
  "models/bull/various/usb_socket.mdl": [8, 0, 0],
  "models/wingf0x/altisasocket.mdl": [0, 0, 2.6]
});

/** Where a cable comes out of a plug: at the end that does not go into the socket. */
const CABLE_PLACES = Object.freeze({
  [USUAL_PLUG]: [12.12, 0, 0],
  "models/bull/various/usb_stick.mdl": [7.3, 0, 0],
  "models/wingf0x/ethernetplug.mdl": [-3.93, 0, 0.98],
  "models/wingf0x/hdmiplug.mdl": [-9.43, 0, 1.6]
});

/** @param {string} model of a plug @returns {number[]} seen from the plug */
export const getCablePlace = (model) => CABLE_PLACES[String(model).toLowerCase()] ?? [0, 0, 0];

/** @param {string} model of a socket @returns {number[]} seen from the socket, whose angles the plug gets */
export const getLinkPlace = (model) => LINK_PLACES[String(model).toLowerCase()] ?? [0, 0, 0];

/** The plug that fits into a socket. @param {string} model of the socket */
export const getPlugModel = (model) => SOCKETS[String(model).toLowerCase()] ?? USUAL_PLUG;

/**
 * The first socket that somebody wants, or else the usual one.
 * @param {(socket: string, plug: string, key: string) => boolean} isWanted gets both models, and the key of both
 */
export const findSocketModel = (isWanted) =>
  (Object.entries(SOCKETS).find(([socket, plug]) => isWanted(socket, plug, getSocketKey(socket))) ?? Object.entries(SOCKETS)[0])[0];

/**
 * The key of a plug or a socket by its model: those that fit together have the same one. In the game nothing fits into a socket whose
 * model is not in the list, so that one has a key of its own.
 * @param {string} model
 */
export function getSocketKey(model) {
  const path = String(model ?? "").toLowerCase();
  const plug = Object.hasOwn(SOCKETS, path) ? SOCKETS[path] : path;
  return !plug || plug === USUAL_PLUG ? "default" : plug.split("/").pop().replace(/\.mdl$/, "");
}
