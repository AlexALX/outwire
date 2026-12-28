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

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Decimal(text) {
  const bytes = new TextEncoder().encode(text);
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return String((crc ^ 0xffffffff) >>> 0);
}

/** E2Lib.getHash(): the CRC32 of a text as a number. */
export function getHash(state, text) {
  spendPrf(state, text.length / 10);
  return Number(crc32Decimal(text));
}

function md5Hex(text) {
  const utf8 = new TextEncoder().encode(String(text ?? ""));
  const origBitLen = utf8.length * 8;

  // Padding: 0x80, zeros, 64-bit little-endian length
  const padLen = ((56 - ((utf8.length + 1) % 64)) + 64) % 64;
  const msg = new Uint8Array(utf8.length + 1 + padLen + 8);
  msg.set(utf8, 0);
  msg[utf8.length] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(msg.length - 8, origBitLen >>> 0, true);
  dv.setUint32(msg.length - 4, Math.floor(origBitLen / 0x100000000), true);

  const K = new Uint32Array([
    0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
    0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
    0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
    0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
    0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
    0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
    0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
    0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391
  ]);
  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];
  const rotl = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);
  for (let offset = 0; offset < msg.length; offset += 64) {
    for (let i = 0; i < 16; i++) M[i] = dv.getUint32(offset + i * 4, true);

    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const tmp = D;
      D = C;
      C = B;
      const sum = (A + F + K[i] + M[g]) >>> 0;
      B = (B + rotl(sum, S[i])) >>> 0;
      A = tmp;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const toHexLE = (w) => {
    let out = "";
    for (let i = 0; i < 4; i++) {
      out += ((w >>> (i * 8)) & 0xff).toString(16).padStart(2, "0");
    }
    return out;
  };
  return toHexLE(a0) + toHexLE(b0) + toHexLE(c0) + toHexLE(d0);
}

function sha1Hex(text) {
  const utf8 = new TextEncoder().encode(String(text ?? ""));
  const origBitLen = utf8.length * 8;
  const padLen = ((56 - ((utf8.length + 1) % 64)) + 64) % 64;
  const msg = new Uint8Array(utf8.length + 1 + padLen + 8);
  msg.set(utf8, 0);
  msg[utf8.length] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(msg.length - 8, Math.floor(origBitLen / 0x100000000), false);
  dv.setUint32(msg.length - 4, origBitLen >>> 0, false);

  const rotl = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const W = new Uint32Array(80);

  for (let offset = 0; offset < msg.length; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(offset + i * 4, false);
    for (let i = 16; i < 80; i++) W[i] = rotl(W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16], 1);

    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      let f, k;
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const temp = (rotl(a, 5) + f + e + k + W[i]) >>> 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = temp;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }

  return [h0, h1, h2, h3, h4].map((w) => w.toString(16).padStart(8, "0")).join("");
}

function sha256Hex(text) {
  const utf8 = new TextEncoder().encode(String(text ?? ""));
  const origBitLen = utf8.length * 8;
  const padLen = ((56 - ((utf8.length + 1) % 64)) + 64) % 64;
  const msg = new Uint8Array(utf8.length + 1 + padLen + 8);
  msg.set(utf8, 0);
  msg[utf8.length] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(msg.length - 8, Math.floor(origBitLen / 0x100000000), false);
  dv.setUint32(msg.length - 4, origBitLen >>> 0, false);

  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a,
      h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const W = new Uint32Array(64);

  for (let offset = 0; offset < msg.length; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7].map((w) => w.toString(16).padStart(8, "0")).join("");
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
  if (algo === "crc") return crc32Decimal(s);
  if (algo === "md5") return md5Hex(s);
  if (algo === "sha1") return sha1Hex(s);
  if (algo === "sha256") return sha256Hex(s);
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
