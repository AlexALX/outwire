import { registerFunction, registerOperator } from "./init.js";

function toInt32(n) {
  return Number(n ?? 0) | 0;
}

function toUint32(n) {
  return Number(n ?? 0) >>> 0;
}

function rotateLeft32(x, shift) {
  const v = toUint32(x);
  const s = ((Number(shift ?? 0) % 32) + 32) % 32;
  if (s === 0) return v | 0;
  return ((v << s) | (v >>> (32 - s))) | 0;
}

function rotateRight32(x, shift) {
  const v = toUint32(x);
  const s = ((Number(shift ?? 0) % 32) + 32) % 32;
  if (s === 0) return v | 0;
  return ((v >>> s) | (v << (32 - s))) | 0;
}

function byteSwap32(x) {
  const v = toUint32(x);
  return (
    ((v & 0x000000ff) << 24) |
    ((v & 0x0000ff00) << 8) |
    ((v & 0x00ff0000) >>> 8) |
    ((v & 0xff000000) >>> 24)
  ) | 0;
}

function toHex32(x, chars = 8) {
  let n = Math.trunc(Number(chars ?? 8));
  if (n === 0) n = 8;
  const upper = n < 0;
  const width = Math.min(Math.max(Math.abs(n), 1), 8);
  const mask = width === 8 ? 0xffffffff : (1 << (width * 4)) - 1;
  const hex = (toUint32(x) & mask).toString(16).padStart(width, "0");
  return upper ? hex.toUpperCase() : hex;
}

function regOp(registry, name, pars, rets, fn, cost = 2) {
  registerOperator(registry, name, pars, rets, fn, cost);
}

export function registerBitwiseCore(registry) {
  const cost = 2;

  // Functions
  registerFunction(registry, "bAnd(n,n)", (_state, args) => toInt32(args[0]) & toInt32(args[1]), cost, "n");
  registerFunction(registry, "bOr(n,n)", (_state, args) => toInt32(args[0]) | toInt32(args[1]), cost, "n");
  registerFunction(registry, "bXor(n,n)", (_state, args) => toInt32(args[0]) ^ toInt32(args[1]), cost, "n");

  registerFunction(registry, "bShar(n,n)", (_state, args) => toInt32(args[0]) >> (toInt32(args[1]) & 31), cost, "n");
  registerFunction(registry, "bShr(n,n)", (_state, args) => (toUint32(args[0]) >>> (toInt32(args[1]) & 31)) | 0, cost, "n");
  registerFunction(registry, "bShl(n,n)", (_state, args) => (toInt32(args[0]) << (toInt32(args[1]) & 31)) | 0, cost, "n");

  registerFunction(registry, "bRol(n,n)", (_state, args) => rotateLeft32(args[0], args[1]), cost, "n");
  registerFunction(registry, "bRor(n,n)", (_state, args) => rotateRight32(args[0], args[1]), cost, "n");
  registerFunction(registry, "bSwap(n)", (_state, args) => byteSwap32(args[0]), cost, "n");
  registerFunction(registry, "bToBit(n)", (_state, args) => toInt32(args[0]), cost, "n");

  registerFunction(registry, "bNot(n)", (_state, args) => ~toInt32(args[0]), cost, "n");
  registerFunction(registry, "bNot(n,n)", (_state, args) => {
    const n = Number(args[0] ?? 0);
    const bits = Number(args[1] ?? 0);
    if (bits >= 32 || bits < 1) {
      return -1 - n;
    }
    return (2 ** bits) - 1 - n;
  }, cost, "n");

  registerFunction(registry, "bToHex(n)", (_state, args) => toHex32(args[0], 8), cost, "s");
  registerFunction(registry, "bToHex(n,n)", (_state, args) => toHex32(args[0], args[1]), cost, "s");

  // Operators
  regOp(registry, "band", "n,n", "n", (_state, a, b) => toInt32(a) & toInt32(b), cost);
  regOp(registry, "bor", "n,n", "n", (_state, a, b) => toInt32(a) | toInt32(b), cost);
  regOp(registry, "bxor", "n,n", "n", (_state, a, b) => toInt32(a) ^ toInt32(b), cost);
  regOp(registry, "bshr", "n,n", "n", (_state, a, b) => (toUint32(a) >>> (toInt32(b) & 31)) | 0, cost);
  regOp(registry, "bshl", "n,n", "n", (_state, a, b) => (toInt32(a) << (toInt32(b) & 31)) | 0, cost);
}
