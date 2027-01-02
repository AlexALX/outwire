import { isValidEntity } from "../world/entities.js";
import { normalizeTypeId } from "./types.js";

/** E2 arrays are 1-based: index 0 is an unused slot (see array(...) in core/array.js). */
export function toE2Array(list) {
  const arr = [];
  for (let i = 0; i < list.length; i++) arr[i + 1] = list[i];
  return arr;
}

/** Bytes of a file as an E2 string: one character for each byte, as strings are in Lua. */
export function bytesToString(bytes) {
  let text = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return text;
}

const EXTENDER_LIMITS = [50000000, 15000, 500, 150, 70, 40]; // for a pattern with none, one, two...

/** WireLib.CheckRegex(): would it take too long to search for a pattern of Lua in a text of this length? */
export function isPatternTooComplex(textLength, pattern) {
  let escaped = 0;
  const count = () => {
    escaped += 1;
    return "";
  };
  const rest = pattern.replace(/%[^]/g, count).replace(/\[[^]*?\]/g, count).replace(/[()]/g, "");
  const extenders = rest.match(/[+*-]/g)?.length ?? 0;
  return !(textLength * (rest.length + escaped - extenders) <= EXTENDER_LIMITS[extenders]);
}

/** An array or a table: an output with one of them also triggers when it gets the same one again. */
export const isListType = (typeId) => typeId === "r" || typeId === "t";

/** Has to be called by everything that changes an array or a table, for the outputs that hold it. */
export function markListChanged(state, list) {
  state?.written?.add(list);
}

// Ports of entities for E2, see wire_entity.js, and what they are wired to.

export const ENTITY_OUTPUT_NAME = "Entity";
export const WIRELINK_OUTPUT_NAME = "Wirelink";

/**
 * Outputs that the player can add to every entity, behind its own ones and in this order. Their value is the
 * entity itself. `gameName` is how the game calls them, and scripts ask for them by this name.
 */
export const SPECIAL_OUTPUTS = Object.freeze([
  { name: ENTITY_OUTPUT_NAME, gameName: "entity", type: "e" },
  { name: WIRELINK_OUTPUT_NAME, gameName: "wirelink", type: "xwl" }
]);

/**
 * Name of an output here by its name in the game, and the other way round. An entity whose outputs have other names here knows them by itself, see
 * getOwnOutputName() and getGameOutputName() of wire_entity.js.
 */
export const toPortName = (ent, gameName) =>
  SPECIAL_OUTPUTS.find((output) => output.gameName === gameName && ent.hasSpecialOutput(output.name))?.name ?? ent.getOwnOutputName?.(gameName) ?? gameName;
export const toGameName = (ent, name) =>
  (ent.hasSpecialOutput(name) ? SPECIAL_OUTPUTS.find((output) => output.name === name).gameName : ent.getGameOutputName?.(name) ?? name);

/**
 * Names of the ports of an entity, null if it cannot have any (ENT.Inputs is nil).
 * @param {"inputs"|"outputs"} kind
 */
export function getPortNames(ent, kind) {
  if (!ent[kind]) return null;
  return [...ent[kind].keys()].map((name) => (kind === "outputs" ? toGameName(ent, name) : name));
}

/** A port by its name in the game: { type, value }, null if there is no such port. */
export function getPort(ent, kind, name) {
  return ent[kind]?.get(kind === "outputs" ? toPortName(ent, name) : name) ?? null;
}

/** The id of the type of a port, null if there is no such port. */
export function getPortType(ent, kind, name) {
  const port = getPort(ent, kind, name);
  return port && normalizeTypeId(port.type);
}

// Without a circuit (the page with the editor) nothing is wired
const getCircuit = (registry) => registry.world.entities.circuit;

/** What an input is wired to: { ent, port }, or null. */
export function getInputSource(registry, ent, input) {
  const source = getCircuit(registry)?.getSource(ent, input);
  return isValidEntity(source?.ent) ? source : null;
}

/** The operator -> of an input. */
export function isInputWired(state, input) {
  const { registry, entity } = state;
  if (getCircuit(registry)?.has(entity)) return getInputSource(registry, entity, input) !== null;
  // Nobody knows the wires of a chip without a circuit, but an entity has to come from somewhere
  const value = state.GlobalScope[input];
  return ["e", "xwl"].includes(getPortType(entity, "inputs", input)) && isValidEntity(value);
}

/** The inputs that are wired to an output: [{ ent, port }] */
export function getOutputTargets(registry, ent, output) {
  return (getCircuit(registry)?.getTargets(ent, output) ?? []).filter(({ ent: target }) => isValidEntity(target));
}

/** All entities that have a wire to this one: first those of its inputs, then those of its outputs. */
export function getWiredEntities(registry, ent) {
  const sources = (getPortNames(ent, "inputs") ?? []).map((name) => getInputSource(registry, ent, name)?.ent);
  const targets = (getPortNames(ent, "outputs") ?? []).flatMap((name) => getOutputTargets(registry, ent, name));
  return [...sources.filter(Boolean), ...targets.map(({ ent: target }) => target)];
}
