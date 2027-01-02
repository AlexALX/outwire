// js/libs/alx_pc/connectors.js
// What ALX PC adds to the plugs and sockets of Wiremod: connectors with a type (see connector_types.js), cables and cords (see
// cables.js). The entities know nothing about it, js/entities/index.js extends their classes with extendPlug() and
// extendSocket(). Without a type and a rope they work as in Wiremod.

import { canHaveCable, CONNECTOR_TYPES, normalizeConnector } from "./connector_types.js";

const isPlug = (entity) => entity?.className === "gmod_wire_plug";

/** What is plugged in at the other side: the socket of a plug or the plug of a socket. */
const getPartner = (entity, world) => world?.entities.get(entity?.linkedSocketId ?? entity?.linkedPlugId) ?? null;

/** What is at the other end of its rope, null: it has none. */
const getRopePartner = (entity) => entity._world?.cables.getPartner(entity.id) ?? null;

/** A plug or a socket with everything that is connected to it: what is plugged in there and at the other end of a rope. */
export function getConnectedEnds(entity, world) {
  const ends = new Set([entity]);
  // More of them come in while it goes on
  for (const end of ends) {
    for (const next of [getPartner(end, world), world?.cables.getPartner(end.id)]) if (next) ends.add(next);
  }
  return [...ends];
}

/** Can a plug or a socket have this type of connector? A rope cannot have all of them. */
export function canSetConnector(entity, type, world) {
  return canHaveCable(type) || !getConnectedEnds(entity, world).some(({ id }) => world?.cables.get(id));
}

/** Another type for a plug or a socket. What is connected to it changes with it, or it would not fit. */
function setConnector(entity, type, world) {
  if (!canSetConnector(entity, type, world)) return;
  for (const end of getConnectedEnds(entity, world)) end.config.connector = normalizeConnector(type);
}

/** The class of a plug or a socket with config.connector, "": a usual one. */
const withType = (Connector) => class extends Connector {
  constructor(options = {}) {
    super(options);
    this.config.connector = normalizeConnector(options.config?.connector);
  }

  updateConfig(patch = {}, world) {
    super.updateConfig(patch, world);
    if ("connector" in patch) setConnector(this, patch.connector, world);
    const partner = getRopePartner(this);
    if (partner) this.#shareConfig(partner, world);
  }

  /** A rope passes on the ports as they are, so both of its ends have the same ones. A cord also has only one key. */
  #shareConfig(partner, world) {
    const { arrayInput, socketKey } = this.config;
    const hasOtherPorts = partner.config.arrayInput !== arrayInput;
    const hasOtherKey = partner.className !== this.className && partner.config.socketKey !== socketKey;
    if (!hasOtherPorts && !hasOtherKey) return;
    partner.updateConfig({ arrayInput, ...(hasOtherKey ? { socketKey } : {}) }, world);
    if (!hasOtherPorts) return;
    world.cables.sync(world.cables.get(this.id));
    world.emit({ type: "entity:ports-changed", entityId: partner.id, entity: partner });
  }

  describeSettings() {
    const [mode, key] = super.describeSettings();
    const type = CONNECTOR_TYPES[this.config.connector]?.name;
    if (!type) return [mode, key];
    return this.config.socketKey === "default" ? [mode, type] : [mode, type, key];
  }
};

/** @param {Function} Socket class of the entity gmod_wire_socket */
export const extendSocket = (Socket) => class extends withType(Socket) {
  /** The plug on its cord, null: it is a usual socket. */
  getCordPlug() {
    return this._world?.cables.getCordPlug(this.id) ?? null;
  }

  canLink(plug, now) {
    return !this.getCordPlug() && super.canLink(plug, now) && this.config.connector === plug.config.connector;
  }

  // With a cord it is the plug at the other end: what comes in here goes in there, see also extendPlug()
  onInputChange(name, value, previous, world) {
    super.onInputChange(name, value, previous, world);
    const plug = this.getCordPlug();
    if (plug) world.cables.passToInput(plug.id, name);
  }

  writeCell(address, value) {
    const plug = this.getCordPlug();
    return plug ? plug.writeCell(address, value) : super.writeCell(address, value);
  }

  renderCardPreview() {
    const card = super.renderCardPreview();
    const plug = this.getCordPlug();
    if (!plug) return card;
    const [status, ...rest] = card.children;
    const text = plug.linkedSocketId ? `Cord -> ${plug.linkedSocketId}` : "Cord is not plugged in";
    return { ...card, previewKey: `${card.previewKey}:${text}`, children: [{ ...status, text }, ...rest] };
  }
};

/** @param {Function} Plug class of the entity gmod_wire_plug */
export const extendPlug = (Plug) => class extends withType(Plug) {
  /** The socket that gets what comes in here: the one at the other end of a cable, or the one of the cord. Null: none. */
  getFarSocket() {
    const partner = getRopePartner(this);
    return isPlug(partner) ? getPartner(partner, this._world) : partner;
  }

  setOutput(name, value) {
    super.setOutput(name, value);
    // The outputs of a socket with a cord are those of its plug, while a cable is as good as wires between two plugs
    const partner = getRopePartner(this);
    if (partner && !isPlug(partner)) partner.setOutput(name, value);
  }

  resetValues() {
    super.resetValues();
    if (this.original) return; // its class does the same, see js/wiremod/lua_part.js
    // What the rope has brought from here
    const farSocket = this.getFarSocket();
    if (farSocket) farSocket.memory = Object.create(null);
  }

  /** The rope brings a cell to the socket at the other end. */
  receiveCell(address, value) {
    super.receiveCell(address, value);
    const farSocket = this.getFarSocket();
    if (farSocket) farSocket.memory[Math.floor(Number(address) || 0)] = Number(value) || 0;
  }

  renderCardPreview() {
    const card = super.renderCardPreview();
    const partner = getRopePartner(this);
    if (!partner) return card;
    const text = `${isPlug(partner) ? "Cable to" : "Cord of"} ${partner.id}`;
    return {
      ...card,
      previewKey: `${card.previewKey}:${text}`,
      children: [...card.children, { tag: "span", className: "wire-puzzle-meta", text }]
    };
  }
};
