// js/entities/starfall_processor.js
import { STARFALL_UNNAMED } from "../libs/starfall_dupe.js";
import { LuaEntity } from "./lua_entity.js";

const DEFAULT_CODE = `--@name NodeChip
--@server

wire.adjustPorts({ A = "number", B = "number" }, { Out = "number" })

hook.add("input", "sum", function(name, value)
    wire.ports.Out = wire.ports.A + wire.ports.B
end)
`;

const CPU_INTERVAL = 0.25; // seconds, as ENT:Think() of the original

/** A chip with Lua: its codes, its ports and what went wrong. */
export class StarfallProcessorEntity extends LuaEntity {
  static className = "starfall_processor";
  static title = "Starfall";
  static printName = "Starfall";
  static usualModel = "models/spacecode/sfchip.mdl";
  static capabilities = { codeEditor: true };
  static connectorSide = "right";
  static hasOptionalConnector = true;
  // Starfall paints it: white while it runs, red after an error
  static hasOwnColor = true;

  #compiling = null; // the last compile(), they run one after another
  #announced = false; // the page will hear of new ports
  #isLoaded = false; // its codes are in Lua, but wait for the end of a paste
  #cpu = null; // { at, texts }, see describeCpu()
  #userdata; // what came with a dupe, as long as the chip does not run

  constructor(opts) {
    super(opts);
    const { files = { [STARFALL_UNNAMED]: DEFAULT_CODE }, mainFile = STARFALL_UNNAMED } = opts.config ?? {};
    /** All its codes by their paths, as the player has uploaded them. @type {Record<string, string>} */
    this.files = { ...files };
    this.mainFile = mainFile;
    this.lastError = "";
    this.lastTraceback = "";
    this.gateName = "";
    this.author = "";
    // Ports are made by the code while it runs, but the wires of a blueprint come before that
    for (const [kind, ports] of Object.entries(opts.ports ?? {})) super.adjustPorts(kind, ports.map(([name, type]) => ({ name, type })));
  }

  getName() {
    return this.gateName || super.getName();
  }

  getTipName() {
    return this.gateName || super.getTipName();
  }

  getDebugName() {
    return this.gateName || super.getDebugName();
  }

  /** WireLib.AdjustSpecialInputs() and WireLib.AdjustSpecialOutputs(): a new input has the value of its wire at once. */
  adjustPorts(kind, list) {
    super.adjustPorts(kind, kind === "inputs"
      ? list.map((port) => ({ ...port, value: this._world?.getWiredInputValue(this.id, port.name) }))
      : list);
    this.#announcePorts();
  }

  /** A code can change its ports many times while it runs, the circuit looks at them once after it. */
  #announcePorts() {
    if (this.#announced || !this._world) return;
    this.#announced = true;
    queueMicrotask(() => {
      this.#announced = false;
      if (!this.valid) return;
      this._world.dropDanglingWires(this.id);
      this._world.emit({ type: "entity:ports-changed", entityId: this.id, entity: this });
    });
  }

  get luaEvents() {
    return { onError: (error) => this.#fail(error) };
  }

  /**
   * Gives the chip other codes and runs them.
   * @param {Record<string, string>} files by their paths
   */
  async upload(world, files, mainFile) {
    this.files = { ...files };
    this.mainFile = mainFile;
    await this.compile(world);
  }

  /**
   * Runs the code from its start. An error is in lastError and lastTraceback, and thrown too. But if Starfall itself cannot run here it is only in
   * lastError: the chip is there and keeps its code.
   */
  compile(world) {
    const previous = this.#compiling ?? Promise.resolve();
    this.#compiling = previous.catch(() => {}).then(() => this.#compile(world));
    return this.#compiling;
  }

  async #compile(world) {
    if (!await this.#start(world).catch(() => false)) return;
    this.#describe(this.starfall.compile(this, world.localPlayer, this.files, this.mainFile));
    if (this.lastError) throw new Error(this.lastError);
  }

  /** @returns {Promise<boolean>} false: it was removed meanwhile */
  async #start(world) {
    if (!this.valid) return false;
    this.lastError = this.lastTraceback = "";
    this.#cpu = null;
    try {
      await this.startLua(world);
    } catch (err) {
      this.#fail(err);
      throw err;
    }
    return this.valid;
  }

  #describe({ name, author }) {
    this.gateName = name ?? "";
    this.author = author ?? "";
    this.#cpu = null;
  }

  #fail({ message, traceback = "" }) {
    this.lastError = message;
    this.lastTraceback = traceback;
    this.#cpu = null;
    this._world?.emit({ type: "entity:error", entity: this });
  }

  /** How much time both sides need, as ENT:GetOverlayText() of the original says it. [] before its code is in Lua. @returns {string[]} */
  describeCpu() {
    if (!this.starfall?.isStarted) return [];
    const now = this.starfall.world.clock.nowSec();
    if (!this.#cpu || Math.abs(now - this.#cpu.at) >= CPU_INTERVAL) {
      const texts = this.starfall.getCpu(this).map((cpu, i) => {
        const load = cpu ? `${cpu.isErrored ? "Errored " : ""}${cpu.us}us, ${Math.trunc(cpu.percent)}%` : "None";
        return `${i === 0 ? "Server" : "Client"} CPU: ${load}`;
      });
      this.#cpu = { at: now, texts };
    }
    return this.#cpu.texts;
  }

  renderCardPreview() {
    const texts = this.describeCpu();
    if (!texts.length) return null;
    return {
      previewKey: `starfallcpu:${texts.join()}`,
      tag: "div",
      className: "e2-perf-badge",
      attrs: { "data-hint": "Average time in a tick, and how much of the limit it is" },
      children: texts.map((text) => ({ tag: "span", className: "e2-perf-ops", text }))
    };
  }

  getInspectorActions() {
    return [{ id: "openCodeModal", label: "Open Code Modal", primary: true, kind: "button" }, ...super.getInspectorActions()];
  }

  async performAction(actionId, payload, ctx) {
    if (actionId === "openCodeModal") return void ctx?.openCodeModal?.(this);
    return super.performAction(actionId, payload, ctx);
  }

  // Blueprints: as the game saves a chip, with its codes, the ports that it had, and what it has saved for its dupes with setUserdata()

  /** Screens and HUDs that are linked to it. */
  #getComponents() {
    return [...(this._world?.entities.values() ?? [])].filter(({ link }) => link === this);
  }

  getDupeSpawnData(options) {
    const data = super.getDupeSpawnData(options);
    const getPorts = (kind) => [...this[kind]]
      .filter(([name]) => kind === "inputs" || !this.hasSpecialOutput(name))
      .map(([name, { type }]) => [name, type]);
    return {
      ...data,
      config: { ...data.config, files: { ...this.files }, mainFile: this.mainFile },
      ports: { inputs: getPorts("inputs"), outputs: getPorts("outputs") }
    };
  }

  static dupeSpawnOptions(record) {
    // Runs when everything of the blueprint is there
    return { ...super.dupeSpawnOptions(record), ports: record?.ports, deferCompile: true };
  }

  get userdata() {
    return this.starfall ? this.starfall.getUserdata(this) : this.#userdata;
  }

  buildDupeInfo() {
    const { userdata } = this, components = this.#getComponents().map(({ id }) => id);
    // Components have their chips by themselves, but one that stays while its chip is removed has to find it again after an undo
    return userdata || components.length ? { ...(userdata ? { userdata } : {}), ...(components.length ? { components } : {}) } : null;
  }

  applyDupeInfo(info, { getEntByID }) {
    this.#userdata = info?.userdata;
    for (const id of info?.components ?? []) getEntByID(id)?.linkTo?.(this);
  }

  async finishDupePaste({ world }) {
    try {
      if (!await this.#start(world)) return null;
    } catch {
      return { error: this.lastError };
    }
    this.starfall.load(this, world.localPlayer, this.files, this.mainFile, this.#userdata);
    this.#isLoaded = true;
    return { rebuildNode: true };
  }

  /** As in the game: the first chip of a paste starts all of them, and then each of them hears "dupefinished". */
  onDupeFinished({ entities }) {
    const chips = entities.filter((entity) => entity instanceof StarfallProcessorEntity && entity.#isLoaded);
    if (chips.length) {
      for (const chip of chips) chip.#isLoaded = false;
      this.starfall.finishPaste(entities.filter(({ valid, entIndex }) => valid && entIndex !== null));
      for (const chip of chips) if (chip.valid) chip.#describe(chip.starfall.describe(chip));
    }
    return this.lastError ? { error: this.lastError } : null;
  }
}
