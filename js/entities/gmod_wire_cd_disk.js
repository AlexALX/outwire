import { BaseWireEntity } from "./base_wire_entity.js";
import {
  DISC_BOX_Z,
  DISC_HOLE,
  DISC_SKINS,
  DISC_SURFACE_Z,
  getDiscGeometry,
  getDiscModel,
  getDiscSummary,
  normalizeDiscSettings,
  packSectors,
  sectorKey,
  unpackSectors
} from "../libs/cd/disc.js";
import { DiscView } from "../libs/cd/disc_view.js";
import { withOriginalClass } from "./original_class.js";

/**
 * Wire CD Disk (lua/entities/gmod_wire_cd_disk.lua). It has no ports: a CD Ray
 * reads and writes its memory, a CD Lock holds it.
 *
 * Difference from Wiremod: it is drawn in a free colour. The skin is only a number for E2.
 * While the original code of Wiremod runs, its rays read and write the memory of this class too, see js/wiremod/lua_part.js.
 */
export class WireCdDiskEntity extends withOriginalClass(BaseWireEntity) {
  static className = "gmod_wire_cd_disk";
  static title = "CD Disk";
  static printName = "Wire CD Disk";
  static category = "Memory";

  constructor(opts = {}) {
    super(opts);
    this.config = { ...this.config, ...normalizeDiscSettings(opts.config) };
    this.memory = unpackSectors(opts.sectors); // "sector.track.stack" -> number[]
    this.memoryRevision = 0;
    this.lock = null; // CD Lock that holds the disc
    this.mass = 10;
    this.applyShape();
  }

  getCollider() {
    const [z0, z1] = DISC_SURFACE_Z;
    return { type: "ring", radius: this.geometry.radius, hole: DISC_HOLE, z0, z1 };
  }

  /** ENT:Setup(). The data stays, as in the game. */
  setup(settings = {}) {
    Object.assign(this.config, normalizeDiscSettings({ ...this.config, ...settings }));
    this.memoryRevision += 1;
    this.applyShape();
    this.#setUpLua();
  }

  onOriginal(part) {
    part?.call("share_memory");
    this.#setUpLua();
  }

  #setUpLua() {
    const { precision, iradius, skin } = this.config;
    this.original?.setUp(precision, iradius, skin);
  }

  /** Everything that follows from the settings. */
  applyShape() {
    this.geometry = getDiscGeometry(this.config);
    const { radius } = this.geometry;
    this.model = this.config.model;
    this.skin = this.config.skin;
    this.skinCount = DISC_SKINS;
    this.boundsMin = [-radius, -radius, DISC_BOX_Z[0]];
    this.boundsMax = [radius, radius, DISC_BOX_Z[1]];
    this.collider = this.getCollider();
  }

  /** Picture of the disc; inside of a drive the drive draws it. */
  renderCardPreview() {
    if (this.hostNodeId) return null;
    const { geometry, memory } = this;
    const { label } = getDiscModel(this.config.model);
    const facts = [
      `${label}, density ${geometry.precision}`,
      `${geometry.sectors} sectors${geometry.stacks > 1 ? ` x ${geometry.stacks} stacks` : ""}`,
      memory.size ? `${memory.size} written` : "Empty"
    ];
    return {
      previewKey: JSON.stringify([facts, this.config.color, this.memoryRevision]),
      tag: "div",
      className: "cd-disc-preview",
      children: [
        { tag: "canvas", className: "cd-disc-canvas", attrs: { role: "img", "aria-label": facts.join(", ") } },
        { tag: "div", className: "cd-disc-facts", children: facts.map((text) => ({ tag: "div", text })) }
      ],
      mount: (el, { view }) => {
        const onPick = (payload) => view?.onEntityAction?.(this, { actionId: "openSector", payload });
        new DiscView(el.querySelector("canvas"), { lens: true, onPick }).draw(this);
      }
    };
  }

  getCardHeaderActions() {
    const actions = [{ id: "configure", label: "Configure", actionId: "configure" }];
    if (this.hostNodeId) actions.push({ id: "eject", label: "Eject", actionId: "eject" });
    return actions;
  }

  /** Its drive has the buttons for it there. */
  getSceneActions() {
    return this.hostNodeId ? [] : this.getCardHeaderActions();
  }

  getInspectorActions() {
    const actions = [{ id: "configure", label: "Configure", primary: true }];
    if (this.hostNodeId) actions.push({ id: "eject", label: "Eject" });
    actions.push({ id: "saveDisc", label: "Save Disc to File" });
    return actions;
  }

  async performAction(actionId, payload, ctx = {}) {
    if (actionId === "openSector") {
      await ctx.openSectorModal?.(this, payload);
      return;
    }
    if (actionId === "eject") ctx.world?.entities.get(this.hostNodeId)?.ejectDisc?.(ctx.world);
    else if (actionId === "configure") await ctx.openDiscModal?.(this);
    else if (actionId === "saveDisc") await ctx.saveDisc?.(this);
    ctx.view?.refreshReadouts?.();
    ctx.renderInspector?.(ctx.world?.entities.has(this.id) ? this : null);
  }

  readSector(sector, track, stack) {
    return this.memory.get(sectorKey(sector, track, stack)) ?? null;
  }

  writeSector(sector, track, stack, block) {
    this.memory.set(sectorKey(sector, track, stack), [...block]);
    this.memoryRevision += 1;
  }

  clearMemory() {
    this.memory.clear();
    this.memoryRevision += 1;
  }

  /** New settings and, if there is any, other data: e.g. the ones of a dupe. */
  load({ name, settings, memory = null }) {
    if (name) this.wireName = name;
    if (memory) this.memory = new Map(memory);
    this.setup(settings);
  }

  getSummary() {
    return getDiscSummary(this.geometry);
  }

  buildDupeInfo() {
    return { sectors: packSectors(this.memory) };
  }

  applyDupeInfo(info) {
    if (!info?.sectors) return;
    this.memory = unpackSectors(info.sectors);
    this.memoryRevision += 1;
  }

  destroy(world) {
    this.lock?.releaseDisk(world);
    super.destroy(world);
  }
}
