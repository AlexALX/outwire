// js/libs/alx_pc/connector_types.js
// Connectors of plugs and sockets for ALX PC, an extension that Wiremod does not have. In the game a SATA cable fits
// into HDMI and a keyboard into the network, because they have the same model. A connector with a type only fits into
// one of the same type, and its card shows it. Without a type, which is the default, everything is as in Wiremod.

const WHITE = Object.freeze({ rgb: [255, 255, 255] }); // the color of a model that nobody has painted
const color = (r, g, b, note = "") => ({ rgb: [r, g, b], note });
const like = (model, ...colors) => ({ model: `models/${model}.mdl`, colors: colors.length ? colors : [WHITE] });

/**
 * Id, which blueprints save, -> its name. isSlot: for boards, there are no cables with it. plug and socket: what stands
 * for it in the game, the model and the color of its entity in the dupes of ALX PC. There can be several colors, then
 * their notes say where they are.
 */
export const CONNECTOR_TYPES = Object.freeze({
  cpu: {
    name: "CPU",
    isSlot: true,
    plug: like("wingf0x/isaplug", color(178, 171, 255)),
    socket: like("wingf0x/altisasocket", color(178, 171, 255))
  },
  pcie: {
    name: "PCI-E",
    isSlot: true,
    plug: like("wingf0x/isaplug", color(202, 255, 200, "GPU"), color(255, 172, 172, "HDD controller")),
    socket: like("wingf0x/isasocket")
  },
  pci: {
    name: "PCI",
    isSlot: true,
    plug: like(
      "hammy/pci_card",
      { ...WHITE, note: "Most boards" },
      color(202, 255, 255, "Sound card"),
      color(255, 172, 172, "HDD controller"),
      color(172, 176, 255, "USB controller")
    ),
    socket: like("hammy/pci_slot")
  },
  sata: {
    name: "SATA",
    plug: like("wingf0x/hdmiplug", color(255, 0, 0)),
    socket: like("wingf0x/hdmisocket", color(255, 0, 0))
  },
  hdmi: {
    name: "HDMI",
    plug: like("wingf0x/hdmiplug"),
    socket: like("wingf0x/hdmisocket")
  },
  network: {
    name: "Network",
    plug: like("wingf0x/ethernetplug"),
    socket: like("wingf0x/ethernetsocket", WHITE, color(255, 191, 0, "WAN of the router"))
  },
  ps2: {
    name: "PS/2",
    plug: like("wingf0x/ethernetplug", color(127, 0, 255)),
    socket: like("wingf0x/ethernetsocket", color(127, 0, 255))
  },
  usb: {
    name: "USB",
    plug: like("bull/various/usb_stick", WHITE, color(85, 255, 255, "USB sound card")),
    socket: like("bull/various/usb_socket")
  },
  front_usb: {
    name: "Front USB",
    plug: like("wingf0x/ethernetplug", color(172, 176, 255)),
    socket: like("wingf0x/ethernetsocket", color(172, 176, 255))
  },
  front_buttons: {
    name: "Front Buttons",
    plug: like("wingf0x/ethernetplug", color(255, 161, 161)),
    socket: like("wingf0x/ethernetsocket", color(255, 0, 0))
  },
  audio: {
    name: "Audio",
    plug: like("wingf0x/ethernetplug", color(202, 255, 255)),
    socket: like("wingf0x/ethernetsocket", color(85, 255, 255))
  }
});

/** A known type, "" for anything else. */
export const normalizeConnector = (type) => (Object.hasOwn(CONNECTOR_TYPES, type) ? type : "");

/** Can there be a cable with this type, see js/libs/alx_pc/cables.js? Boards go into their slots by themselves. */
export const canHaveCable = (type) => !CONNECTOR_TYPES[type]?.isSlot;
