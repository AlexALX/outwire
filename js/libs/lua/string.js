// js/libs/lua/string.js
// Functions of the string library of Lua.

/** string.sub(): the first character is 1, negative numbers count from the end. */
export function luaSub(str, start, end) {
  const s = String(str ?? "");
  const len = s.length;
  let i = Math.trunc(Number(start));
  if (!Number.isFinite(i)) i = 1;
  if (i < 0) i = Math.max(0, len + i + 1);
  if (i === 0) i = 1;

  let j;
  if (end === undefined || end === null) {
    j = len;
  } else {
    j = Math.trunc(Number(end));
    if (!Number.isFinite(j)) j = len;
    if (j < 0) j = len + j + 1;
  }

  if (i > j || i > len || j < 1) return "";
  return s.slice(Math.max(0, i - 1), Math.min(len, j));
}

/** string.Explode() */
export function luaExplode(delim, str, useRegex = false) {
  const s = String(str ?? "");
  const d = String(delim ?? "");
  if (d === "") return [...s];
  if (!useRegex) {
    return s.split(d);
  }
  const re = new RegExp(d, "g");
  const out = [];
  let last = 0;
  for (const m of s.matchAll(re)) {
    const idx = m.index ?? 0;
    out.push(s.slice(last, idx));
    last = idx + m[0].length;
  }
  out.push(s.slice(last));
  return out;
}

/** string.gsub(): in the replacement %1 is the first capture and %0 the whole match. */
export function luaGsub(str, pattern, replacement) {
  const text = replacement
    .replaceAll("$", "$$$$")
    .replace(/%(.)/g, (_, char) => (char === "0" ? "$&" : /\d/.test(char) ? `$${char}` : char));
  return str.replace(luaPatternToRegExp(pattern, "g"), text);
}

/** Basic translation of a Lua pattern to a RegExp, with the common classes of characters. */
export function luaPatternToRegExp(pattern, flags = "") {
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "%") {
      const next = pattern[i + 1];
      if (!next) {
        out += "%";
        break;
      }
      i += 1;
      const map = {
        d: "\\d",
        D: "\\D",
        s: "\\s",
        S: "\\S",
        w: "[A-Za-z0-9_]",
        W: "[^A-Za-z0-9_]",
        a: "[A-Za-z]",
        A: "[^A-Za-z]",
        l: "[a-z]",
        u: "[A-Z]",
        p: "[!-/:-@[-`{-~]",
        c: "[\\x00-\\x1f\\x7f]",
        x: "[0-9A-Fa-f]",
        z: "\\x00"
      };
      if (map[next]) out += map[next];
      else out += next.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    } else {
      out += "{}|\\".includes(ch) ? `\\${ch}` : ch; // they mean nothing in Lua
    }
  }
  return new RegExp(out, flags);
}
