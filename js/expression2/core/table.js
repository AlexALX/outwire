import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { isAngle } from "../../world/angle.js";
import { isVec, isVec2, isVec4 } from "../../world/vector.js";
import { isQuat } from "./quaternion.js";
import { createE2Table, isE2Table } from "../../wire/types.js";
import { markListChanged, toE2Array } from "../../wire/wirelib.js";
import { luaEntityToString, luaValueToString } from "../../world/tostring.js";
import { luaNumberToString } from "../../libs/lua/tostring.js";

const OPCost = 1 / 3;
const INIT_COST = OPCost * 3;

const TABLE_CONTAINER_TYPES = Object.freeze({
  r: true,
  t: true,
  xgt: true
});

const BLOCKED_TABLE_TYPES = Object.freeze({
  xgt: true
});

function spendPrf(state, cost) {
  if (!state || !Number.isFinite(cost) || cost <= 0) return;
  if (typeof state.spendPrf === "function") {
    state.spendPrf(cost);
  } else {
    state.prf = (state.prf || 0) + cost;
  }
}

function perfCheckSize(state, size) {
  const n = Math.max(0, Number(size) || 0);
  spendPrf(state, n * OPCost);
  return n;
}

function throwE2(state, msg, fallback) {
  // Mirrors RuntimeContext:throw: raises only under @strict, otherwise returns the fallback.
  if (typeof state?.throw === "function") return state.throw(msg, fallback);
  return fallback;
}

// Cached array-part lengths, keyed by a table's numeric-part object. Lua's `#t.n` is
// O(log n); rescanning from index 1 on every call made table:push*() O(n) and filling a
// table with N pushes O(N^2). Every cached length L guarantees keys 1..L are set, so a
// lookup only has to walk forward from L. Sites that remove a numeric key must call
// noteArrayPartRemoval() to keep that guarantee.
const arrayPartLengths = new WeakMap();

function getArrayPartLength(nPart) {
  let len = arrayPartLengths.get(nPart) ?? 0;
  // Safety net: drop a stale hint if its last key is gone.
  if (len > 0 && nPart[len] === undefined) len = 0;
  while (Object.prototype.hasOwnProperty.call(nPart, len + 1) && nPart[len + 1] !== undefined) {
    len += 1;
  }
  arrayPartLengths.set(nPart, len);
  return len;
}

function noteArrayPartRemoval(nPart, index) {
  const len = arrayPartLengths.get(nPart);
  if (len !== undefined && Number.isInteger(index) && index >= 1 && index <= len) arrayPartLengths.set(nPart, index - 1);
}

// --- table:toString() / printTable, ported from Wiremod's core/table.lua
// (tostrings, tostring_typeid, normal_table_tostring, var_tostring, table_tostring).

const ABORT_MESSAGE = "\n- Aborted to prevent lag -";

const luaJoin = (values) => values.map((v) => (typeof v === "number" ? luaNumberToString(v) : String(v))).join(",");

function vecParts(val, count) {
  if (Array.isArray(val)) return val.slice(0, count);
  if (isAngle(val)) return [val.p, val.y, val.r];
  const keys = ["x", "y", "z", "w"].slice(0, count);
  return keys.map((k) => val?.[k] ?? 0);
}

// tostrings.Vector / Vector2 / Vector4 / table: "[a,b,c]"
const bracketList = (val, count) => `[${luaJoin(vecParts(val, count))}]`;

// tostring_typeid[typeid](v), or tostring(v) for types missing from that table.
function formatTypedValue(val, typeid) {
  switch (typeid) {
    case "s":
      return String(val ?? "");
    case "n":
      return luaNumberToString(val);
    case "e":
    case "xwl":
      return luaEntityToString(val);
    case "v":
    case "a":
      return bracketList(val, 3);
    case "xv2":
      return bracketList(val, 2);
    case "xv4":
      return bracketList(val, 4);
    case "m":
    case "xm2":
    case "xm4":
      return Array.isArray(val) ? `[${luaJoin(val)}]` : luaValueToString(val);
    case "q":
      return isQuat(val) ? val.toString() : luaValueToString(val);
    default:
      return luaValueToString(val);
  }
}

// tostrings[type(v)] for values inside an array, else tostring(v).
function formatArrayValue(val) {
  if (val && typeof val === "object") {
    if (isVec(val)) return bracketList(val, 3);
    if (isVec2(val)) return bracketList(val, 2);
    if (isVec4(val)) return bracketList(val, 4);
    if (isQuat(val)) return `[${luaJoin([val.r, val.i, val.j, val.k])}]`;
    if (Array.isArray(val)) return `[${luaJoin(val)}]`;
  }
  return luaValueToString(val);
}

function checkAbort(ret, cost, abortAfter) {
  if (abortAfter && cost > abortAfter) {
    if (ret[ret.length - 1] !== ABORT_MESSAGE) ret.push(ABORT_MESSAGE);
    return true;
  }
  return false;
}

function normalTableToString(arr, indent, abortAfter, cost = 0) {
  const pad = "\t".repeat(indent);
  const ret = [];
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v === undefined || (i === 0 && !Object.prototype.hasOwnProperty.call(arr, 0))) continue;
    ret.push(`${pad}${i}\t=\t${formatArrayValue(v)}\n`);
    cost += 1;
    if (checkAbort(ret, cost, abortAfter)) return [ret.join(""), cost];
  }
  return [ret.join(""), cost];
}

function varToString(key, v, typeid, indent, printed, abortAfter, cost = 0) {
  const pad = "\t".repeat(indent);
  let ret;
  cost += 1;
  if (typeid === "t" && isE2Table(v) && !printed.has(v)) {
    printed.add(v);
    const [sub, subCost] = tableToStringRaw(v, indent + 2, printed, abortAfter, cost);
    ret = `${pad}${key}:\n${sub}`;
    cost += subCost;
  } else if (typeid === "r" && Array.isArray(v) && !printed.has(v)) {
    printed.add(v);
    const [sub, subCost] = normalTableToString(v, indent + 2, abortAfter, cost);
    ret = `${pad}${key}:\n${sub}`;
    cost = subCost;
  } else {
    ret = `${pad}${key}\t=\t${formatTypedValue(v, typeid)}\n`;
  }
  return [ret, cost + ret.length * 0.05];
}

function tableToStringRaw(tbl, indent, printed, abortAfter, cost = 0) {
  const ret = [];
  for (const [k, v] of Object.entries(tbl.n)) {
    if (v === undefined) continue;
    if (checkAbort(ret, cost, abortAfter)) return [ret.join(""), cost];
    const [line, lineCost] = varToString(luaNumberToString(Number(k)), v, tbl.ntypes[k], indent, printed, abortAfter, cost);
    ret.push(line);
    cost = lineCost;
  }
  for (const [k, v] of Object.entries(tbl.s)) {
    if (v === undefined) continue;
    if (checkAbort(ret, cost, abortAfter)) return [ret.join(""), cost];
    const [line, lineCost] = varToString(k, v, tbl.stypes[k], indent, printed, abortAfter, cost);
    ret.push(line);
    cost = lineCost;
  }
  return [ret.join(""), cost];
}

function tableToString(tbl, indent = 0, printed = new Set(), abortAfter = 4000, state = null) {
  if (!isE2Table(tbl)) return "";
  const [out, cost] = tableToStringRaw(tbl, indent, printed, abortAfter, 0);
  spendPrf(state, cost * OPCost);
  return out;
}

export function formatE2Table(tbl) {
  if (!isE2Table(tbl)) return "";
  return tableToString(tbl, 0, new Set([tbl]), 4000).replace(/\n+$/, "");
}

function shallowCopyTable(state, tbl) {
  perfCheckSize(state, tbl.size);
  const ret = createE2Table();
  ret.size = tbl.size;
  for (const [k, v] of Object.entries(tbl.n)) {
    ret.n[k] = v;
    ret.ntypes[k] = tbl.ntypes[k];
  }
  for (const [k, v] of Object.entries(tbl.s)) {
    ret.s[k] = v;
    ret.stypes[k] = tbl.stypes[k];
  }
  return ret;
}

/** `lookup` holds the copies that were made already: every table and array in the first one costs more. */
function deepCopyTable(state, tbl, lookup = null) {
  if (lookup?.has(tbl)) return lookup.get(tbl);
  spendPrf(state, tbl.size * OPCost + (lookup ? INIT_COST : 0));
  lookup ??= new WeakMap();

  const ret = createE2Table();
  ret.size = tbl.size;
  lookup.set(tbl, ret);

  for (const [k, v] of Object.entries(tbl.n)) {
    const t = tbl.ntypes[k];
    ret.ntypes[k] = t;
    if (t === "t" && isE2Table(v)) {
      ret.n[k] = deepCopyTable(state, v, lookup);
    } else if (t === "r" && Array.isArray(v)) {
      spendPrf(state, INIT_COST + OPCost * Math.max(0, v.length - 1));
      ret.n[k] = v.slice();
    } else {
      ret.n[k] = v;
    }
  }

  for (const [k, v] of Object.entries(tbl.s)) {
    const t = tbl.stypes[k];
    ret.stypes[k] = t;
    if (t === "t" && isE2Table(v)) {
      ret.s[k] = deepCopyTable(state, v, lookup);
    } else if (t === "r" && Array.isArray(v)) {
      spendPrf(state, INIT_COST + OPCost * Math.max(0, v.length - 1));
      ret.s[k] = v.slice();
    } else {
      ret.s[k] = v;
    }
  }

  return ret;
}

function removeFromTable(state, tbl, key, spec, isNumKey) {
  if (!isE2Table(tbl)) return spec.def();
  if (isNumKey) {
    const val = tbl.n[key];
    if (val === undefined || tbl.ntypes[key] !== spec.id) return spec.def();
    removeNumberKey(state, tbl, key);
    return spec.check(val) ? spec.def() : val;
  }

  const sKey = String(key);
  if (tbl.s[sKey] === undefined || tbl.stypes[sKey] !== spec.id) return spec.def();
  const val = tbl.s[sKey];
  delete tbl.s[sKey];
  delete tbl.stypes[sKey];
  tbl.size = Math.max(0, tbl.size - 1);
  markListChanged(state, tbl);
  return spec.check(val) ? spec.def() : val;
}

/** Removes a value. Those after it move down if it is in the array part, with the keys 1, 2, 3... */
function removeNumberKey(state, tbl, key) {
  if (tbl.n[key] === undefined) return false;
  const len = getArrayPartLength(tbl.n);
  let last = key;
  if (Number.isInteger(key) && key >= 1 && key <= len) {
    for (last = key; last < len; last++) {
      tbl.n[last] = tbl.n[last + 1];
      tbl.ntypes[last] = tbl.ntypes[last + 1];
    }
  }
  delete tbl.n[last];
  delete tbl.ntypes[last];
  noteArrayPartRemoval(tbl.n, last);
  tbl.size = Math.max(0, tbl.size - 1);
  markListChanged(state, tbl);
  return true;
}

function concatTableArrayPart(state, nPart, delim = "", start = null, end = null) {
  if (!nPart || typeof nPart !== "object") return "";
  const len = getArrayPartLength(nPart);
  const first = start ?? 1;
  if (first > len) return "";
  const last = Math.max(first, Math.min(end ?? len, len));
  perfCheckSize(state, last - first);
  const out = [];
  for (let i = first; i <= last; i++) out.push(luaValueToString(nPart[i]));
  return out.join(delim);
}

// self.player:ChatPrint(text): the chat, like print(...).
function emitE2ChatLine(state, text) {
  const line = String(text ?? "");
  const chat = state?.registry?.world?.chat;
  if (typeof chat?.emitOutput === "function") {
    chat.emitOutput({ destination: "chat", segments: [{ color: null, text: line }], text: line });
    return;
  }
  if (state && typeof state === "object") {
    if (Array.isArray(state.logs)) {
      state.logs.push(line);
    }
    if (Array.isArray(state.colorLogs)) {
      state.colorLogs.push(line);
    }
    if (typeof state.onPrint === "function") {
      state.onPrint(line);
      return;
    }
    if (Array.isArray(state.outputLog)) {
      state.outputLog.push(line);
      return;
    }
  }
  if (typeof console !== "undefined" && typeof console.log === "function") {
    console.log(line);
  }
}

// Lua's #str counts bytes (UTF-8), not characters.
const luaByteLength = (str) => new TextEncoder().encode(str).length;

// printTable(table) from Wiremod's core/table.lua.
function printTableLimited(state, tbl, maxItems = 200, abortAfter = 200, maxLineLen = 250) {
  if (!isE2Table(tbl)) return;
  if (tbl.size > maxItems) {
    emitE2ChatLine(
      state,
      `Table has more than ${maxItems} (${tbl.size}) elements. PrintTable cancelled to prevent lag`
    );
    return;
  }
  const printed = new Set([tbl]);
  const [raw, cost] = tableToStringRaw(tbl, 0, printed, abortAfter, 0);
  spendPrf(state, cost); // printTable adds the raw cost, table:toString() cost * opcost

  // string.gmatch(ret, "[^\n]+"): empty lines are skipped.
  for (const line of raw.split("\n")) {
    if (!line) continue;
    if (luaByteLength(line) > maxLineLen) {
      spendPrf(state, 100);
      emitE2ChatLine(
        state,
        "PrintTable attempted to print too much. PrintTable was cancelled to prevent lag"
      );
      return;
    }
    emitE2ChatLine(state, line);
  }
}

export function registerTableCore(registry) {
  const e2 = registry?.__e2;
  if (e2?.registerType) {
    e2.registerType("table", "t", createE2Table(), (v) => !isE2Table(v));
  }

  // Operator is
  registerOperator(registry, "is", "t", "n", (_state, tbl) => (isE2Table(tbl) && tbl.size > 0 ? 1 : 0), 1);

  // Constructor table(...)
  registerFunction(registry, "table(...)", (state, args, types) => {
    const list = Array.isArray(args) ? args : [];
    const argTypes = Array.isArray(types) ? types : [];
    perfCheckSize(state, list.length);
    const ret = createE2Table();
    let size = 0;
    for (let i = 0; i < list.length; i++) {
      const tid = argTypes[i] || "n";
      if (BLOCKED_TABLE_TYPES[tid]) {
        return throwE2(state, `Type '${tid}' is not allowed inside of a table`, ret);
      }
      ret.n[i + 1] = list[i];
      ret.ntypes[i + 1] = tid;
      size += 1;
    }
    ret.size = size;
    return ret;
  }, 1, "t");

  // findToTable()
  registerFunction(registry, "findToTable()", (state) => {
    const ret = createE2Table();
    const list = Array.isArray(state?.data?.findlist) ? state.data.findlist : [];
    for (let i = 0; i < list.length; i++) {
      ret.n[i + 1] = list[i];
      ret.ntypes[i + 1] = "e";
      ret.size = i + 1;
    }
    return ret;
  }, 20, "t");

  // invert(r) and invert(t)
  registerFunction(registry, "invert(r)", (state, args) => {
    const arr = Array.isArray(args?.[0]) ? args[0] : [];
    perfCheckSize(state, arr.length - 1);
    const ret = createE2Table();
    let size = 0;
    for (let i = 1; i < arr.length; i++) {
      const v = arr[i];
      if (v === undefined || v === null) continue;
      const key = String(v);
      ret.s[key] = i;
      ret.stypes[key] = "n";
      size += 1;
    }
    ret.size = size;
    return ret;
  }, 5, "t");

  registerFunction(registry, "invert(t)", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return createE2Table();
    perfCheckSize(state, tbl.size);
    const ret = createE2Table();
    let size = 0;
    for (const [k, v] of Object.entries(tbl.n)) {
      if (v === undefined || v === null) continue;
      const key = formatTypedValue(v, tbl.ntypes[k]);
      ret.s[key] = Number(k);
      ret.stypes[key] = "n";
      size += 1;
    }
    for (const [k, v] of Object.entries(tbl.s)) {
      if (v === undefined || v === null) continue;
      const key = formatTypedValue(v, tbl.stypes[k]);
      ret.s[key] = k;
      ret.stypes[key] = "s";
      size += 1;
    }
    ret.size = size;
    return ret;
  }, 5, "t");

  // table:* methods
  registerMethod(registry, "table", "clear()", (_state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return;
    tbl.n = {};
    tbl.ntypes = {};
    tbl.s = {};
    tbl.stypes = {};
    tbl.size = 0;
  }, 3, "");

  registerMethod(registry, "table", "count()", (_state, args) => (isE2Table(args?.[0]) ? args[0].size : 0), 1, "n");
  registerMethod(registry, "table", "ncount()", (_state, args) => (isE2Table(args?.[0]) ? getArrayPartLength(args[0].n) : 0), 3, "n");

  registerMethod(registry, "table", "exists(n)", (_state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return 0;
    return tbl.n[args[1]] !== undefined ? 1 : 0;
  }, 1, "n");

  registerMethod(registry, "table", "exists(s)", (_state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return 0;
    return tbl.s[String(args[1] ?? "")] !== undefined ? 1 : 0;
  }, 1, "n");

  registerMethod(registry, "table", "flip()", (state, args) => {
    const tbl = args?.[0];
    const ret = createE2Table();
    if (!isE2Table(tbl)) return ret;
    for (const [k, v] of Object.entries(tbl.n)) {
      if (tbl.ntypes[k] === "s" && v !== undefined) {
        ret.s[String(v)] = Number(k);
        ret.stypes[String(v)] = "n";
        ret.size += 1;
      }
    }
    for (const [k, v] of Object.entries(tbl.s)) {
      if (tbl.stypes[k] === "n" && v !== undefined) {
        ret.n[Number(v)] = k;
        ret.ntypes[Number(v)] = "s";
        ret.size += 1;
      }
    }
    spendPrf(state, tbl.size * OPCost);
    return ret;
  }, 5, "t");

  registerMethod(registry, "table", "typeids()", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return createE2Table();
    perfCheckSize(state, tbl.size);
    const ret = createE2Table();
    ret.size = tbl.size;
    for (const [k, t] of Object.entries(tbl.ntypes)) {
      ret.n[k] = t;
      ret.ntypes[k] = "s";
    }
    for (const [k, t] of Object.entries(tbl.stypes)) {
      ret.s[k] = t;
      ret.stypes[k] = "s";
    }
    return ret;
  }, 5, "t");

  registerMethod(registry, "table", "typeidsArray()", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return [];
    const len = getArrayPartLength(tbl.n);
    if (len === 0) return [];
    perfCheckSize(state, tbl.size);
    const ret = [];
    for (let i = 1; i <= len; i++) ret[i] = tbl.ntypes[i] ?? "";
    return ret;
  }, 5, "r");

  registerMethod(registry, "table", "toArray()", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return [];
    const len = getArrayPartLength(tbl.n);
    if (len === 0) return [];
    perfCheckSize(state, tbl.size);
    const ret = [];
    for (let i = 1; i <= len; i++) {
      const id = tbl.ntypes[i];
      if (!TABLE_CONTAINER_TYPES[id]) ret[i] = tbl.n[i];
    }
    return ret;
  }, 5, "r");

  registerMethod(registry, "table", "remove(n)", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl) || getArrayPartLength(tbl.n) === 0) return 0;
    return removeNumberKey(state, tbl, args[1]) ? 1 : 0;
  }, 5, "n");

  registerMethod(registry, "table", "remove(s)", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return 0;
    const key = String(args[1] ?? "");
    if (tbl.s[key] === undefined) return 0;
    delete tbl.s[key];
    delete tbl.stypes[key];
    tbl.size = Math.max(0, tbl.size - 1);
    markListChanged(state, tbl);
    return 1;
  }, 5, "n");

  registerMethod(registry, "table", "unset(n)", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return 0;
    const idx = args[1];
    if (tbl.n[idx] === undefined) return 0;
    delete tbl.n[idx];
    delete tbl.ntypes[idx];
    noteArrayPartRemoval(tbl.n, idx);
    tbl.size = Math.max(0, tbl.size - 1);
    markListChanged(state, tbl);
    return 1;
  }, 5, "n");

  registerMethod(registry, "table", "unset(s)", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return 0;
    const key = String(args[1] ?? "");
    if (tbl.s[key] === undefined) return 0;
    delete tbl.s[key];
    delete tbl.stypes[key];
    tbl.size = Math.max(0, tbl.size - 1);
    markListChanged(state, tbl);
    return 1;
  }, 5, "n");

  registerMethod(registry, "table", "clipToTypeid(s)", (state, args) => {
    const tbl = args?.[0];
    const targetType = String(args?.[1] ?? "");
    const ret = createE2Table();
    if (!isE2Table(tbl)) return ret;
    perfCheckSize(state, tbl.size);
    let size = 0;
    for (const [k, v] of Object.entries(tbl.n)) {
      if (tbl.ntypes[k] === targetType) {
        size += 1;
        ret.n[size] = v;
        ret.ntypes[size] = targetType;
      }
    }
    for (const [k, v] of Object.entries(tbl.s)) {
      if (tbl.stypes[k] === targetType) {
        ret.s[k] = v;
        ret.stypes[k] = targetType;
        size += 1;
      }
    }
    ret.size = size;
    return ret;
  }, 5, "t");

  registerMethod(registry, "table", "clipFromTypeid(s)", (state, args) => {
    const tbl = args?.[0];
    const excludedType = String(args?.[1] ?? "");
    const ret = createE2Table();
    if (!isE2Table(tbl)) return ret;
    perfCheckSize(state, tbl.size);
    const lookup = new WeakMap();
    let size = 0;
    for (const [k, v] of Object.entries(tbl.n)) {
      const t = tbl.ntypes[k];
      if (t !== excludedType) {
        ret.n[k] = t === "t" && isE2Table(v) ? deepCopyTable(state, v, lookup) : v;
        ret.ntypes[k] = t;
        size += 1;
      }
    }
    for (const [k, v] of Object.entries(tbl.s)) {
      const t = tbl.stypes[k];
      if (t !== excludedType) {
        ret.s[k] = t === "t" && isE2Table(v) ? deepCopyTable(state, v, lookup) : v;
        ret.stypes[k] = t;
        size += 1;
      }
    }
    ret.size = size;
    return ret;
  }, 5, "t");

  registerMethod(registry, "table", "clone()", (state, args) => {
    const tbl = args?.[0];
    return isE2Table(tbl) ? deepCopyTable(state, tbl) : createE2Table();
  }, 10, "t");

  registerMethod(registry, "table", "copy()", (state, args) => {
    const tbl = args?.[0];
    return isE2Table(tbl) ? shallowCopyTable(state, tbl) : createE2Table();
  }, 10, "t");

  registerMethod(registry, "table", "id()", (_state, args) => (isE2Table(args?.[0]) ? `table(${args[0].size})` : "table(0)"), 1, "s");

  registerMethod(registry, "table", "toString()", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return "";
    return tableToString(tbl, 0, new Set([tbl]), 4000, state);
  }, 5, "s");

  registerMethod(registry, "table", "add(t)", (state, args) => {
    const a = args?.[0];
    const b = args?.[1];
    if (!isE2Table(a)) return createE2Table();
    const ret = shallowCopyTable(state, a);
    if (!isE2Table(b)) return ret;
    perfCheckSize(state, b.size);
    let count = getArrayPartLength(ret.n);
    let size = ret.size;
    for (const [k, v] of Object.entries(b.n)) {
      const id = b.ntypes[k];
      if (!BLOCKED_TABLE_TYPES[id]) {
        count += 1;
        size += 1;
        ret.n[count] = v;
        ret.ntypes[count] = id;
      }
    }
    for (const [k, v] of Object.entries(b.s)) {
      if (ret.s[k] === undefined) {
        const id = b.stypes[k];
        if (!BLOCKED_TABLE_TYPES[id]) {
          size += 1;
          ret.s[k] = v;
          ret.stypes[k] = id;
        }
      }
    }
    ret.size = size;
    return ret;
  }, 5, "t");

  registerMethod(registry, "table", "merge(t)", (state, args) => {
    const a = args?.[0];
    const b = args?.[1];
    if (!isE2Table(a)) return createE2Table();
    const ret = shallowCopyTable(state, a);
    if (!isE2Table(b)) return ret;
    perfCheckSize(state, b.size);
    let size = ret.size;
    for (const [k, v] of Object.entries(b.n)) {
      const id = b.ntypes[k];
      if (!BLOCKED_TABLE_TYPES[id]) {
        if (ret.n[k] === undefined) size += 1;
        ret.n[k] = v;
        ret.ntypes[k] = id;
      }
    }
    for (const [k, v] of Object.entries(b.s)) {
      const id = b.stypes[k];
      if (!BLOCKED_TABLE_TYPES[id]) {
        if (ret.s[k] === undefined) size += 1;
        ret.s[k] = v;
        ret.stypes[k] = id;
      }
    }
    ret.size = size;
    return ret;
  }, 5, "t");

  registerMethod(registry, "table", "difference(t)", (state, args) => {
    const a = args?.[0];
    const b = args?.[1];
    const ret = createE2Table();
    if (!isE2Table(a)) return ret;
    perfCheckSize(state, a.size);
    let size = 0;
    for (const [k, v] of Object.entries(a.n)) {
      if (!isE2Table(b) || b.n[k] === undefined) {
        size += 1;
        ret.n[size] = v;
        ret.ntypes[size] = a.ntypes[k];
      }
    }
    for (const [k, v] of Object.entries(a.s)) {
      if (!isE2Table(b) || b.s[k] === undefined) {
        size += 1;
        ret.s[k] = v;
        ret.stypes[k] = a.stypes[k];
      }
    }
    ret.size = size;
    return ret;
  }, 5, "t");

  registerMethod(registry, "table", "intersect(t)", (state, args) => {
    const a = args?.[0];
    const b = args?.[1];
    const ret = createE2Table();
    if (!isE2Table(a) || !isE2Table(b)) return ret;
    perfCheckSize(state, a.size);
    let size = 0;
    let cost = 0;
    for (const [k, v] of Object.entries(a.n)) {
      cost += 1;
      if (b.n[k] !== undefined) {
        size += 1;
        ret.n[size] = v;
        ret.ntypes[size] = a.ntypes[k];
      }
    }
    for (const [k, v] of Object.entries(a.s)) {
      cost += 1;
      if (b.s[k] !== undefined) {
        size += 1;
        ret.s[k] = v;
        ret.stypes[k] = a.stypes[k];
      }
    }
    spendPrf(state, cost * OPCost);
    ret.size = size;
    return ret;
  }, 5, "t");

  registerMethod(registry, "table", "pop()", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return 0;
    const n = getArrayPartLength(tbl.n);
    if (n === 0) return 0;
    delete tbl.n[n];
    delete tbl.ntypes[n];
    noteArrayPartRemoval(tbl.n, n);
    tbl.size = Math.max(0, tbl.size - 1);
    markListChanged(state, tbl);
    return 1;
  }, 3, "n");

  registerMethod(registry, "table", "shift()", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return 0;
    const n = getArrayPartLength(tbl.n);
    if (n === 0) return 0;
    for (let i = 1; i < n; i++) {
      tbl.n[i] = tbl.n[i + 1];
      tbl.ntypes[i] = tbl.ntypes[i + 1];
    }
    delete tbl.n[n];
    delete tbl.ntypes[n];
    noteArrayPartRemoval(tbl.n, n);
    tbl.size = Math.max(0, tbl.size - 1);
    markListChanged(state, tbl);
    return 1;
  }, 3, "n");

  const numericAggregate = (state, tbl, mode) => {
    if (!isE2Table(tbl)) return 0;
    const entries = Object.entries(tbl.n);
    if (entries.length === 0) return 0;
    perfCheckSize(state, tbl.size);
    let bestVal = null;
    let bestKey = 0;
    for (const [k, v] of entries) {
      if (tbl.ntypes[k] !== "n") continue;
      const num = Number(v);
      if (!Number.isFinite(num)) continue;
      if (
        bestVal === null ||
        ((mode === "min" || mode === "minIndex") && num < bestVal) ||
        ((mode === "max" || mode === "maxIndex") && num > bestVal)
      ) {
        bestVal = num;
        bestKey = Number(k);
      }
    }
    if (bestVal === null) return 0;
    return mode === "minIndex" || mode === "maxIndex" ? bestKey : bestVal;
  };

  registerMethod(registry, "table", "min()", (state, args) => numericAggregate(state, args?.[0], "min"), 5, "n");
  registerMethod(registry, "table", "max()", (state, args) => numericAggregate(state, args?.[0], "max"), 5, "n");
  registerMethod(registry, "table", "minIndex()", (state, args) => numericAggregate(state, args?.[0], "minIndex"), 5, "n");
  registerMethod(registry, "table", "maxIndex()", (state, args) => numericAggregate(state, args?.[0], "maxIndex"), 5, "n");

  registerMethod(registry, "table", "concat()", (state, args) => concatTableArrayPart(state, args?.[0]?.n, ""), 1, "s");
  registerMethod(registry, "table", "concat(s)", (state, args) => concatTableArrayPart(state, args?.[0]?.n, args?.[1] ?? ""), 1, "s");
  registerMethod(registry, "table", "concat(s,n)", (state, args) => concatTableArrayPart(state, args?.[0]?.n, args?.[1] ?? "", args?.[2]), 1, "s");
  registerMethod(registry, "table", "concat(s,n,n)", (state, args) => concatTableArrayPart(state, args?.[0]?.n, args?.[1] ?? "", args?.[2], args?.[3]), 1, "s");
  registerMethod(registry, "table", "concat(n)", (state, args) => concatTableArrayPart(state, args?.[0]?.n, "", args?.[1]), 1, "s");
  registerMethod(registry, "table", "concat(n,n)", (state, args) => concatTableArrayPart(state, args?.[0]?.n, "", args?.[1], args?.[2]), 1, "s");

  registerMethod(registry, "table", "keys()", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return [];
    perfCheckSize(state, tbl.size);
    const ret = [];
    for (const k of Object.keys(tbl.n)) ret.push(Number(k));
    for (const k of Object.keys(tbl.s)) ret.push(k);
    return toE2Array(ret);
  }, 5, "r");

  registerMethod(registry, "table", "values()", (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return [];
    perfCheckSize(state, tbl.size);
    const ret = [];
    for (const [k, v] of Object.entries(tbl.n)) {
      if (!TABLE_CONTAINER_TYPES[tbl.ntypes[k]]) ret.push(v);
    }
    for (const [k, v] of Object.entries(tbl.s)) {
      if (!TABLE_CONTAINER_TYPES[tbl.stypes[k]]) ret.push(v);
    }
    return toE2Array(ret);
  }, 5, "r");

  registerFunction(registry, "printTable(t)", (state, args) => {
    printTableLimited(state, args?.[0]);
  }, 5, "");

  e2.registerCallback("postinit", () => {
    for (const type of e2.getTypes()) if (!BLOCKED_TABLE_TYPES[type.id]) registerValueType(registry, type);
  });
}

/** Operators, methods and foreach of tables for values of a type. */
function registerValueType(registry, { id, label: suffix, isInvalid: check }) {
  const def = () => registry.__e2.createDefault(id);
  const spec = { id, def, check };

  registerOperator(registry, "indexget", `t,s,${id}`, id, (_state, tbl, key) => {
    if (!isE2Table(tbl)) return def();
    const sKey = String(key ?? "");
    if (tbl.s[sKey] === undefined || tbl.stypes[sKey] !== id) return def();
    const val = tbl.s[sKey];
    return check(val) ? def() : val;
  }, 4);

  registerOperator(registry, "indexget", `t,n,${id}`, id, (_state, tbl, key) => {
    if (!isE2Table(tbl)) return def();
    const val = tbl.n[key];
    return val === undefined || tbl.ntypes[key] !== id || check(val) ? def() : val;
  }, 3);

  registerOperator(registry, "indexset", `t,s,${id}`, "", (state, tbl, key, value) => {
    if (!isE2Table(tbl)) return;
    const sKey = String(key ?? "");
    if (tbl.s[sKey] === undefined && value !== undefined) tbl.size += 1;
    else if (tbl.s[sKey] !== undefined && value === undefined) tbl.size = Math.max(0, tbl.size - 1);
    tbl.s[sKey] = value;
    tbl.stypes[sKey] = id;
    markListChanged(state, tbl);
  }, 4);

  registerOperator(registry, "indexset", `t,n,${id}`, "", (state, tbl, key, value) => {
    if (!isE2Table(tbl)) return;
    if (tbl.n[key] === undefined && value !== undefined) tbl.size += 1;
    else if (tbl.n[key] !== undefined && value === undefined) tbl.size = Math.max(0, tbl.size - 1);
    tbl.n[key] = value;
    tbl.ntypes[key] = id;
    if (value === undefined) noteArrayPartRemoval(tbl.n, key);
    markListChanged(state, tbl);
  }, 4);

  registerMethod(registry, "table", `remove${suffix}(s)`, (state, args) => removeFromTable(state, args?.[0], args?.[1], spec, false), 18, id);
  registerMethod(registry, "table", `remove${suffix}(n)`, (state, args) => removeFromTable(state, args?.[0], args?.[1], spec, true), 18, id);

  registerMethod(registry, "table", `push${suffix}(${id})`, (state, args) => {
    const tbl = args?.[0];
    const val = args?.[1];
    if (!isE2Table(tbl) || val === undefined || check(val)) return;
    const idx = getArrayPartLength(tbl.n) + 1;
    tbl.n[idx] = val;
    tbl.ntypes[idx] = id;
    tbl.size += 1;
    markListChanged(state, tbl);
  }, 20, "");

  registerMethod(registry, "table", `pop${suffix}()`, (state, args) => {
    const tbl = args?.[0];
    if (!isE2Table(tbl)) return def();
    return removeFromTable(state, tbl, getArrayPartLength(tbl.n), spec, true);
  }, 20, id);

  registerMethod(registry, "table", `insert${suffix}(n,${id})`, (state, args) => {
    const tbl = args?.[0];
    const idx = Math.trunc(Number(args?.[1]));
    const val = args?.[2];
    if (!isE2Table(tbl) || val === undefined || check(val)) return;
    if (idx < 0) return throwE2(state, "Insert key cannot be negative!");
    if (idx > 2 ** 31) return throwE2(state, "Insert key too large!");
    const len = getArrayPartLength(tbl.n);
    const pos = Math.max(1, Math.min(len + 1, idx));
    for (let i = len; i >= pos; i--) {
      tbl.n[i + 1] = tbl.n[i];
      tbl.ntypes[i + 1] = tbl.ntypes[i];
    }
    tbl.n[pos] = val;
    tbl.ntypes[pos] = id;
    tbl.size += 1;
    markListChanged(state, tbl);
  }, 20, "");

  registerMethod(registry, "table", `unshift${suffix}(${id})`, (state, args) => {
    const tbl = args?.[0];
    const val = args?.[1];
    if (!isE2Table(tbl) || val === undefined || check(val)) return;
    const len = getArrayPartLength(tbl.n);
    for (let i = len; i >= 1; i--) {
      tbl.n[i + 1] = tbl.n[i];
      tbl.ntypes[i + 1] = tbl.ntypes[i];
    }
    tbl.n[1] = val;
    tbl.ntypes[1] = id;
    tbl.size += 1;
    markListChanged(state, tbl);
  }, 20, "");

  registerOperator(registry, "iter", `s,${id},=,t`, "", (_state, tbl) => () => {
    if (!isE2Table(tbl)) return [];
    const pairs = [];
    for (const [k, v] of Object.entries(tbl.s)) {
      if (tbl.stypes[k] === id && !check(v)) pairs.push([k, v]);
    }
    return pairs;
  }, 1);

  registerOperator(registry, "iter", `n,${id},=,t`, "", (_state, tbl) => () => {
    if (!isE2Table(tbl)) return [];
    const pairs = [];
    for (const [k, v] of Object.entries(tbl.n)) {
      if (tbl.ntypes[k] === id && !check(v)) pairs.push([Number(k), v]);
    }
    return pairs;
  }, 1);
}
