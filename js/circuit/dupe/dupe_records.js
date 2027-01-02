// js/circuit/dupe/dupe_records.js
// Entities of the game in a dupe as records of a blueprint: for each class, what its settings are called there. They are the names of
// duplicator.RegisterEntityClass() and of ENT:BuildDupeInfo() in lua/entities/ of Wiremod.

import { listEntries } from "../../libs/advdupe2.js";
import { packSectors } from "../../libs/cd/disc.js";
import { readDisc } from "../../libs/cd/disc_dupe.js";
import { readChip } from "../../libs/e2_dupe.js";
import { readStarfallChip, STARFALL_UNNAMED } from "../../libs/starfall_dupe.js";
import { getGate } from "../../wire/gates/index.js";
import { getSocketKey } from "../../wire/plug_models.js";
import { normalizeTypeId } from "../../wire/types.js";
import { normalizePortName } from "../../wire/wire_entity.js";
import { SPECIAL_OUTPUTS } from "../../wire/wirelib.js";
import { listFields } from "./dupe_fields.js";

/** Files of E2 have this folder before them in the game. */
const CODE_FOLDER = /^expression2\//;
/** The same for Starfall, in older dupes. */
const STARFALL_FOLDER = /^starfall\//;

const USUAL_RAY_RANGE = 64;

const isTable = (value) => value !== null && typeof value === "object";
const toFlag = (value) => value === true || value === 1;
const toByte = (value) => Math.max(0, Math.min(255, Math.round(Number(value) || 0)));
const toHex = (...parts) => `#${parts.map((part) => toByte(part).toString(16).padStart(2, "0")).join("")}`;
const toColor = (color) => (isTable(color) ? { r: toByte(color.r), g: toByte(color.g), b: toByte(color.b) } : undefined);

/** Only the settings that the dupe has, or the entity would not take its usual ones. */
const pick = (settings) => Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== undefined && value !== null));

/** Settings that are network variables of the entity (DT), or arguments of its class in older dupes. */
const readVars = (entity, names) => pick(Object.fromEntries(names.map(([key, name]) => [key, entity.DT?.[name] ?? entity[name]])));

const readInfo = (entity) => entity.EntityMods?.WireDupeInfo ?? {};

/** Values as { DataType, Value }, or in older dupes as "type:value". Those had other names of their outputs. */
function readValues({ value }) {
  const list = listEntries(value), isLegacy = list.length > 0 && !isTable(list[0][1]);
  return list.map(([key, item]) => {
    const [, type, text] = isLegacy ? /^\s*([^:\s]+)\s*:([^]*)$/.exec(item) ?? [null, "NORMAL", item] : [null, item.DataType, item.Value];
    return { name: isLegacy ? `Value${key}` : key, type: String(type), value: String(text) };
  });
}

/** What both plugs and sockets have. */
const readConnector = ({ ArrayInput: arrayInput, Model: model }, info) =>
  ({ arrayInput: toFlag(info?.ArrayInput ?? arrayInput), socketKey: getSocketKey(model) });

/** Ports of a chip as [name, type], without the outputs that every entity can have. @param {[object, object]} [ports] _inputs or _outputs: names and types */
export function readChipPorts(ports) {
  const [names, types] = Array.isArray(ports) ? ports : [], typeOf = new Map(listEntries(types));
  return listEntries(names)
    .filter(([, name]) => !SPECIAL_OUTPUTS.some(({ gameName }) => gameName === name))
    .map(([key, name]) => [normalizePortName(name), normalizeTypeId(typeOf.get(key))]);
}

/** A screen or a HUD of Starfall, with the chip that it is linked to. */
const readComponent = ({ Model: model, EntityMods: mods }, getId) => {
  const link = getId(mods?.SFLink?.link);
  return { config: { model }, ...(link ? { dupeInfo: { SFLink: { link } } } : {}) };
};

const readButton = (entity) => ({
  config: pick({ toggle: toFlag(entity.toggle), entityout: toFlag(entity.entityout), offValue: entity.value_off, onValue: entity.value_on })
});

const readEgp = (entity) => ({ config: { translucent: toFlag(entity.DT?.Translucent) } });

/**
 * Class in the game -> its record without an id, a node and a name, null: it cannot work here. getId gives the id of another entity of the
 * dupe by its index, null: it is not in there. className: another class that does the same here.
 * @type {Record<string, (entity: object, getId: (index: any) => string|null) => object|null>}
 */
const READERS = Object.freeze({
  gmod_wire_expression2: (entity) => {
    if (typeof entity._original !== "string" || !entity._original) return null; // the game does not save codes with errors
    const { code, includes, path } = readChip(entity);
    return {
      code,
      includeFiles: Object.fromEntries(includes),
      // The variables of the game do not say what types they have
      isFresh: true,
      config: path ? { codeFile: { path: path.replace(CODE_FOLDER, ""), isEdited: true } } : {}
    };
  },
  starfall_processor: (entity) => {
    const chip = readStarfallChip(entity);
    if (!chip) return null;
    const { mainFile, files, userdata } = chip, { Model: model, _inputs: inputs, _outputs: outputs } = entity;
    return {
      config: { files, mainFile, model, ...(mainFile === STARFALL_UNNAMED ? {} : { codeFile: { path: mainFile.replace(STARFALL_FOLDER, ""), isEdited: true } }) },
      ports: { inputs: readChipPorts(inputs), outputs: readChipPorts(outputs) },
      ...(userdata ? { dupeInfo: { userdata } } : {})
    };
  },
  starfall_screen: readComponent,
  starfall_hud: readComponent,
  gmod_wire_gate: ({ action }) => (getGate(action) ? { config: { action } } : null),
  gmod_wire_value: (entity) => ({ config: { values: readValues(entity) } }),
  gmod_wire_button: readButton,
  gmod_wire_dynamic_button: (entity) => ({ className: "gmod_wire_button", ...readButton(entity) }),
  gmod_wire_indicator: ({ a, ar, ag, ab, aa, b, br, bg, bb, ba }) =>
    ({ config: pick({ a, aColor: toHex(ar, ag, ab), aAlpha: aa, b, bColor: toHex(br, bg, bb), bAlpha: ba }) }),
  gmod_wire_plug: (entity) => ({ config: readConnector(entity, readInfo(entity).Plug) }),
  gmod_wire_socket: (entity, getId) => {
    const { Socket: info } = readInfo(entity), plug = getId(info?.Plug);
    return { config: readConnector(entity, info), ...(plug ? { dupeInfo: { Socket: { Plug: plug } } } : {}) };
  },
  gmod_wire_screen: (entity) => ({
    config: readVars(entity, ["SingleValue", "SingleBigFont", "TextA", "TextB", "LeftAlign", "Floor", "FormatNumber", "FormatTime"]
      .map((name) => [name[0].toLowerCase() + name.slice(1), name]))
  }),
  gmod_wire_textscreen: ({ text, chrPerLine, textJust, valign, tfont, fgcolor, bgcolor }) =>
    ({ config: pick({ text, chrPerLine, textJust, valign, tfont, fgColor: toColor(fgcolor), bgColor: toColor(bgcolor) }) }),
  gmod_wire_digitalscreen: ({ ScreenWidth: screenWidth, ScreenHeight: screenHeight }) => ({ config: pick({ screenWidth, screenHeight }) }),
  gmod_wire_consolescreen: () => ({}),
  gmod_wire_egp: readEgp,
  gmod_wire_egp_hud: () => ({}),
  gmod_wire_egp_emitter: (entity) => ({ className: "gmod_wire_egp", ...readEgp(entity) }),
  gmod_wire_keyboard: ({ AutoBuffer: autoBuffer, Synchronous: synchronous, EnterKeyAscii: enterKeyAscii }) =>
    ({ config: pick({ autoBuffer, synchronous, enterKeyAscii }) }),
  gmod_wire_dhdd: (entity) => {
    const { DHDD: { Memory: memory, AllowWrite = true } = {}, ROM = false } = readInfo(entity);
    return { dupeInfo: { ROM: toFlag(ROM), DHDD: { Memory: Object.fromEntries(listEntries(memory)), AllowWrite: toFlag(AllowWrite) } } };
  },
  gmod_wire_cd_disk: (entity) => {
    const { settings, color, memory } = readDisc(entity);
    return { config: { ...settings, ...(color ? { color } : {}) }, dupeInfo: { sectors: packSectors(memory) } };
  },
  gmod_wire_cd_lock: ({ Model: model }) => ({ config: { model } }),
  // 0: a chip has switched it off, and that one switches it on again
  gmod_wire_cd_ray: (entity) => ({ config: { model: entity.Model, range: entity.DT?.BeamLength || entity.Range || USUAL_RAY_RANGE } }),
  gmod_wire_hydraulic: ({ Model: model }) => ({ config: { model } }),
  gmod_wire_data_transferer: (entity) => ({
    config: pick({ range: entity.DT?.BeamLength ?? entity.Range, defaultZero: toFlag(entity.DefaultZero), ignoreZero: toFlag(entity.IgnoreZero) })
  }),
  gmod_wire_data_satellitedish: (entity, getId) => {
    const transmitter = getId(readInfo(entity).Transmitter);
    return { config: { model: entity.Model }, ...(transmitter ? { dupeInfo: { Transmitter: transmitter } } : {}) };
  },
  gmod_wire_twoway_radio: (entity, getId) => {
    const other = getId(readInfo(entity).Other);
    return other ? { dupeInfo: { Other: other } } : {};
  },
  prop_physics: ({ Model: model }) => ({ config: { model } })
});

/** What else is worth to know about an entity that has only a card. */
const getNote = ({ Class: className, action }) => {
  if (className === "gmod_wire_gate") return `Gate "${action}"`;
  return ["gmod_wire_expression2", "starfall_processor"].includes(className) ? "Without a code" : "";
};

/**
 * @param {object} entity of a dupe
 * @param {(index: any) => string|null} getId see READERS
 * @returns {{ className: string, isForeign: boolean, record: object }} isForeign: it has only a card, as a ForeignEntity whose ports nobody knows yet
 */
export function readDupedEntity(entity, getId) {
  const className = String(entity.Class ?? "");
  const known = Object.hasOwn(READERS, className) ? READERS[className](entity, getId) : null;
  const name = String(entity.EntityMods?.WireName?.name ?? "").trim();
  return {
    className,
    isForeign: !known,
    record: {
      className: known ? className : "foreign_entity",
      ...(name ? { wireName: name } : {}),
      ...known,
      config: known?.config ?? (known ? {} : { gameClass: className, model: entity.Model, note: getNote(entity), fields: listFields(entity) })
    }
  };
}
