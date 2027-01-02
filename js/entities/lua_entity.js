// js/entities/lua_entity.js
import { BaseEntity } from "./base_entity.js";
import { SOLID_TYPES } from "../world/entities.js";

/**
 * An entity whose class is the original one in Lua: entities/<className>/ of StarfallEx, see js/starfallex/. That does the work, and what is here
 * is only what the circuit has to know of it. Without the option "starfall" of the circuit, or without the files of StarfallEx, it keeps its wires
 * and its settings, but does nothing.
 */
export class LuaEntity extends BaseEntity {
  static category = "Starfall";
  static runtime = "starfall";
  /** The model that it has if nobody has chosen another one. */
  static usualModel = "";

  #starfall = null; // since it has its code in Lua

  constructor(opts) {
    super(opts);
    this.model = opts.config?.model || this.constructor.usualModel;
    // A prop as any other: it is solid and can move
    this.solid = SOLID_TYPES.SOLID_VPHYSICS;
    this.frozen = false;
    this.gravity = true;
  }

  /** Runs its class, null: it has no code in Lua now. @type {import("../starfallex/starfall.js").Starfall|null} */
  get starfall() {
    return this.#starfall;
  }

  /** What its class in Lua tells the circuit, see Starfall.addEntity(). */
  get luaEvents() {
    return {};
  }

  /** Gives the entity its code in Lua. It fails if this site has no Starfall. */
  async startLua({ starfall }) {
    if (!starfall) throw new Error("Starfall is not installed");
    await starfall.start();
    if (!this.valid || this.#starfall) return;
    this.#starfall = starfall;
    starfall.addEntity(this, this.luaEvents);
  }

  onInputChange(name) {
    this.#starfall?.triggerInput(this, name);
  }

  readCell(address) {
    return this.#starfall?.readCell(this, address) ?? null;
  }

  writeCell(address, value) {
    return this.#starfall?.writeCell(this, address, value) ?? false;
  }

  getInspectorActions() {
    return [{ id: "use", label: "Use (E)", kind: "button" }];
  }

  async performAction(actionId, _payload, ctx) {
    if (actionId !== "use") return;
    ctx?.world?.playerWorld?.useEntity(ctx.world.localPlayer, this);
    ctx?.world?.propagateWires?.();
    ctx?.view?.refreshReadouts?.();
  }

  destroy(world) {
    super.destroy(world);
    this.#starfall = null;
  }

  getDupeSpawnData(options) {
    const data = super.getDupeSpawnData(options), { model: _model, ...config } = data.config;
    return { ...data, config: { ...config, ...(this.model === this.constructor.usualModel ? {} : { model: this.model }) } };
  }
}
