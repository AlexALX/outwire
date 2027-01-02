import { isAngle } from "../../world/angle.js";
import { sameValue } from "./array.js";
import { collectConnected } from "./constraint.js";
import { isEntityOwner, removeEntity } from "./entity.js";
import { isValidEntity } from "../../world/entities.js";
import { getHash } from "./string.js";
import { isVec } from "../../world/vector.js";
import { createE2Table } from "../../wire/types.js";
import { getInputSource, getOutputTargets, getPortType, isListType, toE2Array } from "../../wire/wirelib.js";

/** Name of a chip without @name. */
export const DEFAULT_CHIP_NAME = "generic";
const NAME_LIMITS = Object.freeze({ changes: 5, length: 200, total: 512 }); // the last two in bytes

/** Extensions of Wiremod, 1: this project has the functions of it. */
const EXTENSIONS = Object.freeze({
  __proto__: null, // scripts can ask for any name
  console: 1,
  damage: 0,
  datasignal: 1,
  file: 1,
  find: 1,
  gtable: 1,
  holo: 1,
  http: 1,
  npc: 0,
  ranger: 1,
  serialization: 1,
  sound: 1,
  constraintcore: 1,
  effects: 1,
  propcore: 1,
  remoteupload: 1,
  wiring: 1
});

// Types that changed() compares with ==, it looks at the fields of all others
const TYPES_WITH_EQUALITY = new Set(["n", "s", "e", "v", "a", "xwl", "b"]);
const TYPES_WITHOUT_CHANGED = new Set(["", "r", "t"]);

/** #text and text:sub(1, limit) of Lua, which count bytes. No half of a character is left. */
const getByteLength = (text) => new TextEncoder().encode(text).length;
const cutBytes = (text, limit) =>
  new TextDecoder().decode(new TextEncoder().encode(text).subarray(0, limit)).replace(/\uFFFD+$/, "");

/** What setName() has done lately ("self.data.SetName"), or null when its limits are over. */
function getNameChanges(state) {
  const changes = state.data.setName;
  return changes && state.registry.world.clock.timeMs < changes.until ? changes : null;
}

/** doSetName() of selfaware.lua. */
function changeName(state, ent, name) {
  const { clock } = state.registry.world;
  const changes = getNameChanges(state) ?? { count: 0, bytes: 0, entities: new Set(), until: 0 };
  state.data.setName = changes;
  if (changes.count >= NAME_LIMITS.changes) return void state.throw("You are calling setName too many times!");
  if (changes.entities.has(ent)) return void state.throw("You are using setName too fast!");
  changes.entities.add(ent);
  const bytes = changes.bytes + Math.min(getByteLength(name), NAME_LIMITS.length);
  if (bytes >= NAME_LIMITS.total) return void state.throw("You are sending too much data with setName!");
  changes.bytes = bytes;
  changes.until = clock.timeMs + 1000 - clock.tickIntervalMs;

  if (ent.gateName != null) {
    if (ent.gateName === name) return;
    ent.gateName = name || DEFAULT_CHIP_NAME;
  } else {
    const wireName = cutBytes(name, NAME_LIMITS.length);
    if (/[\n\r"]/.test(wireName)) return void state.throw("setName name contains illegal characters!");
    if ((ent.wireName ?? "") === wireName) return;
    ent.wireName = wireName;
  }
  state.prf = (state.prf || 0) + (changes.count - 1) ** 2 * bytes; // discourages repeated use
  changes.count += 1;
}

/** "Name functions" of selfaware.lua. */
function registerNameFunctions(regFn) {
  const NODISCARD = { nodiscard: true };
  const canSetName = (state, ent, name = "") => {
    const changes = getNameChanges(state);
    const isFree =
      !changes ||
      (!changes.entities.has(ent) &&
        changes.count < NAME_LIMITS.changes &&
        changes.bytes + getByteLength(name) < NAME_LIMITS.total);
    return isFree ? 1 : 0;
  };
  const isOwn = (state, ent) => isValidEntity(ent) && isEntityOwner(state, ent);

  regFn("setName(s)", {
    fn: (state, [name]) => changeName(state, state.entity, name),
    ret: null,
    cost: 100
  });
  regFn("e:setName(s)", {
    fn: (state, [ent, name]) => {
      if (!isValidEntity(ent)) return state.throw("Invalid entity!");
      if (!isEntityOwner(state, ent)) return state.throw("You do not own this entity!");
      return changeName(state, ent, name);
    },
    ret: null,
    cost: 100
  });
  regFn("setOverlayText(s)", {
    fn: (state, [text]) => {
      state.entity.gateName = text || DEFAULT_CHIP_NAME; // the original changes the name too
    },
    ret: null,
    cost: 25
  });
  regFn("e:getName()", {
    fn: (state, [ent]) => {
      if (!isValidEntity(ent)) return state.throw("Invalid entity!", "");
      return ent.gateName ?? ent.wireName ?? ent.printName ?? "";
    },
    ret: "s",
    cost: 5,
    attrs: NODISCARD
  });
  regFn("canSetName()", {
    fn: (state) => canSetName(state, state.entity),
    ret: "n",
    cost: 5,
    attrs: NODISCARD
  });
  regFn("e:canSetName()", {
    fn: (state, [ent]) => (isOwn(state, ent) ? canSetName(state, ent) : 0),
    ret: "n",
    cost: 5,
    attrs: NODISCARD
  });
  // Always 0 in the original: it checks an entity that this function does not have
  regFn("canSetName(s)", { fn: () => 0, ret: "n", cost: 5, attrs: NODISCARD });
  regFn("e:canSetName(s)", {
    fn: (state, [ent, name]) => (isOwn(state, ent) ? canSetName(state, ent, name) : 0),
    ret: "n",
    cost: 5,
    attrs: NODISCARD
  });
}

/** changed() of selfaware.lua. */
function registerChanged(registry, regFn) {
  // Fields have no types, but only vectors and angles can be equal without being the same thing
  const getType = (value) => (isVec(value) ? "v" : isAngle(value) ? "a" : null);
  const isSameField = (a, b) =>
    a === b || (getType(a) != null && getType(a) === getType(b) && sameValue(registry, getType(a), a, b));

  const hasChanged = (typeId, value, calls, call) => {
    const last = calls.get(call);
    if (!TYPES_WITH_EQUALITY.has(typeId)) {
      return last == null || Object.keys(value ?? {}).some((key) => !isSameField(value[key], last[key]));
    }
    // An invalid entity is a value too, but there is nothing in place of an invalid wirelink or bone
    if (!calls.has(call) && (value != null || typeId === "e")) return true;
    return !(value == null && last == null) && !sameValue(registry, typeId, value, last);
  };

  const register = (typeId) => {
    regFn(`changed(${typeId})`, {
      ret: "n",
      cost: 5,
      attrs: { nodiscard: ["n", "v", "xv4"].includes(typeId) },
      fn: (state, [value], call) => {
        // Every call in the code remembers a value of its own, the compiler makes a list of
        // types for each. The value is not copied: V[1] = 5 changes the remembered vector too.
        state.data.changed ??= new Map();
        if (!hasChanged(typeId, value, state.data.changed, call)) return 0;
        state.data.changed.set(call, value);
        return 1;
      }
    });
  };

  for (const typeId of ["n", "s", "e", "v", "a", "xv2", "xv4", "q", "c", "xwl", "b", "xrd"]) register(typeId);
  registry.__e2.registerCallback("postinit", () => {
    for (const { id } of registry.__e2.registry.types.values()) {
      if (!TYPES_WITHOUT_CHANGED.has(id) && !registry.functions[`changed(${id})`]) register(id);
    }
  });
}

/** "i/o functions" of selfaware.lua. */
function registerPortFunctions(registry, regFn) {
  const NODISCARD = { nodiscard: true };
  regFn("ioOutputEntities(s)", {
    fn: (state, [output]) => {
      const entities = getOutputTargets(registry, state.entity, output).map(({ ent }) => ent);
      state.spendPrf(entities.length);
      return toE2Array(entities);
    },
    ret: "r",
    cost: 10,
    attrs: NODISCARD
  });
  regFn("ioInputEntity(s)", {
    fn: (state, [input]) => getInputSource(registry, state.entity, input)?.ent ?? null,
    ret: "e",
    cost: 10,
    attrs: NODISCARD
  });

  const { __e2: e2 } = registry;
  e2.registerCallback("postinit", () => {
    for (const { id, label } of e2.getTypes()) {
      if (id === "xgt") continue;
      regFn(`ioSetOutput(s,${id})`, {
        fn: (state, [name, value]) => {
          if (getPortType(state.entity, "outputs", name) !== id) return;
          state.GlobalScope[name] = value;
          if (isListType(id)) state.written.add(name);
        },
        ret: null,
        cost: 3
      });
      regFn(`ioGetInput${label}(s)`, {
        fn: (state, [name]) => {
          const isInput = getPortType(state.entity, "inputs", name) === id;
          return (isInput ? state.GlobalScope[name] : null) ?? e2.createDefault(id);
        },
        ret: id,
        cost: 3,
        attrs: NODISCARD
      });
    }
  });
}

/** The player who has made the chip: owner() */
export function getChipOwner(registry, state) {
  return state?.owner ?? registry?.world?.players?.getById(1) ?? registry?.world?.localPlayer ?? state?.entity?.owner ?? null;
}

export function registerSelfawareLib(registry, options = {}) {
  const fns = registry?.functions;
  if (!fns) return;

  const regFn = (sig, entry) => {
    if (fns instanceof Map) fns.set(sig, entry);
    else fns[sig] = entry;
  };

  registry.__e2.registerConstant("WIREVERSION", options.wireVersion ?? 2026);
  registry.__e2.registerConstant("WIREVERSION_STR", options.wireVersionStr ?? "simulator");

  registerChanged(registry, regFn);

  // Safe subset of selfaware.lua without a 3D world
  regFn("entity()", {
    fn: (state) => state?.entity ?? null,
    ret: "e",
    cost: 1,
    attrs: { nodiscard: true }
  });

  regFn("owner()", {
    fn: (state) => getChipOwner(registry, state),
    ret: "e",
    cost: 1,
    attrs: { nodiscard: true }
  });

  regFn("selfDestruct()", {
    fn: (state) => removeEntity(registry.world, state.entity),
    ret: null,
    cost: 5
  });
  // With everything of the player that is constrained to the chip
  regFn("selfDestructAll()", {
    fn: (state) => {
      const own = collectConnected(registry, state.entity).filter((ent) => isEntityOwner(state, ent));
      for (const ent of new Set([...own, state.entity])) removeEntity(registry.world, ent);
    },
    ret: null,
    cost: 5
  });

  regFn("getExtensions()", {
    fn: () => toE2Array(Object.keys(EXTENSIONS)),
    ret: "r",
    cost: 30,
    attrs: { nodiscard: true }
  });
  regFn("getExtensionStatus()", {
    fn: () => {
      const table = createE2Table(), names = Object.keys(EXTENSIONS);
      Object.assign(table.s, EXTENSIONS);
      for (const name of names) table.stypes[name] = "n";
      table.size = names.length;
      return table;
    },
    ret: "t",
    cost: 60,
    attrs: { nodiscard: true }
  });
  regFn("getExtensionStatus(s)", {
    fn: (_state, [name]) => EXTENSIONS[name.trim().toLowerCase()] ?? 0,
    ret: "n",
    cost: 5,
    attrs: { nodiscard: true }
  });

  regFn("hash()", { fn: (state) => getHash(state, state.source.code), ret: "n", cost: 5, attrs: { nodiscard: true } });
  regFn("hashNoComments()", {
    fn: (state) => getHash(state, state.source.buffer),
    ret: "n",
    cost: 5,
    attrs: { nodiscard: true }
  });
  regFn("hash(s)", {
    fn: (state, [text]) => getHash(state, text),
    ret: "n",
    cost: 5,
    attrs: { deprecated: true, nodiscard: true }
  });

  registerNameFunctions(regFn);
  registerPortFunctions(registry, regFn);
}
