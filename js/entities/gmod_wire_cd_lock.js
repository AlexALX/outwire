import { BaseWireEntity } from "./base_wire_entity.js";
import { getPartModel, PART_MODELS } from "../libs/cd/models.js";
import { length, sub } from "../libs/transform.js";

// Time after losing one disc to search for another
const NEW_DISK_WAIT_TIME = 2;
const DISK_IN_ATTACH_RANGE = 16;

/**
 * Wire CD Lock (lua/entities/gmod_wire_cd_lock.lua): grabs a free disc nearby and
 * holds it. There is no physics engine to weld them, so the disc follows the lock.
 */
export class WireCdLockEntity extends BaseWireEntity {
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
    this.weld = null;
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
    if (name === "Disable" && Number(value) >= 1) this.releaseDisk(world);
  }

  think(dt, world) {
    this.time += dt / 1000;
    if (this.disk) {
      this.syncDisk();
      return;
    }
    if (this.inputs.get("Disable").value >= 1 || this.time < this.nextSearch) return;
    const disk = this.findDisk(world);
    if (disk) this.attachDisk(disk, world);
  }

  /** Seconds until it takes another disc: it has just lost one. */
  get waitTime() {
    return Math.max(0, this.nextSearch - this.time);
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
    this.disk = disk;
    disk.lock = this;
    this.syncDisk();
    this.weld = world?.constraintGraph?.addConstraint("Weld", this, disk);
    this.setOutput("Locked", 1);
    this.setOutput("DiskEntity", disk);
    // The disc is shown inside of the drive this lock belongs to
    if (this.hostNodeId && disk.hostNodeId !== this.hostNodeId) disk.setHost(this.hostNodeId, world);
    return true;
  }

  releaseDisk(world) {
    const disk = this.disk;
    if (!disk) return null;
    if (this.weld) world?.constraintGraph?.removeConstraint(this.weld);
    this.weld = null;
    this.disk = null;
    disk.lock = null;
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
