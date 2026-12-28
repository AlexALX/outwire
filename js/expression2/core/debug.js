import { registerFunction, registerMethod } from "./init.js";
import { isAngle } from "../../world/angle.js";
import { isVec, isVec2, isVec4 } from "../../world/vector.js";
import { E2Quat } from "./quaternion.js";
import { luaNumberToString } from "../../libs/lua/tostring.js";
import { isEntityValue, isLuaValidEntity, luaEntityToString, luaValueToString } from "../../world/tostring.js";
import { isValidEntity } from "../../world/entities.js";

const HUD_PRINT_TYPES = Object.freeze({
  HUD_PRINTNOTIFY: 1,
  HUD_PRINTCONSOLE: 2,
  HUD_PRINTTALK: 3,
  HUD_PRINTCENTER: 4
});

const MAX_CAPTION_DURATION = 7;
// wire_expression2_print_max_length, in single player
const PRINT_MAX_LENGTH = 10000;
const PRINT_COLOR_MAX_BYTES = PRINT_MAX_LENGTH + Math.floor(PRINT_MAX_LENGTH / 3);
/** Types that printColor() sends as they are, others become texts through toString() of the type. */
const PRINT_COLOR_TYPES = new Set(["n", "s", "v", "e", "xv4"]);

function spendPrf(state, cost) {
  if (!state || !Number.isFinite(cost) || cost <= 0) return;
  if (typeof state.spendPrf === "function") {
    state.spendPrf(cost);
  } else if (typeof state.addPrf === "function") {
    state.addPrf(cost);
  } else {
    state.prf = (state.prf || 0) + cost;
  }
}

function throwErr(state, msg, fallback) {
  // Mirrors RuntimeContext:throw: raises only under @strict, otherwise returns the fallback.
  if (typeof state?.throw === "function") return state.throw(msg, fallback);
  return fallback;
}

function isVehicleEntity(ent) {
  if (!isValidEntity(ent)) return false;
  if (typeof ent.IsVehicle === "function") return Boolean(ent.IsVehicle());
  return ent.isVehicle === true || ent.className.includes("vehicle");
}

function extractVec3(val) {
  if (Array.isArray(val) && val.length >= 3) {
    return [Number(val[0]) || 0, Number(val[1]) || 0, Number(val[2]) || 0];
  }
  if (val && typeof val === "object") {
    if ("x" in val && "y" in val && "z" in val) {
      return [Number(val.x) || 0, Number(val.y) || 0, Number(val.z) || 0];
    }
    if (Array.isArray(val.v) && val.v.length >= 3) {
      return [Number(val.v[0]) || 0, Number(val.v[1]) || 0, Number(val.v[2]) || 0];
    }
    if (val.n && typeof val.n === "object" && 1 in val.n && 2 in val.n && 3 in val.n) {
      return [Number(val.n[1]) || 0, Number(val.n[2]) || 0, Number(val.n[3]) || 0];
    }
  }
  return null;
}

// Same as E2 toString(entity): tostring(ent), "(world)" or "(null)".
function formatEntityValue(ent) {
  if (ent?.isWorld) return "(world)";
  return isLuaValidEntity(ent) ? luaEntityToString(ent) : "(null)";
}

// Mirrors repr() in Wiremod's core/debug.lua: print(...) shows a value through
// the toString function of its type, a string as-is, otherwise the type name.
function reprValue(val, type, state) {
  const funcs = state?.funcs;
  const toStr = funcs?.[`toString(${type})`] ?? funcs?.[`toString(${type}:)`];
  if (typeof toStr === "function") {
    const cost = state?.registry?.functions?.[`toString(${type})`]?.cost
      ?? state?.registry?.functions?.[`toString(${type}:)`]?.cost
      ?? 20;
    spendPrf(state, cost);
    const str = toStr(state, [val], [type]);
    if (typeof str === "string") return str;
  }
  if (type === "s") return String(val ?? "");
  if (type === "e") return formatEntityValue(val);
  const types = state?.registry?.__e2?.registry?.types ?? state?.registry?.types;
  const typeName = types?.get?.(type)?.name;
  if (typeName) return typeName.toUpperCase();
  return formatValue(val);
}

function formatValue(val, type = null, state = null) {
  if (type && state) return reprValue(val, type, state);
  if (type === "e") return formatEntityValue(val);
  if (val === null || val === undefined) return "nil";
  const vec = extractVec3(val);
  if (vec && !Array.isArray(val)) {
    return `(${vec[0]}, ${vec[1]}, ${vec[2]})`;
  }
  if (Array.isArray(val)) return `[${val.map(formatValue).join(", ")}]`;
  if (typeof val === "object" && typeof val.toString === "function" && val.toString !== Object.prototype.toString) {
    return val.toString();
  }
  return String(val);
}

function normalizeColor(val) {
  const clamp = (n) => {
    const num = Number(n);
    if (!Number.isFinite(num)) return 255;
    return Math.max(0, Math.min(255, Math.round(num)));
  };

  const vec = extractVec3(val);
  if (vec) return [clamp(vec[0]), clamp(vec[1]), clamp(vec[2])];

  if (val && typeof val === "object" && "r" in val && "g" in val && "b" in val) {
    return [clamp(val.r), clamp(val.g), clamp(val.b)];
  }
  return null;
}

function pushDebugOutput(state, channel, payload) {
  const sink =
    state?.debugLogs ??
    state?.logs ??
    state?.context?.debugLogs ??
    state?.context?.logs ??
    state?.self?.logs;

  if (Array.isArray(sink)) {
    sink.push(payload);
  } else if (typeof console !== "undefined" && typeof console.log === "function") {
    if (typeof payload === "string") {
      console.log(`[${channel}] ${payload}`);
    } else {
      console.log(`[${channel}]`, payload);
    }
  }
}

function pushConsoleOutput(state, channel, text) {
  const colorSink =
    state?.colorLogs ??
    state?.context?.colorLogs ??
    state?.self?.colorLogs;
  if (Array.isArray(colorSink)) {
    colorSink.push({ segments: [{ color: null, text }], text });
  }
  pushDebugOutput(state, channel, text);
}

// --- printTable(array): GMod's PrintTable (includes/util.lua) as used by
// PrintTableToString in Wiremod's core/debug.lua.

// The Lua table behind an E2 value, or null when the value is not a Lua table
// (numbers, strings, entities and Vector/Angle userdata).
function asLuaTable(val) {
  if (!val || typeof val !== "object" || isAngle(val) || isVec(val) || isEntityValue(val)) return null;
  if (isVec2(val)) return [[1, val.x], [2, val.y]];
  if (isVec4(val)) return [[1, val.x], [2, val.y], [3, val.z], [4, val.w]];
  if (val instanceof E2Quat) return [[1, val.r], [2, val.i], [3, val.j], [4, val.k]];
  if (Array.isArray(val)) {
    // E2 arrays are 1-based (slot 0 unused); matrices are plain 0-based lists.
    const offset = Object.prototype.hasOwnProperty.call(val, 0) && val[0] !== undefined ? 1 : 0;
    const entries = [];
    for (let i = 0; i < val.length; i++) {
      if (val[i] === undefined || (i === 0 && offset === 0)) continue;
      entries.push([i + offset, val[i]]);
    }
    return entries;
  }
  return null;
}

function luaPrintTable(entries, indent, done, out) {
  // table.sort(keys): numbers ascending, anything else by tostring.
  const sorted = entries.slice().sort(([a], [b]) => {
    if (typeof a === "number" && typeof b === "number") return a - b;
    return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
  });
  for (const [key, value] of sorted) {
    out.push("\t".repeat(indent));
    const keyText = typeof key === "number" ? luaNumberToString(key) : String(key);
    const nested = asLuaTable(value);
    if (nested && !done.has(value)) {
      done.add(value);
      out.push(`${keyText}:\n`);
      luaPrintTable(nested, indent + 2, done, out);
      done.delete(value);
    } else {
      out.push(`${keyText}\t=\t${luaValueToString(value)}\n`);
    }
  }
}

function printTableToString(arr) {
  const out = [];
  luaPrintTable(asLuaTable(arr) ?? [], 0, new Set(), out);
  return out.join("");
}

/** E2Lib.limitString() */
const limitString = (text, length) => (text.length <= length ? text : `${text.slice(0, length)}...`);

function emitPrintColor(state, consoleMode, list, chat, types = []) {
  const segments = [];
  let textAcc = "";
  let currentColor = null;
  let bytes = 0;

  for (const [i, item] of list.entries()) {
    if (bytes >= PRINT_COLOR_MAX_BYTES) break;
    const hasWriter = !types[i] || PRINT_COLOR_TYPES.has(types[i]);
    const color = hasWriter ? normalizeColor(item) : null;
    if (color) {
      currentColor = color;
      bytes += 24;
      continue;
    }
    const text = hasWriter ? formatValue(item) : formatValue(item, types[i], state);
    segments.push({ color: currentColor, text });
    textAcc += text;
    if (typeof item === "number") bytes += 8;
    else if (hasWriter && isEntityValue(item)) bytes += 2;
    else bytes += text.length + 1;
  }

  spendPrf(state, bytes / 8);

  if (consoleMode) {
    const colorSink =
      state?.colorLogs ??
      state?.context?.colorLogs ??
      state?.self?.colorLogs;
    if (Array.isArray(colorSink)) {
      colorSink.push({ console: true, segments, text: textAcc });
    }
    pushDebugOutput(state, "printColorC", textAcc);
  } else {
    chat.emitOutput({ destination: "chat", segments, text: textAcc });
  }
}

export function registerDebugLib(registry) {
  const { chat } = registry.world;
  const clipboardCooldowns = new Map();
  const e2 = registry?.__e2;
  for (const [name, value] of Object.entries(HUD_PRINT_TYPES)) e2?.registerConstant(name, value);
  e2?.registerCallback("destruct", (self) => {
    const chipKey = self?.entity?.entIndex ?? self?.uid ?? self?.chipId;
    if (chipKey !== undefined) clipboardCooldowns.delete(chipKey);
  });

  registerFunction(registry, "playerCanPrint()", (state) => {
    const owner = state?.player ?? state?.owner ?? state?.entity;
    return owner ? 1 : 0;
  }, 2, "n");

  const emitPrint = (state, args, argTypes = []) => {
    const list = Array.isArray(args) ? args : args === undefined ? [] : [args];
    spendPrf(state, list.length);
    const texts = list.map((value, index) =>
      limitString(formatValue(value, argTypes[index], state), PRINT_MAX_LENGTH / list.length)
    );
    const text = limitString(texts.join("\t"), PRINT_MAX_LENGTH);
    if (text.length > 0) {
      spendPrf(state, text.length / 5);
      chat.emitOutput({
        destination: "chat",
        segments: [{ color: null, text }],
        text
      });
    }
  };

  registerFunction(registry, "print(...)", (state, args, argTypes = []) => {
    emitPrint(state, args, argTypes);
  }, 40, "");
  registerFunction(registry, "print(n,s)", (state, args) => {
    const printType = Number(args?.[0]);
    const text = String(args?.[1] ?? "");
    if (!Object.values(HUD_PRINT_TYPES).includes(printType)) return;
    const message = text.slice(0, 249);
    if (printType === HUD_PRINT_TYPES.HUD_PRINTCENTER) {
      chat.emitOutput({ destination: "center", text: message });
      return;
    }
    pushConsoleOutput(state, `hud:${printType}`, message);
    if (printType === HUD_PRINT_TYPES.HUD_PRINTTALK) {
      chat.emitOutput({
        destination: "chat",
        segments: [{ color: null, text: message }],
        text: message
      });
    }
  }, 30, "");

  registerFunction(registry, "printTable(r)", (state, args) => {
    // string.Explode("\n", ...) keeps the empty piece after the last newline,
    // and ChatPrint prints it as an empty line.
    const lines = printTableToString(Array.isArray(args?.[0]) ? args[0] : []).split("\n");
    for (const line of lines) {
      chat.emitOutput({
        destination: "chat",
        segments: [{ color: null, text: line }],
        text: line
      });
    }
  }, 150, "");

  registerFunction(registry, "hint(s,n)", (state, args) => {
    const text = String(args?.[0] ?? "").slice(0, 249);
    const rawDur = Number(args?.[1]);
    const duration = Math.max(0.7, Math.min(7, Number.isFinite(rawDur) ? rawDur : 3));
    pushDebugOutput(state, "hint", { text, duration });
  }, 30, "");

  registerFunction(registry, "printColor(...)", (state, args, types) => {
    emitPrintColor(state, false, args, chat, types);
  }, 150, "");

  registerFunction(registry, "printColor(r)", (state, args) => {
    const arr = Array.isArray(args?.[0]) ? args[0].slice(1) : [];
    emitPrintColor(state, false, arr, chat);
  }, 150, "");

  registerFunction(registry, "printColorC(...)", (state, args, types) => {
    emitPrintColor(state, true, args, chat, types);
  }, 150, "");

  registerFunction(registry, "printColorC(r)", (state, args) => {
    const arr = Array.isArray(args?.[0]) ? args[0].slice(1) : [];
    emitPrintColor(state, true, arr, chat);
  }, 150, "");

  registerMethod(registry, "e", "printDriver(s)", (state, args) => {
    const ent = args?.[0];
    const text = String(args?.[1] ?? "");
    if (!isVehicleEntity(ent)) return throwErr(state, "Expected Vehicle, got Entity", 0);
    if (text.includes('"')) return 0;
    pushDebugOutput(state, "printDriver", text.slice(0, 249));
    return 1;
  }, 30, "n");

  registerMethod(registry, "e", "printDriver(n,s)", (state, args) => {
    const ent = args?.[0];
    const printType = Number(args?.[1]);
    const text = String(args?.[2] ?? "");
    if (!isVehicleEntity(ent)) return throwErr(state, "Expected Vehicle, got Entity", 0);
    if (!Object.values(HUD_PRINT_TYPES).includes(printType)) {
      return throwErr(state, `Invalid print type ${printType}`, 0);
    }
    if (text.includes('"')) return 0;
    pushDebugOutput(state, `driverHud:${printType}`, text.slice(0, 249));
    return 1;
  }, 30, "n");

  registerMethod(registry, "e", "hintDriver(s,n)", (state, args) => {
    const ent = args?.[0];
    if (!isVehicleEntity(ent)) return throwErr(state, "Expected Vehicle, got Entity", 0);
    const text = String(args?.[1] ?? "").slice(0, 249);
    const rawDur = Number(args?.[2]);
    const duration = Math.max(0.7, Math.min(7, Number.isFinite(rawDur) ? rawDur : 3));
    pushDebugOutput(state, "hintDriver", { text, duration });
    return 1;
  }, 30, "n");

  registerMethod(registry, "e", "printColorDriver(...)", (state, args, types) => {
    const ent = args?.[0];
    if (!isVehicleEntity(ent)) return throwErr(state, "Expected Vehicle, got Entity", null);
    emitPrintColor(state, false, args.slice(1), chat, types.slice(1));
  }, 150, "");

  registerMethod(registry, "e", "printColorDriver(r)", (state, args) => {
    const ent = args?.[0];
    if (!isVehicleEntity(ent)) return throwErr(state, "Expected Vehicle, got Entity", null);
    const arr = Array.isArray(args?.[1]) ? args[1].slice(1) : [];
    emitPrintColor(state, false, arr, chat);
  }, 150, "");

  registerFunction(registry, "setClipboardText(s)", (state, args) => {
    const text = String(args?.[0] ?? "");
    if (text.length > 512) {
      return throwErr(state, "setClipboardText exceeding string limit of 512 characters", null);
    }
    const chipKey = state?.entity?.entIndex ?? state?.uid ?? state?.chipId ?? "default";
    const now = registry.world.clock.nowSec();
    const until = clipboardCooldowns.get(chipKey) ?? 0;
    if (now < until) {
      return throwErr(state, "You must wait 1 second(s) before calling setClipboardText again.", null);
    }
    clipboardCooldowns.set(chipKey, now + 1);
    pushDebugOutput(state, "clipboard", text);
  }, 100, "");

  registerFunction(registry, "printCaption(s,n,n)", (state, args) => {
    const duration = Number(args?.[1]);
    if (!Number.isFinite(duration) || duration < 0) return;
    const text = String(args?.[0] ?? "").slice(0, 10000);
    const clampedDur = Math.min(duration, MAX_CAPTION_DURATION);
    const fromPlayer = Boolean(args?.[2]);
    spendPrf(state, text.length / 8);
    pushDebugOutput(state, "caption", { text, duration: clampedDur, fromPlayer });
  }, 100, "");

  registerFunction(registry, "printCaption(s,n)", (state, args) => {
    const duration = Number(args?.[1]);
    if (!Number.isFinite(duration) || duration < 0) return;
    const text = String(args?.[0] ?? "").slice(0, 10000);
    const clampedDur = Math.min(duration, MAX_CAPTION_DURATION);
    spendPrf(state, text.length / 8);
    pushDebugOutput(state, "caption", { text, duration: clampedDur, fromPlayer: false });
  }, 100, "");
}
