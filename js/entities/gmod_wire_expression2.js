import { BaseEntity } from "./base_entity.js";
import { DEFAULT_CHIP_NAME } from "../expression2/core/selfaware.js";
import { normalizeIncludeKey } from "../expression2/base/preprocessor.js";
import { compileProgram, readHeader, readProgram, readVariables } from "../expression2/base/program.js";
import { Chip } from "../expression2/chip/chip.js";
import { decodeDupeVars, encodeDupeVars, getDupeVars } from "../expression2/chip/dupe.js";
import { describeLoad, getQuotas } from "../expression2/chip/quotas.js";
import { collectIncludes } from "../wiremod/includes.js";
import { SOLID_TYPES } from "../world/entities.js";

/** Include files (Map or plain object) -> Map keyed by normalized include path. */
function toIncludeFilesMap(rawIncludes) {
  const map = new Map();
  if (!rawIncludes || typeof rawIncludes !== "object") return map;

  const entries = rawIncludes instanceof Map ? rawIncludes.entries() : Object.entries(rawIncludes);
  for (const [k, v] of entries) {
    if (typeof k !== "string" || typeof v !== "string") continue;
    map.set(normalizeIncludeKey(k) || k, v);
  }
  return map;
}

export class WireExpression2Entity extends BaseEntity {
  static className = "gmod_wire_expression2";
  static title = "Expression 2";
  static printName = "Wire Expression 2";
  static category = "Wiremod";
  static runtime = "e2";
  static capabilities = {
    codeEditor: true
  };

  constructor(opts) {
    super(opts);
    this.code = opts.config?.code ?? `@name NodeChip\n@inputs A B\n@outputs Out\nOut = A + B\n`;
    this.lastError = "";
    this.chip = null; // in a circuit without E2, where the code is only kept
    // Preprocessed include sources of the last compile (editor highlighting).
    this.includeSources = null;
    // Raw include files the chip was last compiled with (Wiremod: inc_files).
    this.includeFiles = toIncludeFilesMap(opts.includeFiles);
    // Pasted chips compile with their saved include files, like Wiremod's
    // Setup(buffer, inc_files); a new upload from the editor reads them again.
    this.useSavedIncludes = this.includeFiles.size > 0;
    // False: code that another chip has given to this one only gets the files that came with it.
    this.loadsMissingIncludes = true;
    // Set while a pasted chip still has to run its duped() pass: { vars }.
    this.pendingDupe = opts.dupe ?? null;
    // A chip is a prop as any other: it is solid and can move
    this.solid = SOLID_TYPES.SOLID_VPHYSICS;
    this.frozen = false;
    this.gravity = true;
    this._readHeader();
  }

  initialize(world) {
    if (world.e2) this.chip = this._createChip(world);
    super.initialize(world);
  }

  /** The circuit has changed what runs the code of chips, see CircuitWorld.setWiremod(): the chip starts again, with the include files that it has. */
  async changeRuntime(world) {
    if (!this.chip) return;
    this.chip.stop();
    this.chip = this._createChip(world);
    this.useSavedIncludes = this.includeFiles.size > 0;
    await this.compile(world);
  }

  /** Ports that Lua makes: a new input has the value of its wire at once, and the page hears of them. */
  adjustPorts(kind, list) {
    if (!this.chip?.isLua) return super.adjustPorts(kind, list);
    if (this.chip.isStarting) return undefined; // those of the header stay, wires need them
    super.adjustPorts(kind, kind === "outputs" ? list : list.map((port) => (
      { ...port, value: port.value ?? this._world?.getWiredInputValue(this.id, port.name) }
    )));
    return undefined;
  }

  /** A new upload renames the chip and shows its ports, also if the code turns out to have an error. */
  _readHeader() {
    const header = readHeader(this.code);
    this.gateName = header.name || DEFAULT_CHIP_NAME;
    this._addPorts(header);
  }

  /** ENT:GetGateName(): the @name of the code, or what the chip has made of it with setName(). */
  getName() {
    return this.shownName;
  }

  /** In Lua a chip keeps its name there. */
  get shownName() {
    return (this.chip?.isLua && this.chip.load?.name) || this.gateName;
  }

  getTipName() {
    const name = this.shownName;
    return [DEFAULT_CHIP_NAME, "(generic)"].includes(name) ? super.getTipName() : name;
  }

  getDebugName() {
    return this.shownName;
  }

  /** A new upload from the editor: no saved include files, no dupe state. */
  markFreshUpload() {
    this.useSavedIncludes = false;
    this.loadsMissingIncludes = true;
    this.pendingDupe = null;
  }

  /**
   * ENT:Setup() called by a chip (remoteupload). Uploads run one after another.
   * @param {object|null} includeFiles code of include files by path, null: they are loaded
   */
  upload(world, code, includeFiles = null) {
    this._lastUpload = (this._lastUpload ?? Promise.resolve()).then(async () => {
      if (!this.valid) return;
      this.markFreshUpload();
      if (includeFiles) {
        this.includeFiles = toIncludeFilesMap(includeFiles);
        this.useSavedIncludes = true;
        this.loadsMissingIncludes = false;
      }
      this.code = code;
      this.config.code = code;
      Reflect.deleteProperty(this.config, "codeFile"); // it is the code of another chip
      try {
        await this.compile(world);
      } catch (err) {
        // The card shows lastError. In the game the player who uploads a file checks it before, so the chip
        // goes on with its old code, but code from another chip comes without a check.
        if (includeFiles) this.chip?.fail(err, { isNewCode: true });
      }
      if (this.valid) world.emit({ type: "entity:ports-changed", entityId: this.id, entity: this });
    });
    return this._lastUpload;
  }

  // Wiremod saves the E2 code, its include files and its variables as class
  // arguments ("_original", "inc_files", "_vars"), not inside the config.
  getDupeSpawnData(options = {}) {
    const { config } = super.getDupeSpawnData(options);
    const code = typeof this.code === "string"
      ? this.code
      : (typeof config.code === "string" ? config.code : undefined);
    Reflect.deleteProperty(config, "code");

    // Optional: without them the pasted chip starts from default values.
    const vars = options.saveE2Vars === false ? {} : encodeDupeVars(this.getDupeVars());
    return {
      config,
      ...(typeof code === "string" ? { code } : {}),
      ...(this.includeFiles.size > 0 ? { includeFiles: Object.fromEntries(this.includeFiles) } : {}),
      ...(Object.keys(vars).length > 0 ? { vars } : {})
    };
  }

  /** Outputs and persist variables of the running chip (Wiremod: ENT._vars). */
  getDupeVars() {
    const vars = this.chip?.isLua ? this.chip.readVariables() : this.chip?.context ? getDupeVars(this.chip) : {};
    // Inputs are restored from the wires, not from the blueprint.
    for (const name of this.inputs.keys()) {
      Reflect.deleteProperty(vars, name);
      Reflect.deleteProperty(vars, `$${name}`);
    }
    return vars;
  }

  static dupeSpawnOptions(record) {
    const options = super.dupeSpawnOptions(record);
    if (typeof record?.code === "string") options.config.code = record.code;
    options.includeFiles = record?.includeFiles ?? null;
    // Like MakeWireExpression2 with a buffer: the chip is duped. A fresh one starts as after an upload.
    options.dupe = record?.isFresh ? null : { vars: decodeDupeVars(record?.vars) };
    // Compiled in finishDupePaste(), once wires and plug links exist.
    options.deferCompile = true;
    return options;
  }

  /**
   * Wiremod ENT:ApplyDupeInfo for E2: compiles the chip with its saved include
   * files, restores its variables and runs it once with duped() = 1 (first()
   * is not run). Done after the whole circuit is pasted and wired, so that
   * pass sees wired inputs (wirelinks, plug values) instead of defaults.
   */
  async finishDupePaste({ world }) {
    if (!world.e2) return null;
    try {
      await this.compile(world);
      return { rebuildNode: true };
    } catch {
      return { rebuildNode: true, error: this.lastError };
    }
  }

  /** Wiremod AdvDupe_FinishPasting: one more run with dupefinished() = 1. */
  onDupeFinished({ record } = {}) {
    if (!this.chip?.isRunning || record?.isFresh) return null;
    this.chip.finishDupe();
    return this.lastError ? { error: this.lastError } : null;
  }

  /** The ports of a program. New inputs have the values of their wires at once. */
  _setPorts({ inputs, outputs }) {
    this.adjustPorts("inputs", inputs.map(({ name, type }) => (
      { name, type, value: this._world?.getWiredInputValue(this.id, name) }
    )));
    this.adjustPorts("outputs", outputs);
  }

  /** Until a new code compiles the chip goes on with its old program, so the ports that there are stay. */
  _addPorts(header) {
    const [inputs, outputs] = ["inputs", "outputs"].map((kind) => {
      const old = [...this[kind]]
        .filter(([name]) => kind === "inputs" || !this.hasSpecialOutput(name))
        .map(([name, { type }]) => ({ name, type }));
      return [...old, ...header[kind].filter(({ name }) => old.every((port) => port.name !== name))];
    });
    this._setPorts({ inputs, outputs });
  }

  getInspectorActions() {
    return [
      { id: "openCodeModal", label: "Open Code Modal", primary: true, kind: "button" },
      { id: "use", label: "Use (E)", kind: "button" }
    ];
  }

  async performAction(actionId, _payload, ctx) {
    if (actionId === "openCodeModal") {
      ctx?.openCodeModal?.(this);
    } else if (actionId === "use") {
      this.use(ctx?.world);
      ctx?.world?.propagateWires?.();
      ctx?.view?.refreshReadouts?.();
    }
  }

  /** The local player presses Use on the chip (chipUsed / runOnUse / playerUse). */
  use(world) {
    return world?.playerWorld?.useEntity(world.localPlayer, this) ?? false;
  }

  onChangeInPause() {
    this.chip?.think();
  }

  /**
   * After the duped() pass Wiremod links the wires of a pasted chip, and every link
   * triggers its input (Wire_Link -> ENT:TriggerInput). So ~Input runs once for each
   * wired input, even if the value is the one that the duped() pass has already seen.
   */
  _triggerWiredInputs(world) {
    for (const name of [...this.inputs.keys()]) {
      const value = world.getWiredInputValue(this.id, name);
      if (value !== undefined) this.triggerInput(name, value);
    }
  }

  _createChip(world) {
    if (world.wiremod) return this._createLuaChip(world);
    let shown = null; // the output that the page knows: { context, count }
    return new Chip(world.e2.registry, {
      id: this.id,
      entity: this,
      onExecuted: () => {
        const { colorLogs, context, logs } = this.chip;
        const getCount = () => logs.length + colorLogs.length;
        if (getCount() === (shown?.context === context ? shown.count : 0)) return;
        world.emit({ type: "entity:console", entity: this });
        shown = { context, count: getCount() }; // the page removes the oldest entries of long lists
      },
      onError: (err) => {
        this.lastError = err.message;
        world.emit({ type: "entity:error", entity: this });
      }
    });
  }

  /** The same for the original code of Wiremod. */
  _createLuaChip(world) {
    getQuotas(world.e2.registry); // their convars with our descriptions, before Lua makes them
    return world.wiremod.createChip(this, {
      onError: (err) => {
        this.lastError = err.message;
        world.emit({ type: "entity:error", entity: this });
      },
      // Another chip has changed its code (remoteSetCode), or it has started again
      onNewCode: () => {
        const { code, files } = this.chip.readCode();
        if (code !== this.code) {
          this.code = code;
          this.config.code = code;
          Reflect.deleteProperty(this.config, "codeFile");
          this.includeFiles = toIncludeFilesMap(files);
          this.includeSources = Object.fromEntries(this.includeFiles);
          this.useSavedIncludes = true;
          this.loadsMissingIncludes = false;
        }
        if (!this.chip.lastError) this.lastError = "";
        queueMicrotask(() => {
          if (!this.valid) return;
          world.dropDanglingWires(this.id);
          world.emit({ type: "entity:ports-changed", entityId: this.id, entity: this });
        });
      }
    });
  }

  /** compile() for the original code of Wiremod, which does not need the compiler of this project. */
  async _compileInLua(world, dupe) {
    const { chip } = this, { includeCache, loadInclude } = world.e2;
    const saved = this.useSavedIncludes ? this.includeFiles : null;
    const files = await collectIncludes(this.code, async (name) => {
      const key = normalizeIncludeKey(name) || name;
      if (saved?.has(key)) return saved.get(key);
      if (!this.loadsMissingIncludes) return null;
      if (!saved && includeCache?.has(key)) return includeCache.get(key);
      const text = await Promise.resolve(loadInclude(key, this.config.codeFile?.path || `${this.id}.txt`, key)).catch(() => null);
      if (!saved && typeof text === "string") includeCache?.set(key, text);
      return text ?? null;
    });
    if (!this.valid || this.chip !== chip) return;
    for (const text of Object.values(files)) this._addPorts(readHeader(text));
    this.includeFiles = toIncludeFilesMap(files);
    this.includeSources = Object.fromEntries(this.includeFiles);
    const types = dupe && new Map([this.code, ...Object.values(files)].flatMap((text) => readVariables(text)).map(({ name, type }) => [name, type]));
    const variables = dupe && Object.entries(dupe.vars ?? {})
      .map(([name, value]) => ({ name, value, type: types.get(name.replace(/^\$/, "")) })).filter(({ type }) => type);
    await chip.upload(this.code, files, { path: this.config.codeFile?.path ?? "", variables });
    // In a blueprint the chips after this one do not have the ports of their include files yet
    if (!dupe && this.valid && this.chip === chip) world.dropDanglingWires(this.id);
  }

  /** The code and its include files: those that it was saved with, others are loaded if they may be. */
  _readProgram({ registry, loadInclude, includeCache }) {
    const saved = this.useSavedIncludes ? this.includeFiles : null;
    return readProgram(this.code, registry, {
      entryFile: this.config.codeFile?.path || `${this.id}.txt`,
      loadInclude: (key, entryFile, path) => {
        if (saved?.has(key)) return saved.get(key);
        if (!this.loadsMissingIncludes) throw new Error(`Problem including file '${key}'`);
        return loadInclude(key, entryFile, path);
      },
      // The shared cache holds the current files on disk, not a chip's saved ones
      includeCache: saved ? undefined : includeCache
    });
  }

  /**
   * Compiles the code and runs it. If it does not compile, the chip goes on with the code that it had.
   * An error of the code or of its first run is in lastError and thrown too.
   */
  async compile(world) {
    this._readHeader();
    this.lastError = "";
    const dupe = this.pendingDupe;
    try {
      if (this.chip?.isLua) {
        await this._compileInLua(world, dupe);
        if (this.pendingDupe === dupe) this.pendingDupe = null;
        if (dupe && this.valid) this._triggerWiredInputs(world);
        return;
      }
      const program = await this._readProgram(world.e2);
      if (!this.valid) return;
      this.includeSources = program.includeSources;
      this._addPorts(program); // those of its include files
      compileProgram(program, world.e2.registry);
      this.includeFiles = toIncludeFilesMap(program.source.includeFiles);
      this._setPorts(program);
      this.chip.upload(program, { dupe });
      if (this.pendingDupe === dupe) this.pendingDupe = null;
      if (dupe) this._triggerWiredInputs(world);
    } catch (err) {
      this.lastError = err?.message || String(err);
      throw err;
    }
  }

  /**
   * Quota/CPU usage readout, like the E2 world tip in Wiremod's cl_init.lua:
   * "N ops, P% (+H%)", a bar (70% soft quota in green, 30% hard quota in red,
   * darkened up to the current usage) and "cpu time: Nus".
   */
  renderCardPreview() {
    const load = this.chip?.isLua ? this.chip.load : null;
    const context = load ? { ...load, quotas: getQuotas(this._world.e2.registry) } : this.chip?.context;
    if (!context) return null;

    const { ops, cpu, used } = describeLoad(context);
    const usedPercent = (used * 100).toFixed(1);

    return {
      previewKey: `e2perf:${ops}:${cpu}:${usedPercent}`,
      tag: "div",
      className: "e2-perf-badge",
      children: [
        { tag: "span", className: "e2-perf-ops", text: ops },
        {
          tag: "div",
          className: "e2-perf-bar",
          attrs: { "data-hint": "Green: soft quota, red: hard quota" },
          children: [
            { tag: "div", className: "e2-perf-bar-used", style: { width: `${usedPercent}%` } }
          ]
        },
        { tag: "span", className: "e2-perf-cpu", text: cpu }
      ]
    };
  }

  destroy(world) {
    this.chip?.stop();
    this.chip = null;
    super.destroy(world);
  }
}
