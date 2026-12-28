// js/circuit/dupe/dupe_writers.js
// The other way round of dupe_records.js: settings of an entity here as fields of the same entity in a dupe. Names of fields have dots
// between the tables that they are in.

import { listEntries } from "../../libs/advdupe2.js";
import { toGameType } from "../../wire/types.js";

const INFO = "EntityMods.WireDupeInfo";
const USUAL_WELD_FORCE = 5000;
const USUAL_ATTACH_RANGE = 5;

const fromHex = (color) => [1, 3, 5].map((at) => Number.parseInt(String(color).slice(at, at + 2), 16) || 0);
const toColor = ({ r, g, b }) => ({ r, g, b, a: 255 });

/** The same value for the class and for the network variable, the game takes the last one. */
const both = (name, value) => ({ [name]: value, [`DT.${name}`]: value });

/**
 * What the user can set of each class. What is not in here does not get into the game: a layout of the keyboard, for example.
 * @type {Record<string, (config: object, options: { isLegacy: boolean }) => Record<string, any>>}
 */
const WRITERS = Object.freeze({
  gmod_wire_gate: ({ action }) => ({ action }),
  // The game numbers the outputs, names of them are only here
  gmod_wire_value: ({ values }, { isLegacy }) => ({
    value: values.map(({ type, value }) => (isLegacy ? `${toGameType(type)}:${value}` : { DataType: toGameType(type), Value: value }))
  }),
  gmod_wire_button: ({ toggle, entityout, offValue, onValue }) => ({ toggle, entityout, value_off: offValue, value_on: onValue }),
  gmod_wire_indicator: ({ a, aColor, aAlpha, b, bColor, bAlpha }) => {
    const [[ar, ag, ab], [br, bg, bb]] = [fromHex(aColor), fromHex(bColor)];
    return { a, ar, ag, ab, aa: aAlpha, b, br, bg, bb, ba: bAlpha };
  },
  gmod_wire_plug: ({ arrayInput }) => ({ ArrayInput: arrayInput }),
  gmod_wire_socket: ({ arrayInput }) => ({ ArrayInput: arrayInput, [`${INFO}.Socket.ArrayInput`]: arrayInput }),
  gmod_wire_screen: (config) => Object.assign({}, ...["SingleValue", "SingleBigFont", "TextA", "TextB", "LeftAlign", "Floor", "FormatNumber", "FormatTime"]
    .map((name) => both(name, config[name[0].toLowerCase() + name.slice(1)]))),
  gmod_wire_textscreen: ({ text, chrPerLine, textJust, valign, tfont, fgColor, bgColor }) =>
    ({ text, chrPerLine, textJust, valign, tfont, fgcolor: toColor(fgColor), bgcolor: toColor(bgColor) }),
  gmod_wire_digitalscreen: ({ screenWidth, screenHeight }) => ({ ScreenWidth: screenWidth, ScreenHeight: screenHeight }),
  gmod_wire_egp: ({ translucent }) => ({ "DT.Translucent": translucent }),
  gmod_wire_keyboard: ({ autoBuffer, synchronous, enterKeyAscii }) => ({ AutoBuffer: autoBuffer, Synchronous: synchronous, EnterKeyAscii: enterKeyAscii }),
  gmod_wire_data_transferer: ({ range, defaultZero, ignoreZero }) =>
    ({ Range: range, "DT.BeamLength": range, DefaultZero: defaultZero, IgnoreZero: ignoreZero }),
  gmod_wire_data_satellitedish: ({ model }) => ({ Model: model || undefined }), // without one it has the usual one
  prop_physics: ({ model }) => ({ Model: model || undefined })
});

/** Only new entities get them: later on they are the work of chips, or nobody can change them here. */
const NEW = Object.freeze({
  gmod_wire_gate: () => ({ noclip: true }),
  gmod_wire_socket: () => ({
    WeldForce: USUAL_WELD_FORCE,
    AttachRange: USUAL_ATTACH_RANGE,
    [`${INFO}.Socket`]: { WeldForce: USUAL_WELD_FORCE, AttachRange: USUAL_ATTACH_RANGE, Plug: -1 }
  }),
  gmod_wire_cd_ray: ({ range }) => ({ Range: range, "DT.BeamLength": range, DefaultZero: false }),
  gmod_wire_digitalscreen: () => ({ IsInteractive: false }),
  gmod_wire_consolescreen: () => ({ IsInteractive: false })
});

/** Settings that an input changes too: with a wire they are only what comes out of it now. */
const INPUTS = Object.freeze({ gmod_wire_textscreen: { text: "String", tfont: "Font", fgcolor: "FGColor", bgcolor: "BGColor" } });

/**
 * @param {{ className: string, config: object }} record as the entity itself saves it, with all of its settings
 * @param {{ isWired?: (input: string) => boolean, isNew?: boolean, isLegacy?: boolean }} [options] isLegacy: a Constant Value of an old dupe, see
 *   isLegacyValue()
 * @returns {Record<string, any>} fields with their values
 */
export function writeSettings({ className, config }, { isWired = () => false, isNew = false, isLegacy = false } = {}) {
  const inputs = INPUTS[className] ?? {};
  const settings = Object.entries({ ...(isNew ? NEW[className]?.(config) : {}), ...WRITERS[className]?.(config, { isLegacy }) });
  return Object.fromEntries(settings.filter(([name, value]) => value !== undefined && (isNew || !isWired(inputs[name]))));
}

/** Old Constant Values are texts "type:value", and their outputs have other names. @param {object} [entity] of a dupe */
export const isLegacyValue = (entity) => typeof listEntries(entity?.value)[0]?.[1] === "string";

const isTable = (value) => value !== null && typeof value === "object";

/** A table that can get other keys: with the keys 1, 2, 3... it was an array. */
export const toTable = (value) => (Array.isArray(value) ? Object.fromEntries(value.map((item, i) => [String(i + 1), item])) : isTable(value) ? value : {});

/** The table of an entity with this name, a new one if there is none. @param {string} path with dots @returns {object} it can be changed */
export function openTable(entity, path) {
  let table = entity;
  for (const key of path.split(".")) table = table[key] = toTable(table[key]);
  return table;
}

/** @param {object} entity of a dupe, it is changed @param {Record<string, any>} fields see writeSettings() */
export function setFields(entity, fields) {
  for (const [path, value] of Object.entries(fields)) {
    const at = path.lastIndexOf(".");
    const table = at < 0 ? entity : openTable(entity, path.slice(0, at));
    table[path.slice(at + 1)] = structuredClone(value);
  }
}
