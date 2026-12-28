import { Node, NodeVariant } from "./parser.js";
import { Operator, OperatorNames, Token, TokenVariant } from "./tokenizer.js";
import { createE2Table, normalizeTypeId } from "../../wire/types.js";
import { getOutputTargets, isInputWired, isListType } from "../../wire/wirelib.js";
import { addEntries, getFunctionTables } from "./function_tables.js";
import { normalizeIncludeKey } from "./preprocessor.js";

const BLOCKED_ARRAY_TYPES = Object.freeze({
  r: true,
  t: true,
  xgt: true
});

function normType(ty) {
  if (!ty) return ty;
  return normalizeTypeId(ty) || ty;
}

function resolveIncludeEntry(includes, rawPath) {
  if (!includes) return null;
  const get = (k) => {
    if (!k) return null;
    if (includes instanceof Map) return includes.get(k) ?? null;
    return Object.prototype.hasOwnProperty.call(includes, k) ? includes[k] : null;
  };
  const key = normalizeIncludeKey(rawPath);
  return get(key) || get(rawPath) || null;
}

/** The values of the arguments of a call. A loop, as every call of a program does this. @param {Array<(state: object) => any>} fns */
function runAll(state, fns) {
  const values = [];
  for (let i = 0; i < fns.length; i++) values.push(fns[i](state));
  return values;
}

function unpackException(err) {
  if (err && typeof err === "object") {
    if (err.kind === "exit" || err.kind === "perf") return [false, err.message ?? ""];
    if (err.kind === "throw") return [true, err.message ?? ""];
  }
  const msg = err?.message ?? String(err ?? "");
  const match = msg.match(/^\[E2 Error\]\s*(.*)$/);
  if (match) return [true, match[1]];
  if (err instanceof Error && !msg.startsWith("[Compiler Error]") && !msg.startsWith("[Parser Error]")) {
    return [true, msg];
  }
  return [false, msg];
}

/** Sets a global variable: keeps the last value for $Name, and tells if an output gets an array or a table. */
function compileGlobalSetter(self, varName) {
  const tracksDelta = Boolean(self.deltaVars[varName]);
  const isListOutput = isListType(normType(getDirectiveMap(self.outputs, 3)[varName]));
  return (state, value) => {
    if (tracksDelta) state.GlobalScope[`$${varName}`] = state.GlobalScope[varName];
    state.GlobalScope[varName] = value;
    if (isListOutput) state.written.add(varName);
  };
}

function getDirectiveMap(dir, idx) {
  if (!dir) return {};
  if (Array.isArray(dir)) return dir[idx] || {};
  if (idx === 3) return dir.lookup || dir.types || {};
  if (idx === 5) return dir.traces || {};
  return {};
}

/** Adds the variables of a directive of an include file (`source`) to those of the chip (`target`). */
function mergeDirectiveGroup(target, source, directive, file) {
  if (!source) return;
  const srcMap = getDirectiveMap(source, 3);
  const srcTraces = getDirectiveMap(source, 5);
  target.names = target.names || {};
  target.types = target.types || {};
  target.lookup = target.lookup || {};
  target.traces = target.traces || {};

  if (Array.isArray(target.names) && Array.isArray(target.types)) {
    for (let i = 0; i < target.names.length; i++) {
      const name = target.names[i];
      if (name && !(name in target.lookup)) {
        target.lookup[name] = normType(target.types[i] || "n");
      }
    }
  }

  for (const [name, type] of Object.entries(srcMap)) {
    const t = normType(type);
    if (name in target.lookup) {
      if (normType(target.lookup[name]) !== t) {
        throw new Error(
          `[Preprocessor Error] ${file}:${srcTraces[name]?.startLine ?? 1}: Directive (@${directive}) ` +
          "contains multiple definitions of the same variable with differing types"
        );
      }
    } else {
      target.lookup[name] = t;
      if (Array.isArray(target.names)) {
        target.names.push(name);
      } else {
        target.names[name] = t;
      }
      if (Array.isArray(target.types)) {
        target.types.push(t);
      } else {
        target.types[name] = t;
      }
      if (srcTraces[name] && !(name in target.traces)) {
        target.traces[name] = { ...srcTraces[name], file };
      }
    }
  }
}

/** Include files share the directives of the chip: their variables exist in all of its code. */
function mergeIncludeDirectives(includes, directives, visited = new Set()) {
  if (!includes) return;
  const entries = includes instanceof Map ? includes.entries() : Object.entries(includes);
  for (const [key, inc] of entries) {
    const normKey = normalizeIncludeKey(key) || key;
    if (visited.has(normKey)) continue;
    visited.add(normKey);

    const incDirectives = inc?.directives ?? inc?.[3]?.directives;
    for (const [directive, target] of Object.entries(directives)) {
      mergeDirectiveGroup(target, incDirectives?.[directive], directive, normKey);
    }

    const nested = inc?.includes ?? incDirectives?.includes;
    if (nested) {
      mergeIncludeDirectives(nested, directives, visited);
    }
  }
}

function buildConstantCall(fnName, x, y, z, trace) {
  return new Node(NodeVariant.ExprCall, [
    new Token(TokenVariant.String, fnName, trace),
    [x, y, z].map((value) => new Node(NodeVariant.ExprLiteral, ["n", value], trace))
  ], trace);
}

export class Scope {
  constructor(parent = null) {
    this.parent = parent;
    this.vars = Object.create(null);
    this.data = { ops: 0, dead: null, loop: null, switch_case: null, function: null };
  }
  depth() {
    return this.parent ? 1 + this.parent.depth() : 0;
  }
  isGlobal() {
    return this.parent === null;
  }
  declVar(name, info) {
    if (name === "_") return;
    info.depth = this.depth();
    this.vars[name] = info;
  }
  lookupVar(name) {
    if (Object.prototype.hasOwnProperty.call(this.vars, name)) return this.vars[name];
    return this.parent ? this.parent.lookupVar(name) : null;
  }
  resolveData(field) {
    return this.data[field] ?? (this.parent ? this.parent.resolveData(field) : undefined);
  }
}

export class Compiler {
  constructor(directives = {}, dvars = {}, includes = {}, env = {}) {
    this.directives = directives;
    this.inputs = directives.inputs || { names: {}, types: {} };
    this.outputs = directives.outputs || { names: {}, types: {} };
    this.persist = directives.persist || { names: {}, types: {} };
    this.strict = Boolean(directives.strict);
    this.deltaVars = dvars;
    this.includes = includes;
    this.env = env;

    this.globalScope = new Scope(null);
    this.scope = this.globalScope;
    this.warnings = [];
    this.includeWarnings = Object.create(null);
    this.userFunctions = Object.create(null);
    this.userMethods = Object.create(null);
    this.registeredEvents = Object.create(null);
    this.entryFile = "main.txt"; // how errors call the code itself
    this.include = null;
    this.includeError = false;
  }

  formatTrace(trace) {
    const file = this.include || this.entryFile;
    if (!trace || typeof trace !== "object") return file;
    const line = trace.startLine ?? trace.line ?? trace.first_line;
    const col = trace.startCol ?? trace.col ?? trace.first_col;
    if (line != null && col != null) return `${file}:${line}:${col}`;
    if (line != null) return `${file}:${line}`;
    return file;
  }

  /** A trace for errors while the program runs: it also knows the included file. */
  getPlace(trace) {
    return this.include ? { ...trace, file: this.include } : trace;
  }

  error(message, trace, quickFix = null) {
    const loc = this.formatTrace(trace);
    const err = new Error(`[Compiler Error] ${loc}: ${message}`);
    err.trace = trace;
    err.file = this.include || this.entryFile;
    err.quickFix = quickFix;
    throw err;
  }

  warn(message, trace, quickFix = null) {
    const warnings = this.include ? (this.includeWarnings[this.include] ??= []) : this.warnings;
    warnings.push({ message, trace, quickFix });
  }

  assert(cond, message, trace) {
    if (!cond) this.error(message, trace);
    return cond;
  }

  assertW(cond, message, trace, quickFix = null) {
    if (!cond) this.warn(message, trace, quickFix);
    return cond;
  }

  withScope(fn) {
    const prev = this.scope;
    this.scope = new Scope(prev);
    try {
      return fn(this.scope);
    } finally {
      this.scope = prev;
    }
  }

  isolatedScope(fn) {
    const prev = this.scope;
    this.scope = new Scope(this.globalScope);
    try {
      return fn(this.scope);
    } finally {
      this.scope = prev;
    }
  }

  checkType(token) {
    if (!token) return null;
    const raw = String(token.value);
    const lower = raw.toLowerCase();
    if (lower === "number") return "n";
    if (lower === "void") return null;

    const fallback = {
      string: "s",
      array: "r",
      table: "t",
      vector: "v",
      vector2: "xv2",
      vector4: "xv4",
      angle: "a",
      quaternion: "q",
      complex: "c",
      matrix: "m",
      matrix2: "xm2",
      matrix4: "xm4",
      bone: "b",
      ranger: "xrd",
      wirelink: "xwl",
      gtable: "xgt",
      function: "f",
      entity: "e"
    };
    const map = this.env.types;
    const e2Types = this.env.e2Types;

    const extractId = (val) => {
      if (!val) return null;
      if (typeof val === "string") return val;
      if (Array.isArray(val)) return typeof val[0] === "string" ? val[0] : null;
      if (typeof val === "object") return val.id ?? val.typeId ?? null;
      return null;
    };

    let id = null;
    if (e2Types instanceof Map) {
      id = extractId(e2Types.get(lower) ?? e2Types.get(raw));
    }
    if (!id && map instanceof Map) {
      id = extractId(map.get(raw) ?? map.get(lower) ?? map.get(raw.toUpperCase()));
    } else if (!id && map && typeof map === "object") {
      id = extractId(map[raw] ?? map[lower] ?? map[raw.toUpperCase()]);
    }

    if (!id) {
      id = fallback[lower] ?? null;
    }

    this.assert(id, `Invalid type (${token.value})`, token.trace);
    return normType(id);
  }

  getOperator(variant, types, trace) {
    const funcs = this.env.funcs || {};
    const normTypes = types.map((t) => normType(t));
    const compact = normTypes.join("");
    const comma = normTypes.join(",");

    const entry = funcs[`op:${variant}(${compact})`] || funcs[`op:${variant}(${comma})`];

    if (entry && typeof entry.fn === "function") {
      const legacy = Boolean(entry.attrs?.legacy);
      const add = (entry.cost ?? 2) + (legacy ? 1 : 0);
      this.scope.data.ops += add;
      return {
        fn: entry.fn,
        ret: normType(entry.ret ?? entry.rets ?? "n"),
        legacy,
        isDefault: false
      };
    }
    if (variant === "eq" && normTypes.length === 2 && normTypes[0] === normTypes[1]) {
      this.scope.data.ops += 1;
      return { fn: (_s, a, b) => (a === b ? 1 : 0), ret: "n", legacy: false, isDefault: true };
    }
    this.error(`No such operator: ${variant} (${normTypes.join(", ")})`, trace);
  }

  getUserFunction(name, types, method = null, trace = null) {
    const normMethod = normType(method);
    const table = normMethod
      ? (this.userMethods[normMethod]?.[name] ?? this.userMethods[method]?.[name])
      : this.userFunctions[name];
    if (!table) return null;

    const normTypes = types.map((t) => normType(t));
    const paramSig = normTypes.join("");
    if (table[paramSig]) return { entry: table[paramSig], variadic: false };

    for (let i = normTypes.length; i >= 0; i--) {
      const prefix = normTypes.slice(0, i).join("");
      const arrFn = table[`${prefix}..r`];
      if (arrFn) {
        for (let j = i; j < normTypes.length; j++) {
          if (BLOCKED_ARRAY_TYPES[normTypes[j]]) {
            this.error(`Cannot call variadic array function (${name}) with a ${normTypes[j]} value.`, trace);
          }
        }
        return { entry: arrFn, variadic: true };
      }
      const tblFn = table[`${prefix}..t`];
      if (tblFn) return { entry: tblFn, variadic: true };
    }
    return null;
  }

  getFunction(name, types, method = null, trace = null) {
    const funcs = this.env.funcs || {};
    const normTypes = types.map((t) => normType(t));
    const sigCompact = normTypes.join("");
    const sigComma = normTypes.join(",");

    const candidates = [];
    if (method) {
      const normM = normType(method);
      candidates.push(
        `${name}(${normM}:${sigCompact})`,
        `${name}(${normM}:${sigComma})`,
        `${normM}:${name}(${sigCompact})`
      );
      if (normM !== method) {
        candidates.push(
          `${name}(${method}:${sigCompact})`,
          `${name}(${method}:${sigComma})`,
          `${method}:${name}(${sigCompact})`
        );
      }
    } else {
      candidates.push(`${name}(${sigCompact})`, `${name}(${sigComma})`);
    }

    for (const key of candidates) {
      const entry = funcs[key];
      if (entry && typeof entry.fn === "function") {
        return {
          op: entry.fn,
          ret: entry.ret === undefined ? (entry.rets === undefined ? "n" : entry.rets) : entry.ret,
          args: normTypes,
          cost: entry.cost ?? 1,
          attrs: entry.attrs || {},
          variadic: false,
          userFunction: false
        };
      }
    }

    const user = this.getUserFunction(name, normTypes, method, trace);
    if (user) {
      return {
        ...user.entry,
        variadic: user.variadic,
        userFunction: true
      };
    }

    const prefixes = method
      ? [normType(method), method].filter((v, i, a) => v && a.indexOf(v) === i)
      : [""];

    for (let i = normTypes.length; i >= 0; i--) {
      const sliceCompact = normTypes.slice(0, i).join("");
      const sliceComma = normTypes.slice(0, i).join(",");
      for (const p of prefixes) {
        const varKeys = p
          ? [`${name}(${p}:${sliceCompact}...)`, `${name}(${p}:${sliceComma}...)`]
          : [`${name}(${sliceCompact}...)`, `${name}(${sliceComma}...)`];
        for (const k of varKeys) {
          const varEntry = funcs[k];
          if (varEntry && typeof varEntry.fn === "function") {
            return {
              op: varEntry.fn,
              ret: varEntry.ret ?? varEntry.rets ?? "n",
              args: normTypes,
              cost: varEntry.cost ?? 1,
              attrs: varEntry.attrs || {},
              variadic: true,
              userFunction: false
            };
          }
        }
      }
    }

    return null;
  }

  compileExpr(node) {
    const visitor = CompileVisitors[node.variant];
    this.assert(visitor, `Unsupported expression node: ${node.variant}`, node.trace);
    const [op, ty] = visitor(this, node.trace, node.data, false);
    if (ty == null) {
      if (node.variant === NodeVariant.ExprDynCall) {
        this.error("Cannot use void in expression position ( Did you mean Call()[type] ? )", node.trace);
      }
      this.error("Cannot use void in expression position", node.trace);
    }
    return [op, normType(ty)];
  }

  compileStmt(node) {
    const visitor = CompileVisitors[node.variant];
    this.assert(visitor, `Unsupported statement node: ${node.variant}`, node.trace);
    return visitor(this, node.trace, node.data, true)[0];
  }

  process(ast) {
    mergeIncludeDirectives(this.includes, { inputs: this.inputs, outputs: this.outputs, persist: this.persist });

    const persistMap = getDirectiveMap(this.persist, 3);
    const persistTraces = getDirectiveMap(this.persist, 5);
    for (const [name, type] of Object.entries(persistMap)) {
      this.globalScope.declVar(name, { initialized: false, trace_if_unused: persistTraces[name], type: normType(type) });
    }

    const inputMap = getDirectiveMap(this.inputs, 3);
    const inputTraces = getDirectiveMap(this.inputs, 5);
    for (const [name, type] of Object.entries(inputMap)) {
      this.globalScope.declVar(name, { initialized: true, trace_if_unused: inputTraces[name], type: normType(type) });
    }

    const outputMap = getDirectiveMap(this.outputs, 3);
    for (const [name, type] of Object.entries(outputMap)) {
      this.globalScope.declVar(name, { initialized: false, type: normType(type) });
    }

    return this.compileStmt(ast);
  }
}

function infix(self, trace, [lhsNode, opTok, rhsNode]) {
  const [lhs, lhsTy] = self.compileExpr(lhsNode);
  const [rhs, rhsTy] = self.compileExpr(rhsNode);
  const opName = String(OperatorNames[opTok] || "").toLowerCase();
  const { fn, ret, legacy } = self.getOperator(opName, [lhsTy, rhsTy], trace);
  if (legacy) {
    const largs = [{}, [lhs], [rhs], [lhsTy, rhsTy]];
    return [(state) => fn(state, largs), ret];
  }
  return [(state) => fn(state, lhs(state), rhs(state)), ret];
}

const CompileVisitors = {
  [NodeVariant.Block](self, trace, nodes) {
    const stmts = [];
    const traces = [];
    for (const node of nodes) {
      if (self.scope.data.dead) {
        self.warn("Unreachable code detected", node.trace, [{ replace: "", at: node.trace }]);
        break;
      }
      const fn = self.compileStmt(node);
      if (typeof fn === "function") {
        stmts.push(fn);
        traces.push(self.getPlace(node.trace));
        if (
          node.isExpr() &&
          node.variant !== NodeVariant.ExprDynCall &&
          node.variant !== NodeVariant.ExprCall &&
          node.variant !== NodeVariant.ExprMethodCall
        ) {
          self.warn("This expression has no effect", node.trace, [{ replace: "", at: node.trace }]);
        }
      }
    }

    for (const [name, info] of Object.entries(self.scope.vars)) {
      if (name !== "_" && info.trace_if_unused) {
        self.warn(`Unused variable: ${name}`, info.trace_if_unused);
      }
    }

    const cost = self.scope.data.ops;
    self.scope.data.ops = 0;
    if (traces.length === 0) traces.push(self.getPlace(trace)); // all of the cost is charged at the start
    const inLoop = Boolean(self.scope.resolveData("loop") || self.scope.resolveData("switch_case"));
    const inFn = Boolean(self.scope.resolveData("function"));

    const [firstTrace] = traces;
    if (stmts.length <= 1) { // most blocks are like this, and nothing can stop them half way
      const run = stmts[0] ?? (() => {});
      return [(state) => {
        state.trace = firstTrace;
        if (cost > 0) state.addPrf(cost);
        run(state);
      }, null];
    }

    if (inLoop) {
      return [(state) => {
        state.trace = firstTrace;
        if (cost > 0) state.addPrf(cost);
        for (let i = 0; i < stmts.length; i++) {
          state.trace = traces[i];
          stmts[i](state);
          if (state.__break__ || state.__continue__ || state.__return__) break;
        }
      }, null];
    }

    if (inFn) {
      return [(state) => {
        state.trace = firstTrace;
        if (cost > 0) state.addPrf(cost);
        for (let i = 0; i < stmts.length; i++) {
          state.trace = traces[i];
          stmts[i](state);
          if (state.__return__) break;
        }
      }, null];
    }

    return [(state) => {
      state.trace = firstTrace;
      if (cost > 0) state.addPrf(cost);
      for (let i = 0; i < stmts.length; i++) {
        state.trace = traces[i];
        stmts[i](state);
      }
    }, null];
  },

  [NodeVariant.If](self, trace, chain) {
    let dead = true;
    let hasElse = false;
    const compiledChain = chain.map(([condNode, blkNode]) => {
      let condFn = null;
      let blkFn = null;
      self.withScope((scope) => {
        if (condNode) {
          const [exprFn, exprTy] = self.compileExpr(condNode);
          if (exprTy === "n") {
            condFn = exprFn;
          } else {
            const { fn: isOp } = self.getOperator("is", [exprTy], trace);
            condFn = (state) => isOp(state, exprFn(state));
          }
          // The block charges for the condition too, so everything of it has to be known before
          blkFn = self.compileStmt(blkNode);
          dead = dead && scope.data.dead;
        } else {
          blkFn = self.compileStmt(blkNode);
          dead = dead && scope.data.dead;
          hasElse = true;
        }
      });
      return [condFn, blkFn];
    });

    if (hasElse && dead) self.scope.data.dead = "ret";

    return [(state) => {
      for (const [condFn, blkFn] of compiledChain) {
        if (!condFn || condFn(state) !== 0) {
          state.pushScope();
          if (typeof blkFn === "function") blkFn(state);
          state.popScope();
          break;
        }
      }
    }, null];
  },

  [NodeVariant.While](self, trace, [condNode, blkNode, isDoWhile]) {
    let condFn;
    let blkFn;
    self.withScope((s) => {
      s.data.loop = true;
      [condFn] = self.compileExpr(condNode);
      blkFn = self.compileStmt(blkNode);
    });
    const spot = { kind: "loop", trace: self.getPlace(trace) };

    return [(state) => {
      state.enter(spot);
      state.pushScope();
      if (isDoWhile) {
        do {
          state.addPrf(1 / 20);
          if (typeof blkFn === "function") blkFn(state);
          if (state.__break__) { state.__break__ = false; break; }
          if (state.__return__) break;
          if (state.__continue__) state.__continue__ = false;
          state.trace = spot.trace;
        } while (condFn(state) !== 0);
      } else {
        while (condFn(state) !== 0) {
          state.addPrf(1 / 20);
          if (typeof blkFn === "function") blkFn(state);
          if (state.__break__) { state.__break__ = false; break; }
          if (state.__return__) break;
          if (state.__continue__) state.__continue__ = false;
          state.trace = spot.trace;
        }
      }
      state.popScope();
      state.leave();
    }, null];
  },

  [NodeVariant.For](self, trace, [varTok, startNode, stopNode, stepNode, blkNode]) {
    const [startFn] = self.compileExpr(startNode);
    const [stopFn] = self.compileExpr(stopNode);
    const stepFn = stepNode ? self.compileExpr(stepNode)[0] : null;
    const blkFn = self.withScope((s) => {
      s.data.loop = true;
      s.declVar(varTok.value, { type: "n", initialized: true, const: false, trace_if_unused: varTok.trace });
      return self.compileStmt(blkNode);
    });
    const name = varTok.value;
    const spot = { kind: "loop", trace: self.getPlace(trace) };

    return [(state) => {
      state.enter(spot);
      state.pushScope();
      const step = stepFn ? stepFn(state) : 1;
      const scope = state.Scope;
      for (let i = startFn(state); step > 0 ? i <= stopFn(state) : i >= stopFn(state); i += step) {
        state.addPrf(1 / 20);
        if (name !== "_") scope[name] = i;
        if (typeof blkFn === "function") blkFn(state);
        if (state.__break__) { state.__break__ = false; break; }
        if (state.__return__) break;
        if (state.__continue__) state.__continue__ = false;
        state.trace = spot.trace;
      }
      state.popScope();
      state.leave();
    }, null];
  },

  [NodeVariant.Foreach](self, trace, [keyTok, keyTypeTok, valTok, valTypeTok, iterNode, blkNode]) {
    let keyTy = keyTypeTok ? self.checkType(keyTypeTok) : null;
    const valTy = self.checkType(valTypeTok);
    const [iterFn, iterTy] = self.compileExpr(iterNode);

    if (!keyTy) {
      if (iterTy === "t") {
        self.warn("This key will default to type (string). Annotate it with :string or :number", keyTok.trace);
        keyTy = "s";
      } else {
        self.warn("This key will default to type (number). Annotate it with :number / :type", keyTok.trace);
        keyTy = "n";
      }
    }

    let blkFn;
    const cost = 1 / 15;
    self.withScope((s) => {
      s.data.loop = true;
      s.declVar(keyTok.value, { type: keyTy, initialized: true, trace_if_unused: keyTok.trace });
      s.declVar(valTok.value, { type: valTy, initialized: true, trace_if_unused: valTok.trace });
      blkFn = self.compileStmt(blkNode);
    });

    const { fn: intoIter } = self.getOperator("iter", [keyTy, valTy, "=", iterTy], trace);
    const keyName = keyTok.value;
    const valName = valTok.value;
    const spot = { kind: "loop", trace: self.getPlace(trace) };

    return [(state) => {
      const iter = intoIter(state, iterFn(state));
      state.enter(spot);
      state.pushScope();
      const scope = state.Scope;
      for (const pair of iter()) {
        state.addPrf(cost);
        if (keyName !== "_") scope[keyName] = pair[0];
        scope[valName] = pair[1];
        if (typeof blkFn === "function") blkFn(state);
        if (state.__break__) { state.__break__ = false; break; }
        if (state.__return__) break;
        if (state.__continue__) state.__continue__ = false;
        state.trace = spot.trace;
      }
      state.popScope();
      state.leave();
    }, null];
  },

  [NodeVariant.Switch](self, _trace, [exprNode, casesData, defaultNode]) {
    const [exprFn, exprTy] = self.compileExpr(exprNode);
    let dead = true;

    const cases = casesData.map(([condNode, blkNode]) => {
      const [condFn, condTy] = self.compileExpr(condNode);
      let blkFn;
      self.withScope((s) => {
        s.data.switch_case = true;
        blkFn = self.compileStmt(blkNode);
        dead = dead && s.data.dead === "ret";
      });
      const { fn: eqOp } = self.getOperator("eq", [exprTy, condTy], condNode.trace);
      return [(state, val) => eqOp(state, condFn(state), val), blkFn];
    });

    let defaultFn = null;
    if (defaultNode) {
      self.withScope((s) => {
        s.data.switch_case = true;
        defaultFn = self.compileStmt(defaultNode);
        dead = dead && s.data.dead === "ret";
      });
    }

    if (dead && defaultFn) self.scope.data.dead = true;

    return [(state) => {
      const val = exprFn(state);
      state.pushScope();
      switchBlock: {
        for (let i = 0; i < cases.length; i++) {
          if (cases[i][0](state, val) !== 0) {
            for (let j = i; j < cases.length; j++) {
              if (typeof cases[j][1] === "function") cases[j][1](state);
              if (state.__break__) { state.__break__ = false; break switchBlock; }
              if (state.__return__) break switchBlock;
            }
            break;
          }
        }
        if (typeof defaultFn === "function") {
          defaultFn(state);
          state.__break__ = false;
        }
      }
      state.popScope();
    }, null];
  },

  [NodeVariant.Try](self, _trace, [tryBlockNode, errVarTok, errTypeTok, catchBlockNode]) {
    let tryBlock;
    self.withScope(() => {
      tryBlock = self.compileStmt(tryBlockNode);
    });

    if (errTypeTok) {
      self.assert(errTypeTok.value === "string", "Error type can only be string, for now", errTypeTok.trace);
    } else {
      self.warn("You should explicitly annotate the error type as :string", errVarTok.trace, [
        { replace: `${errVarTok.value}:string`, at: errVarTok.trace }
      ]);
    }

    let catchBlock;
    self.withScope((s) => {
      s.declVar(errVarTok.value, { type: "s", initialized: true, trace_if_unused: errVarTok.trace });
      catchBlock = self.compileStmt(catchBlockNode);
    });

    self.scope.data.ops += 5;
    const errName = errVarTok.value;

    return [(state) => {
      const savedScope = state.Scope;
      const savedScopeId = state.ScopeID;
      const { frames: { length: depth }, trace } = state;
      state.pushScope();
      try {
        if (typeof tryBlock === "function") tryBlock(state);
        state.popScope();
      } catch (err) {
        state.Scope = savedScope;
        state.ScopeID = savedScopeId;
        const [catchable, msg] = unpackException(err);
        if (!catchable) throw err;
        state.unwind(depth, trace);
        state.pushScope();
        state.Scope[errName] = typeof msg === "string" ? msg : "";
        if (typeof catchBlock === "function") catchBlock(state);
        state.popScope();
      }
    }, null];
  },

  [NodeVariant.Function](self, trace, [retTypeTok, metaTypeTok, nameTok, params, blkNode]) {
    const returnType = retTypeTok ? self.checkType(retTypeTok) : null;
    const metaType = metaTypeTok
      ? self.assert(self.checkType(metaTypeTok), "Cannot use void as meta type", trace)
      : null;

    const paramTypes = [];
    const paramNames = [];
    let variadicIdx = null;
    let variadicTy = null;

    if (Array.isArray(params)) {
      const seen = new Set();
      params.forEach((param, i) => {
        if (param.type) {
          const t = self.assert(self.checkType(param.type), "Cannot use void as parameter type", param.name.trace);
          if (param.variadic) {
            self.assert(t === "r" || t === "t", "Variadic parameter must be of type array or table", param.type.trace);
            variadicIdx = i;
            variadicTy = t;
          }
          paramTypes[i] = t;
        } else if (param.variadic) {
          self.error("Variadic parameter requires explicit type", param.name.trace);
        } else {
          paramTypes[i] = "n";
          self.warn("Use of implicit parameter type is deprecated (add :number)", param.name.trace, [
            { replace: `${param.name.value}:number`, at: param.name.trace }
          ]);
        }

        const pName = param.name.value;
        if (pName !== "_" && seen.has(pName)) {
          self.error(`Variable '${pName}' is already used as a parameter`, param.name.trace);
        }
        paramNames[i] = pName;
        seen.add(pName);
      });
    }

    if (self.strict && !(self.scope.isGlobal() || (self.include && self.scope.depth() === 1))) {
      self.warn("Functions should be in the top scope, nesting them does nothing", trace);
    }

    const existingFn = self.getFunction(nameTok.value, paramTypes, metaType, nameTok.trace);
    if (existingFn) {
      if (!existingFn.userFunction) {
        if (!existingFn.variadic || variadicIdx === 0) {
          self.error(
            `Cannot overwrite existing function: ${metaType ? `${metaType}:` : ""}${nameTok.value}(${(existingFn.args || []).join(", ")})`,
            nameTok.trace
          );
        }
      } else {
        if (returnType) {
          self.assert(existingFn.ret === returnType, "Cannot override with differing return type", trace);
        } else {
          self.assert(existingFn.ret == null, "Cannot override function returning void with differing return type", trace);
        }
        if (!self.strict) {
          self.warn("Do not override functions. This is a hard error with @strict.", trace);
        } else {
          self.error(`Cannot override existing function '${nameTok.value}'`, trace);
        }
      }
    }

    const baseSig = variadicTy
      ? `${paramTypes.slice(0, -1).join("")}..${variadicTy}`
      : paramTypes.join("");

    const fnEntry = {
      args: [...paramTypes],
      ret: returnType,
      meta: metaType,
      cost: variadicTy ? 10 : 5 + (self.strict ? 0 : 3),
      attrs: {},
      op: null
    };

    const callNames = [...paramNames];
    const callTypes = [...paramTypes];

    if (metaType) {
      self.userMethods[metaType] = self.userMethods[metaType] || Object.create(null);
      self.userMethods[metaType][nameTok.value] = self.userMethods[metaType][nameTok.value] || Object.create(null);
      if (variadicTy) {
        const opposite = variadicTy === "r" ? "t" : "r";
        if (self.userMethods[metaType][nameTok.value][`${paramTypes.slice(0, -1).join("")}..${opposite}`]) {
          self.error(`Cannot override variadic ${opposite} function with variadic ${variadicTy} function to avoid ambiguity.`, trace);
        }
      }
      self.userMethods[metaType][nameTok.value][baseSig] = fnEntry;
      callNames.unshift("This");
      callTypes.unshift(metaType);
    } else {
      self.userFunctions[nameTok.value] = self.userFunctions[nameTok.value] || Object.create(null);
      if (variadicTy) {
        const opposite = variadicTy === "r" ? "t" : "r";
        if (self.userFunctions[nameTok.value][`${paramTypes.slice(0, -1).join("")}..${opposite}`]) {
          self.error(`Cannot override variadic ${opposite} function with variadic ${variadicTy} function to avoid ambiguity.`, trace);
        }
      }
      self.userFunctions[nameTok.value][baseSig] = fnEntry;
    }

    const spot = { kind: "function", name: `${metaType ? `${metaTypeTok.value}:` : ""}${nameTok.value}`, trace: self.getPlace(trace) };
    let blockFn;
    if (variadicTy) {
      const last = callTypes.length - 1;
      if (variadicTy === "r") {
        fnEntry.op = (state, args = []) => {
          const savedScopes = state.Scopes;
          const savedScope = state.Scope;
          const savedScopeId = state.ScopeID;
          const scope = Object.create(null);
          state.Scopes = [state.GlobalScope, scope];
          state.Scope = scope;
          state.ScopeID = 1;

          for (let i = 0; i < last; i++) scope[callNames[i]] = args[i];
          const arr = [];
          for (let i = last; i < args.length; i++) {
            arr[i - last + 1] = args[i];
          }
          scope[callNames[last]] = arr;
          try {
            state.enter(spot);
            if (typeof blockFn === "function") blockFn(state);
            state.leave();
            return state.__returnval__;
          } finally {
            state.Scopes = savedScopes;
            state.Scope = savedScope;
            state.ScopeID = savedScopeId;
            state.__return__ = false;
            state.__returnval__ = undefined;
          }
        };
      } else {
        fnEntry.op = (state, args = [], argTypes = []) => {
          const savedScopes = state.Scopes;
          const savedScope = state.Scope;
          const savedScopeId = state.ScopeID;
          const scope = Object.create(null);
          state.Scopes = [state.GlobalScope, scope];
          state.Scope = scope;
          state.ScopeID = 1;

          for (let i = 0; i < last; i++) scope[callNames[i]] = args[i];
          const n = {};
          const ntypes = {};
          const offset = metaType ? 1 : 0;
          for (let i = last; i < args.length; i++) {
            n[i - last + 1] = args[i];
            ntypes[i - last + 1] = argTypes[i - offset];
          }
          scope[callNames[last]] = { s: {}, stypes: {}, n, ntypes, size: args.length - last };
          try {
            state.enter(spot);
            if (typeof blockFn === "function") blockFn(state);
            state.leave();
            return state.__returnval__;
          } finally {
            state.Scopes = savedScopes;
            state.Scope = savedScope;
            state.ScopeID = savedScopeId;
            state.__return__ = false;
            state.__returnval__ = undefined;
          }
        };
      }
    } else {
      fnEntry.op = (state, args = []) => {
        const savedScopes = state.Scopes;
        const savedScope = state.Scope;
        const savedScopeId = state.ScopeID;
        const scope = Object.create(null);
        state.Scopes = [state.GlobalScope, scope];
        state.Scope = scope;
        state.ScopeID = 1;

        for (let i = 0; i < callNames.length; i++) scope[callNames[i]] = args[i];
        try {
          state.enter(spot);
          if (typeof blockFn === "function") blockFn(state);
          state.leave();
          return state.__returnval__;
        } finally {
          state.Scopes = savedScopes;
          state.Scope = savedScope;
          state.ScopeID = savedScopeId;
          state.__return__ = false;
          state.__returnval__ = undefined;
        }
      };
    }

    self.isolatedScope((s) => {
      for (let i = 0; i < callTypes.length; i++) {
        s.declVar(callNames[i], {
          type: callTypes[i],
          initialized: true,
          trace_if_unused: params?.[i]?.name?.trace || trace
        });
      }
      s.data.function = [nameTok.value, fnEntry];
      blockFn = self.compileStmt(blkNode);
      if (returnType) {
        self.assert(s.data.dead, `This function marked to return '${retTypeTok.value}' must return a value`, retTypeTok.trace);
      }
    });

    const finalRet = returnType ?? fnEntry.ret ?? null;
    if (returnType) {
      self.assert(fnEntry.ret === returnType, `Function ${nameTok.value} expects to return type (${returnType}) but got type (${fnEntry.ret || "void"})`, trace);
    }
    fnEntry.ret = finalRet;

    const sig = `${nameTok.value}(${metaType ? `${metaType}:` : ""}${baseSig})`;
    if (!self.strict) {
      return [(state) => {
        state.funcs[sig] = fnEntry.op;
        state.funcs_ret[sig] = finalRet;
      }, null];
    }
    return [null, null];
  },

  [NodeVariant.Include](self, trace, path) {
    const resolvedKey = normalizeIncludeKey(path) || path;
    const include = resolveIncludeEntry(self.includes, path);
    self.assert(include && include[0], `Problem including file '${path}'`, trace);

    if (!include[1]) {
      include[1] = true;
      if (include[2]) {
        for (const v of Object.keys(include[2])) self.deltaVars[v] = true;
      }

      const prevFile = self.include;
      self.include = resolvedKey;
      self.includeWarnings[resolvedKey] = [];
      let scriptFn;
      try {
        scriptFn = self.isolatedScope(() => self.compileStmt(include[0]));
      } catch (err) {
        const reason = err?.message || String(err);
        if (!self.includeError) {
          self.includeError = true;
          self.include = prevFile; // the line with the #include is there
          self.error(`include '${path}' -> ${reason}`, trace);
        }
        throw err;
      } finally {
        self.include = prevFile;
      }
      const nwarns = self.includeWarnings[resolvedKey].length;
      if (nwarns !== 0) self.warn(`include '${path}' has ${nwarns} warning(s).`, trace);
      include[1] = typeof scriptFn === "function" ? scriptFn : null;
    }

    const fn = typeof include[1] === "function" ? include[1] : null;
    return [(state) => {
      if (!fn) return;
      const savedScopes = state.Scopes;
      const savedScope = state.Scope;
      const savedScopeId = state.ScopeID;
      const scope = Object.create(null);
      state.Scopes = [state.GlobalScope, scope];
      state.Scope = scope;
      state.ScopeID = 1;
      try {
        fn(state);
      } finally {
        state.Scopes = savedScopes;
        state.Scope = savedScope;
        state.ScopeID = savedScopeId;
      }
    }, null];
  },

  [NodeVariant.Event](self, trace, [nameTok, params, blkNode]) {
    self.assertW(
      self.scope.isGlobal() || (self.include && self.scope.depth() === 1),
      "Events cannot be nested inside of statements, they are compile time constructs. This will become a hard error in the future!",
      trace
    );
    const eventSpec = self.env.events?.[nameTok.value];
    self.assert(eventSpec, `No such event exists: '${nameTok.value}'`, trace);
    const normParams = params.map((p) => {
      const ty = p.type ? self.checkType(p.type) : "n";
      if (!p.type) {
        self.warn("Use of implicit parameter type is deprecated", p.name.trace, [
          { replace: `${p.name.value}:number`, at: p.name.trace }
        ]);
      }
      return [p.name.value, ty, p.name.trace];
    });

    if (Array.isArray(eventSpec.args)) {
      if (normParams.length > eventSpec.args.length) {
        const extra = normParams.slice(eventSpec.args.length).map(([, t]) => t);
        self.error(`Event '${nameTok.value}' does not take arguments (${extra.join(", ")})`, trace);
      }
      eventSpec.args.forEach((arg, idx) => {
        const expectedType = typeof arg === "object" ? arg.type : arg;
        if (!normParams[idx]) {
          self.error(`Event '${nameTok.value}' missing argument #${idx + 1} of type ${String(expectedType)}`, trace);
        }
        if (expectedType && expectedType !== normParams[idx][1]) {
          self.error(`Mismatched event argument: ${expectedType} vs ${normParams[idx][1]}`, trace);
        }
      });
    }

    const key = self.include || "__main__";
    self.registeredEvents[nameTok.value] = self.registeredEvents[nameTok.value] || Object.create(null);
    if (self.registeredEvents[nameTok.value][key]) {
      self.error("You can only register one event callback per file", trace);
    }

    let blockFn;
    self.isolatedScope((s) => {
      for (const [pName, pType, pTrace] of normParams) {
        s.declVar(pName, { type: pType, initialized: true, trace_if_unused: pTrace });
      }
      blockFn = self.compileStmt(blkNode);
    });

    const spot = { kind: "event", name: nameTok.value, trace: self.getPlace(trace) };
    self.registeredEvents[nameTok.value][key] = (state, args = []) => {
      const savedScopes = state.Scopes;
      const savedScope = state.Scope;
      const savedScopeId = state.ScopeID;
      const scope = Object.create(null);
      state.Scopes = [state.GlobalScope, scope];
      state.Scope = scope;
      state.ScopeID = 1;
      for (let i = 0; i < normParams.length; i++) scope[normParams[i][0]] = args[i];
      try {
        state.enter(spot);
        if (typeof blockFn === "function") blockFn(state);
        state.leave();
      } finally {
        state.Scopes = savedScopes;
        state.Scope = savedScope;
        state.ScopeID = savedScopeId;
      }
    };
    return [null, null];
  },

  [NodeVariant.Break](self) {
    self.scope.data.dead = true;
    return [(state) => { state.__break__ = true; }, null];
  },

  [NodeVariant.Continue](self) {
    self.scope.data.dead = true;
    return [(state) => { state.__continue__ = true; }, null];
  },

  [NodeVariant.Return](self, trace, exprNode) {
    const fnPair = self.scope.resolveData("function");
    self.assert(fnPair, "Cannot use `return` outside of a function", trace);
    self.scope.data.dead = "ret";

    const [fnName, fnEntry] = fnPair;
    let retvalFn = null;
    let retTy = null;
    if (exprNode) [retvalFn, retTy] = self.compileExpr(exprNode);

    if (fnEntry.ret) {
      self.assert(fnEntry.ret === retTy, `Function ${fnName} expects return type (${fnEntry.ret}) but was given (${retTy || "void"})`, trace);
    } else {
      fnEntry.ret = retTy;
    }

    if (retTy) {
      return [(state) => {
        state.__returnval__ = retvalFn(state);
        state.__return__ = true;
      }, null];
    }
    return [(state) => {
      state.__returnval__ = undefined;
      state.__return__ = true;
    }, null];
  },

  [NodeVariant.Assignment](self, trace, [isLocal, targets, valNode]) {
    const [valFn, rawValTy] = self.compileExpr(valNode);
    const valTy = normType(rawValTy);

    if (isLocal) {
      const varName = targets[0][0].value;
      self.assertW(!self.scope.vars[varName], `Do not redeclare existing variable ${varName}`, trace);
      self.assert(!self.scope.vars[varName]?.const, "Cannot redeclare constant variable", trace);
      self.scope.declVar(varName, { initialized: true, trace_if_unused: targets[0][0].trace, type: valTy });
      const depth = self.scope.depth();
      if (depth === 0) {
        const setter = compileGlobalSetter(self, varName);
        return [(state) => setter(state, valFn(state)), null];
      }
      return [(state) => { state.Scopes[depth][varName] = valFn(state); }, null];
    }

    const setters = targets.map(([varTok, indices = [], targetTrace = trace]) => {
      const varName = varTok.value;
      const existing = self.scope.lookupVar(varName);

      if (existing) {
        let exprTy = normType(existing.type);
        if (indices.length > 0) {
          existing.trace_if_unused = null;
          const idxCopy = [...indices];
          const setter = idxCopy.pop();
          const depth = existing.depth;
          let chainFn = (state) => state.Scopes[depth][varName];

          for (const index of idxCopy) {
            const [keyFn, rawKeyTy] = self.compileExpr(index[0]);
            const keyTy = normType(rawKeyTy);
            const typeTok = index[1];
            const idxTrace = index[2] || targetTrace;
            const opSpec = typeTok
              ? self.getOperator("indexget", [exprTy, keyTy, self.checkType(typeTok)], idxTrace)
              : self.getOperator("indexget", [exprTy, keyTy], idxTrace);
            exprTy = normType(opSpec.ret);
            const prevFn = chainFn;
            chainFn = (state) => opSpec.fn(state, prevFn(state), keyFn(state));
          }

          const [keyFn, rawKeyTy] = self.compileExpr(setter[0]);
          const keyTy = normType(rawKeyTy);
          const setterTypeTok = setter[1];
          const setterTrace = setter[2] || targetTrace;
          const opSpec = setterTypeTok
            ? (() => {
                const ty = self.checkType(setterTypeTok);
                self.assert(ty === valTy, `Cannot assign type ${valTy} to object expecting ${ty}`, targetTrace);
                return self.getOperator("indexset", [exprTy, keyTy, ty], setterTrace);
              })()
            : self.getOperator("indexset", [exprTy, keyTy, valTy], setterTrace);

          return (state, v) => opSpec.fn(state, chainFn(state), keyFn(state), v);
        }

        self.assert(normType(existing.type) === valTy, `Cannot assign type (${valTy}) to variable of type (${existing.type})`, targetTrace);
        self.assert(!existing.const, `Cannot assign to constant variable ${varName}`, targetTrace);
        existing.initialized = true;
        const depth = existing.depth;

        if (depth === 0) return compileGlobalSetter(self, varName);
        return (state, v) => { state.Scopes[depth][varName] = v; };
      }

      self.assert(indices.length === 0, `Variable (${varName}) does not exist`, targetTrace);
      self.globalScope.declVar(varName, { type: valTy, initialized: true, trace_if_unused: self.getPlace(targetTrace) }); // the warning comes at the end of the main code
      return compileGlobalSetter(self, varName);
    });

    return [(state) => {
      const val = valFn(state);
      for (const set of setters) set(state, val);
    }, null];
  },

  [NodeVariant.Const](self, trace, [nameTok, exprNode]) {
    const [exprFn, exprTy] = self.compileExpr(exprNode);
    self.assert(!self.scope.vars[nameTok.value], `Cannot redeclare existing variable ${nameTok.value}`, trace);
    self.scope.declVar(nameTok.value, { type: exprTy, initialized: true, const: true, trace_if_unused: nameTok.trace });
    const depth = self.scope.depth();
    if (depth === 0) {
      return [(state) => { state.GlobalScope[nameTok.value] = exprFn(state); }, null];
    }
    return [(state) => { state.Scopes[depth][nameTok.value] = exprFn(state); }, null];
  },

  [NodeVariant.Increment](self, trace, varTok) {
    const one = new Node(NodeVariant.ExprLiteral, ["n", 1], trace);
    const varExpr = new Node(NodeVariant.ExprIdent, varTok, varTok.trace);
    const result = new Node(NodeVariant.ExprArithmetic, [varExpr, Operator.Add, one], trace);
    return [self.compileStmt(
      new Node(NodeVariant.Assignment, [false, [[varTok, [], trace]], result], trace)
    ), null];
  },

  [NodeVariant.Decrement](self, trace, varTok) {
    const one = new Node(NodeVariant.ExprLiteral, ["n", 1], trace);
    const varExpr = new Node(NodeVariant.ExprIdent, varTok, varTok.trace);
    const result = new Node(NodeVariant.ExprArithmetic, [varExpr, Operator.Sub, one], trace);
    return [self.compileStmt(
      new Node(NodeVariant.Assignment, [false, [[varTok, [], trace]], result], trace)
    ), null];
  },

  [NodeVariant.CompoundArithmetic](self, trace, [varTok, arithOp, rhsNode]) {
    const result = new Node(
      NodeVariant.ExprArithmetic,
      [new Node(NodeVariant.ExprIdent, varTok, varTok.trace), arithOp, rhsNode],
      trace
    );
    return [self.compileStmt(
      new Node(NodeVariant.Assignment, [false, [[varTok, [], trace]], result], trace)
    ), null];
  },

  [NodeVariant.ExprDefault](self, trace, [condNode, fallbackNode]) {
    const [condFn, condTy] = self.compileExpr(condNode);
    const [fbFn, fbTy] = self.compileExpr(fallbackNode);
    self.assert(condTy === fbTy, "Cannot use default (?:) operator with differing types", trace);
    const { fn: isOp } = self.getOperator("is", [condTy], trace);
    return [(state) => {
      const val = condFn(state);
      return isOp(state, val) !== 0 ? val : fbFn(state);
    }, condTy];
  },

  [NodeVariant.ExprTernary](self, trace, [condNode, ifTrueNode, ifFalseNode]) {
    const [condFn, condTy] = self.compileExpr(condNode);
    const [ifTrueFn, ifTrueTy] = self.compileExpr(ifTrueNode);
    const [ifFalseFn, ifFalseTy] = self.compileExpr(ifFalseNode);
    self.assert(ifTrueTy === ifFalseTy, "Cannot use ternary (A ? B : C) operator with differing types", trace);
    const { fn: isOp } = self.getOperator("is", [condTy], trace);
    return [(state) => (isOp(state, condFn(state)) !== 0 ? ifTrueFn(state) : ifFalseFn(state)), ifTrueTy];
  },

  [NodeVariant.ExprLiteral](self, _trace, [ty, val]) {
    self.scope.data.ops += 0.125;
    if (ty === "q" && Array.isArray(val)) {
      const qFn = self.getFunction("quat", ["n", "n", "n", "n"]);
      if (qFn) {
        return [() => qFn.op(null, [val[0], val[1], val[2], val[3]], ["n", "n", "n", "n"]), "q"];
      }
    }
    if (ty === "c" && Array.isArray(val)) {
      return [() => [val[0], val[1]], "c"];
    }
    return [() => val, normType(ty)];
  },

  [NodeVariant.ExprIdent](self, trace, tok) {
    const info = self.assert(self.scope.lookupVar(tok.value), `Undefined variable (${tok.value})`, trace);
    info.trace_if_unused = null;
    self.assertW(info.initialized, `Use of variable [${tok.value}] before initialization`, trace);
    self.scope.data.ops += 0.25;
    const depth = info.depth;
    const name = tok.value;
    return [(state) => state.Scopes[depth][name], normType(info.type)];
  },

  [NodeVariant.ExprConstant](self, trace, tok) {
    const constants = self.env.constants || {};
    const entry = self.assert(
      Object.prototype.hasOwnProperty.call(constants, tok.value) ? constants[tok.value] : null,
      `Invalid constant: ${tok.value}`,
      trace
    );
    const { value } = entry;
    const ty = typeof value;
    if (value === null) return self.compileExpr(new Node(NodeVariant.ExprLiteral, ["e", null], trace));
    if (ty === "number") return self.compileExpr(new Node(NodeVariant.ExprLiteral, ["n", value], trace));
    if (ty === "string") return self.compileExpr(new Node(NodeVariant.ExprLiteral, ["s", value], trace));

    if (value && typeof value === "object") {
      if (Array.isArray(value)) {
        const out = value.map((item) => {
          const itemTy = typeof item;
          if (itemTy === "number") return new Node(NodeVariant.ExprLiteral, ["n", item], trace);
          if (itemTy === "string") return new Node(NodeVariant.ExprLiteral, ["s", item], trace);
          if (item && typeof item === "object" && "x" in item && "y" in item && "z" in item) {
            const fnName = item.kind === "angle" || "p" in item ? "ang" : "vec";
            return buildConstantCall(fnName, item.x, item.y, item.z, trace);
          }
          if (item === null) return new Node(NodeVariant.ExprLiteral, ["e", null], trace);
          self.error(`Constant ${tok.value} has invalid data type`, trace);
        });
        return self.compileExpr(new Node(NodeVariant.ExprArray, out, trace));
      }

      if ("x" in value && "y" in value && "z" in value && self.getFunction("vec", ["n", "n", "n"])) {
        return self.compileExpr(buildConstantCall("vec", value.x, value.y, value.z, trace));
      }
      if ("p" in value && "y" in value && "r" in value && self.getFunction("ang", ["n", "n", "n"])) {
        return self.compileExpr(buildConstantCall("ang", value.p, value.y, value.r, trace));
      }
    }

    self.error(`Constant ${tok.value} has invalid data type`, trace);
  },

  [NodeVariant.ExprArray](self, trace, data) {
    if (!data || data.length === 0) return [() => [], "r"];
    if (Array.isArray(data[0])) {
      const pairs = data.map(([kNode, vNode]) => {
        const [kFn, kTy] = self.compileExpr(kNode);
        self.assert(kTy === "n", `Cannot use type ${kTy} as array key`, kNode.trace);
        const [vFn, vTy] = self.compileExpr(vNode);
        self.assert(!BLOCKED_ARRAY_TYPES[vTy], `Cannot use type ${vTy} as array value`, vNode.trace);
        return [kFn, vFn];
      });
      return [(state) => {
        const arr = [];
        for (const [kFn, vFn] of pairs) {
          state.spendPrf(1);
          const key = Math.trunc(Number(kFn(state)));
          arr[key] = vFn(state);
        }
        return arr;
      }, "r"];
    }
    const items = data.map((node) => {
      const [fn, ty] = self.compileExpr(node);
      self.assert(!BLOCKED_ARRAY_TYPES[ty], `Cannot use type ${ty} as array value`, trace);
      return fn;
    });
    return [(state) => {
      const arr = [];
      for (let i = 0; i < items.length; i++) {
        state.spendPrf(1);
        arr[i + 1] = items[i](state);
      }
      return arr;
    }, "r"];
  },

  [NodeVariant.ExprTable](self, trace, data) {
    if (!data || data.length === 0) return [createE2Table, "t"];
    if (Array.isArray(data[0])) {
      const strings = [];
      const numbers = [];
      for (const [kNode, vNode] of data) {
        const [kFn, kTy] = self.compileExpr(kNode);
        const [vFn, vTy] = self.compileExpr(vNode);
        if (kTy === "s") strings.push([kFn, vFn, vTy]);
        else if (kTy === "n") numbers.push([kFn, vFn, vTy]);
        else self.error(`Cannot use type ${kTy} as table key`, kNode.trace);
      }
      return [(state) => {
        const ret = createE2Table();
        for (const [kFn, vFn, vTy] of strings) {
          state.spendPrf(1);
          const k = kFn(state);
          ret.s[k] = vFn(state);
          ret.stypes[k] = vTy;
        }
        for (const [kFn, vFn, vTy] of numbers) {
          state.spendPrf(1);
          const k = kFn(state);
          ret.n[k] = vFn(state);
          ret.ntypes[k] = vTy;
        }
        ret.size = data.length;
        return ret;
      }, "t"];
    }
    const items = data.map((node) => self.compileExpr(node));
    return [(state) => {
      const ret = createE2Table();
      items.forEach(([fn, ty], i) => {
        state.spendPrf(1);
        ret.n[i + 1] = fn(state);
        ret.ntypes[i + 1] = ty;
      });
      ret.size = items.length;
      return ret;
    }, "t"];
  },

  [NodeVariant.ExprFunction](self, trace, [params, blkNode]) {
    const fnEntry = { attrs: {}, ret: null };
    const paramNames = [];
    const paramTypes = [];
    let blkFn;

    self.withScope((s) => {
      s.data.function = ["<anonymous>", fnEntry];
      params.forEach((p, i) => {
        self.assert(p.type, "Cannot omit parameter type for lambda, annotate with :<type>", p.name.trace);
        const t = self.assert(self.checkType(p.type), "Cannot use void as parameter", p.name.trace);
        self.assert(!p.variadic, "Variadic lambdas are not supported, use an array instead", p.name.trace);
        paramNames[i] = p.name.value;
        paramTypes[i] = t;
        s.declVar(p.name.value, { type: t, initialized: true, trace_if_unused: p.name.trace });
      });
      blkFn = self.compileStmt(blkNode);
      if (fnEntry.ret) {
        self.assert(s.data.dead, `Not all codepaths return a value of type '${fnEntry.ret}'`, trace);
      }
    });

    self.scope.data.ops += 25;
    const argSig = paramTypes.join("");
    const spot = { kind: "lambda", trace: self.getPlace(trace) };

    return [(state) => {
      const inherited = state.Scopes.slice(0, state.ScopeID + 1);
      const after = state.ScopeID + 1;
      return {
        arg_sig: argSig,
        ret: fnEntry.ret,
        fn: (args = []) => {
          const savedScopes = state.Scopes;
          const savedScope = state.Scope;
          const savedScopeId = state.ScopeID;
          const scope = Object.create(null);
          state.addPrf(10);
          state.Scopes = [...inherited];
          state.Scopes[after] = scope;
          state.Scope = scope;
          state.ScopeID = after;
          for (let i = 0; i < paramNames.length; i++) scope[paramNames[i]] = args[i];
          try {
            state.enter(spot);
            if (typeof blkFn === "function") blkFn(state);
            state.leave();
            return state.__returnval__;
          } finally {
            state.Scopes = savedScopes;
            state.Scope = savedScope;
            state.ScopeID = savedScopeId;
            state.__return__ = false;
            state.__returnval__ = undefined;
          }
        }
      };
    }, "f"];
  },

  [NodeVariant.ExprArithmetic]: infix,
  [NodeVariant.ExprBinaryOp]: infix,
  [NodeVariant.ExprComparison]: infix,
  [NodeVariant.ExprBitShift]: infix,

  [NodeVariant.ExprLogicalOp](self, trace, [lhsNode, opTok, rhsNode]) {
    const [lhs, lhsTy] = self.compileExpr(lhsNode);
    const [rhs, rhsTy] = self.compileExpr(rhsNode);
    const opL = self.getOperator("is", [lhsTy], trace);
    const opR = self.getOperator("is", [rhsTy], trace);
    self.assert(opL.ret === "n", `Cannot perform logical operation on type ${opL.ret}`, trace);
    self.assert(opR.ret === "n", `Cannot perform logical operation on type ${opR.ret}`, trace);
    // "is" operators take the bare value, like in if/ternary/not (a wrapped
    // [value] made tables always false and arrays always true).
    if (opTok === Operator.Or) {
      return [(state) => ((opL.fn(state, lhs(state)) !== 0) || (opR.fn(state, rhs(state)) !== 0)) ? 1 : 0, "n"];
    }
    return [(state) => (opL.fn(state, lhs(state)) !== 0 && opR.fn(state, rhs(state)) !== 0) ? 1 : 0, "n"];
  },

  [NodeVariant.ExprUnaryOp](self, trace, [op, exprNode]) {
    const [exp, ty] = self.compileExpr(exprNode);
    if (op === Operator.Not) {
      const { fn } = self.getOperator("is", [ty], trace);
      return [(state) => (fn(state, exp(state)) === 0 ? 1 : 0), "n"];
    }
    self.assert(op === Operator.Sub, `Unsupported unary operator: ${op}`, trace);
    const { fn, ret, legacy } = self.getOperator("neg", [ty], trace);
    if (legacy) {
      const largs = [{}, [exp], [ty]];
      return [(state) => fn(state, largs), ret];
    }
    return [(state) => fn(state, exp(state)), ret];
  },

  [NodeVariant.ExprEquals](self, trace, [lhsNode, opTok, rhsNode]) {
    const [lhs, lhsTy] = self.compileExpr(lhsNode);
    const [rhs, rhsTy] = self.compileExpr(rhsNode);
    self.assert(lhsTy === rhsTy, "Cannot perform equality operation on differing types", trace);
    const { fn, ret, legacy } = self.getOperator("eq", [lhsTy, rhsTy], trace);
    self.assert(ret === "n", `Cannot use perform equality operation on type ${lhsTy}`, trace);
    const largs = legacy ? [{}, [lhs], [rhs], [lhsTy, rhsTy]] : null;
    return [(state) => {
      const eq = legacy ? fn(state, largs) : fn(state, lhs(state), rhs(state));
      return opTok === Operator.Eq ? eq : (eq === 0 ? 1 : 0);
    }, "n"];
  },

  [NodeVariant.ExprUnaryWire](self, trace, [op, idTok]) {
    const varName = idTok.value;
    const info = self.assert(self.scope.lookupVar(varName), `Undefined variable (${varName})`, trace);
    info.trace_if_unused = null;
    self.assertW(info.initialized, `Use of variable [${varName}] before initialization`, trace);

    if (op === Operator.Dlt) {
      self.warn("Delta operator ($) is deprecated. Recommended to handle variable differences yourself.", trace);
      self.assert(info.depth === 0, "Delta operator ($) can not be used on temporary variables", trace);
      const subOp = self.getOperator("sub", [info.type, info.type], trace);
      return [(state) => {
        const cur = state.GlobalScope[varName];
        const rawPrev = state.GlobalScope[`$${varName}`];
        const prev = rawPrev === undefined && info.type === "n" ? 0 : rawPrev;
        return subOp.fn(state, cur, prev);
      }, subOp.ret];
    }
    if (op === Operator.Trg) {
      // As in Wiremod: 1 only while the input change that caused this execution is varName.
      return [(state) => (state.triggerinput === varName ? 1 : 0), "n"];
    }
if (op === Operator.Imp) {
      const isPort = (directive) => Object.hasOwn(getDirectiveMap(directive, 3) ?? {}, varName);
      if (isPort(self.inputs)) {
        return [(state) => (isInputWired(state, varName) ? 1 : 0), "n"];
      }
      if (isPort(self.outputs)) {
        return [(state) => getOutputTargets(state.registry, state.entity, varName).length, "n"];
      }
      self.error("Can only use connected (->) operator on inputs or outputs", trace);
    }
    self.error("Can only use connected (->) operator on inputs or outputs", trace);
  },

  [NodeVariant.ExprIndex](self, _trace, [baseNode, indices]) {
    let [exprFn, exprTy] = self.compileExpr(baseNode);
    exprTy = normType(exprTy);
    for (const index of indices) {
      const [keyFn, rawKeyTy] = self.compileExpr(index[0]);
      const keyTy = normType(rawKeyTy);
      const typeTok = index[1];
      const idxTrace = index[2];
      const opSpec = typeTok
        ? self.getOperator("indexget", [exprTy, keyTy, self.checkType(typeTok)], idxTrace)
        : self.getOperator("indexget", [exprTy, keyTy], idxTrace);
      exprTy = normType(opSpec.ret);
      const prevFn = exprFn;
      exprFn = (state) => opSpec.fn(state, prevFn(state), keyFn(state));
    }
    return [exprFn, exprTy];
  },

  [NodeVariant.ExprCall](self, trace, [nameTok, argNodes], usedAsStmt) {
    const inputMap = getDirectiveMap(self.inputs, 3);
    if (
      nameTok.value === "changed" &&
      argNodes[0]?.variant === NodeVariant.ExprIdent &&
      inputMap[argNodes[0].data?.value]
    ) {
      self.warn("Use ~ instead of changed() for inputs", trace, [
        { replace: `~${argNodes[0].data.value}`, at: trace }
      ]);
    }

    const compiledArgs = argNodes.map((n) => self.compileExpr(n));
    const types = compiledArgs.map(([, t]) => normType(t)), argFns = compiledArgs.map(([fn]) => fn);
    const fnData = self.assert(
      self.getFunction(nameTok.value, types, null, nameTok.trace),
      `No such function: ${nameTok.value}(${types.join(", ")})`,
      nameTok.trace
    );
    const sig = `${nameTok.value}(${types.join("")})`;
    const fnCost = fnData.cost ?? 1;
    self.scope.data.ops += fnCost;
    self.assertW(!(usedAsStmt && fnData.attrs?.nodiscard), "The return value of this function cannot be discarded", trace);
    if (fnData.attrs?.deprecated) {
      const v = fnData.attrs.deprecated;
      self.warn(`Use of deprecated function (${nameTok.value}) ${typeof v === "string" ? v : ""}`, trace);
    }
    if (fnData.attrs?.noreturn) self.scope.data.dead = true;

    const place = self.getPlace(nameTok.trace);
    const retTy = fnData.ret && fnData.ret !== "" ? normType(fnData.ret) : null;

    if (fnData.userFunction && !self.strict) {
      return [(state) => {
        const args = runAll(state, argFns);
        state.trace = place;
        let target = state.funcs[sig];
        if (!target && fnData.variadic) {
          const fixedCount = Math.max(0, (fnData.args?.length || 1) - 1);
          const varTy = fnData.args?.[fnData.args.length - 1] === "t" ? "t" : "r";
          for (let i = Math.min(types.length, fixedCount); i >= 0; i--) {
            const prefix = types.slice(0, i).join("");
            target = state.funcs[`${nameTok.value}(${prefix}..${varTy})`];
            if (target) break;
          }
        }
        if (!target) state.forceThrow(`No such function defined at runtime: ${sig}`);
        return target(state, args, types);
      }, retTy];
    }

    if (fnData.attrs?.legacy) {
      const largs = [{}, ...argFns.map((fn) => [fn]), types];
      return [(state) => {
        state.trace = place;
        return fnData.op(state, largs);
      }, retTy];
    }

    return [(state) => {
      const args = runAll(state, argFns);
      state.trace = place;
      return fnData.op(state, args, types);
    }, retTy];
  },

  [NodeVariant.ExprMethodCall](self, trace, [selfNode, nameTok, argNodes], usedAsStmt) {
    const compiledArgs = argNodes.map((n) => self.compileExpr(n));
    const types = compiledArgs.map(([, t]) => normType(t)), argFns = compiledArgs.map(([fn]) => fn);
    const [selfFn, rawSelfTy] = self.compileExpr(selfNode), allArgs = [selfFn, ...argFns];
    const selfTy = normType(rawSelfTy);
    const fnData = self.assert(
      self.getFunction(nameTok.value, types, selfTy, nameTok.trace),
      `No such method: ${selfTy || "void"}:${nameTok.value}(${types.join(", ")})`,
      nameTok.trace
    );
    const sig = `${nameTok.value}(${selfTy}:${types.join("")})`;
    const fnCost = fnData.cost ?? 1;
    self.scope.data.ops += fnCost;
    self.assertW(!(usedAsStmt && fnData.attrs?.nodiscard), "The return value of this function cannot be discarded", trace);
    if (fnData.attrs?.deprecated) {
      const v = fnData.attrs.deprecated;
      self.warn(`Use of deprecated function (${nameTok.value}) ${typeof v === "string" ? v : ""}`, trace);
    }
    if (fnData.attrs?.noreturn) self.scope.data.dead = true;

    const place = self.getPlace(nameTok.trace);
    const retTy = fnData.ret && fnData.ret !== "" ? normType(fnData.ret) : null;

    if (fnData.userFunction && !self.strict) {
      return [(state) => {
        const args = runAll(state, allArgs);
        state.trace = place;
        let target = state.funcs[sig];
        if (!target && fnData.variadic) {
          const fixedCount = Math.max(0, (fnData.args?.length || 1) - 1);
          const varTy = fnData.args?.[fnData.args.length - 1] === "t" ? "t" : "r";
          for (let i = Math.min(types.length, fixedCount); i >= 0; i--) {
            const prefix = types.slice(0, i).join("");
            target = state.funcs[`${nameTok.value}(${selfTy}:${prefix}..${varTy})`];
            if (target) break;
          }
        }
        if (!target) state.forceThrow(`No such method defined at runtime: ${sig}`);
        return target(state, args, types);
      }, retTy];
    }

    if (fnData.attrs?.legacy) {
      const largs = [{}, [selfFn], ...argFns.map((fn) => [fn]), types];
      return [(state) => {
        state.trace = place;
        return fnData.op(state, largs);
      }, retTy];
    }

    return [(state) => {
      const args = runAll(state, allArgs);
      state.trace = place;
      return fnData.op(state, args, types);
    }, retTy];
  },

  [NodeVariant.ExprDynCall](self, trace, [exprNode, argNodes, retTypeTok]) {
    const [exprFn, rawExprTy] = self.compileExpr(exprNode);
    const exprTy = normType(rawExprTy);
    const compiledArgs = argNodes.map((n) => self.compileExpr(n));
    const argTypes = compiledArgs.map(([, t]) => normType(t)), argFns = compiledArgs.map(([fn]) => fn);
    const retTy = retTypeTok ? self.checkType(retTypeTok) : null;
    const sig = argTypes.join("");
    const place = self.getPlace(trace);

    if (exprTy === "s") {
      self.warn("String calls are deprecated. Use lambdas instead. This will be an error on @strict in the future.", trace);
      self.scope.data.ops += 25;
      const metaSig = argTypes.length >= 1 ? `${argTypes[0]}:${argTypes.slice(1).join("")}` : "";
      return [(state) => {
        const args = runAll(state, argFns);
        const fnName = exprFn(state);
        state.trace = place;
        const fullSig = `${fnName}(${sig})`;
        const fullMetaSig = metaSig ? `${fnName}(${metaSig})` : null;

        if (fnName === "array") {
          argTypes.forEach((ty, i) => {
            if (BLOCKED_ARRAY_TYPES[ty]) {
              state.forceThrow(`Cannot use type ${ty} for argument #${i + 1} in stringcall array creation`);
            }
          });
        }

        const target = state.funcs[fullSig] || (fullMetaSig ? state.funcs[fullMetaSig] : null);
        if (target) {
          const r = state.funcs_ret?.[fullSig] ?? (fullMetaSig ? state.funcs_ret?.[fullMetaSig] : undefined);
          if (r !== undefined && r !== retTy && !(retTy == null || r === "")) {
            state.forceThrow(`Mismatching return types. Got ${r || "void"}, expected ${retTy || "void"}`);
          }
          return target(state, args, argTypes);
        }

        const builtin = self.getFunction(fnName, argTypes, null, trace);
        if (builtin && !builtin.userFunction) {
          const r = builtin.ret ?? null;
          if (r !== retTy && !(retTy == null || r === "")) {
            state.forceThrow(`Mismatching return types. Got ${r || "void"}, expected ${retTy || "void"}`);
          }
          if (builtin.attrs?.legacy) {
            const largs = [{}, ...args.map((v) => [() => v]), argTypes];
            return builtin.op(state, largs, argTypes);
          }
          return builtin.op(state, args, argTypes);
        }

        for (let i = argTypes.length; i >= 0; i--) {
          const prefix = argTypes.slice(0, i).join("");
          const arrTarget = state.funcs[`${fnName}(${prefix}..r)`];
          if (arrTarget) {
            for (const ty of argTypes) {
              if (BLOCKED_ARRAY_TYPES[ty]) {
                state.forceThrow("Cannot pass array into variadic array function");
              }
            }
            return arrTarget(state, args, argTypes);
          }
          const tblTarget = state.funcs[`${fnName}(${prefix}..t)`];
          if (tblTarget) {
            return tblTarget(state, args, argTypes);
          }
        }

        state.forceThrow(`No such function: ${fullSig}`);
      }, retTy];
    }

    if (exprTy === "f") {
      return [(state) => {
        const lambda = exprFn(state);
        state.trace = place;
        if (!lambda) state.forceThrow("An uninitialized lambda was called");
        if (lambda.arg_sig !== sig) {
          state.forceThrow(`Incorrect arguments passed to lambda, expected (${lambda.arg_sig}) got (${sig})`);
        }
        if (lambda.ret !== retTy) {
          state.forceThrow(`Expected type ${retTy || "void"} from lambda, got ${lambda.ret || "void"}`);
        }
        const args = runAll(state, argFns);
        state.trace = place; // arguments can be calls too
        return lambda.fn(args);
      }, retTy];
    }

    self.error(`Cannot call type of ${exprTy}`, trace);
  }
};

export function compile(ast, options = {}) {
  const {
    directives = {},
    dvars = {},
    includes = {},
    env = {},
    registry = null,
    meta = {}
  } = options;

  const funcs = Object.create(registry ? getFunctionTables(registry).entries : null);
  addEntries(funcs, env.funcs);

  const rawTypes = env.types ?? registry?.types;
  const effectiveEnv = {
    types: rawTypes,
    e2Types: env.e2Types ?? registry?.__e2?.registry?.types ?? null,
    constants: env.constants || registry?.constants || Object.create(null),
    events: env.events || registry?.events || Object.create(null),
    funcs
  };

  const compiler = new Compiler(directives, dvars, includes, effectiveEnv);
  if (options.entryFile) compiler.entryFile = options.entryFile;
  const rootNode = ast?.ast || ast;
  const script = compiler.process(rootNode);

  return {
    script,
    registeredEvents: compiler.registeredEvents,
    warnings: compiler.warnings,
    meta: { ...directives, ...meta }
  };
}