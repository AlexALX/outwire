import { normalizeTypeId } from "../../wire/types.js";
import { isAngle } from "../../world/angle.js";
import { isVec, isVec2, isVec4 } from "../../world/vector.js";

export class E2ControlError extends Error {
  constructor(kind, message = "") {
    super(message || kind);
    this.name = "E2ControlError";
    this.kind = kind; // "exit" | "throw" | "perf": the last one is not for "catch" of E2
  }
}

export const Operator = Object.freeze({
  Add: 1, Sub: 2, Mul: 3, Div: 4, Mod: 5, Exp: 6, Ass: 7,
  Aadd: 8, Asub: 9, Amul: 10, Adiv: 11, Inc: 12, Dec: 13,
  Eq: 14, Neq: 15, Lth: 16, Geq: 17, Leq: 18, Gth: 19,
  Band: 20, Bor: 21, Bxor: 22, Bshr: 23, Bshl: 24,
  Not: 25, And: 26, Or: 27, Qsm: 28, Col: 29, Def: 30,
  Dlt: 31, Trg: 32, Imp: 33, Spread: 34
});

export const OperatorNames = Object.freeze(
  Object.fromEntries(Object.entries(Operator).map(([k, v]) => [v, k]))
);

export const optable_inv = Object.freeze({
  add: "+", sub: "-", mul: "*", div: "/", mod: "%", exp: "^", ass: "=",
  aadd: "+=", asub: "-=", amul: "*=", adiv: "/=", inc: "++", dec: "--",
  eq: "==", neq: "!=", lth: "<", geq: ">=", leq: "<=", gth: ">",
  band: "&&", bor: "||", bxor: "^^", bshr: ">>", bshl: "<<",
  not: "!", and: "&", or: "|", qsm: "?", col: ":", def: "?:",
  dlt: "$", trg: "~", imp: "->", spread: "..."
});

export function normalizeParamSignature(params) {
  if (Array.isArray(params)) {
    return params.map((p) => normalizeTypeId(p)).join(",");
  }
  const raw = String(params ?? "").trim();
  if (!raw) return "";
  if (raw.includes(",")) {
    return raw.split(",").map((p) => normalizeTypeId(p)).join(",");
  }
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "." && raw.slice(i, i + 3) === "...") {
      out.push("...");
      i += 2;
    } else if (ch === "x" && i + 2 < raw.length) {
      out.push(raw.slice(i, i + 3));
      i += 2;
    } else {
      out.push(normalizeTypeId(ch));
    }
  }
  return out.join(",");
}

export function normalizeOperatorName(nameOrOp) {
  if (typeof nameOrOp === "number") {
    const named = OperatorNames[nameOrOp];
    return named ? named.toLowerCase() : String(nameOrOp).toLowerCase();
  }
  return String(nameOrOp ?? "").trim().toLowerCase();
}

function inferConstantTypeId(value) {
  if (typeof value === "number") return "n";
  if (typeof value === "string") return "s";
  if (Array.isArray(value)) return "r";
  if (isVec(value)) return "v";
  if (isVec2(value)) return "xv2";
  if (isVec4(value)) return "xv4";
  if (isAngle(value)) return "a";
  return "r";
}

function countParams(paramsPart) {
  const trimmed = paramsPart.trim();
  if (!trimmed) return 0;
  if (trimmed === "...") return -1;
  return trimmed.split(",").map((p) => p.trim()).filter(Boolean).length;
}

export function createE2Lib() {
  let currentCost = 1;
  let currentExtension = "core";

  const registry = {
    functions: Object.create(null),
    methods: Object.create(null),
    operators: new Map(),
    events: Object.create(null),
    constants: Object.create(null),
    revision: 0, // changes with every new function and operator, see base/function_tables.js
    callbacks: {
      construct: [],
      destruct: [],
      postinit: [],
      preexecute: [],
      postexecute: []
    },
    types: new Map()
  };

  function setCost(cost) {
    currentCost = cost;
  }

  function getCost() {
    return currentCost;
  }

  /** @param {*} zero the value of something that was never set, or a function that makes a new one */
  function registerType(name, id, zero = null, isInvalid = (v) => v == null) {
    const entry = { name: String(name), id: String(id), zero, isInvalid };
    registry.types.set(id, entry);
    registry.types.set(String(name).toLowerCase(), entry);
    return entry;
  }

  /** All types: "label" is the name in functions like ioGetInputNumber(). */
  function getTypes() {
    return Array.from(new Set(registry.types.values()), ({ name, id, isInvalid }) => {
      const word = name === "normal" ? "number" : name;
      return { name, id, isInvalid, label: word.slice(0, 1).toUpperCase() + word.slice(1).toLowerCase() };
    });
  }

  /** fixDefault(): a new value of a type, for something that was never set. */
  function createDefault(id) {
    const zero = registry.types.get(id)?.zero ?? null;
    if (typeof zero === "function") return zero();
    if (zero === null || typeof zero !== "object") return zero;
    return Array.isArray(zero) ? [...zero] : zero.clone?.() ?? structuredClone(zero);
  }

  function registerConstant(name, value, type = null, description = "") {
    const raw = String(name ?? "");
    const key = raw.startsWith("_") ? raw : `_${raw}`;
    const inferredType = type || inferConstantTypeId(value);
    registry.constants[key] = {
      value,
      type: normalizeTypeId(inferredType),
      description,
      extension: currentExtension
    };
    return registry.constants[key];
  }

  function defineOperator(spec, fn) {
    const opts = typeof spec === "object" && spec !== null ? spec : { name: spec };
    const name = normalizeOperatorName(opts.name);
    const pars = normalizeParamSignature(opts.pars ?? "");
    const rets = normalizeTypeId(opts.rets ?? "");

    if (name === "is" && rets !== "n") {
      throw new Error(`Registering invalid operator '${name}' (must return type n)`);
    }

    const signature = opts.signature || `op:${name}(${pars})`;
    const cost = opts.cost ?? currentCost ?? 2;
    const attrs = opts.attrs ?? { legacy: false };

    const entry = {
      fn,
      cost,
      signature,
      name,
      pars,
      rets,
      attrs,
      extension: currentExtension
    };

    registry.operators.set(signature, entry);
    registry.operators.set(`${name}(${pars})`, entry);
    registry.functions[signature] = entry;
    registry.revision += 1;
    return entry;
  }

  function getOperator(nameOrOp, pars = "") {
    const name = normalizeOperatorName(nameOrOp);
    const normPars = normalizeParamSignature(pars);
    return (
      registry.operators.get(`op:${name}(${normPars})`) ||
      registry.operators.get(`${name}(${normPars})`) ||
      null
    );
  }

  function defineFunction(spec, fn) {
    const raw = typeof spec === "string" ? spec.trim() : spec.signature;
    const opts = typeof spec === "object" && spec !== null ? spec : {};
    const cost = opts.cost ?? currentCost ?? 0;

    if (raw.startsWith("op:")) {
      const match = raw.match(/^op:([^(]+)\(([^)]*)\)$/);
      if (match) {
        return defineOperator(
          {
            name: match[1],
            pars: match[2],
            rets: opts.rets ?? opts.ret ?? "",
            cost,
            attrs: opts.attrs,
            signature: raw
          },
          fn
        );
      }
    }

    const colonIdx = raw.indexOf(":");
    const parenIdx = raw.indexOf("(");
    const closeParenIdx = parenIdx >= 0 ? raw.lastIndexOf(")") : -1;
    const paramsPart = parenIdx >= 0 && closeParenIdx > parenIdx ? raw.slice(parenIdx + 1, closeParenIdx) : "";

    const afterParen = closeParenIdx >= 0 ? raw.slice(closeParenIdx + 1).trim() : "";
    const parsedRet = afterParen.startsWith(":") ? afterParen.slice(1).trim() : "";
    const ret = normalizeTypeId(opts.ret ?? opts.rets ?? parsedRet ?? "");

    const attrs = {
      ...(opts.attrs || {}),
      ...(opts.nodiscard ? { nodiscard: true } : {}),
      ...(opts.noreturn ? { noreturn: true } : {}),
      ...(opts.deprecated ? { deprecated: opts.deprecated } : {})
    };

    const entry = {
      fn,
      cost,
      ret,
      rets: ret,
      signature: raw,
      nodiscard: Boolean(opts.nodiscard),
      noreturn: Boolean(opts.noreturn),
      deprecated: opts.deprecated || null,
      attrs: Object.keys(attrs).length ? attrs : null,
      argCount: countParams(paramsPart),
      extension: currentExtension
    };

    if (colonIdx >= 0 && (parenIdx < 0 || colonIdx < parenIdx)) {
      const typeName = raw.slice(0, colonIdx).trim();
      const methodName = raw.slice(colonIdx + 1, parenIdx >= 0 ? parenIdx : undefined).trim();
      const typeId = normalizeTypeId(typeName);
      if (!registry.methods[typeName]) registry.methods[typeName] = Object.create(null);
      if (typeId && !registry.methods[typeId]) registry.methods[typeId] = Object.create(null);

      const methodKey = parenIdx >= 0 ? raw.slice(colonIdx + 1).trim() : methodName;
      registry.methods[typeName][methodKey] = entry;
      if (!registry.methods[typeName][methodName]) {
        registry.methods[typeName][methodName] = entry;
      }
      if (typeId) {
        registry.methods[typeId][methodKey] = entry;
        if (!registry.methods[typeId][methodName]) {
          registry.methods[typeId][methodName] = entry;
        }
      }

      if (parenIdx >= 0) {
        const normArgs = normalizeParamSignature(paramsPart);
        registry.functions[`${methodName}(${typeId}:${normArgs})`] = entry;
        registry.functions[`${typeId}:${methodName}(${normArgs})`] = entry;
        if (typeName !== typeId) {
          registry.functions[`${methodName}(${typeName}:${normArgs})`] = entry;
          registry.functions[`${typeName}:${methodName}(${normArgs})`] = entry;
        }
      }
    } else {
      const name = raw.slice(0, parenIdx >= 0 ? parenIdx : undefined).trim();
      if (parenIdx >= 0) {
        const normArgs = normalizeParamSignature(paramsPart);
        registry.functions[`${name}(${normArgs})`] = entry;
        if (!registry.functions[name]) {
          registry.functions[name] = entry;
        }
      } else {
        registry.functions[name] = entry;
      }
    }
    registry.revision += 1;
    return entry;
  }

  function registerEvent(name, args = [], constructor = null, destructor = null, description = "") {
    registry.events[name] = {
      name,
      args,
      constructor,
      destructor,
      description,
      extension: currentExtension,
      listening: []
    };
  }

  // Contexts of the running chips, the counterpart of the chips E2Lib.triggerEvent
  // iterates in Wiremod. A chip adds its context when a program starts and takes it out at the end.
  const liveContexts = new Set();

  function trackContext(ctx) {
    if (ctx) liveContexts.add(ctx);
  }

  function untrackContext(ctx) {
    liveContexts.delete(ctx);
  }

  function getContexts() {
    return Array.from(liveContexts);
  }

  /** E2Lib.PlayerChips[player]:getTotalTime(): CPU time that the chips of a player need in a tick, in seconds. */
  function getTotalTime(ownerId) {
    return getContexts()
      .filter(({ entity }) => entity.ownerId === ownerId && !entity.error)
      .reduce((total, { timebench }) => total + timebench, 0);
  }

  function hasEventHandler(ctx, name) {
    const handlers = ctx?.registeredEvents?.[name];
    return Boolean(handlers) && Object.keys(handlers).length > 0;
  }

  /**
   * Run event `name` on every chip that registered a handler for it, like
   * E2Lib.triggerEvent. An error stays in its chip. The chip of the context
   * `omit` does not get the event, like in E2Lib.triggerEventOmit.
   */
  function triggerEvent(name, args = [], omit = null) {
    let count = 0;
    for (const ctx of getContexts()) {
      if (ctx === omit || !hasEventHandler(ctx, name)) continue;
      if (ctx.entity.error || ctx.entity.removing) continue;
      ctx.chip.executeEvent(name, args);
      count += 1;
    }
    return count;
  }

  function registerCallback(hookName, cb) {
    if (!registry.callbacks[hookName]) registry.callbacks[hookName] = [];
    const ext = currentExtension;
    registry.callbacks[hookName].push((...args) => {
      const prevExt = currentExtension;
      currentExtension = ext;
      try {
        return cb(...args);
      } finally {
        currentExtension = prevExt;
      }
    });
  }

  function runCallbacks(hookName, self, ...args) {
    const results = [];
    const errors = [];
    for (const cb of registry.callbacks[hookName] || []) {
      try {
        const ret = cb(self, ...args);
        if (ret === "cancelhook") break;
        results.push(ret ?? false);
      } catch (err) {
        if (err?.message === "cancelhook") break;
        errors.push(err?.message || String(err));
      }
    }
    if (errors.length > 0) {
      throw new Error(`Error(s) occured while executing '${hookName}' hook: ${errors.join("; ")}`);
    }
    return results;
  }

  return {
    registry,
    setCost,
    getCost,
    registerType,
    getTypes,
    createDefault,
    registerConstant,
    defineFunction,
    defineOperator,
    getOperator,
    registerEvent,
    registerCallback,
    runCallbacks,
    trackContext,
    untrackContext,
    getContexts,
    getTotalTime,
    hasEventHandler,
    triggerEvent
  };
}