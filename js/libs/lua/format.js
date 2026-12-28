// js/libs/lua/format.js
// string.format() of LuaJIT for E2 format() and for texts like "vec(%g,%g,%g)".
import { luaNumberToString, luaToNumber } from "./tostring.js";

const SPEC = /%(?:%|([-+#0 ]*)(\d{0,2})(?:\.(\d{0,2}))?([^\d.]?))/g;
const INT64_MIN = -(2n ** 63n);

const typeName = (value) =>
  value === undefined ? "no value" : ["number", "string"].includes(typeof value) ? typeof value : "table";

const printfExponent = (text) => text.replace(/e([-+])(\d)$/, "e$10$2");

/** The number without its sign as %f, %e or %g writes it. */
function formatFloat(conv, value, precision, alternate) {
  if (!Number.isFinite(value)) return luaNumberToString(value);
  if (conv === "f") {
    if (value < 1e21) return value.toFixed(precision) + (alternate && precision === 0 ? "." : "");
    return BigInt(value) + (precision > 0 ? `.${"0".repeat(precision)}` : "");
  }
  if (conv === "e") return printfExponent(value.toExponential(precision));

  const digits = Math.max(1, precision);
  if (!alternate) return luaNumberToString(value, digits);
  const exponent = value === 0 ? 0 : Number(value.toExponential(digits - 1).split("e")[1]);
  return exponent < -4 || exponent >= digits
    ? formatFloat("e", value, digits - 1, true)
    : formatFloat("f", value, digits - 1 - exponent, true);
}

function toInt64(value) {
  if (!Number.isFinite(value)) return INT64_MIN;
  return BigInt.asIntN(64, BigInt(Math.trunc(value)));
}

/** The number as %d or %x writes it: the sign and the digits. */
function formatInteger(conv, value, precision, alternate) {
  const integer = toInt64(value);
  if (conv === "d" || conv === "i") {
    const digits = String(integer < 0n ? -integer : integer).padStart(precision ?? 0, "0");
    return [integer < 0n ? "-" : "", digits];
  }
  const base = conv === "o" ? 8 : conv === "u" ? 10 : 16;
  const digits = BigInt.asUintN(64, integer).toString(base).padStart(precision ?? 0, "0");
  return [alternate && base === 16 && integer !== 0n ? "0x" : "", digits];
}

/** %q: a string as it is written in Lua code. */
export function luaQuote(text) {
  const escaped = String(text).replace(/["\\\n]|[\x00-\x1f\x7f](?=(\d?))/g, (char, nextDigit) => {
    if (char === '"' || char === "\\" || char === "\n") return `\\${char}`;
    const code = String(char.charCodeAt(0));
    return `\\${nextDigit ? code.padStart(3, "0") : code}`;
  });
  return `"${escaped}"`;
}

/**
 * string.format(fmt, ...args); toText is tostring() for values that are neither a number nor a
 * string. Errors have the text of Lua.
 */
export function luaFormat(fmt, args = [], toText = String) {
  let used = 0;
  const badArgument = (reason) => new Error(`bad argument #${used + 1} to 'format' (${reason})`);
  const takeNumber = () => {
    const value = args[used++];
    const number = typeof value === "number" ? value : typeof value === "string" ? luaToNumber(value) : null;
    if (number === null) throw badArgument(`number expected, got ${typeName(value)}`);
    return number;
  };

  return String(fmt).replace(SPEC, (spec, flags, width, precisionText, conv) => {
    if (spec === "%%") return "%";
    const precision = precisionText === undefined ? undefined : Number(precisionText);
    const alternate = flags.includes("#");
    let sign = "";
    let body = "";
    let zeroPad = flags.includes("0");
    const lower = conv.toLowerCase();

    if (conv === "s" || conv === "q") {
      const value = args[used++];
      if (value === undefined) throw badArgument("no value");
      const text = typeof value === "string" ? value : typeof value === "number" ? luaNumberToString(value) : toText(value);
      if (conv === "q") return luaQuote(text);
      body = precision === undefined ? text : text.slice(0, precision);
      zeroPad = false;
    } else if (conv === "c") {
      body = String.fromCharCode(takeNumber() & 255);
      zeroPad = false;
    } else if (["d", "i", "u", "o", "x"].includes(lower) && !["D", "I", "U", "O"].includes(conv)) {
      const value = takeNumber();
      [sign, body] = formatInteger(lower, value, precision, alternate);
      if (precision !== undefined) zeroPad = false;
    } else if (["f", "e", "g"].includes(lower)) {
      const value = takeNumber();
      sign = value < 0 || Object.is(value, -0) ? "-" : "";
      body = formatFloat(lower, Math.abs(value), precision ?? 6, alternate);
      if (!Number.isFinite(value)) zeroPad = false;
    } else {
      throw new Error(`invalid option '${spec}' to 'format'`);
    }

    if (!sign && ["d", "i", "f", "e", "g"].includes(lower) && conv !== "s") {
      sign = flags.includes("+") ? "+" : flags.includes(" ") ? " " : "";
    }
    const size = Number(width) || 0;
    if (flags.includes("-")) body = (sign + body).padEnd(size);
    else if (zeroPad) body = sign + body.padStart(size - sign.length, "0");
    else body = (sign + body).padStart(size);
    return conv === "X" || conv === "E" || conv === "G" ? body.toUpperCase() : body;
  });
}
