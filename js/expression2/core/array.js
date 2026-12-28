import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { isAngle } from "../../world/angle.js";
import { markListChanged } from "../../wire/wirelib.js";
import { luaValueToString } from "../../world/tostring.js";
import { isVec } from "../../world/vector.js";
import { luaToNumber } from "../../libs/lua/tostring.js";
import { luaFormat, luaQuote } from "../../libs/lua/format.js";

const BLOCKED_TYPES = Object.freeze({
  r: true,
  t: true,
  xgt: true
});

const MAX_CONCAT_SIZE = 1e7;

function isMatrixLen(v, len) {
  return Array.isArray(v) && v.length === len;
}

function isArrayVal(v) {
  return Array.isArray(v);
}

/** tonumber(v) or 0 */
function toNum(v) {
  if (typeof v === "number") return v;
  return typeof v === "string" ? luaToNumber(v) ?? 0 : 0;
}

function toKey1(index) {
  const i = Math.floor(Number(index));
  return Number.isFinite(i) ? i : -1;
}

function toIdx1(index, len) {
  const i = Math.floor(Number(index));
  if (!Number.isFinite(i) || i < 1 || i > len) return -1;
  return i;
}

function spendPrf(state, cost) {
  if (!state || !Number.isFinite(cost) || cost <= 0) return;
  if (typeof state.spendPrf === "function") {
    state.spendPrf(cost);
  } else {
    state.prf = (state.prf || 0) + cost;
  }
}

/** #array of Lua: index 0 is not used. */
const getCount = (arr) => Math.max(0, (arr?.length ?? 0) - 1);

function formatElem(val) {
  if (typeof val === "string") return luaQuote(val);
  if (isAngle(val)) return luaFormat("ang(%g,%g,%g)", [val.p, val.y, val.r]);
  if (isVec(val)) return luaFormat("vec(%g,%g,%g)", [val.x, val.y, val.z]);
  return luaValueToString(val);
}

function concatRange(arr, delim = "", start = null, end = null) {
  if (!isArrayVal(arr) || arr.length <= 1) return "";
  const len = arr.length - 1;
  const first = start ?? 1;
  if (first > len) return "";
  const last = Math.max(first, Math.min(end ?? len, len));
  if (!(last - first < MAX_CONCAT_SIZE)) return ""; // the game would hang
  const out = [];
  for (let i = first; i <= last; i++) out.push(luaValueToString(arr[i]));
  return out.join(delim);
}

/** == of Lua for two values of a type. */
export function sameValue(registry, id, a, b) {
  if (a === b) return true;
  const op = registry?.__e2?.getOperator?.("eq", `${id},${id}`);
  if (op?.fn) {
    try {
      return Number(op.fn(null, a, b)) !== 0;
    } catch {
      return false;
    }
  }
  if (isAngle(a) && isAngle(b)) {
    return a.p === b.p && a.y === b.y && a.r === b.r;
  }
  if (id === "xm2" || id === "m" || id === "xm4") {
    const len = id === "xm2" ? 4 : id === "m" ? 9 : 16;
    if (!isMatrixLen(a, len) || !isMatrixLen(b, len)) return false;
    for (let i = 0; i < len; i++) {
      if (Number(a[i]) !== Number(b[i])) return false;
    }
    return true;
  }
  return false;
}

export function registerArrayCore(registry) {
  const e2 = registry?.__e2;
  if (e2?.registerType) {
    e2.registerType("array", "r", [], (v) => !Array.isArray(v));
  }

  registerFunction(registry, "array(...)", (state, args) => {
    const list = Array.isArray(args) ? args : [];
    spendPrf(state, list.length * 0.25);
    const arr = [];
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (v && typeof v === "object" && BLOCKED_TYPES[v.__type]) continue;
      arr[i + 1] = v;
    }
    return arr;
  }, 1, "r");

  registerOperator(registry, "is", "r", "n", (_state, v) => (Array.isArray(v) ? 1 : 0), 1);

  registerFunction(registry, "toString(r)", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return "array()";
    const len = arr.length;
    spendPrf(state, getCount(arr));
    const parts = [];
    for (let i = 1; i < len; i++) {
      if (arr[i] !== undefined) parts.push(formatElem(arr[i]));
    }
    return `array(${parts.join(", ")})`;
  }, 2, "s");

  // Basic array:* methods
  registerMethod(registry, "array", "count()", (_state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return 0;
    return arr.length > 0 ? arr.length - 1 : 0;
  }, 3, "n");

  registerMethod(registry, "array", "exists(n)", (_state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return 0;
    const i = toKey1(args[1]);
    return i >= 0 && arr[i] !== undefined ? 1 : 0;
  }, 1, "n");

  registerMethod(registry, "array", "pop()", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr) || arr.length <= 1) return 0;
    arr.pop();
    markListChanged(state, arr);
    return 1;
  }, 2, "n");

  registerMethod(registry, "array", "shift()", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr) || arr.length <= 1) return 0;
    arr.splice(1, 1);
    markListChanged(state, arr);
    return 1;
  }, 3, "n");

  registerMethod(registry, "array", "remove(n)", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return 0;
    const i = toIdx1(args[1], arr.length - 1);
    if (i < 1) return 0;
    arr.splice(i, 1);
    markListChanged(state, arr);
    return 1;
  }, 2, "n");

  registerMethod(registry, "array", "unset(n)", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return 0;
    const i = toKey1(args[1]);
    if (i < 0 || arr[i] === undefined) return 0;
    delete arr[i];
    markListChanged(state, arr);
    return 1;
  }, 2, "n");

  registerMethod(registry, "array", "clear()", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return;
    spendPrf(state, getCount(arr) / 3);
    arr.length = 0;
  }, 1, "");

  registerMethod(registry, "array", "clone()", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return [];
    spendPrf(state, getCount(arr) / 3);
    return arr.slice();
  }, 1, "r");

  registerMethod(registry, "array", "sum()", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return 0;
    let sum = 0;
    let count = 0;
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] === undefined) continue;
      sum += toNum(arr[i]);
      count++;
    }
    spendPrf(state, count / 2);
    return sum;
  }, 1, "n");

  registerMethod(registry, "array", "average()", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return 0;
    let sum = 0;
    let count = 0;
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] === undefined) continue;
      sum += toNum(arr[i]);
      count++;
    }
    spendPrf(state, count / 2);
    return sum / count; // of nothing it is not a number, as in the original
  }, 1, "n");

  registerMethod(registry, "array", "min()", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return 0;
    let min = null;
    let count = 0;
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] === undefined) continue;
      const v = toNum(arr[i]);
      if (min === null || v < min) min = v;
      count++;
    }
    spendPrf(state, count / 2);
    return min ?? 0;
  }, 1, "n");

  registerMethod(registry, "array", "max()", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return 0;
    let max = null;
    let count = 0;
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] === undefined) continue;
      const v = toNum(arr[i]);
      if (max === null || v > max) max = v;
      count++;
    }
    spendPrf(state, count / 2);
    return max ?? 0;
  }, 1, "n");

  registerMethod(registry, "array", "minIndex()", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return 0;
    let bestIdx = 0;
    let bestVal = null;
    let count = 0;
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] === undefined) continue;
      const v = toNum(arr[i]);
      if (bestVal === null || v < bestVal) { bestVal = v; bestIdx = i; }
      count++;
    }
    spendPrf(state, count / 2);
    return bestIdx;
  }, 1, "n");

  registerMethod(registry, "array", "maxIndex()", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return 0;
    let bestIdx = 0;
    let bestVal = null;
    let count = 0;
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] === undefined) continue;
      const v = toNum(arr[i]);
      if (bestVal === null || v > bestVal) { bestVal = v; bestIdx = i; }
      count++;
    }
    spendPrf(state, count / 2);
    return bestIdx;
  }, 1, "n");

  registerMethod(registry, "array", "concat()", (state, args) => {
    spendPrf(state, getCount(args?.[0]) / 3);
    return concatRange(args?.[0], "");
  }, 1, "s");
  registerMethod(registry, "array", "concat(s)", (state, args) => {
    spendPrf(state, getCount(args?.[0]) / 3);
    return concatRange(args?.[0], args?.[1] ?? "");
  }, 1, "s");
  registerMethod(registry, "array", "concat(s,n)", (state, args) => {
    spendPrf(state, getCount(args?.[0]) / 3);
    return concatRange(args?.[0], args?.[1] ?? "", args?.[2]);
  }, 1, "s");
  registerMethod(registry, "array", "concat(s,n,n)", (state, args) => {
    spendPrf(state, getCount(args?.[0]) / 3);
    return concatRange(args?.[0], args?.[1] ?? "", args?.[2], args?.[3]);
  }, 1, "s");
  registerMethod(registry, "array", "concat(n)", (state, args) => {
    spendPrf(state, getCount(args?.[0]) / 3);
    return concatRange(args?.[0], "", args?.[1]);
  }, 1, "s");
  registerMethod(registry, "array", "concat(n,n)", (state, args) => {
    spendPrf(state, getCount(args?.[0]) / 3);
    return concatRange(args?.[0], "", args?.[1], args?.[2]);
  }, 1, "s");

  registerMethod(registry, "array", "id()", (_state, args) => {
    const arr = args?.[0];
    return arr ? `array(${arr.length > 0 ? arr.length - 1 : 0})` : "array(0)";
  }, 1, "s");

  registerMethod(registry, "array", "add(r)", (state, args) => {
    const a = isArrayVal(args?.[0]) ? args[0] : [];
    const b = isArrayVal(args?.[1]) ? args[1] : [];
    if (a.length <= 1 && b.length <= 1) return [];
    const out = [];
    let n = 1;
    for (let i = 1; i < a.length; i++) out[n++] = a[i];
    for (let i = 1; i < b.length; i++) out[n++] = b[i];
    spendPrf(state, getCount(out) / 3);
    return out;
  }, 1, "r");

  registerMethod(registry, "array", "merge(r)", (state, args) => {
    const a = isArrayVal(args?.[0]) ? args[0] : [];
    const b = isArrayVal(args?.[1]) ? args[1] : [];
    if (a.length <= 1 && b.length <= 1) return [];
    const len = Math.max(a.length, b.length);
    const out = [];
    for (let i = 1; i < len; i++) {
      const v = b[i] !== undefined ? b[i] : a[i];
      if (v !== undefined) out[i] = v;
    }
    spendPrf(state, getCount(out) / 3);
    return out;
  }, 1, "r");

  registerMethod(registry, "array", "toString()", (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return "array()";
    spendPrf(state, getCount(arr));
    const parts = [];
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] !== undefined) parts.push(formatElem(arr[i]));
    }
    return `array(${parts.join(", ")})`;
  }, 2, "s");

  e2.registerCallback("postinit", () => {
    for (const type of e2.getTypes()) if (!BLOCKED_TYPES[type.id]) registerElementType(registry, type);
  });
}

/** Operators, methods and foreach of arrays for values of a type. */
function registerElementType(registry, { id, label: suffix, isInvalid: check }) {
  const def = () => registry.__e2.createDefault(id);

  registerOperator(registry, "indexget", `r,n,${id}`, id, (_state, arr, index) => {
    if (!isArrayVal(arr)) return def();
    const idx = toKey1(index);
    const val = idx >= 0 ? arr[idx] : undefined;
    return check(val) ? def() : val;
  }, 2);

  registerOperator(registry, "indexset", `r,n,${id}`, "", (state, arr, index, value) => {
    if (!isArrayVal(arr)) return;
    if (check(value)) return;
    const idx = toKey1(index);
    if (idx < 0) return;
    arr[idx] = value;
    markListChanged(state, arr);
  }, 3);

  registerMethod(registry, "array", `${suffix.toLowerCase()}(n)`, (_state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return def();
    const idx = toKey1(args[1]);
    const val = idx >= 0 ? arr[idx] : undefined;
    return check(val) ? def() : val;
  }, 5, id);

  registerMethod(registry, "array", `set${suffix}(n,${id})`, (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return def();
    const val = args[2];
    if (check(val)) return def();
    const idx = toKey1(args[1]);
    if (idx < 0) return def();
    arr[idx] = val;
    markListChanged(state, arr);
    return val;
  }, 5, id);

  registerMethod(registry, "array", `push${suffix}(${id})`, (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return def();
    const val = args[1];
    if (check(val)) return def();
    const nextIdx = Math.max(1, arr.length);
    arr[nextIdx] = val;
    markListChanged(state, arr);
    return val;
  }, 7, id);

  registerMethod(registry, "array", `insert${suffix}(n,${id})`, (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return def();
    const idx = Math.floor(Number(args[1]));
    const val = args[2];
    if (!Number.isFinite(idx) || idx < 1 || idx > 2 ** 31 || check(val)) return def();
    if (arr.length === 0) arr[0] = undefined;
    const pos = Math.min(arr.length, idx);
    arr.splice(pos, 0, val);
    markListChanged(state, arr);
    return val;
  }, 7, id);

  registerMethod(registry, "array", `pop${suffix}()`, (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr) || arr.length <= 1) return def();
    const val = arr.pop();
    markListChanged(state, arr);
    return check(val) ? def() : val;
  }, 7, id);

  registerMethod(registry, "array", `unshift${suffix}(${id})`, (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return def();
    const val = args[1];
    if (check(val)) return def();
    if (arr.length === 0) arr[0] = undefined;
    arr.splice(1, 0, val);
    markListChanged(state, arr);
    return val;
  }, 7, id);

  registerMethod(registry, "array", `shift${suffix}()`, (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr) || arr.length <= 1) return def();
    const val = arr.splice(1, 1)[0];
    markListChanged(state, arr);
    return check(val) ? def() : val;
  }, 7, id);

  registerMethod(registry, "array", `remove${suffix}(n)`, (state, args) => {
    const arr = args?.[0];
    if (!isArrayVal(arr)) return def();
    const i = toIdx1(args[1], arr.length - 1);
    if (i < 1) return def();
    const val = arr.splice(i, 1)[0];
    markListChanged(state, arr);
    return check(val) ? def() : val;
  }, 7, id);

  registerMethod(registry, "array", `indexOf(${id})`, (state, args) => {
    const arr = args?.[0];
    const target = args?.[1];
    if (!isArrayVal(arr)) return 0;
    let checked = 0;
    for (let i = 1; i < arr.length; i++) {
      const cur = arr[i];
      checked++;
      if (cur !== undefined && !check(cur) && !check(target) && sameValue(registry, id, cur, target)) {
        spendPrf(state, checked);
        return i;
      }
    }
    spendPrf(state, checked);
    return 0;
  }, 7, "n");

  registerOperator(registry, "iter", `n,${id},=,r`, "", (_state, arr) => () => {
    const list = isArrayVal(arr) ? arr : [];
    const pairs = [];
    for (let i = 1; i < list.length; i++) {
      const val = list[i];
      if (val === undefined) break; // like ipairs in Lua: stop at the first hole
      if (!check(val)) pairs.push([i, val]);
    }
    return pairs;
  }, 1);
}
