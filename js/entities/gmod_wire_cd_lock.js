import { BaseWireEntity } from "./base_wire_entity.js";
import { getPartModel, PART_MODELS } from "../libs/cd/models.js";
import { length, sub } from "../libs/transform.js";
import { withOriginalClass } from "./original_class.js";

// Time after losing one disc to search for another
const NEW_DISK_WAIT_TIME = 2;
const DISK_IN_ATTACH_RANGE = 16;
// The class in Lua looks for a disc this often, so nobody has to know that it waits (seconds)
const USUAL_WAIT = 0.25;

/**
 * Wire CD Lock (lua/entities/gmod_wire_cd_lock.lua): grabs a free disc nearby and
 * holds it. There is no physics engine to weld them, so the disc follows the lock.
 * While the original code of Wiremod runs, its class takes and releases the disc, and this one only carries it.
 */
export class WireCdLockEntity extends withOriginalClass(BaseWireEntity) {
  #constraints = []; // that hold the disc
  #isWaiting = false; // the class in Lua has just lost a disc
  static className = "gmod_wire_cd_lock";
  static title = "CD Lock";
  static printName = "Wire CD Lock";
  static category = "Memory";
  static spawnable = false; // makes sense only as a part of a CD drive
  static mainPorts = ["Locked", "Wirelink"];

  constructor(opts = {}) {
    super(opts);
    this.model = getPartModel(opts.config?.model ?? PART_MODELS.lock).model;
    this.config.model = this.model;
    this.mass = 10;
    this.disk = null;
    this.time = 0;
    this.nextSearch = 0;

    this.defineInput("Disable", "n");
    this.defineOutput("Locked", "n");
    this.defineOutput("DiskEntity", "e");
  }

  getCollider() {
    return getPartModel(this.model).collider;
  }

  onInputChange(name, value, _prev, world) {
    if (this.original) this.original.triggerInput(name);
    else if (name === "Disable" && Number(value) >= 1) this.releaseDisk(world);
  }

  /** The disc stays where it is, only who holds it changes. */
  onOriginal(part) {
    const { disk } = this, graph = this._world?.constraintGraph;
    this.#isWaiting = false;
    if (part) {
      part.triggerInput("Disable");
      if (!disk) return;
      this.#dropConstraints(this._world);
      part.call("attach", part.getRealm(0).getEntity(disk));
      if (this.disk === disk && !part.call("get_weld")) this.#follow(null);
    } else if (disk) {
      this.#constraints = graph?.constraints.filter(({ ents }) => ents.includes(this) && ents.includes(disk)) ?? [];
    }
  }

  think(dt, world) {
    this.time += dt / 1000;
    if (this.disk) {
      this.syncDisk();
      return;
    }
    if (this.original) return;
    if (this.inputs.get("Disable").value >= 1 || this.time < this.nextSearch) return;
    const disk = this.findDisk(world);
    if (disk) this.attachDisk(disk, world);
  }

  /** Seconds until it takes another disc: it has just lost one. */
  get waitTime() {
    if (!this.original) return Math.max(0, this.nextSearch - this.time);
    if (this.disk) return 0;
    const seconds = this.original.call("get_wait") ?? 0;
    this.#isWaiting ||= seconds > USUAL_WAIT;
    return this.#isWaiting ? Math.max(seconds, 0.001) : 0; // until it has the next one
  }

  findDisk(world) {
    for (const other of world.entities.values()) {
      if (other.className !== "gmod_wire_cd_disk" || other.lock) continue;
      if (length(sub(other.pos, this.pos)) <= DISK_IN_ATTACH_RANGE) return other;
    }
    return null;
  }

  attachDisk(disk, world) {
    if (this.disk || disk.lock) return false;
    if (this.original) {
      this.original.call("attach", this.original.getRealm(0).getEntity(disk));
      return this.disk === disk;
    }
    this.#follow(disk, world);
    this.#constraints = ["NoCollide", "Weld"].map((type) => world?.constraintGraph?.addConstraint(type, this, disk)).filter(Boolean);
    this.setOutput("Locked", 1);
    this.setOutput("DiskEntity", disk);
    return true;
  }

  /** What this class has to know of the disc that it holds now, null: of none. */
  #follow(disk, world = this._world) {
    if (disk === this.disk) return;
    if (this.disk) this.disk.lock = null;
    this.disk = disk;
    this.#isWaiting = false;
    if (!disk) return;
    disk.lock = this;
    this.syncDisk();
    // The disc is shown inside of the drive this lock belongs to
    if (this.hostNodeId && disk.hostNodeId !== this.hostNodeId) disk.setHost(this.hostNodeId, world);
  }

  /** The class in Lua tells by its output what it holds. */
  setOutput(name, value) {
    if (this.original && name === "DiskEntity") this.#follow(value ?? null);
    super.setOutput(name, value);
  }

  #dropConstraints(world) {
    const constraints = this.#constraints;
    this.#constraints = [];
    for (const con of constraints) world?.constraintGraph?.removeConstraint(con);
  }

  releaseDisk(world) {
    const disk = this.disk;
    if (!disk) return null;
    if (this.original) {
      // As if a hand has pulled it out: the weld breaks, and the class in Lua hears of it
      const weld = world?.constraintGraph?.constraints.find(({ type, ents }) => type === "Weld" && ents.includes(this) && ents.includes(disk));
      if (weld) world.constraintGraph.removeConstraint(weld);
      this.#follow(null);
      return disk;
    }
    this.#dropConstraints(world);
    this.#follow(null);
    this.nextSearch = this.time + NEW_DISK_WAIT_TIME;
    this.setOutput("Locked", 0);
    this.setOutput("DiskEntity", null);
    return disk;
  }

  /** The weld: the disc stands and turns together with the lock. */
  syncDisk() {
    const { disk } = this;
    if (!disk) return;
    disk.pos = [...this.pos];
    disk.angles = [...this.angles];
    disk.angVel = [...this.angVel];
  }

  destroy(world) {
    this.releaseDisk(world);
    super.destroy(world);
  }
}
