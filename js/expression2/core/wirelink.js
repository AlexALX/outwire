import { isAngle } from "../../world/angle.js";
import { registerOperator } from "./init.js";
import { isVec } from "../../world/vector.js";
import { getPort, getPortNames, getPortType, toE2Array } from "../../wire/wirelib.js";
import { toTriple } from "../../libs/transform.js";
import { isValidEntity } from "../../world/entities.js";
import { isEntityOwner } from "./entity.js";

function clamp(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return n < min ? min : n > max ? max : n;
}

/** validWirelink(): a wirelink is the entity itself. */
const isValidWirelink = (state, ent) => isValidEntity(ent) && isEntityOwner(state, ent);

/** ENT:ReadCell(), 0 if there is no such cell. */
function readCell(ent, address) {
  const cell = Math.trunc(Number(address));
  if (!Number.isFinite(cell) || cell < 0) return 0;
  return Number(ent.readCell?.(cell) ?? 0);
}

/** ENT:WriteCell(), false if there is no such cell. */
function writeCell(ent, address, value) {
  const cell = Math.trunc(Number(address));
  const number = Number(value);
  if (!Number.isFinite(cell) || cell < 0 || !Number.isFinite(number)) return false;
  return Boolean(ent.writeCell?.(cell, number));
}

const isHiSpeed = (ent) => Boolean(ent.readCell || ent.writeCell);

/** The inputs of other entities get what a chip writes into them after its execution, only the last value of each. */
function writeInput(state, ent, name, value, typeId) {
  if (getPortType(ent, "inputs", name) !== typeId) return;
  state.data.wirelinkTriggers.set(`${ent.entIndex}__${name}`, { ent, name, value });
}

function readZeroString(ent, address) {
  const addr = Math.trunc(Number(address));
  if (!Number.isFinite(addr) || addr < 0) return "";
  const out = [];
  for (let i = 0; i < 16384; i++) {
    const cell = readCell(ent, addr + i);
    if (!Number.isFinite(cell) || cell < 1) break;
    const code = cell >= 256 ? 32 : Math.floor(cell);
    out.push(String.fromCharCode(code));
  }
  return out.join("");
}

function writeZeroString(ent, address, str) {
  const s = String(str ?? "");
  const addr = Math.trunc(Number(address));
  if (!Number.isFinite(addr) || addr < 0) return 0;
  if (!writeCell(ent, addr + s.length, 0)) return 0;
  for (let i = 0; i < s.length; i++) {
    if (!writeCell(ent, addr + i, s.charCodeAt(i))) return 0;
  }
  return addr + s.length + 1;
}

/** The parts of a value that is a table in Lua, or a Vector, with [1] as the first. Null: another value. */
function getLuaParts(value) {
  if (Array.isArray(value)) return 0 in value ? [undefined, ...value] : value;
  if (!value || typeof value !== "object" || isAngle(value)) return null;
  for (const keys of ["xyzw", "xyz", "xy", "rijk"]) {
    if ([...keys].every((key) => key in value)) return [undefined, ...[...keys].map((key) => value[key])];
  }
  return "stypes" in value ? [undefined] : null;
}

/**
 * WriteArray(): a cell for each value. Texts and lists follow after these cells, which hold
 * their addresses. Returns the next free address, 0 if something could not be written.
 */
function writeValues(ent, address, list, addresses = new Map()) {
  const count = Math.max(0, list.length - 1);
  if (!writeCell(ent, address + count - 1, 0)) return 0; // is there enough space?
  writeCell(ent, address + count, 0);
  let free = address + count + 1;
  for (let i = 1; i <= count; i++) {
    const value = list[i];
    const cell = address + i - 1;
    const parts = getLuaParts(value);
    if (typeof value === "number") {
      if (!writeCell(ent, cell, value)) return 0;
    } else if (typeof value === "string") {
      if (!writeCell(ent, cell, free)) return 0;
      free = writeZeroString(ent, free, value);
      if (!free) return 0;
    } else if (addresses.has(value)) {
      if (!writeCell(ent, cell, addresses.get(value))) return 0;
    } else if (parts) {
      if (!isVec(value)) addresses.set(value, free);
      if (!writeCell(ent, cell, free)) return 0;
      free = writeValues(ent, free, parts, addresses);
    }
  }
  return free;
}

/** Only the numbers of a list, returns how many there were or 0 if one could not be written. */
function writeNumbers(ent, address, list) {
  let written = 0;
  for (let i = 1; i < list.length; i++) {
    if (typeof list[i] !== "number") continue;
    if (!writeCell(ent, address + i - 1, list[i])) return 0;
    written += 1;
  }
  return written;
}

function colorTo999(color) {
  if (typeof color === "number") return Math.trunc(clamp(color, 0, 999));
  const [r, g, b] = toTriple(color).map((level) => Math.floor(clamp(level / 28, 0, 9)));
  return r * 100 + g * 10 + b;
}

// Optional arguments of writeString and writeUnicodeString after the text and its
// place: text color, background color (numbers or vectors) and flash
const CONSOLE_STRING_ARGS = ["", "n", "v", "nn", "nv", "vn", "vv", "nnn", "nvn", "vnn", "vvn"];

/** Writes the codes of a text to the cells of a console screen (0..1079). */
function writeConsoleString(ent, codes, x, y, textColor = 999, bgColor = 0, flash = 0) {
  if (!isHiSpeed(ent)) return;
  const fg = colorTo999(textColor);
  const bg = colorTo999(bgColor);
  const fl = Number(flash) !== 0 ? 1 : 0;
  const params = fl * 1000000 + bg * 1000 + fg;

  let curX = Math.trunc(Number(x) || 0);
  let curY = Math.trunc(Number(y) || 0);
  const originX = curX;

  for (const code of codes) {
    if (code === 10) {
      curY += 1;
      curX = originX;
      continue;
    }
    if (curX >= 30) {
      curX = 0;
      curY += 1;
    }
    const addr = 2 * (curY * 30 + curX);
    if (addr < 0 || addr >= 1080) return;
    writeCell(ent, addr, code);
    writeCell(ent, addr + 1, params);
    curX += 1;
  }
}

export function registerWirelinkLib(registry) {
  const { __e2: e2, functions } = registry;
  e2.registerType("wirelink", "xwl", null, (value) => !isValidEntity(value));

  const regFn = (sig, entry) => {
    functions[sig] = entry;
  };

  e2.registerCallback("construct", (state) => {
    state.data.wirelinkTriggers = new Map();
  });
  e2.registerCallback("postexecute", ({ data: { wirelinkTriggers } }) => {
    const triggers = [...wirelinkTriggers.values()];
    wirelinkTriggers.clear();
    for (const { ent, name, value } of triggers) ent.triggerInput(name, value);
  });

  regFn("nowirelink()", { fn: () => null, ret: "xwl", cost: 1 });
  regFn("wirelink()", { fn: (state) => state.entity, ret: "xwl", cost: 5 });
  registerOperator(registry, "is", "xwl", "n", (state, ent) => (isValidWirelink(state, ent) ? 1 : 0), 2);
  regFn("entity(xwl:)", { fn: (_state, [ent]) => ent, ret: "e", cost: 2 });

  /** A function of a wirelink that has a value of its own for invalid ones. */
  const define = (sig, ret, cost, getFallback, fn, attrs) =>
    regFn(sig, {
      fn: (state, [ent, ...args]) => (isValidWirelink(state, ent) ? fn(ent, ...args) : getFallback()),
      ret,
      cost,
      ...(attrs && { attrs })
    });
  const NO_NUMBER = () => 0;
  const NO_TEXT = () => "";
  const NO_LIST = () => [];
  const NO_VECTOR = () => [0, 0, 0];

  define("isHiSpeed(xwl:)", "n", 2, NO_NUMBER, (ent) => (isHiSpeed(ent) ? 1 : 0));

  // Port inspection
  const portKinds = [["Input", "inputs"], ["Output", "outputs"]];
  const getTypeName = (ent, kind, name) => {
    const type = e2.registry.types.get(getPortType(ent, kind, name))?.name ?? "";
    return type === "normal" ? "number" : type;
  };
  for (const [word, kind] of portKinds) {
    define(`has${word}(xwl:s)`, "n", 2, NO_NUMBER, (ent, name) => (getPort(ent, kind, name) ? 1 : 0));
    define(`${kind}(xwl:)`, "r", 15, NO_LIST, (ent) => toE2Array(getPortNames(ent, kind) ?? []));
    define(`${word.toLowerCase()}Type(xwl:s)`, "s", 15, NO_TEXT, (ent, name) => getTypeName(ent, kind, name));
  }

  // Port addressing: WL["Port", type], WL["Port", type] = value, and the old getters and setters
  const registerPortType = ({ id, label }) => {
    const readPort = (state, ent, name) => {
      const port = isValidWirelink(state, ent) && getPortType(ent, "outputs", name) === id && getPort(ent, "outputs", name);
      return (port ? port.value : null) ?? e2.createDefault(id);
    };
    const writePort = (state, ent, name, value) => {
      if (isValidWirelink(state, ent)) writeInput(state, ent, name, value, id);
      return value;
    };
    registerOperator(registry, "indexget", `xwl,s,${id}`, id, readPort, 6);
    registerOperator(registry, "indexset", `xwl,s,${id}`, id, writePort, 6);

    const old = { ret: id, cost: 15, attrs: { deprecated: true } };
    regFn(`xwl:${label.toLowerCase()}(s)`, { ...old, fn: (state, args) => readPort(state, ...args) });
    regFn(`xwl:set${label}(s,${id})`, { ...old, fn: (state, args) => writePort(state, ...args) });
  };
  e2.registerCallback("postinit", () => {
    for (const type of e2.getTypes()) registerPortType(type);
  });

  regFn("setXyz(xwl:v)", {
    fn: (state, [ent, vec]) => {
      if (!isValidWirelink(state, ent)) return;
      toTriple(vec).forEach((value, i) => writeInput(state, ent, "XYZ"[i], value, "n"));
    },
    ret: null,
    cost: 15
  });
  define("xyz(xwl:)", "v", 15, NO_VECTOR, (ent) => {
    if ([..."XYZ"].some((name) => getPortType(ent, "outputs", name) !== "n")) return NO_VECTOR();
    return [..."XYZ"].map((name) => getPort(ent, "outputs", name).value ?? 0);
  });

  // HiSpeed memory: WL[addr] and WL[addr] = value for numbers, vectors and strings
  const defineCells = (types, cost, getFallback, read, write) => {
    const [suffix, ret] = types;
    registerOperator(registry, "indexget", `xwl,n${suffix}`, ret, (state, ent, address) =>
      (isValidWirelink(state, ent) ? read(ent, address) : getFallback()), cost);
    registerOperator(registry, "indexset", `xwl,n,${ret}`, "", (state, ent, address, value) => {
      if (isValidWirelink(state, ent)) write(ent, address, value);
    }, cost);
  };
  defineCells(["", "n"], 4, NO_NUMBER, readCell, writeCell);
  defineCells([",s", "s"], 21, NO_TEXT, readZeroString, writeZeroString);
  defineCells([",v", "v"], 21, NO_VECTOR,
    (ent, address) => [0, 1, 2].map((i) => readCell(ent, (Math.trunc(address) || 0) + i)),
    (ent, address, vec) => toTriple(vec).forEach((value, i) => writeCell(ent, (Math.trunc(address) || 0) + i, value)));

  // Cells, arrays and texts
  define("writeCell(xwl:nn)", "n", 5, NO_NUMBER, (ent, address, value) => (writeCell(ent, address, value) ? 1 : 0),
    { deprecated: true });
  define("readCell(xwl:n)", "n", 5, NO_NUMBER, readCell, { deprecated: true, nodiscard: true });
  define("writeString(xwl:ns)", "n", 20, NO_NUMBER, writeZeroString);
  define("readString(xwl:n)", "s", 20, NO_TEXT, readZeroString);
  regFn("readArray(xwl:nn)", {
    fn: (state, [ent, start, size]) => {
      const count = Math.trunc(Number(size));
      if (!Number.isFinite(count) || count < 0 || !isValidWirelink(state, ent) || !isHiSpeed(ent)) return [];
      state.spendPrf(count);
      const base = Math.trunc(Number(start)) || 0;
      const out = [];
      for (let i = 0; i < count; i++) out[i + 1] = readCell(ent, base + i);
      return out;
    },
    ret: "r",
    cost: 5
  });
  const defineWriter = (sig, write, getValues = (list) => list) =>
    define(sig, "n", 20, NO_NUMBER, (ent, address, data) =>
      (isHiSpeed(ent) ? write(ent, Math.trunc(address), getValues(data)) : 0));
  const getTableValues = ({ n }) => {
    const values = [undefined];
    for (let i = 1; n[i] !== undefined; i++) values.push(n[i]);
    return values;
  };
  defineWriter("writeArray(xwl:nr)", writeValues);
  defineWriter("writeTable(xwl:nt)", writeValues, getTableValues);
  defineWriter("writeArraySimple(xwl:nr)", writeNumbers);
  defineWriter("writeTableSimple(xwl:nt)", writeNumbers, getTableValues);

  // Text for a console screen. writeString writes what toByte() returns for each
  // character, writeUnicodeString what toUnicodeByte() does.
  const consoleWriters = {
    writeString: (text) => text.split("").map((char) => char.charCodeAt(0)),
    writeUnicodeString: (text) => Array.from(text, (char) => char.codePointAt(0))
  };
  for (const [name, getCodes] of Object.entries(consoleWriters)) {
    for (const optional of CONSOLE_STRING_ARGS) {
      define(`${name}(xwl:snn${optional})`, null, 20, () => {}, (ent, text, ...rest) =>
        writeConsoleString(ent, getCodes(String(text ?? "")), ...rest));
    }
  }

  // Another device reads or writes the cells of the chip, see readCell() and
  // writeCell() of ChipPorts
  e2.registerEvent("readCell", [{ name: "Address", type: "n" }]);
  e2.registerEvent("writeCell", [
    { name: "Address", type: "n" },
    { name: "Value", type: "n" }
  ]);

  // HiSpeed event state on the active chip.
  regFn("hispeedReturnValue(n)", {
    fn: (state, [val]) => {
      state.data.hispeedIOError = false;
      state.data.readCellValue = val;
    },
    ret: null,
    cost: 2
  });
  regFn("hispeedSetError(n)", {
    fn: (state, [err]) => {
      state.data.hispeedIOError = Number(err) !== 0;
    },
    ret: null,
    cost: 2
  });
}
