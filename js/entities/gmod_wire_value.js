import { BaseWireEntity } from "./base_wire_entity.js";
import { withOriginalClass } from "./original_class.js";
import { createDefaultValue, toGameType } from "../wire/types.js";
import { normalizePortName } from "../wire/wire_entity.js";
import { Angle } from "../world/angle.js";
import { SOLID_TYPES } from "../world/entities.js";
import { makeVec, makeVec2, makeVec4 } from "../world/vector.js";

export const WIRE_VALUE_MAX = 20;
const COPIED_VALUES_KEY = "wire_value_copied_entries_v1";
const PRESETS_KEY = "wire_value_presets_v1";

export const WIRE_VALUE_TYPES = [
  { id: "n", label: "Number", example: "12.34" },
  { id: "s", label: "String", example: "Hello World" },
  { id: "a", label: "Angle", example: "90, 180, 360" },
  { id: "v", label: "Vector", example: "12.34, 12.34, 12.34" },
  { id: "xv2", label: "2D Vector", example: "12.34, 12.34" },
  { id: "xv4", label: "4D Vector", example: "12.34, 12.34, 12.34, 12.34" }
];

const TYPE_META = new Map(WIRE_VALUE_TYPES.map((t) => [t.id, t]));

const TYPE_ALIASES = {
  n: "n",
  number: "n",
  normal: "n",
  s: "s",
  string: "s",
  v: "v",
  vec: "v",
  vector: "v",
  xv2: "xv2",
  vec2: "xv2",
  vector2: "xv2",
  xv4: "xv4",
  vec4: "xv4",
  vector4: "xv4",
  a: "a",
  ang: "a",
  angle: "a"
};

function normalizeValueType(type) {
  const key = String(type ?? "n").trim().toLowerCase();
  return TYPE_ALIASES[key] || "n";
}

function parseEscapes(str) {
  return String(str ?? "")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\\/g, "\\");
}

/** Types that are written as numbers with commas between them: how many there are and what they make. */
const TUPLES = Object.freeze({
  v: { count: 3, make: makeVec },
  xv2: { count: 2, make: makeVec2 },
  xv4: { count: 4, make: makeVec4 },
  a: { count: 3, make: (p, y, r) => new Angle(p, y, r) }
});

/** The value of a text, ok: false if it is not one of this type. */
export function parseWireValue(rawValue, type) {
  const t = normalizeValueType(type);
  const text = String(rawValue ?? "");
  if (t === "s") return { ok: true, value: parseEscapes(text) };

  const { count, make } = TUPLES[t] ?? { count: 1, make: Number };
  const parts = text.split(",").map((part) => part.trim());
  const ok = parts.length === count && parts.every((part) => part !== "" && Number.isFinite(Number(part)));
  return { ok, value: ok ? make(...parts.map(Number)) : createDefaultValue(t) };
}

function guessWireValueType(rawValue) {
  const str = String(rawValue ?? "").trim();
  if (str === "") return "s";
  if (/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(str)) return "n";
  if (parseWireValue(str, "xv2").ok) return "xv2";
  if (parseWireValue(str, "v").ok) return "v";
  if (parseWireValue(str, "xv4").ok) return "xv4";
  return "s";
}

function normalizeEntries(entries) {
  const list = Array.isArray(entries) ? entries.slice(0, WIRE_VALUE_MAX) : [];
  return list.map((item, idx) => {
    const type = normalizeValueType(item?.type);
    const rawValue = String(item?.value ?? "0").slice(0, 3000);
    const name = String(item?.name ?? `Value${idx + 1}`).trim() || `Value${idx + 1}`;
    return { name, type, value: rawValue };
  });
}

/**
 * Constant Value (lua/entities/gmod_wire_value.lua). In the game its outputs only have numbers, and scripts ask for them by these: "1", "2". The names that the
 * user gives them are an addition, for the card and for the wires of the circuit.
 */
export class WireValueEntity extends withOriginalClass(BaseWireEntity) {
  static className = "gmod_wire_value";
  static title = "Constant Value";
  static printName = "Wire Value";
  static category = "Wiremod";
  static mainPorts = null; // all of them, the user gives them their names

  static schema = [
    { key: "guessType", label: "Auto-guess Types", type: "checkbox" }
  ];

  constructor(opts = {}) {
    super(opts);
    // Inside of a CD drive it must not stand in the way of a CD Ray
    this.solid = SOLID_TYPES.SOLID_NONE;
    this.frozen = true;
    const cfg = opts.config || {};
    this.config.guessType = cfg.guessType !== false;
    this.entries = [];
    this.lastError = "";

    this.setup(Array.isArray(cfg.values) && cfg.values.length > 0 ? cfg.values : [{ name: "Out", type: "n", value: "1" }]);
  }

  static readCopiedValues() {
    try {
      const raw = globalThis.localStorage?.getItem?.(COPIED_VALUES_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) && parsed.length ? normalizeEntries(parsed) : null;
    } catch {
      return null;
    }
  }

  static writeCopiedValues(entries) {
    try {
      globalThis.localStorage?.setItem?.(COPIED_VALUES_KEY, JSON.stringify(normalizeEntries(entries)));
    } catch {}
  }

  static listPresets() {
    try {
      const raw = globalThis.localStorage?.getItem?.(PRESETS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  static savePreset(name, entries) {
    const clean = String(name || "").trim();
    if (!clean) return {};
    const presets = this.listPresets();
    presets[clean] = normalizeEntries(entries);
    try {
      globalThis.localStorage?.setItem?.(PRESETS_KEY, JSON.stringify(presets));
    } catch {}
    return presets;
  }

  setup(valuesIn = []) {
    if (!Array.isArray(valuesIn) || valuesIn.length === 0) {
      this.lastError = "Constant Value: No values found!";
      return;
    }

    this.lastError = "";
    this.entries = normalizeEntries(valuesIn).map(({ name, type, value }) => {
      const parsed = parseWireValue(value, type);
      if (!parsed.ok) this.lastError = `Unable to parse "${value}" as ${type}`;
      return { name, type, rawValue: value, desc: parsed.ok ? value : "*ERROR*", parsedValue: parsed.value };
    });
    this.changePorts("outputs", this.entries.map(({ name, type, parsedValue }) => ({ name: normalizePortName(name), type, value: parsedValue })));
    // A text that is not a value of its type leaves the old one
    for (const { name, desc, parsedValue } of this.original ? [] : this.entries) {
      if (desc !== "*ERROR*") this.outputs.get(normalizePortName(name)).value = parsedValue;
    }

    this.config.values = this.entries.map((e) => ({
      name: e.name,
      type: e.type,
      value: e.rawValue
    }));
    this.#setUpLua();
  }

  /** ENT:Setup() of Lua, which makes the outputs and gives them their values. */
  #setUpLua() {
    this.original?.setUp(this.entries.map(({ type, rawValue }) => ({ DataType: toGameType(type), Value: rawValue })));
  }

  onOriginal(part) {
    if (part) this.#setUpLua();
    else this.setup(this.config.values);
  }

  /** Lua only knows the numbers of the outputs. */
  adjustPorts(kind, list) {
    super.adjustPorts(kind, kind === "outputs" ? list.map((port) => ({ ...port, name: this.getOwnOutputName(port.name) })) : list);
  }

  getOwnOutputName(gameName) {
    const entry = /^\d+$/.test(gameName) && this.entries[gameName - 1];
    return entry ? normalizePortName(entry.name) : gameName;
  }

  getGameOutputName(name) {
    const index = this.entries.findIndex((entry) => normalizePortName(entry.name) === name);
    return index < 0 ? name : String(index + 1);
  }

  applySettings({ values }) {
    if (values) this.setup(values);
  }

  validateEntry(entry) {
    const meta = TYPE_META.get(entry.type) || WIRE_VALUE_TYPES[0];
    const parsed = parseWireValue(entry.rawValue, entry.type);
    return {
      valid: parsed.ok,
      message: parsed.ok
        ? ""
        : `Invalid ${meta.label.toLowerCase()}. Example: '${meta.example}'.`
    };
  }

  updateEntry(index, patch = {}, world) {
    const current = this.entries[index];
    if (!current) return;

    const nextEntries = this.entries.map((e) => ({
      name: e.name,
      type: e.type,
      value: e.rawValue
    }));

    const target = nextEntries[index];
    if (patch.name !== undefined) {
      target.name = String(patch.name).trim() || `Value${index + 1}`;
    }
    if (patch.value !== undefined) {
      target.value = String(patch.value).slice(0, 3000);
      if (this.config.guessType && patch.type === undefined) {
        target.type = guessWireValueType(target.value);
      }
    }
    if (patch.type !== undefined) {
      target.type = normalizeValueType(patch.type);
    }

    this.setup(nextEntries);
    world?.propagateWires?.();
  }

  addEntry(world) {
    if (this.entries.length >= WIRE_VALUE_MAX) return false;
    const next = this.entries.map((e) => ({ name: e.name, type: e.type, value: e.rawValue }));
    next.push({ name: `Value${next.length + 1}`, type: "n", value: "0" });
    this.setup(next);
    world?.propagateWires?.();
    return true;
  }

  removeEntry(index, world) {
    if (this.entries.length <= 1) {
      this.resetValues(world);
      return true;
    }
    const next = this.entries
      .filter((_, i) => i !== index)
      .map((e) => ({
        name: e.name,
        type: e.type,
        value: e.rawValue
      }));
    this.setup(next);
    world?.propagateWires?.();
    return true;
  }

  resetValues(world) {
    this.setup([{ name: "Out", type: "n", value: "0" }]);
    world?.propagateWires?.();
  }

  setValue(val, portName = "Out", type = null) {
    const idx = this.entries.findIndex((e) => e.name === portName);
    if (idx === -1) {
      this.setup([{ name: portName, type: normalizeValueType(type ?? "n"), value: String(val ?? "") }]);
      return;
    }
    this.updateEntry(idx, { value: val, ...(type ? { type } : {}) });
  }

  readCell(address) {
    if (this.original) return this.original.readCell(address);
    const idx = Math.floor(Number(address));
    if (!Number.isFinite(idx) || idx < 0 || idx >= this.entries.length) return 0;
    const entry = this.entries[idx];
    if (entry.type !== "n") return 0;
    const val = this.outputs.get(normalizePortName(entry.name))?.value;
    return typeof val === "number" && Number.isFinite(val) ? val : 0;
  }

  shouldRebuildNodeForConfig(key) {
    return key === "values";
  }

  getInspectorActions() {
    const copied = WireValueEntity.readCopiedValues();
    const actions = [
      { id: "addEntry", label: "+ Add Value", primary: true },
      { id: "resetValues", label: "Reset Values" },
      { id: "copySettings", label: "Copy Settings" }
    ];
    if (copied) {
      actions.push({ id: "pasteSettings", label: `Paste (${copied.length})` });
    }
    return actions;
  }

  async performAction(actionId, payload, { world, view, renderInspector } = {}) {
    let rebuild = false;

    if (actionId === "addEntry") {
      rebuild = this.addEntry(world);
    } else if (actionId === "removeEntry") {
      rebuild = this.removeEntry(Number(payload), world);
    } else if (actionId === "resetValues") {
      this.resetValues(world);
      rebuild = true;
    } else if (actionId === "copySettings") {
      WireValueEntity.writeCopiedValues(
        this.entries.map((e) => ({ name: e.name, type: e.type, value: e.rawValue }))
      );
    } else if (actionId === "pasteSettings") {
      const copied = WireValueEntity.readCopiedValues();
      if (copied) {
        this.setup(copied);
        world?.propagateWires?.();
        rebuild = true;
      }
    } else if (actionId === "savePreset" && payload?.name) {
      WireValueEntity.savePreset(
        payload.name,
        this.entries.map((e) => ({ name: e.name, type: e.type, value: e.rawValue }))
      );
    } else if (actionId === "loadPreset" && payload?.name) {
      const preset = WireValueEntity.listPresets()?.[payload.name];
      if (Array.isArray(preset) && preset.length) {
        this.setup(preset);
        world?.propagateWires?.();
        rebuild = true;
      }
    } else if (actionId === "setValue") {
      const prevNames = this.entries.map((e) => e.name).join(",");
      this.setValue(payload, this.entries[0]?.name || "Out");
      world?.propagateWires?.();
      rebuild = prevNames !== this.entries.map((e) => e.name).join(",");
    }

    if (rebuild && typeof view?.rebuildEntityNode === "function") {
      await view.rebuildEntityNode(this);
      await view.syncConnectionsFromWorld?.();
    }
    view?.refreshReadouts?.();
    renderInspector?.(this);
  }

  renderCardPreview() {
    const errors = this.entries.filter((e) => e.desc === "*ERROR*");
    if (!errors.length) return null;

    return {
      tag: "div",
      className: "wire-value-overlay is-error",
      children: errors.map((e) => ({
        tag: "div",
        className: "wire-value-row is-error",
        text: `${e.name} [${e.type}]: ${e.desc}`
      }))
    };
  }

  getInspectorEditor() {
    return {
      kind: "wire-value-entries",
      max: WIRE_VALUE_MAX,
      types: WIRE_VALUE_TYPES,
      entries: this.entries.map((e, index) => {
        const validation = this.validateEntry(e);
        return {
          index,
          name: e.name,
          type: e.type,
          value: e.rawValue,
          valid: validation.valid,
          errorMessage: validation.message
        };
      })
    };
  }
}