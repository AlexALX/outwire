import { TYPE_ID_MAP } from "../../wire/types.js";

export const TYPE_MAP = Object.freeze({
  v4: "xv4",
  v2: "xv2",
  m4: "xm4",
  m2: "xm2",
  rd: "xrd",
  wl: "xwl",
  number: "n",
  string: "s",
  array: "r",
  table: "t",
  vector: "v",
  angle: "a",
  entity: "e"
});

// Equivalent of wire_expression_types[NAME][1]: full E2 type names -> type ids.
// Single-letter ids and "void" are not type names, so they are excluded.
function lookupTypeName(name) {
  if (name.length < 2 || name === "void") return undefined;
  return Object.prototype.hasOwnProperty.call(TYPE_ID_MAP, name) ? TYPE_ID_MAP[name] : undefined;
}

// Registry keys come in two styles: "soundPlay(n,n,s)" and "setNumber(xwl:sn)".
// Signatures are compared in the compact (comma-free) form, cached per function set.
const compactSignatureCache = new WeakMap();

function getCompactSignatures(knownFuncs) {
  const keys = knownFuncs instanceof Set || knownFuncs instanceof Map
    ? null
    : Object.keys(knownFuncs).filter((k) => knownFuncs[k]);
  const size = keys ? keys.length : knownFuncs.size;
  const cached = compactSignatureCache.get(knownFuncs);
  if (cached && cached.size === size) return cached.signatures;

  const signatures = new Set();
  for (const key of keys || knownFuncs.keys()) {
    if (typeof key === "string") signatures.add(key.replace(/,/g, ""));
  }
  compactSignatureCache.set(knownFuncs, { size, signatures });
  return signatures;
}

function createIoBucket() {
  return {
    names: [],
    types: [],
    lookup: Object.create(null),
    descriptions: [],
    traces: Object.create(null),
    _descMap: Object.create(null)
  };
}

function createDefaultDirectives() {
  return {
    name: null,
    model: null,
    inputs: createIoBucket(),
    outputs: createIoBucket(),
    persist: {
      names: [],
      types: [],
      lookup: Object.create(null),
      traces: Object.create(null)
    },
    trigger: {
      all: null,
      vars: Object.create(null)
    },
    strict: false,
    autoupdate: false
  };
}

function limitString(str, maxLen = 10) {
  const s = String(str ?? "");
  return s.length > maxLen ? `${s.slice(0, maxLen)}...` : s;
}

function trimRight(str) {
  let end = str.length;
  while (end > 0 && " \t\r".includes(str[end - 1])) end -= 1;
  return str.slice(0, end);
}

export class PPTrace {
  constructor(startLine, startCol, endLine, endCol) {
    this.startLine = startLine;
    this.startCol = startCol;
    this.endLine = endLine;
    this.endCol = endCol;
  }
}

export class PreProcessor {
  constructor() {
    this.blockcomment = false;
    this.multilinestring = false;
    this.readline = 0;
    this.warnings = [];
    this.errors = [];
    this.directives = null;
    this.ignorestuff = false;
    this.incode = false;
    this.ifdefStack = [];
    this.descriptionCache = null;
    this.ent = null;
    this.knownFuncs = null;
    this.knownSignatures = null; // of knownFuncs, made for the first #ifdef
  }

  static Execute(buffer, directives = null, ent = null, options = {}) {
    const instance = new PreProcessor();
    instance.knownFuncs = options.knownFuncs || null;
    const [dirs, newCode] = instance.Process(buffer, directives, ent);
    const ok = instance.errors.length === 0;
    return [ok, ok ? dirs : instance.errors, newCode, instance];
  }

  Error(message, trace = null, quickFix = null) {
    this.errors.push({
      message,
      trace: trace || new PPTrace(this.readline, 1, this.readline, 1),
      quickFix
    });
  }

  Warning(message, trace = null, quickFix = null) {
    this.warnings.push({
      message,
      trace: trace || new PPTrace(this.readline, 1, this.readline, 1),
      quickFix
    });
  }

  GetType(tp, trace) {
    const lower = String(tp || "").trim().toLowerCase();
    if (lower === "normal") {
      this.Warning("Use of deprecated type [normal]", trace, [
        { at: trace, replace: "number" }
      ]);
      return "n";
    }
    return TYPE_MAP[lower] || lookupTypeName(lower) || lower;
  }

  Disabled() {
    return this.ifdefStack[this.ifdefStack.length - 1] === false;
  }

  FindComments(line) {
    const isInput = !this.blockcomment && !this.multilinestring && /^@inputs\b/.test(line);
    const isOutput = !this.blockcomment && !this.multilinestring && /^@outputs\b/.test(line);
    if (!isInput && !isOutput && !/["#\\]/.test(line)) return []; // most lines

    const ret = [];
    const len = line.length;
    let i = 0;
    let inBlock = Boolean(this.blockcomment);
    let inString = !inBlock && Boolean(this.multilinestring);

    while (i < len) {
      if (inBlock) {
        // Only a block has an end: in A[1]# the bracket belongs to the code
        const end = line.indexOf("]#", i);
        if (end === -1) break;
        ret.push({ type: "end", pos: end });
        i = end + 2;
        inBlock = false;
        continue;
      }

      const ch = line[i];

      if ((isInput || isOutput) && /[A-Z]/.test(ch)) {
        const start = i;
        i += 1;
        while (i < len && /[A-Za-z0-9_]/.test(line[i])) {
          i += 1;
        }
        ret.push({
          type: isInput ? "inputs" : "outputs",
          name: line.slice(start, i),
          pos: start,
          blockcomment: []
        });
      } else if (ch === "\\") {
        i += 2;
      } else if (ch === '"') {
        ret.push({ type: "string", pos: i });
        inString = !inString;
        i += 1;
      } else if (ch === "#" && !inString) {
        if (line[i + 1] === "[") {
          ret.push({ type: "start", pos: i });
          i += 2;
          inBlock = true;
        } else {
          ret.push({ type: "normal", pos: i });
          i += 1;
        }
      } else {
        i += 1;
      }
    }

    return ret;
  }

  HandlePPCommand(comment, col) {
    const match = comment.match(/^([^ ]*) ?(.*)$/);
    if (!match) return;
    const [, command, args] = match;
    const handler = this[`PP_${command}`];
    if (typeof handler === "function") {
      return handler.call(
        this,
        args,
        new PPTrace(this.readline, col, this.readline, col + 1 + command.length)
      );
    }
  }

  RemoveComments(line) {
    const comments = this.FindComments(line);

    if (comments.length === 0 && this.blockcomment) {
      if (this.descriptionCache) {
        this.descriptionCache.blockcomment.push(line);
      }
      return "";
    }

    if (!this.blockcomment) {
      this.descriptionCache = null;
    }

    const prevDisabled = this.Disabled();
    let ret = "";
    let lastPos = 0;
    // Whether the current block comment was opened on this line (its "#[" must be blanked too)
    let openedHere = false;

    for (let i = 0; i < comments.length; i++) {
      const item = comments[i];

      if (item.type === "string" && !this.blockcomment) {
        this.multilinestring = !this.multilinestring;
      } else if (!this.multilinestring) {
        if (this.blockcomment) {
          if (item.type === "end") {
            const pos = item.pos;
            const commentStr = line.slice(lastPos, pos);
            // Replace the comment with spaces so later columns keep their positions
            ret += " ".repeat(Math.max(0, pos - lastPos + 2 + (openedHere ? 2 : 0)));
            lastPos = pos + 2;
            openedHere = false;
            this.blockcomment = false;

            if (this.descriptionCache) {
              this.descriptionCache.blockcomment.push(commentStr);
              const bucket = this.directives[this.descriptionCache.type];
              bucket._descMap[this.descriptionCache.name] =
                this.descriptionCache.blockcomment.join("\n");
              this.descriptionCache = null;
            }
          }
        } else if (item.type === "inputs" || item.type === "outputs") {
          this.descriptionCache = item;
        } else if (item.type === "start") {
          const pos = item.pos;
          ret += line.slice(lastPos, pos);
          lastPos = pos + 2;
          openedHere = true;
          this.blockcomment = true;
        } else if (item.type === "normal") {
          const pos = item.pos;
          if (line.slice(pos + 1, pos + 8) === "include") {
            ret += line.slice(lastPos);
          } else {
            ret += line.slice(lastPos, pos);
            this.HandlePPCommand(line.slice(pos + 1), pos + 1);
          }

          if (this.descriptionCache) {
            const bucket = this.directives[this.descriptionCache.type];
            bucket._descMap[this.descriptionCache.name] = line.slice(pos + 1);
            this.descriptionCache = null;
          }

          lastPos = -1;
          break;
        }
      }
    }

    if (prevDisabled) {
      return "";
    }
    if (lastPos !== -1 && !this.blockcomment) {
      return ret + line.slice(lastPos);
    }
    if (lastPos !== -1 && this.blockcomment) {
      if (this.descriptionCache) {
        this.descriptionCache.blockcomment.push(line.slice(lastPos));
      }
      return ret;
    }
    return ret;
  }

  ParsePorts(ports, startOffset) {
    const names = [];
    const types = [];
    const columns = [];
    const lines = [];

    const normalized = String(ports).replace(/\[[^\]]*\]/g, (s) => s.replace(/ /g, ","));
    const re = /\S+/g;
    let match;

    while ((match = re.exec(normalized)) !== null) {
      const key = match[0];
      const col = startOffset + match.index + 1;
      const tr = new PPTrace(this.readline, col, this.readline, col + key.length);

      const vars = [];
      let afterVarIdx = 0;

      const singleMatch = key.match(/^([A-Z][A-Za-z0-9_]*)/);
      if (singleMatch) {
        vars.push({ name: singleMatch[1], col, len: singleMatch[1].length });
        afterVarIdx = singleMatch[1].length;
      } else {
        const groupMatch = key.match(/^\[([^\]]+)\]/);
        if (!groupMatch) {
          this.Error(
            `Variable name (${limitString(key)}) must start with an uppercase letter`,
            tr,
            [{ at: tr, replace: key.charAt(0).toUpperCase() + key.slice(1) }]
          );
          continue;
        }
        afterVarIdx = groupMatch[0].length;
        const inner = groupMatch[1];
        let offset = 1;
        for (const rawPart of inner.split(",")) {
          const part = rawPart.trim();
          const varCol = col + offset;
          offset += rawPart.length + 1;
          if (!part) continue;
          const vTr = new PPTrace(this.readline, varCol, this.readline, varCol + part.length);
          if (!/^[A-Z]/.test(part)) {
            this.Error(
              `Variable name (${limitString(part)}) must start with an uppercase letter`,
              vTr,
              [{ at: vTr, replace: part.charAt(0).toUpperCase() + part.slice(1) }]
            );
            continue;
          }
          const badIdx = part.search(/[^A-Za-z0-9_]/);
          if (badIdx !== -1) {
            const badTr = new PPTrace(this.readline, varCol + badIdx, this.readline, varCol + badIdx + 1);
            this.Error(`Variable declaration (${limitString(part)}) contains invalid characters`, badTr);
            continue;
          }
          vars.push({ name: part, col: varCol, len: part.length });
        }
      }

      let vtype = "normal";
      const sep = key[afterVarIdx];
      if (sep === ":") {
        const rawType = key.slice(afterVarIdx + 1);
        const tTr = new PPTrace(
          this.readline,
          col + afterVarIdx + 1,
          this.readline,
          col + afterVarIdx + 1 + rawType.length
        );
        if (rawType !== rawType.toLowerCase()) {
          this.Error(`Variable type [${limitString(rawType)}] must be lowercase`, tTr, [
            { at: tTr, replace: rawType.toLowerCase() }
          ]);
          continue;
        }
        if (rawType === "number") {
          vtype = "normal";
        } else if (rawType === "normal") {
          this.Warning("Variable type [normal] is deprecated", tTr, [
            { at: tTr, replace: "number" }
          ]);
          vtype = "normal";
        } else {
          vtype = rawType;
        }
      } else if (sep !== undefined) {
        this.Error(`Variable declaration (${limitString(key)}) contains invalid characters`, tr);
        continue;
      }

      const mapped = lookupTypeName(vtype);
      if (mapped === undefined) {
        const tTr = new PPTrace(
          this.readline,
          col + afterVarIdx + 1,
          this.readline,
          col + afterVarIdx + 1 + vtype.length
        );
        this.Error(`Unknown variable type [${limitString(vtype)}]`, tTr);
        continue;
      }
      for (const v of vars) {
        names.push(v.name);
        types.push(mapped);
        columns.push(v.col);
        lines.push(this.readline);
      }
    }

    return { names, types, columns, lines };
  }

  HandleIO(name, value) {
    const ports = this.directives[name];
    const parsed = this.ParsePorts(value, name.length + 2);

    for (let i = 0; i < parsed.names.length; i++) {
      const key = parsed.names[i];
      const ty = parsed.types[i];
      const tr = new PPTrace(parsed.lines[i], parsed.columns[i], parsed.lines[i], parsed.columns[i]);

      if (Object.prototype.hasOwnProperty.call(ports.lookup, key)) {
        if (ports.lookup[key] !== ty) {
          this.Error(
            `Directive (@${name}) contains multiple definitions of the same variable with differing types`,
            tr
          );
        } else {
          this.Warning(
            `Directive (@${name}) contains multiple definitions of the same variable`,
            tr
          );
        }
      } else {
        ports.names.push(key);
        ports.types.push(ty);
        ports.lookup[key] = ty;
        ports.traces[key] = tr;
      }
    }
  }

  HandleDirective(name, value, trace) {
    switch (name) {
      case "name":
        if (!this.ignorestuff) {
          if (this.directives.name == null) this.directives.name = value;
          else this.Error("Directive (@name) must not be specified twice", trace);
        }
        break;
      case "model":
        if (!this.ignorestuff) {
          if (this.directives.model == null) this.directives.model = value;
          else this.Error("Directive (@model) must not be specified twice", trace);
        }
        break;
      case "inputs":
        this.HandleIO("inputs", value);
        break;
      case "outputs":
        this.HandleIO("outputs", value);
        break;
      case "persist":
        this.HandleIO("persist", value);
        break;
      case "trigger": {
        const trimmed = value.trim();
        if (trimmed === "all") {
          if (this.directives.trigger.all !== null) {
            this.Error("Directive (@trigger) conflicts with previous directives", trace);
          }
          this.directives.trigger.all = true;
        } else if (trimmed === "none") {
          if (this.directives.trigger.all !== null) {
            this.Error("Directive (@trigger) conflicts with previous directives", trace);
          }
          this.directives.trigger.all = false;
        } else if (trimmed !== "") {
          if (this.directives.trigger.all !== null && Object.keys(this.directives.trigger.vars).length === 0) {
            this.Error("Directive (@trigger) conflicts with previous directives", trace);
          }
          this.directives.trigger.all = false;
          const parsed = this.ParsePorts(value, 9);
          for (let i = 0; i < parsed.names.length; i++) {
            const key = parsed.names[i];
            if (this.directives.trigger.vars[key]) {
              this.Error(
                "Directive (@trigger) contains multiple definitions of the same variable",
                new PPTrace(parsed.lines[i], parsed.columns[i], parsed.lines[i], parsed.columns[i])
              );
            } else {
              this.directives.trigger.vars[key] = true;
            }
          }
        }
        break;
      }
      case "autoupdate":
        if (!this.directives.autoupdate) {
          this.directives.autoupdate = true;
          if (value.trim() !== "") {
            const argTr = new PPTrace(trace.startLine, trace.endCol + 1, trace.startLine + 1, 1);
            this.Warning("Directive (@autoupdate) takes no arguments", argTr, [{ at: argTr, replace: "\n" }]);
          }
        } else if (!this.ignorestuff) {
          this.Error("Directive (@autoupdate) cannot be defined twice", trace);
        }
        break;
      case "strict":
        this.directives.strict = true;
        break;
      default:
        this.Error(`Unknown directive found (@${limitString(name)})`, trace);
    }
  }

  ParseDirectives(line) {
    if (this.multilinestring) return line;

    const match = line.match(/^@([^ ]*) ?(.*)$/);
    if (!match) {
      if (line.trim() !== "") this.incode = true;
      return line;
    }

    const [, directive, value] = match;
    if (directive.toLowerCase() !== directive) {
      const tr = new PPTrace(this.readline, 2, this.readline, 2 + directive.length);
      this.Error(`Directive (@${limitString(directive)}) must be lowercase`, tr, [
        { at: tr, replace: directive.toLowerCase() }
      ]);
    }

    const tr = new PPTrace(this.readline, 1, this.readline, directive.length + 1);
    if (this.incode) {
      this.Error(`Directive (@${limitString(directive)}) must appear before code`, tr);
    }

    this.HandleDirective(directive, value, tr);
    return "";
  }

  ConvertDescriptions(bucket) {
    bucket.descriptions = bucket.names.map((name) => bucket._descMap?.[name] ?? "");
  }

  GetFunction(args, kind, trace) {
    const trimmed = String(args ?? "").trim();

    // Not up to the end, as in the original: of "a() | b()" only the first one counts
    const m = trimmed.match(/([^:]*?)(:?)([^:(]+)\(([^)]*)\)/);
    if (!m) {
      this.Error(`Malformed ${kind} argument ${args}`, trace);
      return null;
    }
    const [, rawType, colon, name, rawArgs] = m;
    if ((rawType !== "") !== (colon !== "")) {
      this.Error(`Malformed ${kind} argument ${args}`, trace);
      return null;
    }

    const thisType = rawType ? this.GetType(rawType, trace) : "";
    const rawParts = rawArgs.trim() === "" ? [] : rawArgs.split(",");
    // GetType keeps "..." as is, so variadic signatures become e.g. "format(s...)"
    const argTypes = rawParts.map((t) => this.GetType(t, trace));
    const signature = `${name}(${thisType}${colon}${argTypes.join("")})`;

    // Without a function list (e.g. a bare PreProcessor.Execute call) treat everything as defined
    if (!this.knownFuncs) return true;

    // Exact lookup, like wire_expression2_funcs[signature] in the original
    this.knownSignatures ??= getCompactSignatures(this.knownFuncs);
    return this.knownSignatures.has(signature);
  }

  PP_ifdef(args, trace) {
    const exists = this.GetFunction(args, "#ifdef", trace);
    this.ifdefStack.push(this.Disabled() ? false : Boolean(exists));
  }

  PP_ifndef(args, trace) {
    const exists = this.GetFunction(args, "#ifndef", trace);
    this.ifdefStack.push(this.Disabled() ? false : !exists);
  }

  PP_else(args, trace) {
    const state = this.ifdefStack.pop();
    if (state === undefined) this.Error("Found #else outside #ifdef/#ifndef block", trace);
    if (args.trim() !== "") this.Error("Must not pass an argument to #else", trace);
    this.ifdefStack.push(this.Disabled() ? false : !state);
  }

  PP_endif(args, trace) {
    const state = this.ifdefStack.pop();
    if (state === undefined) this.Error("Found #endif outside #ifdef/#ifndef block", trace);
    if (args.trim() !== "") this.Error("Must not pass an argument to #endif", trace);
  }

  PP_error(args, trace) {
    if (!this.Disabled()) this.Error(args, trace);
  }

  PP_warning(args, trace) {
    if (!this.Disabled()) this.Warning(args, trace);
  }

  Process(buffer, directives = null, ent = null) {
    this.ent = ent;
    this.ifdefStack = [];
    this.warnings = [];
    this.errors = [];
    this.blockcomment = false;
    this.multilinestring = false;
    this.incode = false;
    this.descriptionCache = null;

    if (!directives) {
      this.directives = createDefaultDirectives();
      this.ignorestuff = false;
    } else {
      this.directives = directives;
      this.ignorestuff = true;
    }

    const src = String(buffer).replace(/\r\n?/g, "\n");
    let lines;

    if (src.length > 5000000) {
      this.Error("Code is too big (5mb max)");
      lines = [];
    } else {
      lines = src.split("\n");
      for (let i = 0; i < lines.length; i++) {
        this.readline = i + 1;
        let line = trimRight(lines[i]);
        line = this.RemoveComments(line);
        line = this.ParseDirectives(line);
        lines[i] = line;
      }
    }

    this.ConvertDescriptions(this.directives.inputs);
    this.ConvertDescriptions(this.directives.outputs);

    if (this.directives.trigger.all === null) {
      this.directives.trigger.all = true;
    }
    if (this.directives.name == null) {
      this.directives.name = "";
    }

    return [this.directives, lines.join("\n")];
  }
}

export function normalizeIncludeKey(relPath) {
  const raw = String(relPath || "").trim().replace(/\\/g, "/");
  const parts = [];
  for (const seg of raw.replace(/^\/+/, "").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  const joined = parts.join("/");
  if (!joined) return "";
  return /\.(txt|e2)$/i.test(joined) ? joined : `${joined}.txt`;
}

function toIncludeFilePath(key) {
  return normalizeIncludeKey(key);
}

export async function preprocess(source, options = {}) {
  const entryFile = options.entryFile || "main.txt";
  const loadInclude = options.loadInclude;
  const sourceCache = options.includeCache instanceof Map ? options.includeCache : null;
  const stack = new Set(options.includeStack || []);

  const [ok, res, code, inst] = PreProcessor.Execute(
    source,
    options.directives || null,
    options.ent || null,
    options
  );

  if (!ok) {
    const first = res[0];
    throw new Error(`[Preprocessor Error] ${entryFile}:${first.trace.startLine}: ${first.message}`);
  }

  const outLines = code.split("\n");
  const lineMap = outLines.map((_, idx) => ({ file: entryFile, line: idx + 1 }));
  const includeSources = Object.create(null);
  // Raw include file texts, before preprocessing (Wiremod: inc_files).
  const includeFiles = Object.create(null);
  const includeMeta = Object.create(null);

  if (typeof loadInclude === "function") {
    for (let i = 0; i < outLines.length; i++) {
      const m = outLines[i].match(/^\s*#include\s+"([^"]+)"\s*$/);
      if (!m) continue;

      const rawPath = m[1];
      const key = normalizeIncludeKey(rawPath);
      const filePath = toIncludeFilePath(key);

      if (!key) {
        throw new Error(`[Preprocessor Error] ${entryFile}:${i + 1}: Invalid #include path "${rawPath}"`);
      }
      if (stack.has(key)) {
        throw new Error(`[Preprocessor Error] ${entryFile}:${i + 1}: Circular #include "${key}"`);
      }

      let incCode;
      if (sourceCache && sourceCache.has(filePath)) {
        incCode = sourceCache.get(filePath);
      } else {
        try {
          incCode = await loadInclude(key, entryFile, filePath);
        } catch (err) {
          throw new Error(`[Preprocessor Error] ${entryFile}:${i + 1}: ${err?.message || err}`, { cause: err });
        }
        if (sourceCache) sourceCache.set(filePath, incCode);
      }

      const nextStack = new Set(stack);
      nextStack.add(key);

      const child = await preprocess(incCode, {
        entryFile: filePath,
        knownFuncs: options.knownFuncs,
        loadInclude,
        includeCache: sourceCache,
        includeStack: nextStack
      });

      includeSources[key] = child.source;
      for (const [childKey, childSrc] of Object.entries(child.includeSources)) {
        includeSources[normalizeIncludeKey(childKey)] = childSrc;
      }

      includeFiles[key] = incCode;
      for (const [childKey, childCode] of Object.entries(child.includeFiles)) {
        includeFiles[normalizeIncludeKey(childKey)] = childCode;
      }

      // @strict of an include file is for the whole chip
      if (child.meta.strict) res.strict = true;

      includeMeta[key] = child.meta;
      for (const [childKey, childMeta] of Object.entries(child.includeMeta)) {
        includeMeta[normalizeIncludeKey(childKey)] = childMeta;
      }
    }
  }

  const includes = Object.keys(includeSources);

  return {
    source: code,
    includeSources,
    includeFiles,
    includeMeta,
    meta: { ...res, includes },
    lineMap,
    warnings: inst.warnings
  };
}

/** The directives of a code as they are written, without checks: also for a code with errors. */
export function extractHeaderMeta(source) {
  const meta = {
    name: "",
    inputs: [],
    outputs: [],
    persist: [],
    trigger: "",
    model: "",
    strict: false
  };

  for (const line of String(source || "").replace(/\r\n?/g, "\n").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("@")) continue;
    const match = trimmed.match(/^@(\w+)(?:\s+(.*))?$/);
    if (!match) continue;
    const directive = match[1].toLowerCase();
    const rest = (match[2] || "").trim();

    if (directive === "name" && !meta.name) meta.name = rest;
    else if (directive === "model" && !meta.model) meta.model = rest;
    else if (directive === "trigger" && !meta.trigger) meta.trigger = rest;
    else if (directive === "strict") meta.strict = true;
    else if (directive === "inputs" && rest) meta.inputs.push(...rest.split(/\s+/));
    else if (directive === "outputs" && rest) meta.outputs.push(...rest.split(/\s+/));
    else if (directive === "persist" && rest) meta.persist.push(...rest.split(/\s+/));
  }

  return meta;
}
