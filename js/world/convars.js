// js/world/convars.js
// Settings (convars) and commands of the console of the world.

function inferType(value) {
  if (typeof value === "boolean") return "bool";
  if (typeof value === "number") return "number";
  return "string";
}

function parseValue(value, type, name) {
  if (type === "string") return String(value);
  if (type === "bool") {
    if (value === true || value === 1 || /^(1|true|yes|on)$/i.test(String(value).trim())) return true;
    if (value === false || value === 0 || /^(0|false|no|off)$/i.test(String(value).trim())) return false;
    throw new Error(`Invalid boolean value for "${name}"`);
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`Invalid number for "${name}"`);
  if (type === "integer" && !Number.isInteger(parsed)) {
    throw new Error(`"${name}" must be an integer`);
  }
  return parsed;
}

function formatValue(value) {
  return typeof value === "boolean" ? (value ? "1" : "0") : String(value);
}

function tokenizeCommand(line) {
  const tokens = [];
  const pattern = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|(\S+)/g;
  let match;
  while ((match = pattern.exec(line))) {
    const token = match[1] ?? match[2] ?? match[3];
    tokens.push(token.replace(/\\(["'\\])/g, "$1"));
  }
  return tokens;
}

export class ConVarStore {
  constructor() {
    this.values = new Map();
    this.commands = new Map();
    this.userCommands = new Set(); // names of those that scripts cannot run
    this.listeners = new Set();
    this.registerCommand("help", () => {
      const commands = Array.from(this.commands.keys()).sort();
      return `Commands: ${commands.join(", ")}\nUse "list" to list convars, "<name>" to see one and "<name> <value>" to change it.`;
    });
    this.registerCommand("list", () =>
      Array.from(this.values.values())
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((entry) => `${entry.name} = ${formatValue(entry.value)}`)
        .join("\n") || "No convars registered."
    );
    this.registerCommand("find", (args) => {
      const query = args.join(" ").toLowerCase();
      return Array.from(this.values.values())
        .filter((entry) => !query || entry.name.toLowerCase().includes(query))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((entry) => `${entry.name} = ${formatValue(entry.value)}`)
        .join("\n") || "No matching convars.";
    });
  }

  define(name, defaultValue, options = {}) {
    const key = String(name ?? "").trim().toLowerCase();
    if (!/^[a-z][a-z0-9_.]*$/.test(key)) throw new Error(`Invalid convar name: "${name}"`);
    if (this.values.has(key)) throw new Error(`Convar "${key}" is already defined`);

    const type = options.type || inferType(defaultValue);
    if (!["string", "bool", "number", "integer"].includes(type)) {
      throw new Error(`Invalid type "${type}" for convar "${key}"`);
    }
    const initialValue = parseValue(defaultValue, type, key);
    const min = options.min === undefined ? undefined : Number(options.min);
    const max = options.max === undefined ? undefined : Number(options.max);
    if (type === "number" || type === "integer") {
      if (min !== undefined && !Number.isFinite(min)) throw new Error(`Invalid minimum for "${key}"`);
      if (max !== undefined && !Number.isFinite(max)) throw new Error(`Invalid maximum for "${key}"`);
      if (min !== undefined && max !== undefined && min > max) {
        throw new Error(`Invalid range for "${key}"`);
      }
      this.validateRange(key, initialValue, min, max);
    }

    const entry = {
      name: key,
      type,
      value: initialValue,
      defaultValue: initialValue,
      description: String(options.description ?? ""),
      min,
      max
    };
    this.values.set(key, entry);
    return entry;
  }

  has(name) {
    return this.values.has(String(name ?? "").trim().toLowerCase());
  }

  getName(name) {
    return this.getEntry(name).name;
  }

  getEntry(name) {
    const key = String(name ?? "").trim().toLowerCase();
    const entry = this.values.get(key);
    if (!entry) throw new Error(`Unknown convar "${key}"`);
    return entry;
  }

  get(name) {
    return this.getEntry(name).value;
  }

  getString(name) {
    return formatValue(this.get(name));
  }

  getNumber(name) {
    const value = this.get(name);
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  getBool(name) {
    const value = this.get(name);
    return typeof value === "string" ? /^(1|true|yes|on)$/i.test(value) : Boolean(value);
  }

  set(name, value) {
    const entry = this.getEntry(name);
    const nextValue = parseValue(value, entry.type, entry.name);
    this.validateRange(entry.name, nextValue, entry.min, entry.max);
    const previousValue = entry.value;
    if (Object.is(previousValue, nextValue)) return nextValue;

    entry.value = nextValue;
    for (const listener of this.listeners) {
      listener(entry.name, nextValue, previousValue);
    }
    return nextValue;
  }

  validateRange(name, value, min, max) {
    if (min !== undefined && value < min) throw new Error(`"${name}" must be at least ${min}`);
    if (max !== undefined && value > max) throw new Error(`"${name}" must be at most ${max}`);
  }

  /** @param {{ isForUser?: boolean }} [options] isForUser: it does something with the page, so scripts cannot run it */
  registerCommand(name, handler, { isForUser = false } = {}) {
    const key = String(name ?? "").trim().toLowerCase();
    if (!/^[a-z][a-z0-9_.]*$/.test(key)) throw new Error(`Invalid command name: "${name}"`);
    if (this.commands.has(key)) throw new Error(`Command "${key}" is already registered`);
    if (typeof handler !== "function") throw new TypeError("Command handler must be a function");
    this.commands.set(key, handler);
    if (isForUser) this.userCommands.add(key);
  }

  removeCommand(name) {
    this.commands.delete(name);
    this.userCommands.delete(name);
  }

  onChange(listener) {
    if (typeof listener !== "function") throw new TypeError("Convar listener must be a function");
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** @param {{ isByScript?: boolean }} [options] */
  executeCommand(line, { isByScript = false } = {}) {
    const args = tokenizeCommand(String(line ?? "").trim());
    if (args.length === 0) return "";
    const [name, ...values] = args;
    const key = name.toLowerCase();
    if (isByScript && this.userCommands.has(key)) throw new Error(`Scripts cannot run "${key}"`);
    const command = this.commands.get(key);
    if (command) return String(command(values) ?? "");

    if (!this.has(key)) throw new Error(`Unknown command or convar "${name}"`);
    if (values.length === 0) return `${this.getName(key)} = ${this.getString(key)}`;
    const value = this.set(key, values.join(" "));
    return `${this.getName(key)} = ${formatValue(value)}`;
  }
}

/**
 * The convars that the game has without any addon.
 * @param {ConVarStore} convars
 * @param {{ tickIntervalMs?: number, maxDtMs?: number, serverInfo?: object }} [options] their first values;
 *   serverInfo: gravity, airDensity, maxFrictionMass, minFrictionMass, speedLimit, angSpeedLimit
 */
export function defineGameConVars(convars, { tickIntervalMs = 15, maxDtMs = 250, serverInfo = {} } = {}) {
  const define = (name, value, options) => convars.define(name, value, { type: "number", min: 0, ...options });

  define("e2js_tick_interval_ms", tickIntervalMs, { min: 1, description: "Time between two ticks in milliseconds" });
  define("e2js_max_dt_ms", maxDtMs, { description: "Longest time in milliseconds that the world catches up with after a break" });
  define("volume", 1, { max: 1, description: "Master volume of all sounds" });
  define("sv_gravity", serverInfo.gravity ?? 600);
  define("sv_air_density", serverInfo.airDensity ?? 1.2);
  define("sv_max_friction_mass", serverInfo.maxFrictionMass ?? 2500);
  define("sv_min_friction_mass", serverInfo.minFrictionMass ?? 5);
  define("sv_speed_limit", serverInfo.speedLimit ?? 3500);
  define("sv_ang_speed_limit", serverInfo.angSpeedLimit ?? 3600);
}
