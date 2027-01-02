import { BaseEntity } from "../entities/base_entity.js";
import { ENTITY_OUTPUT_NAME } from "../wire/wirelib.js";
import { getTurnedInertia } from "../world/entity_methods.js";
import { CdDriveCard } from "./cd_drive_card.js";
import { DriveLayout, getMatrix, getPartKind } from "../libs/cd/layout.js";
import { forEachStep, stepSlide, stepSpin, UnevenFriction } from "../libs/cd/drive_physics.js";
import {
  add,
  angleMatrix,
  dot,
  localToWorld,
  matrixAngles,
  scale,
  spinMatrix,
  sub
} from "../libs/transform.js";

// E2 pushes the gear once per tick; after this time without a push it only coasts
const DRIVEN_TIME = 0.15;
const TRAIL_TIME = 4500; // ms that a read or written sector stays lit
const FADE_TIME = 2500; // the last part of it, when the light goes down
const FLASH_TIME = 120;
const NOTICE_TIME = 4000;
const LOCKED_TIME = 400; // the same after a disc that had to wait
const MAX_TRAIL = 100;

// Outputs of the parts that a drive always needs
const PART_DEFAULTS = Object.freeze({
  prop: { solid: true, entityOutput: false },
  gear: { solid: true, entityOutput: true },
  lock: { wirelinkOutput: true },
  ray: { wirelinkOutput: true, localPosOutput: true },
  hydraulic: { homeLengthOutput: true }
});

/** Settings that a part of this kind needs in a drive. @param {{ className: string, config: object }} record not of the Constant Value */
export const getPartDefaults = (record) => PART_DEFAULTS[getPartKind(record)];

/** Is a part or its record the Constant Value of a drive? */
export const isValuePart = (part) => part.className === "gmod_wire_value";

/**
 * CD drive: a contraption, not an entity. The parts (props, gear, CD Lock, CD Rays,
 * hydraulics) are entities of the world with their own ports, and E2 works with them
 * exactly as in the game. This node replaces the physics between them:
 *   - the gear turns the holder that sits on it, and the holder carries the disc;
 *   - a hydraulic pulls its ray along the prop that the ray stands on.
 * A Constant Value can be a part too, with what the firmware has to know about the drive. It
 * has no place in it, so the layout does not know it.
 *
 * config.preset is the name of the ready-made drive it was made from, if any.
 */
export class CdDriveNode extends BaseEntity {
  static className = "cd_drive";
  static title = "CD Drive";
  static printName = "CD Drive"; // ours, there is no such entity in the game
  static category = "Contraptions";
  static isContraption = true;
  static isInWorld = false;
  static customPorts = ["MaxPos"];

  constructor(opts = {}) {
    super(opts);
    this.config = {
      preset: opts.config?.preset ?? null,
      showAllPorts: Boolean(opts.config?.showAllPorts)
    };
    this.layout = new DriveLayout([]);
    this.value = null; // the Constant Value
    this.disc = null; // CD Disk that is inside, held by the CD Lock or not
    this.friction = new UnevenFriction();
    this.spin = { gearSpeed: 0, lockSpeed: 0, gearAngle: 0, lockAngle: 0 };
    this.slides = new Map(); // ray id -> { offset, velocity }
    this.drivenTime = 0;
    this.trail = []; // { sector, track, write, disk, until }
    this.seenJobs = new Map(); // ray id -> number of its last drawn job
    this.notice = null; // { text, details, until, isDone }: why the last disc was refused, or that it is in
    this.isWaiting = false; // see lockWait
    this.motion = null; // what moved during the last step, for smooth drawing
    this.card = null; // CdDriveCard while the card is on the page

    // Our own output: MaxPos of a firmware, the free way of the rays
    this.defineOutput("MaxPos", "n");
  }

  /** The whole drive moves, with everything that is in it. */
  shift(delta) {
    super.shift(delta);
    for (const entity of this.getHostedEntities()) entity.shift(delta);
    this.motion = null; // it began at the old place
  }

  get parts() {
    return this.value ? [...this.layout.parts, this.value] : this.layout.parts;
  }

  // --- Building ------------------------------------------------------------------

  /**
   * Parts as plain records, the form that the editor and presets work with. The label of a
   * part is the name of its node: E2 does not see it.
   */
  getPartRecords(world, parts = this.parts) {
    return parts.map((part) => {
      const { id, className, wireName, config, constructor } = part;
      return {
        id,
        className,
        label: world.nodes.get(id).name || wireName || constructor.title,
        config: { ...structuredClone(config), entityOutput: part.hasSpecialOutput(ENTITY_OUTPUT_NAME) }
      };
    });
  }

  /**
   * Builds the drive from part records. A record with the id of an entity stands for this
   * entity, a part or one on the canvas, so its wires and memory are kept.
   */
  async setParts(records, world) {
    const old = new Set(this.parts.map((part) => part.id));
    const byRecord = new Map(); // id of the record -> entity
    for (const record of records) {
      const defaults = isValuePart(record) ? {} : getPartDefaults(record);
      const config = { ...defaults, ...structuredClone(record.config) };
      const existing = world.entities.get(record.id);
      if (existing?.className === record.className) {
        existing.reconfigure(config, world);
        world.updateNode(existing.id, { name: record.label });
        old.delete(record.id);
        byRecord.set(record.id, existing);
        continue;
      }
      const part = await world.spawnEntity(record.className, {
        node: { name: record.label },
        config,
        hostNodeId: this.id,
        worldOrigin: this.worldOrigin
      });
      byRecord.set(record.id, part);
    }
    for (const id of old) world.removeEntity(id);
    this._adoptParts([...byRecord.values()], world, (id) => byRecord.get(id) ?? null);
  }

  _adoptParts(parts, world, findById) {
    this.value = parts.find(isValuePart) ?? null;
    this.layout = new DriveLayout(
      parts.filter((part) => part !== this.value),
      (part) => world.getDisplayName(part)
    );
    this.slides.clear();
    for (const part of parts) {
      part.resetPlacement(this.worldOrigin);
      part.setHost(this.id, world);
    }
    for (const hydraulic of this.layout.hydraulics) {
      const { ent1, ent2 } = hydraulic.config;
      hydraulic.setConstraint(findById(ent1), findById(ent2));
    }
    this._updateWelds(world);
    for (const ray of this.layout.rays) ray.setLocalPos(this.layout.getLocalPos(ray));
    this.setOutput("MaxPos", this.layout.getMaxPos());
    this._applySpin();
    this.checkDisc(world);
    world?.emit({ type: "contraption:changed", entity: this });
  }

  /** A disc that does not fit any more goes out. */
  checkDisc(world) {
    const problem = this.disc && this.findProblem(this.disc);
    if (!problem) return;
    this.ejectDisc(world);
    this._refuse(problem);
  }

  /** Constraints between the parts, for the constraint functions of E2. */
  _updateWelds(world) {
    const graph = world?.constraintGraph;
    if (!graph) return;
    this._removeWelds(world);
    const { props, rays, lock, gear, hydraulics } = this.layout;
    const link = (type, a, b) => {
      if (a && b) this.welds.push(graph.addConstraint(type, a, b));
    };
    for (const prop of props.slice(1)) link("Weld", props[0], prop);
    if (this.layout.joined) link("Weld", gear, lock);
    if (gear && props.length) link("Axis", gear, props[0]);
    for (const { linked } of hydraulics) link("WireHydraulic", ...linked);
    for (const ray of rays) link("Slider", ray, this.layout.getBase(ray));
  }

  _removeWelds(world) {
    for (const weld of this.welds ?? []) world?.constraintGraph?.removeConstraint(weld);
    this.welds = [];
  }

  // --- Disc ----------------------------------------------------------------------

  /** Why a disc cannot be put into the drive, or "". */
  findProblem(disc) {
    if (this.disc?.valid && this.disc !== disc) return "There is a disc in the drive already";
    return this.findMisfit(disc.geometry.radius);
  }

  /** Why a disc of this size cannot be in the drive, or "". */
  findMisfit(radius) {
    if (!this.layout.lock) return "The drive has no CD Lock";
    const obstacle = this.layout.findObstacle(radius);
    return obstacle ? `The disc hits ${this.layout.getLabel(obstacle)}` : "";
  }

  _refuse(problem) {
    this.notice = { text: problem, details: "The disc was not inserted", until: now() + NOTICE_TIME };
  }

  /**
   * Seconds until the CD Lock takes the disc on the holder. As in the game it does not take one right after another, and chips need
   * that: ALX OS forgets the files of a disc only when it sees the drive without one.
   */
  get lockWait() {
    const { lock } = this.layout;
    return this.disc && !this.disc.lock && lock && !(lock.inputs.get("Disable").value >= 1) ? lock.waitTime : 0;
  }

  /** @returns {string} an error, or "" when the disc is in */
  insertDisc(disc, world) {
    const problem = this.findProblem(disc);
    this.notice = null;
    this._wake();
    if (problem) {
      this._refuse(problem);
      return problem;
    }
    const { lock } = this.layout;
    // The hand puts the disc on the holder. A disabled CD Lock does not grab it yet.
    disc.pos = [...lock.pos];
    disc.angles = [...lock.angles];
    this.disc = disc;
    disc.setHost(this.id, world);
    if (!(lock.inputs.get("Disable").value >= 1) && !lock.waitTime) lock.attachDisk(disc, world); // or it takes the disc by itself later
    world?.propagateWires?.();
    this._wake();
    return "";
  }

  ejectDisc(world) {
    const { disc } = this;
    if (!disc) return null;
    this.disc = null;
    if (disc.lock) disc.lock.releaseDisk(world);
    this._takeOut(disc, world);
    world?.propagateWires?.();
    this._wake();
    return disc;
  }

  _takeOut(disc, world) {
    if (!disc.valid) return;
    disc.resetPlacement();
    disc.setHost(null, world);
    world?.placeBeside(disc.id, this.id);
  }

  /** A CD Lock may take a disc that E2 has brought, and a disc may be deleted. */
  _syncDisc(world) {
    const held = this.layout.lock?.disk ?? null;
    if (held && held !== this.disc) {
      this.disc = held;
      held.setHost(this.id, world);
    } else if (this.disc && (!this.disc.valid || this.disc.hostNodeId !== this.id)) this.disc = null;
  }

  /** Says for a moment that the lock has taken a disc that had to wait. */
  _watchLock() {
    const isWaiting = this.lockWait > 0;
    if (this.isWaiting && !isWaiting && this.disc?.lock) {
      this.notice = { text: this.disc.getTipName(), details: "The disc is in the drive", isDone: true, until: now() + LOCKED_TIME };
    }
    this.isWaiting = isWaiting;
  }

  // --- Physics -------------------------------------------------------------------

  think(dt, world) {
    this._syncDisc(world);
    this._watchLock();
    const before = { ...this.spin };
    const from = new Map(this.layout.rays.map((ray) => [ray.id, [...ray.pos]]));
    const { gear, lock } = this.layout;
    const { spin } = this;

    // It turns the holder and the disc too. As light as it looks it would be exactly as fast as the firmware wants in the original E2: at 500 degrees per second
    // a turn has 48 ticks then, the CD Ray sees the same sectors in every turn and has to wait very long for those between them
    if (gear) gear.inertia = getTurnedInertia(gear);

    // E2 may have pushed the gear or the holder since the last step
    if (gear && gear.angVel[1] !== spin.gearSpeed) {
      spin.gearSpeed = gear.angVel[1];
      this.drivenTime = DRIVEN_TIME;
    }
    if (lock) spin.lockSpeed = lock.angVel[1];

    let turned = 0; // of the holder, without wrapping at 360 degrees
    let gearTurned = 0;
    forEachStep(dt, (seconds) => {
      const state = {
        joined: this.layout.joined,
        driven: this.drivenTime > 0,
        friction: this.friction.value,
        gearFrozen: !gear || gear.frozen,
        lockFrozen: !lock || lock.frozen
      };
      stepSpin(spin, state, seconds);
      this.friction.turn(spin.gearSpeed * seconds);
      turned += spin.lockSpeed * seconds;
      gearTurned += spin.gearSpeed * seconds;
      this.drivenTime = Math.max(0, this.drivenTime - seconds);
      for (const ray of this.layout.rays) this._pullRay(ray, seconds);
    });
    if (before.lockSpeed || spin.lockSpeed || before.gearSpeed || spin.gearSpeed) this._applySpin();

    this.motion = { from, turned, gearTurned, time: now(), duration: dt };
    this._collectJobs();
    this._wake();
  }

  _applySpin() {
    const { gear, lock } = this.layout;
    const { gearAngle, gearSpeed, lockAngle, lockSpeed } = this.spin;
    const turn = (part, angle, speed) => {
      if (!part) return;
      part.angles = matrixAngles(spinMatrix(getMatrix(part), angle));
      part.angVel = [0, speed, 0];
    };
    turn(gear, gearAngle, gearSpeed);
    turn(lock, lockAngle, lockSpeed);
    lock?.syncDisk();
  }

  /** One step of a hydraulic. A frozen ray stays where E2 has put it. */
  _pullRay(ray, seconds) {
    const hydraulic = this.layout.getHydraulic(ray);
    if (ray.frozen || !hydraulic?.isLinked()) {
      this.slides.delete(ray.id);
      return;
    }
    const axis = this.layout.getAxis(ray);
    const home = add(this.worldOrigin, ray.config.pos);
    let slide = this.slides.get(ray.id);
    if (!slide) {
      slide = { offset: dot(sub(ray.pos, home), axis), velocity: 0 };
      this.slides.set(ray.id, slide);
    }
    const spring = {
      ends: hydraulic.getEnds(),
      axis,
      target: hydraulic.targetLength,
      constant: hydraulic.constant,
      damping: hydraulic.damping,
      mass: Math.min(...hydraulic.linked.map((part) => part.mass)),
      reach: this.layout.getReach(ray)
    };
    stepSlide(slide, spring, seconds);
    ray.pos = add(home, scale(axis, slide.offset));
  }

  /** Lets hydraulics move the rays again after E2 has frozen them with propFreeze. */
  unfreezeRays() {
    for (const ray of this.layout.rays) ray.frozen = false;
  }

  // --- Drawing -------------------------------------------------------------------

  _collectJobs() {
    const time = now();
    // The marks go away with their disc
    this.trail = this.trail.filter((mark) => mark.until > time && mark.disk === this.disc);
    for (const ray of this.layout.rays) {
      const seen = this.seenJobs.get(ray.id) ?? 0;
      for (const { id, sector, track, write, disk } of ray.jobs) {
        if (id <= seen || disk !== this.disc) continue;
        // A sector has one mark, of its last job
        const old = this.trail.findIndex((mark) => mark.sector === sector && mark.track === track);
        if (old >= 0) this.trail.splice(old, 1);
        this.trail.push({ sector, track, write, disk, until: time + TRAIL_TIME });
      }
      this.seenJobs.set(ray.id, ray.jobCount);
    }
    if (this.trail.length > MAX_TRAIL) this.trail.splice(0, this.trail.length - MAX_TRAIL);
  }

  _wake() {
    this.card?.wake();
  }

  /** Does the picture change by itself? */
  isMoving() {
    return Boolean(this.spin.lockSpeed || this.spin.gearSpeed || this.trail.length);
  }

  /** @returns {import("../libs/cd/drive_view.js").DriveScene} */
  getScene() {
    const { layout, motion, spin, trail } = this;
    const time = now(), isWaiting = this.lockWait > 0;
    // The world steps less often than the screen: show the way between two steps
    const left = motion ? 1 - Math.min(1, (time - motion.time) / motion.duration) : 0;
    const rad = Math.PI / 180;
    const rays = layout.rays.map((ray) => {
      const matrix = angleMatrix(ray.angles);
      const last = motion?.from.get(ray.id) ?? ray.pos;
      const pos = sub(ray.pos.map((v, i) => v + (last[i] - v) * left), this.worldOrigin);
      const { beam, beamLength } = ray;
      return {
        part: ray,
        pos,
        matrix,
        mode: ray.getBeamMode(),
        hit: beam?.disk ? localToWorld(pos, matrix, [0, 0, beam.fraction * beamLength]) : null
      };
    });
    const newest = trail.length ? trail[trail.length - 1].until - time : 0;
    return {
      layout,
      disc: isWaiting ? null : this.disc,
      ghost: isWaiting ? this.disc : null,
      room: layout.getDiscRoom(), // the card keeps its size when a disc goes in or out
      discSpin: (spin.lockAngle - (motion?.turned ?? 0) * left) * rad,
      gearSpin: (spin.gearAngle - (motion?.gearTurned ?? 0) * left) * rad,
      rays,
      springs: layout.hydraulics.map((part) => ({
        part,
        ends: part.getEnds()?.map((end) => sub(end, this.worldOrigin)) ?? null
      })),
      trail: trail.map((mark) => ({ ...mark, life: Math.min(1, (mark.until - time) / FADE_TIME) })),
      flash: newest > TRAIL_TIME - FLASH_TIME,
      faded: layout.rays.every((ray) => ray.frozen)
    };
  }

  /**
   * Covers the picture while a disc waits for the CD Lock, and for a moment after that.
   * @returns {{ sign: string, title: string, isDone: boolean } | null}
   */
  getCover() {
    const [title] = this.getStatus();
    const wait = Math.ceil(this.lockWait);
    if (wait) return { sign: String(wait), title, isDone: false };
    return this.notice?.isDone && this.notice.until > now() ? { sign: "✓", title, isDone: true } : null;
  }

  /** Two lines under the picture. */
  getStatus() {
    this._watchLock(); // the lock has its turn after the drive
    const { disc, layout, notice } = this;
    if (notice?.until > now()) return [notice.text, notice.details];
    if (!disc) return ["No disc", "Drag a CD Disk here"];
    const speed = `${Math.round(Math.abs(this.spin.lockSpeed))}°/s`;
    const active = layout.rays.find((ray) => ray.beam?.disk && ray.getBeamMode() !== "idle");
    const reading = active ?? layout.rays.find((ray) => ray.beam?.disk);
    const name = disc.getTipName();
    const wait = Math.ceil(this.lockWait);
    if (wait) return [name, `Goes into the drive in ${wait}...`];
    if (!disc.lock) return [`${name}, not locked`, speed];
    if (!reading) return [name, speed];
    const read = (port) => reading.outputs.get(port).value;
    const mode = { read: "Read", write: "Write", idle: "Idle" }[reading.getBeamMode()];
    const stack = disc.geometry.stacks > 1 ? `  Stack ${read("Stack")}` : "";
    return [
      `${name} · ${mode}`,
      `T ${read("Track")}  S ${read("LocalSector")}${stack}  ${speed}`
    ];
  }

  renderCardPreview() {
    return {
      previewKey: "cd-drive",
      tag: "div",
      className: "cd-drive-preview",
      children: [
        {
          tag: "canvas",
          className: "cd-drive-canvas",
          attrs: { role: "img", "aria-label": "CD drive, top and side view" }
        },
        { tag: "div", className: "cd-drive-status" },
        { tag: "div", className: "cd-drive-cover", attrs: { "aria-hidden": "true" } }
      ],
      mount: (el, { view }) => {
        this.card?.destroy();
        this.card = new CdDriveCard(el, this, view);
      }
    };
  }

  // --- Node ----------------------------------------------------------------------

  getCardHeaderActions() {
    return [{ id: "configure", label: "Configure", actionId: "configure" }];
  }

  getSceneActions() {
    return [
      { id: "insertDisc", label: "Insert Disc", actionId: "insertDisc", disabled: this.lockWait > 0 },
      ...(this.disc ? [{ id: "eject", label: "Eject", actionId: "eject" }] : [])
    ];
  }

  getInspectorActions() {
    const actions = [{ id: "configure", label: "Configure", primary: true }];
    if (this.disc) actions.push({ id: "eject", label: "Eject Disc" });
    actions.push({
      id: "togglePorts",
      label: this.config.showAllPorts ? "Show Main Ports Only" : "Show All Ports"
    });
    if (this.layout.hydraulics.length) {
      actions.push({ id: "unfreezeRays", label: "Unfreeze CD Rays" });
    }
    return actions;
  }

  async performAction(actionId, _payload, ctx = {}) {
    if (actionId === "configure") await ctx.openDriveModal?.(this);
    else if (actionId === "insertDisc") await ctx.openDiscPicker?.(this);
    else if (actionId === "eject") this.ejectDisc(ctx.world);
    else if (actionId === "unfreezeRays") this.unfreezeRays();
    else if (actionId === "togglePorts") this.config.showAllPorts = !this.config.showAllPorts;
    ctx.view?.refreshReadouts?.();
    ctx.renderInspector?.(ctx.world?.entities.has(this.id) ? this : null);
  }

  /** Entities whose cards are inside the card of the drive, from top to bottom. */
  getHostedEntities() {
    return this.disc ? [this.disc, ...this.parts] : [...this.parts];
  }

  /** Parts of the frame have no ports and need no card. */
  isPartCardVisible(part, portCount) {
    return part === this.disc || portCount > 0;
  }

  /** A disc can be dropped on the drive, see findProblem() for whether it goes in. */
  canTake(entity) {
    return entity.className === "gmod_wire_cd_disk";
  }

  take(entity, world) {
    return !this.insertDisc(entity, world);
  }

  /** Is a port of a part shown in the card of the drive? Wired ones always are. */
  isPartPortVisible(part, name) {
    const { mainPorts } = part.constructor;
    return this.config.showAllPorts || !mainPorts || mainPorts.includes(name);
  }

  /** The drive itself is not an entity, so there is nothing to link to. */
  setSpecialOutput() {}

  // --- Dupe ----------------------------------------------------------------------

  buildDupeInfo() {
    return {
      parts: this.parts.map((part) => part.id),
      disc: this.disc?.id ?? null
    };
  }

  applyDupeInfo(info, { world, getEntByID }) {
    const parts = (info?.parts ?? []).map(getEntByID).filter(Boolean);
    this._adoptParts(parts, world, getEntByID);
    const disc = getEntByID(info?.disc);
    if (disc) this.insertDisc(disc, world);
  }

  destroy(world) {
    this.card?.destroy();
    this.card = null;
    this.ejectDisc(world);
    this._removeWelds(world);
    for (const part of this.parts) world?.removeEntity(part.id);
    this.layout = new DriveLayout([]);
    this.value = null;
    super.destroy(world);
  }
}

function now() {
  return globalThis.performance?.now?.() ?? Date.now();
}

