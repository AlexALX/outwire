// js/glua/game/wire_api.js
// Ports and wires of the world for lua/wire.js. Values of E2 and of Lua are different things, so they go between both as plain lists that start
// with the id of their type: ["v", 1, 2, 3], ["e", 5]. Numbers and texts go as they are.

import { toTriple } from "../../libs/transform.js";
import { E2Quat } from "../../wire/quaternion.js";
import { createE2Table, isE2Table, normalizeTypeId, toGameType } from "../../wire/types.js";
import { getInputSource, getOutputTargets, getPort, getPortNames, isListType, SPECIAL_OUTPUTS, toPortName } from "../../wire/wirelib.js";
import { Angle, isAngle } from "../../world/angle.js";
import { Entity } from "../../world/entities.js";
import { isVec, isVec2, makeVec, makeVec2, makeVec4 } from "../../world/vector.js";
import { LuaRef, LuaResults } from "../lua_state.js";

/** Types that are lists of numbers for E2 here and in Lua. */
const NUMBER_LISTS = new Set(["c", "m", "xm2", "xm4"]);

const isTriple = (value) => Array.isArray(value) && value.length === 3 && value.every((part) => typeof part === "number");

/** The type of a value in an array, which does not say it. */
function guessType(value) {
  if (typeof value === "number") return "n";
  if (typeof value === "string") return "s";
  if (value instanceof Entity) return "e";
  if (isVec(value) || isTriple(value)) return "v";
  if (isVec2(value)) return "xv2";
  if (isAngle(value)) return "a";
  if (isE2Table(value)) return "t";
  if (value instanceof E2Quat) return "q";
  return Array.isArray(value) ? "r" : null;
}

/**
 * A value of E2 for Lua, undefined if Lua has nothing like it.
 * @param {Set<object>} [parents] lists that this one is in: one that has itself inside is empty there
 */
export function packValue(type, value, parents = new Set()) {
  if (value === null || value === undefined || parents.has(value)) return undefined;
  const inside = () => new Set(parents).add(value);
  if (NUMBER_LISTS.has(type)) return [type, ...value];
  switch (type) {
    case "n":
    case "s":
      return value;
    case "v":
      return ["v", ...toTriple(value)];
    case "a":
      return ["a", ...toTriple(value)];
    case "xv2":
      return ["xv2", value.x, value.y];
    case "xv4":
      return ["xv4", value.x, value.y, value.z, value.w];
    case "q":
      return ["q", value.r, value.i, value.j, value.k];
    case "e":
    case "xwl":
      return value.valid ? ["e", value.entIndex] : undefined;
    case "r": {
      if (!Array.isArray(value)) return undefined;
      const lists = inside(), items = [];
      // Arrays of E2 may have holes, and codes can use 0 as an index too
      value.forEach((item, i) => {
        const packed = packValue(guessType(item), item, lists);
        if (packed !== undefined) items.push([i, packed]);
      });
      return ["r", items];
    }
    case "t": {
      if (!isE2Table(value)) return undefined;
      const lists = inside();
      const pack = (values, types, toKey) => Object.entries(types).flatMap(([key, itemType]) => {
        const packed = packValue(itemType, values[key], lists);
        return packed === undefined ? [] : [[toKey(key), itemType, packed]];
      });
      return ["t", pack(value.n, value.ntypes, Number), pack(value.s, value.stypes, String)];
    }
    default:
      return undefined;
  }
}

/** What lua/wire.js has packed, as a value of E2. */
export function unpackValue(type, packed, getEntity) {
  if (!(packed instanceof LuaRef)) return ["e", "xwl"].includes(type) ? getEntity(packed) : packed ?? null;
  const list = [];
  if (type === "r") {
    for (const [key, item] of packed.entries()) if (typeof key === "number") list[key] = unpackValue(item.get(1), item.get(2), getEntity);
    return list;
  }
  for (const [key, value] of packed.entries()) if (typeof key === "number") list[key - 1] = value;
  if (NUMBER_LISTS.has(type)) return list;
  switch (type) {
    case "v":
      return makeVec(...list);
    case "a":
      return new Angle(...list);
    case "xv2":
      return makeVec2(...list);
    case "xv4":
      return makeVec4(...list);
    case "q":
      return new E2Quat(...list);
    case "t": {
      const table = createE2Table();
      for (const item of list) {
        const [key, itemType] = [item.get(1), item.get(2)];
        const [values, types] = typeof key === "number" ? [table.n, table.ntypes] : [table.s, table.stypes];
        values[key] = unpackValue(itemType, item.get(3), getEntity);
        types[key] = itemType;
        table.size += 1;
      }
      return table;
    }
    default:
      return null;
  }
}

/** @param {import("./realm.js").Realm} realm @returns {Record<string, Function>} functions of `host` in Lua */
export function createWireApi({ world }) {
  const { entities } = world;
  const registry = { world }; // what wirelib.js needs of it
  const known = { inputs: new WeakMap(), outputs: new WeakMap() }; // entity -> its ports that Lua has a list of
  const stamps = new WeakMap(); // arrays and tables that Lua has made -> their number there
  let lastStamp = 0;
  const stamp = (value) => {
    if (!stamps.has(value)) stamps.set(value, ++lastStamp);
    return stamps.get(value);
  };
  const find = (index) => entities.getById(index);
  const get = (index) => {
    const ent = find(index);
    if (!ent) throw new Error("Tried to use a NULL entity!");
    return ent;
  };
  const toList = (ref) => ref.entries().sort(([a], [b]) => a - b).map(([, value]) => value);
  const isSpecial = (ent, name) => SPECIAL_OUTPUTS.some((output) => output.gameName === name && ent.hasSpecialOutput?.(output.name));
  const readValue = (ent, kind, name, packed) => {
    const port = getPort(ent, kind, name);
    return port && { port, value: unpackValue(normalizeTypeId(port.type), packed, (index) => find(index) ?? null) };
  };

  return {
    /** false: it has no ports, true: they are still the same, otherwise a list of [name, type]. */
    list_ports(index, kind) {
      const ent = find(index);
      const names = ent ? getPortNames(ent, kind) : null;
      if (!names) return false;
      const ports = [...ent[kind].values()], old = known[kind].get(ent);
      if (old?.length === ports.length && ports.every((port, i) => port === old[i].port && names[i] === old[i].name)) return true;
      known[kind].set(ent, ports.map((port, i) => ({ port, name: names[i] })));
      return ports.map(({ type }, i) => [names[i], toGameType(normalizeTypeId(type))]);
    },
    read_port(index, kind, name) {
      const ent = find(index), port = ent && getPort(ent, kind, name);
      return port ? packValue(normalizeTypeId(port.type), port.value) : undefined;
    },
    /** The number of the array or the table of Lua that a port has, see use_ports() in lua/wire.js. Nothing: it is from somebody else, who may change it. */
    port_stamp(index, kind, name) {
      const ent = find(index), port = ent && getPort(ent, kind, name);
      return port?.value && isListType(normalizeTypeId(port.type)) ? stamps.get(port.value) : undefined;
    },
    port_source(index, name) {
      const source = getInputSource(registry, get(index), name);
      return source ? new LuaResults(source.ent.entIndex, source.port) : undefined;
    },
    port_targets: (index, name) => getOutputTargets(registry, get(index), name).map(({ ent, port }) => [ent.entIndex, port]),
    /** WireLib.AdjustSpecialInputs() and WireLib.AdjustSpecialOutputs() */
    adjust_ports(index, kind, namesRef, typesRef) {
      const ent = get(index), types = toList(typesRef);
      const ports = toList(namesRef).map((name, i) => ({ name, type: normalizeTypeId(types[i]) }));
      // Special outputs stay anyway
      ent.adjustPorts?.(kind, ports.filter(({ name }) => kind === "inputs" || !isSpecial(ent, name)));
    },
    trigger_input_of(index, name, packed) {
      const ent = get(index), found = readValue(ent, "inputs", name, packed);
      if (found) ent.triggerInput(name, found.value);
    },
    /** @param {(stamp: number) => void} [keep] an array or a table gets its number before the wires have it */
    trigger_output(index, name, packed, keep) {
      const ent = get(index), found = readValue(ent, "outputs", name, packed);
      if (!found) return;
      if (keep && found.value) keep.call(stamp(found.value));
      ent.setOutput(toPortName(ent, name), found.value);
    },

    is_wired_entity: (index) => Boolean(find(index)?.inputs),
    has_wirelink: (index) => isSpecial(get(index), "wirelink"),
    create_special_output: (index, gameName) => void entities.circuit?.createSpecialOutput(get(index), gameName),
    create_wire: (index, input, sourceIndex, output) => entities.circuit?.createWire(get(index), input, get(sourceIndex), output) ?? false,
    delete_wire: (index, input) => void entities.circuit?.deleteWire(get(index), input),

    has_cells(index, method) {
      const ent = find(index);
      return Boolean(ent && ent[method]);
    },
    read_cell: (index, address) => get(index).readCell?.(Math.trunc(address)) ?? undefined,
    write_cell: (index, address, value) => Boolean(get(index).writeCell?.(Math.trunc(address), value))
  };
}
