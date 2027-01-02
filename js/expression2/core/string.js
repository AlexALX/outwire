import { crc32, md5, sha1, sha256 } from "../../libs/hashes.js";
import { luaFormat } from "../../libs/lua/format.js";
import { luaExplode, luaPatternToRegExp, luaSub } from "../../libs/lua/string.js";
import { luaNumberToString, luaToNumber } from "../../libs/lua/tostring.js";
import { luaValueToString } from "../../world/tostring.js";
import { registerFunction, registerMethod, registerOperator } from "./init.js";
import { createE2Table } from "../../wire/types.js";
import { toE2Array } from "../../wire/wirelib.js";

function registerOp(registry, name, pars, rets, fn, cost = 1) {
  registerOperator(registry, name, pars, rets, fn, cost);
}

function spendPrf(state, cost) {
  if (!state || !Number.isFinite(cost) || cost <= 0) return;
  if (typeof state.spendPrf === "function") {
    state.spendPrf(cost);
  } else {
    state.prf = (state.prf || 0) + cost;
  }
}

function throwE2(state, msg, fallback) {
  if (state && typeof state.throw === "function") {
    return state.throw(msg, fallback);
  }
  if (state && typeof state.forceThrow === "function") {
    state.forceThrow(msg);
  }
  return fallback;
}

function fnv1a32(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const toBytes = (text) => new TextEncoder().encode(text);

/** E2Lib.getHash(): the CRC32 of a text as a number. */
export function getHash(state, text) {
  spendPrf(state, text.length / 10);
  return crc32(toBytes(text));
}

function md5Fallback(text) {
  // Compact deterministic 128-bit fallback for environments without WebCrypto/Node crypto
  const bytes = new TextEncoder().encode(text);
  const state = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let i = 0; i < bytes.length; i++) {
    const idx = i & 3;
    const b = bytes[i];
    state[idx] = Math.imul(state[idx] ^ (b + i + 1), 0x85ebca6b);
    state[idx] = ((state[idx] << 13) | (state[idx] >>> 19)) >>> 0;
  }
  return state.map((w) => (w >>> 0).toString(16).padStart(8, "0")).join("");
}

function hashGeneric(registry, state, text, algo, fallbackFn) {
  const s = String(text ?? "");
  if (s.length > 131072) {
    return throwE2(state, "Input string is too long!", "");
  }
  spendPrf(state, s.length * 0.01);
  const custom = registry?.__e2?.hashes?.[algo];
  if (typeof custom === "function") return String(custom(s));
  if (algo === "crc") return String(crc32(toBytes(s)));
  if (algo === "md5") return md5(toBytes(s));
  if (algo === "sha1") return sha1(toBytes(s));
  if (algo === "sha256") return sha256(toBytes(s));
  return fallbackFn(s);
}

function unicodeLengthRange(str, startPos, endPos) {
  const s = String(str ?? "");
  if (s.length === 0) return 0;
  const codePoints = [...s];
  const len = codePoints.length;
  let i = startPos === undefined ? 0 : Math.max(0, Math.trunc(Number(startPos)) - 1);
  let j = endPos === undefined ? len : Math.min(len, Math.trunc(Number(endPos)));
  if (i >= j) return 0;
  return j - i;
}

export function registerStringOperators(registry) {
  registerOp(registry, "add", "s,s", "s", (state, lhs, rhs) => {
    const a = String(lhs ?? "");
    const b = String(rhs ?? "");
    spendPrf(state, a.length * 0.01 + b.length * 0.01);
    return a + b;
  }, 1);
  registerOp(registry, "add", "s,n", "s", (state, lhs, rhs) => {
    const a = String(lhs ?? "");
    const b = luaNumberToString(rhs);
    spendPrf(state, a.length * 0.01);
    return a + b;
  }, 1);
  registerOp(registry, "add", "n,s", "s", (state, lhs, rhs) => {
    const a = luaNumberToString(lhs);
    const b = String(rhs ?? "");
    spendPrf(state, b.length * 0.01);
    return a + b;
  }, 1);

  registerOp(registry, "eq", "s,s", "n", (_state, lhs, rhs) => (String(lhs ?? "") === String(rhs ?? "") ? 1 : 0), 1);
  registerOp(registry, "gth", "s,s", "n", (state, lhs, rhs) => {
    const a = String(lhs ?? ""), b = String(rhs ?? "");
    spendPrf(state, Math.min(a.length, b.length) / 10);
    return a > b ? 1 : 0;
  }, 3);
  registerOp(registry, "lth", "s,s", "n", (state, lhs, rhs) => {
    const a = String(lhs ?? ""), b = String(rhs ?? "");
    spendPrf(state, Math.min(a.length, b.length) / 10);
    return a < b ? 1 : 0;
  }, 3);
  registerOp(registry, "geq", "s,s", "n", (state, lhs, rhs) => {
    const a = String(lhs ?? ""), b = String(rhs ?? "");
    spendPrf(state, Math.min(a.length, b.length) / 10);
    return a >= b ? 1 : 0;
  }, 3);
  registerOp(registry, "leq", "s,s", "n", (state, lhs, rhs) => {
    const a = String(lhs ?? ""), b = String(rhs ?? "");
    spendPrf(state, Math.min(a.length, b.length) / 10);
    return a <= b ? 1 : 0;
  }, 3);

  registerOp(registry, "is", "s", "n", (_state, val) => (String(val ?? "") !== "" ? 1 : 0), 3);

  registerOp(registry, "indexget", "s,n", "s", (_state, target, index) => {
    return luaSub(target, index, index);
  }, 2);

  // Foreach iterators over a string
  registerOp(registry, "iter", "n,s,=,s", "", (state, str) => {
    const s = String(str ?? "");
    spendPrf(state, s.length);
    return () => {
      const pairs = [];
      for (let i = 0; i < s.length; i++) pairs.push([i + 1, s.charAt(i)]);
      return pairs;
    };
  }, 4);

  registerOp(registry, "iter", "n,n,=,s", "", (state, str) => {
    const s = String(str ?? "");
    spendPrf(state, s.length);
    return () => {
      const pairs = [];
      for (let i = 0; i < s.length; i++) pairs.push([i + 1, s.charCodeAt(i)]);
      return pairs;
    };
  }, 4);
}

export function registerStringCore(registry) {
  const e2 = registry?.__e2;
  if (e2?.registerType) {
    e2.registerType("string", "s", "", (v) => typeof v !== "string");
  }

  registerStringOperators(registry);

  // Free functions
  registerFunction(registry, "format(s...)", (state, args) => {
    const fmt = args?.[0] ?? "";
    const rest = Array.isArray(args) ? args.slice(1) : [];
    spendPrf(state, rest.length * 2);
    try {
      return luaFormat(fmt, rest, luaValueToString);
    } catch (err) {
      return throwE2(state, err?.message || String(err), "");
    }
  }, 3, "s");

  registerFunction(registry, "toChar(n)", (state, args) => {
    const n = Number(args?.[0]);
    if (Number.isNaN(n) || n < 0 || n > 255) {
      return throwE2(state, `Invalid argument (${n}) (must not be NaN and be between 0 and 255)`, "");
    }
    return String.fromCharCode(Math.trunc(n));
  }, 1, "s");

  registerFunction(registry, "toByte(s)", (_state, args) => {
    const s = String(args?.[0] ?? "");
    return s.length > 0 ? s.charCodeAt(0) : -1;
  }, 1, "n");

  registerFunction(registry, "toByte(s,n)", (_state, args) => {
    const s = String(args?.[0] ?? "");
    const idx = Math.trunc(Number(args?.[1] ?? 1)) - 1;
    if (idx < 0 || idx >= s.length) return -1;
    return s.charCodeAt(idx);
  }, 1, "n");

  const buildUnicodeString = (state, list) => {
    const arr = Array.isArray(list) ? list : [];
    spendPrf(state, arr.length * 4);
    const cps = [];
    for (const v of arr) {
      if (typeof v === "number" && !Number.isNaN(v)) {
        const cp = Math.trunc(v);
        if (cp >= 0 && cp <= 0x10ffff) cps.push(cp);
      }
    }
    return String.fromCodePoint(...cps);
  };

  registerFunction(registry, "toUnicodeChar(...)", (state, args) => buildUnicodeString(state, args), 3, "s");
  registerFunction(registry, "toUnicodeChar(r)", (state, args) => buildUnicodeString(state, args?.[0]), 3, "s");
  registerFunction(registry, "toUnicodeChar(n)", (state, args) => {
    const byte = Number(args?.[0]);
    if (Number.isNaN(byte) || byte < 1 || byte > 1114112) {
      return throwE2(state, `Invalid argument (${byte})`, "");
    }
    return String.fromCodePoint(Math.trunc(byte));
  }, 5, "s");

  registerFunction(registry, "toUnicodeByte(s)", (_state, args) => {
    const s = String(args?.[0] ?? "");
    if (!s) return -1;
    return s.codePointAt(0) ?? -1;
  }, 5, "n");

  registerFunction(registry, "compress(s)", (state, args) => {
    const plaintext = String(args?.[0] ?? "");
    if (plaintext.length > 32768) {
      return throwE2(state, "Input string is too long!", "");
    }
    spendPrf(state, plaintext.length * 0.1);
    return plaintext;
  }, 10, "s");

  registerFunction(registry, "decompress(s)", (state, args) => {
    const compressed = String(args?.[0] ?? "");
    if (compressed.length > 32768) {
      return throwE2(state, "Input string is too long!", "");
    }
    spendPrf(state, compressed.length * 0.5);
    return compressed;
  }, 10, "s");

  for (const [fnName, algo, fb] of [
    ["hashCRC", "crc", fnv1a32],
    ["hashMD5", "md5", md5Fallback],
    ["hashSHA1", "sha1", md5Fallback],
    ["hashSHA256", "sha256", md5Fallback]
  ]) {
    if (e2?.defineFunction) {
      e2.defineFunction({ signature: `${fnName}(s)`, cost: 5, ret: "s", rets: "s", nodiscard: true }, (state, args) =>
        hashGeneric(registry, state, args?.[0], algo, fb)
      );
    } else {
      registerFunction(registry, `${fnName}(s)`, (state, args) =>
        hashGeneric(registry, state, args?.[0], algo, fb), 5, "s"
      );
    }
  }

  // string:* methods
  registerMethod(registry, "string", "lower()", (_state, args) => String(args?.[0] ?? "").toLowerCase(), 1, "s");
  registerMethod(registry, "string", "upper()", (_state, args) => String(args?.[0] ?? "").toUpperCase(), 1, "s");
  registerMethod(registry, "string", "length()", (_state, args) => String(args?.[0] ?? "").length, 1, "n");

  registerMethod(registry, "string", "index(n)", (_state, args) => luaSub(args?.[0], args?.[1], args?.[1]), 1, "s");
  registerMethod(registry, "string", "left(n)", (_state, args) => {
    const s = String(args?.[0] ?? "");
    const n = Math.trunc(Number(args?.[1] ?? 0));
    return n <= 0 ? "" : s.slice(0, n);
  }, 1, "s");
  registerMethod(registry, "string", "right(n)", (_state, args) => {
    const s = String(args?.[0] ?? "");
    const n = Math.trunc(Number(args?.[1] ?? 0));
    return luaSub(s, -n);
  }, 1, "s");
  registerMethod(registry, "string", "sub(n)", (_state, args) => luaSub(args?.[0], args?.[1]), 1, "s");
  registerMethod(registry, "string", "sub(n,n)", (_state, args) => luaSub(args?.[0], args?.[1], args?.[2]), 1, "s");

  registerMethod(registry, "string", "trim()", (_state, args) => String(args?.[0] ?? "").trim(), 2, "s");
  registerMethod(registry, "string", "trimLeft()", (_state, args) => String(args?.[0] ?? "").trimStart(), 2, "s");
  registerMethod(registry, "string", "trimRight()", (_state, args) => String(args?.[0] ?? "").trimEnd(), 2, "s");

  registerMethod(registry, "string", "reverse()", (_state, args) => [...String(args?.[0] ?? "")].reverse().join(""), 6, "s");

  registerMethod(registry, "string", "repeat(n)", (state, args) => {
    const s = String(args?.[0] ?? "");
    const times = Number(args?.[1]);
    const len = s.length * times;
    if (!Number.isFinite(len) || len <= 0) return "";
    spendPrf(state, len * 0.01);
    return s.repeat(Math.trunc(times));
  }, 3, "s");

  registerMethod(registry, "string", "find(s)", (_state, args) => {
    const s = String(args?.[0] ?? "");
    const needle = String(args?.[1] ?? "");
    const idx = s.indexOf(needle, 0);
    return idx === -1 ? 0 : idx + 1;
  }, 6, "n");

  registerMethod(registry, "string", "find(s,n)", (_state, args) => {
    const s = String(args?.[0] ?? "");
    const needle = String(args?.[1] ?? "");
    const from = Math.max(0, Math.trunc(Number(args?.[2] ?? 1)) - 1);
    const idx = s.indexOf(needle, from);
    return idx === -1 ? 0 : idx + 1;
  }, 6, "n");

  registerMethod(registry, "string", "findRE(s)", (state, args) => {
    const s = String(args?.[0] ?? "");
    try {
      const re = luaPatternToRegExp(String(args?.[1] ?? ""));
      const m = re.exec(s);
      return m ? m.index + 1 : 0;
    } catch (err) {
      return throwE2(state, err?.message || String(err), 0);
    }
  }, 10, "n");

  registerMethod(registry, "string", "findRE(s,n)", (state, args) => {
    const s = String(args?.[0] ?? "");
    const start = Math.max(0, Math.trunc(Number(args?.[2] ?? 1)) - 1);
    try {
      const re = luaPatternToRegExp(String(args?.[1] ?? ""));
      re.lastIndex = start;
      const m = re.exec(s.slice(start));
      return m ? start + m.index + 1 : 0;
    } catch (err) {
      return throwE2(state, err?.message || String(err), 0);
    }
  }, 10, "n");

  registerMethod(registry, "string", "replace(s,s)", (state, args) => {
    const s = String(args?.[0] ?? "");
    const needle = String(args?.[1] ?? "");
    const replacement = String(args?.[2] ?? "");
    if (needle === "") return s;
    spendPrf(state, s.length * 0.1 + replacement.length * 0.1);
    return s.split(needle).join(replacement);
  }, 8, "s");

  registerMethod(registry, "string", "replaceRE(s,s)", (state, args) => {
    const s = String(args?.[0] ?? "");
    const replacement = String(args?.[2] ?? "");
    spendPrf(state, s.length * 0.1 + replacement.length * 0.1);
    try {
      const re = luaPatternToRegExp(String(args?.[1] ?? ""), "g");
      return s.replace(re, replacement);
    } catch (err) {
      return throwE2(state, err?.message || String(err), "");
    }
  }, 12, "s");

  registerMethod(registry, "string", "explode(s)", (state, args) => {
    const s = String(args?.[0] ?? "");
    const delim = String(args?.[1] ?? "");
    const out = luaExplode(delim, s, false);
    spendPrf(state, out.length * 0.3 + s.length * 0.1);
    return toE2Array(out);
  }, 2, "r");

  registerMethod(registry, "string", "explodeRE(s)", (state, args) => {
    const s = String(args?.[0] ?? "");
    const delim = String(args?.[1] ?? "");
    spendPrf(state, s.length * 0.1);
    try {
      const out = luaExplode(delim, s, true);
      spendPrf(state, out.length * 0.3);
      return toE2Array(out);
    } catch (err) {
      return throwE2(state, err?.message || String(err), []);
    }
  }, 5, "r");

  registerMethod(registry, "string", "match(s)", (state, args) => {
    const s = String(args?.[0] ?? "");
    try {
      const re = luaPatternToRegExp(String(args?.[1] ?? ""));
      const m = s.match(re);
      if (!m) return [];
      return toE2Array(m.length > 1 ? m.slice(1) : [m[0]]);
    } catch (err) {
      return throwE2(state, err?.message || String(err), []);
    }
  }, 10, "r");

  registerMethod(registry, "string", "match(s,n)", (state, args) => {
    const s = String(args?.[0] ?? "");
    const pos = Math.max(0, Math.trunc(Number(args?.[2] ?? 1)) - 1);
    try {
      const re = luaPatternToRegExp(String(args?.[1] ?? ""));
      const m = s.slice(pos).match(re);
      if (!m) return [];
      return toE2Array(m.length > 1 ? m.slice(1) : [m[0]]);
    } catch (err) {
      return throwE2(state, err?.message || String(err), []);
    }
  }, 10, "r");

  registerMethod(registry, "string", "matchFirst(s)", (state, args) => {
    const s = String(args?.[0] ?? "");
    try {
      const re = luaPatternToRegExp(String(args?.[1] ?? ""));
      const m = s.match(re);
      return m ? (m[1] ?? m[0] ?? "") : "";
    } catch (err) {
      return throwE2(state, err?.message || String(err), "");
    }
  }, 10, "s");

  registerMethod(registry, "string", "matchFirst(s,n)", (state, args) => {
    const s = String(args?.[0] ?? "");
    const pos = Math.max(0, Math.trunc(Number(args?.[2] ?? 1)) - 1);
    try {
      const re = luaPatternToRegExp(String(args?.[1] ?? ""));
      const m = s.slice(pos).match(re);
      return m ? (m[1] ?? m[0] ?? "") : "";
    } catch (err) {
      return throwE2(state, err?.message || String(err), "");
    }
  }, 10, "s");

  /** Table with an array of captures for every match. */
  const gmatch = (state, text, pattern) => {
    const ret = createE2Table();
    try {
      let num = 0;
      for (const m of text.matchAll(luaPatternToRegExp(pattern, "g"))) {
        num += 1;
        ret.n[num] = toE2Array(m.length > 1 ? m.slice(1) : [m[0]]);
        ret.ntypes[num] = "r";
      }
      ret.size = num;
      spendPrf(state, num);
      return ret;
    } catch (err) {
      return throwE2(state, err?.message || String(err), createE2Table());
    }
  };

  registerMethod(registry, "string", "gmatch(s)", (state, args) =>
    gmatch(state, String(args?.[0] ?? ""), String(args?.[1] ?? "")), 12, "t");

  registerMethod(registry, "string", "gmatch(s,n)", (state, args) =>
    gmatch(state, luaSub(String(args?.[0] ?? ""), Number(args?.[2] ?? 0) + 1), String(args?.[1] ?? "")), 12, "t");

  registerMethod(registry, "string", "toUnicodeByte(n,n)", (state, args) => {
    const s = String(args?.[0] ?? "");
    if (!s) return [];
    const cps = [...s];
    const start = Math.max(0, Math.trunc(Number(args?.[1] ?? 1)) - 1);
    const end = Math.min(cps.length, Math.trunc(Number(args?.[2] ?? cps.length)));
    const out = cps.slice(start, end).map((ch) => ch.codePointAt(0) ?? 0);
    spendPrf(state, out.length * 3);
    return toE2Array(out);
  }, 3, "r");

  registerMethod(registry, "string", "unicodeLength()", (state, args) => {
    const s = String(args?.[0] ?? "");
    spendPrf(state, s.length);
    return unicodeLengthRange(s);
  }, 10, "n");

  registerMethod(registry, "string", "unicodeLength(n,n)", (state, args) => {
    const s = String(args?.[0] ?? "");
    spendPrf(state, s.length);
    return unicodeLengthRange(s, args?.[1], args?.[2]);
  }, 3, "n");

  registerMethod(registry, "string", "toNumber()", (_state, [text]) => luaToNumber(text) ?? 0, 2, "n");

  registerMethod(registry, "string", "toNumber(n)", (state, args) => {
    const s = String(args?.[0] ?? "").trim();
    const base = Math.trunc(Number(args?.[1] ?? 10));
    if (base < 2 || base > 36) {
      return throwE2(state, "Base out of range", 0);
    }
    const n = parseInt(s, base);
    return Number.isFinite(n) ? n : 0;
  }, 2, "n");
}
