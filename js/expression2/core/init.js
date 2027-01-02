import { normalizeTypeId } from "../../wire/types.js";
import { createE2Lib, normalizeOperatorName, normalizeParamSignature } from "./e2lib.js";
import { registerCoreLuaPort } from "./core.js";
import { registerNumberCore } from "./number.js";
import { registerStringCore } from "./string.js";
import { registerConsoleCore } from "./console.js";
import { registerVectorCore } from "./vector.js";
import { registerVector2Core } from "./vector2.js";
import { registerArrayCore } from "./array.js";
import { Angle } from "../../world/angle.js";
import { makeVec, makeVec2, makeVec4 } from "../../world/vector.js";
import { registerAngleCore } from "./angle.js";
import { registerBitwiseCore } from "./bitwise.js";
import { registerTableCore } from "./table.js";
import { registerQuaternionCore } from "./quaternion.js";
import { registerComplexCore } from "./complex.js";
import { registerFunctionsCore } from "./functions.js";
import { registerTimerCore } from "./timer.js";
import { registerGameTickLib } from "./gametick.js";
import { registerDataSignalLib } from "./datasignal.js";
import { registerEntityLib } from "./entity.js";
import { registerPropCore } from "./custom/prop.js";
import { registerConstraintCore } from "./custom/constraintcore.js";
import { registerEffectsLib } from "./custom/effects.js";
import { registerHologramLib } from "./hologram.js";
import { registerFindLib } from "./find.js";
import { registerRangerLib } from "./ranger.js";
import { registerSelfawareLib } from "./selfaware.js";
import { registerSignalLib } from "./signal.js";
import { registerSteamIdConversion } from "./steamidconv.js";
import { registerUnitConversion } from "./unitconv.js";
import { registerWiringLib } from "./custom/wiring.js";
import { registerRemoteUpload } from "./custom/remoteupload.js";
import { registerWirelinkLib } from "./wirelink.js";
import { registerRemoteLib } from "./remote.js";
import { registerBoneType } from "./bone.js";
import { registerDamageEvents } from "./damage.js";
import { registerEasings } from "./easings.js";
import { registerWeaponEvents } from "./weapon.js";
import { registerMatrixLib } from "./matrix.js";
import { registerSerializationCore } from "./serialization.js";
import { registerChatLib } from "./chat.js";
import { registerDebugLib } from "./debug.js";
import { registerSoundLib } from "./sound.js";
import { registerEgpFunctions } from "./egpfunctions.js";
import { registerEgpObjects } from "./egpobjects.js";
import { defineEgpConVars } from "../../wire/egp/egplib.js";
import { registerPlayerLib } from "./player.js";
import { registerConstraintLib } from "./constraint.js";
import { registerServerInfoLib } from "./serverinfo.js";
import { registerColorLib } from "./color.js";
import { registerCompatLib } from "./compat.js";
import { registerFileExtension } from "./files.js";
import { registerHttpExtension } from "./http.js";
import { createGlobalVarsStore, registerGTableLib } from "./globalvars.js";
import { World } from "../../world/world.js";

const ENFORCED_TYPINGS = Object.freeze({
  is: "n"
});

function isRuntimeState(v) {
  return Boolean(
    v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    (Array.isArray(v.Scopes) || v.GlobalScope || typeof v.spendPrf === "function" || typeof v.forceThrow === "function")
  );
}

export function adaptRuntimeFn(fn) {
  if (typeof fn !== "function") return fn;
  if (fn.__e2Adapted) return fn;

  const wrapped = function (stateOrArgs, maybeArgs, maybeTypes) {
    if (isRuntimeState(stateOrArgs)) {
      const state = stateOrArgs;
      if (Array.isArray(maybeArgs)) {
        return fn(state, maybeArgs, maybeTypes);
      }
      if (maybeArgs === undefined) {
        // Guard for legacy callbacks of the form (args) => ...
        if (fn.length <= 1) {
          return fn([]);
        }
        return fn(state, [], []);
      }
      return fn(state, [maybeArgs], maybeTypes);
    }

    if (Array.isArray(maybeArgs)) {
      return fn(stateOrArgs ?? null, maybeArgs, maybeTypes ?? []);
    }

    // Call without state: (args) or (a, b)
    if (Array.isArray(stateOrArgs) && maybeArgs === undefined) {
      return fn(null, stateOrArgs, []);
    }
    return fn(null, [stateOrArgs, maybeArgs].filter((x) => x !== undefined), []);
  };

  wrapped.__e2Adapted = true;
  return wrapped;
}

// Types that libraries may return as a plain list, like the positions of our world
const LIST_RESULTS = Object.freeze({
  v: (list) => makeVec(...list),
  a: (list) => new Angle(list),
  xv2: (list) => makeVec2(...list),
  xv4: (list) => makeVec4(...list)
});

/**
 * Makes such functions return the type itself. Arrays, tables and the functions
 * of vector2 and vector4 do not know the lists.
 */
function convertListResults(registry) {
  const entries = new Set([...Object.values(registry.functions), ...registry.operators.values()]);
  for (const entry of entries) {
    const create = LIST_RESULTS[entry.ret || entry.rets];
    if (!create) continue;
    const { fn } = entry;
    entry.fn = (...args) => {
      const result = fn(...args);
      return Array.isArray(result) ? create(result) : result;
    };
  }
}

/**
 * All functions of E2 and the world that they work with. The libraries do not use the browser by
 * themselves, what they need of it comes from js/platform/:
 * @param {object} [options]
 * @param {object} [options.sound] plays sounds: play, stop, fadeOut, setVolume, setPitch, emit,
 *   stopEmitted, setMasterVolume and preload, which gets the paths of sounds that a chip may play, all of
 *   them optional. Without it there is no sound.
 * @param {{ read: Function, write: Function, list: Function }} [options.files] read(path) gives a text, bytes
 *   or null, write(path, text, append), list(folder) gives the paths of all files below a folder, which is "" or
 *   ends with "/"; read and list may be async. Without it files are only kept in memory.
 * @param {(url: string, options: { signal: AbortSignal }) => Promise<Uint8Array>} [options.http] sends
 *   a request. Without it every request fails.
 * @param {() => number[]} [options.getScreenSize] width and height of the screen of the player
 * @param {object} [options.serverInfo] gravity and other settings of the game, it is one of the options of
 *   the world with tickIntervalMs and maxDtMs: see defineGameConVars()
 */
export function createCoreRegistry(options = {}) {
  const e2 = createE2Lib();
  const registry = {
    types: new Set([
      "number", "string", "vector", "vector2", "vector4", "angle", "entity",
      "array", "table", "void", "normal", "bone", "matrix", "matrix2", "matrix4",
      "quaternion", "complex", "ranger", "wirelink", "gtable", "function"
    ]),
    constants: e2.registry.constants,
    functions: e2.registry.functions,
    methods: e2.registry.methods,
    operators: e2.registry.operators,
    events: e2.registry.events,
    __e2: e2
  };
  const world = new World(options);
  registry.world = world;

  registerEntityLib(registry);
  registerBoneType(registry);
  registerPropCore(registry);
  registerConstraintCore(registry);
  registerEffectsLib(registry);
  registerHologramLib(registry);
  registerFindLib(registry);

  registerCoreLuaPort(e2);
  registerNumberCore(registry);
  registerEasings(registry);
  registerStringCore(registry);
  registerConsoleCore(registry);
  registerVectorCore(registry);
  registerVector2Core(registry);
  registerArrayCore(registry);
  registerAngleCore(registry);
  registerBitwiseCore(registry);
  registerTableCore(registry);
  registerQuaternionCore(registry);
  registerComplexCore(registry);
  registerFunctionsCore(registry);
  registerTimerCore(registry);
  registerGameTickLib(registry);
  registerDataSignalLib(registry);
  registerRangerLib(registry);
  registerSelfawareLib(registry);
  registerSignalLib(registry);
  registerSteamIdConversion(registry);
  registerUnitConversion(registry);
  registerRemoteUpload(registry);

  registerWirelinkLib(registry);
  registerWiringLib(registry);
  registerRemoteLib(registry);
  registerDamageEvents(registry);
  registerWeaponEvents(registry);

  registerMatrixLib(registry);
  registerSerializationCore(registry);
  registerChatLib(registry);
  registerDebugLib(registry);
  registerSoundLib(registry, options);
  defineEgpConVars(world.convars);
  registerEgpFunctions(registry, options);
  registerEgpObjects(registry);
  registerPlayerLib(registry);
  world.localPlayer = world.players.createPlayer({ entIndex: 1, name: "Player" });
  registerConstraintLib(registry);
  registerServerInfoLib(registry, { ...options.serverInfo, convars: world.convars });

  registerColorLib(registry);
  registerCompatLib(registry);
  registerFileExtension(registry, options);
  registerHttpExtension(registry, options);

  const gvarsStore = options.gvarsStore ?? createGlobalVarsStore();
  registry.__gvars = gvarsStore;
  registerGTableLib(registry, { store: gvarsStore });

  if (!options.deferPostInit) {
    e2.runCallbacks("postinit", null);
  }
  convertListResults(registry);

  return registry;
}

/** `cost` is what the game charges: 1 more than in Lua if it is made with registerOperator() there. */
export function registerOperator(registry, name, pars, rets, fn, cost = 2, attrs = { legacy: false }) {
  const normName = normalizeOperatorName(name);
  const normPars = normalizeParamSignature(pars);
  const normRets = rets == null ? "" : normalizeTypeId(rets);

  const enforced = ENFORCED_TYPINGS[normName];
  if (enforced && normRets !== enforced) {
    throw new Error(`Registering invalid operator '${normName}' (must return type ${enforced})`);
  }

  if (registry?.__e2?.defineOperator) {
    return registry.__e2.defineOperator({ name: normName, pars: normPars, rets: normRets, cost, attrs }, fn);
  }

  const signature = `op:${normName}(${normPars})`;
  const entry = { signature, name: normName, pars: normPars, rets: normRets, ret: normRets, fn, cost, attrs };

  if (registry.operators instanceof Map) {
    registry.operators.set(signature, entry);
    registry.operators.set(`${normName}(${normPars})`, entry);
  } else if (registry.operators) {
    registry.operators[signature] = entry;
  }
  return entry;
}

/** `cost` is what the game charges: 10 more than in Lua if it is made with registerFunction() there. */
/** @param {{ nodiscard?: boolean }} [options] nodiscard: the editor warns if nobody uses what it returns */
export function registerFunction(registry, name, fn, cost = 1, ret = null, options = {}) {
  const normRet = ret == null ? undefined : normalizeTypeId(ret);
  const adapted = adaptRuntimeFn(fn);

  if (registry?.__e2?.defineFunction) {
    return registry.__e2.defineFunction(
      { signature: name, cost, ...(normRet === undefined ? {} : { ret: normRet, rets: normRet }), ...options },
      adapted
    );
  }

  const entry = { fn: adapted, cost, ret: normRet ?? "", rets: normRet ?? "", deprecated: null };
  if (registry.functions instanceof Map) {
    registry.functions.set(name, entry);
  } else {
    registry.functions[name] = entry;
  }
  return entry;
}

export function registerMethod(registry, typeName, name, fn, cost = 1, ret = null) {
  const normRet = ret == null ? undefined : normalizeTypeId(ret);
  const adapted = adaptRuntimeFn(fn);

  if (registry?.__e2?.defineFunction) {
    const signature = `${typeName}:${name}`;
    return registry.__e2.defineFunction(
      normRet === undefined ? { signature, cost } : { signature, cost, ret: normRet, rets: normRet },
      adapted
    );
  }

  const entry = { fn: adapted, cost, ret: normRet ?? "", rets: normRet ?? "", deprecated: null };
  if (registry.methods instanceof Map) {
    if (!registry.methods.has(typeName)) {
      registry.methods.set(typeName, new Map());
    }
    registry.methods.get(typeName).set(name, entry);
  } else {
    if (!registry.methods[typeName]) registry.methods[typeName] = Object.create(null);
    registry.methods[typeName][name] = entry;
  }
  return entry;
}