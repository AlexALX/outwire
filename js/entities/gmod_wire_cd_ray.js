import { BaseWireEntity } from "./base_wire_entity.js";
import { getPartModel, PART_MODELS } from "../libs/cd/models.js";
import { angleMatrix, localToWorld, toTriple, worldToLocal } from "../libs/transform.js";
import { traceLine } from "../libs/trace.js";
import { makeVec } from "../world/vector.js";
import { setColor } from "../world/entity_methods.js";
import { withOriginalClass } from "./original_class.js";
import {
  BYTES_PER_BLOCK,
  TAU,
  getRawPosition,
  getSector,
  sectorsOnTrack
} from "../libs/cd/disc.js";

const DEFAULT_RANGE = 64;
const COMMAND_CELLS = 512;
const MAX_JOB_LOG = 24;
const RAD = Math.PI / 180;

// Cells of self.Command
const CMD = Object.freeze({
  WRITE: 0,
  READ: 1,
  SECTOR_GLOBAL: 2,
  SECTOR: 3,
  TRACK: 4,
  STACK: 5,
  ADDRESS_GLOBAL: 6,
  ADDRESS: 7,
  READY: 8,
  CONTINUOUS: 9,
  WAIT_ADDRESS: 10,
  TARGET_ADDRESS: 11,
  WAIT_SECTOR: 12,
  TARGET_SECTOR: 13,
  TARGET_TRACK: 14,
  RAW_VELOCITY: 21,
  RAW_ANGLE: 22,
  RAW_RADIUS: 23,
  RAW_STACK: 24,
  PRECISION: 25,
  DISK_SECTORS: 26,
  DISK_TRACKS: 27,
  FIRST_TRACK: 28,
  BYTES_PER_BLOCK: 29,
  DISK_SIZE: 30,
  DISK_VOLUME: 31,
  DISK_ID: 32
});

/**
 * Wire CD Ray (lua/entities/gmod_wire_cd_ray.lua): a beam along the up axis that
 * reads and writes the sector of the CD Disk under it.
 *
 * Difference from Wiremod: the game server thinks every 15 ms, this world may be
 * slower, and a fast disc would skip sectors. A job that waits for a sector is
 * therefore also done when the sector passed the beam since the last think.
 *
 * While the original code of Wiremod runs, its class does all of it without this difference. Then this one only knows where the beam ends, for the picture.
 */
export class WireCdRayEntity extends withOriginalClass(BaseWireEntity) {
  static className = "gmod_wire_cd_ray";
  static title = "CD Ray";
  static printName = "Wire CD Ray";
  static category = "Memory";
  static spawnable = false; // makes sense only as a part of a CD drive
  static mainPorts = ["Wirelink", "LocalPos"];
  static customPorts = ["LocalPos"];
  static hasOwnColor = true; // that of its beam

  constructor(opts = {}) {
    super(opts);
    const range = Number(opts.config?.range ?? DEFAULT_RANGE);
    this.model = getPartModel(opts.config?.model ?? PART_MODELS.ray).model;
    this.config.model = this.model;
    this.mass = 10;
    this.config.range = Number.isFinite(range) ? range : DEFAULT_RANGE;
    this.config.track = this.config.track ?? null; // see DriveLayout.getReach()
    // Our own output for wiring, not in Wiremod: place of the ray on its base prop
    this.config.localPosOutput = Boolean(opts.config?.localPosOutput);

    this.command = new Array(COMMAND_CELLS).fill(0);
    this.writeBuffer = [];
    this.disk = null;
    this.prevDisk = null;
    this.spot = null; // { sector, track, stack } the jobs work with
    this.beamLength = this.config.range;
    this.beam = null; // { fraction, disk } of the last trace, for drawing
    this.jobs = []; // last jobs, for drawing: { write, sector, track, stack, disk }
    this.jobCount = 0;

    for (const name of ["Write", "Read", "Value", "Range"]) this.defineInput(name, "n");
    for (const name of ["Data", "Sector", "LocalSector", "Track", "Stack", "Address"]) {
      this.defineOutput(name, "n");
    }
    if (this.config.localPosOutput) this.defineOutput("LocalPos", "v");
  }

  applySettings({ range = this.config.range, track = this.config.track }) {
    const next = Math.max(0, Math.min(32000, Number(range) || 0));
    if (next !== this.config.range) this.beamLength = next;
    this.config.range = next;
    this.config.track = track;
  }

  /** Beam colour: write (blue), read (red) or idle. */
  getBeamMode() {
    const write = this.readCell(CMD.WRITE);
    if (write === 1) return "write";
    return write !== 0 || this.readCell(CMD.READ) !== 0 ? "read" : "idle";
  }

  /** The registers and the buffer stay. What is in them when Lua goes is lost, as chips start again then, but the wires still say what to do. */
  onOriginal(part) {
    if (part) {
      part.call("set_registers", this.command, Array.from(this.writeBuffer, (value) => value ?? 0), this.beamLength);
      return;
    }
    this.command.fill(0);
    this.writeBuffer = [];
    this.loseDisk();
    for (const [name, { value }] of this.inputs) if (this._world.getInputWire(this.id, name)) this.onInputChange(name, value);
  }

  readCell(address) {
    if (this.original) return this.original.readCell(address);
    if (address < COMMAND_CELLS) return this.command[address];
    return this.writeBuffer[address - COMMAND_CELLS] ?? 0;
  }

  writeCell(address, value) {
    if (this.original) return this.original.writeCell(address, value);
    if (address < COMMAND_CELLS) {
      this.command[address] = value;
      if (address === CMD.READY) this.doJob();
      return true;
    }
    if (address < COMMAND_CELLS + BYTES_PER_BLOCK) {
      this.writeBuffer[address - COMMAND_CELLS] = value;
      return true;
    }
    return false;
  }

  onInputChange(name, value) {
    const number = Number(value) || 0;
    if (name === "Range") {
      this.beamLength = Math.max(0, Math.min(32000, number));
      this.original?.triggerInput(name);
      return;
    }
    if (this.original) {
      this.original.triggerInput(name);
      return;
    }
    if (name === "Write") this.command[CMD.WRITE] = number;
    else if (name === "Read") this.command[CMD.READ] = number;
    else if (name === "Value") this.writeBuffer[0] = number;
    else return;
    this.command[CMD.READY] = 1;
    this.command[CMD.CONTINUOUS] = 1;
  }

  doJob() {
    const { command, disk, spot } = this;
    if (!disk || !spot || command[CMD.READY] === 0) return;
    if (
      command[CMD.WAIT_ADDRESS] !== 0 &&
      command[CMD.TARGET_ADDRESS] !== command[CMD.ADDRESS]
    ) return;
    if (
      command[CMD.WAIT_SECTOR] !== 0 &&
      (command[CMD.TARGET_SECTOR] !== command[CMD.SECTOR] ||
        command[CMD.TARGET_TRACK] !== command[CMD.TRACK])
    ) return;

    if (command[CMD.CONTINUOUS] === 0) command[CMD.READY] = 0;
    const { sector, track, stack } = spot;
    const write = command[CMD.WRITE] !== 0;
    if (write) disk.writeSector(sector, track, stack, this.writeBuffer);
    else this.writeBuffer = [...(disk.readSector(sector, track, stack) ?? [])];
    this.logJob({ write, sector, track, stack, disk });
  }

  logJob(job) {
    const last = this.jobs[this.jobs.length - 1];
    // A continuous job repeats many times on the same sector
    const same = last && ["write", "sector", "track", "stack", "disk"].every((k) => last[k] === job[k]);
    if (same) this.jobs.pop();
    else if (this.jobs.length >= MAX_JOB_LOG) this.jobs.shift();
    this.jobCount += 1;
    this.jobs.push({ ...job, id: this.jobCount });
  }

  think(dt, world) {
    const end = localToWorld(this.pos, angleMatrix(this.angles), [0, 0, this.beamLength]);
    const trace = traceLine(world.entityWorld?.entities.values() ?? [], this.pos, end, [this]);
    const disk = trace.entity?.className === "gmod_wire_cd_disk" ? trace.entity : null;
    this.beam = { fraction: trace.fraction, disk };
    if (this.original) return;

    const [r, g, b] = { write: [0, 0, 255], read: [255, 0, 0], idle: [255, 255, 255] }[this.getBeamMode()];
    setColor(this, r, g, b, 255);
    if (disk) this.scanDisk(disk, trace.pos, dt / 1000);
    else this.loseDisk();
    this.updateOutputs();
  }

  loseDisk() {
    this.prevDisk = null;
    this.disk = null;
    this.spot = null;
    this.clearPosition();
    this.command.fill(0, CMD.PRECISION, CMD.DISK_ID + 1);
  }

  clearPosition() {
    this.command.fill(0, CMD.SECTOR_GLOBAL, CMD.ADDRESS + 1);
    this.command.fill(0, CMD.RAW_VELOCITY, CMD.RAW_STACK + 1);
  }

  scanDisk(disk, hitPos, seconds) {
    const { command } = this;
    const { geometry } = disk;
    if (this.prevDisk !== disk) {
      this.prevDisk = disk;
      command[CMD.PRECISION] = geometry.precision;
      command[CMD.DISK_SECTORS] = geometry.sectors;
      command[CMD.DISK_TRACKS] = geometry.tracks;
      command[CMD.FIRST_TRACK] = geometry.firstTrack;
      command[CMD.BYTES_PER_BLOCK] = BYTES_PER_BLOCK;
      command[CMD.DISK_SIZE] = geometry.size;
      command[CMD.DISK_VOLUME] = geometry.volume;
      command[CMD.DISK_ID] = disk.entIndex;
    }

    const lpos = worldToLocal(disk.pos, angleMatrix(disk.angles), hitPos);
    const raw = getRawPosition(geometry, lpos);
    const spot = getSector(geometry, raw);
    if (!spot) {
      this.clearPosition();
      return;
    }

    const velocity = Number(disk.angVel[1]) || 0; // the axis of the disc is its yaw
    const passed = this.findPassedSector(spot, raw.angle, velocity * RAD * seconds, disk);
    if (passed) this.standOn(disk, raw, velocity, passed);
    this.standOn(disk, raw, velocity, spot);
  }

  /** ENT:Think() at one sector: fills the registers and does the job. */
  standOn(disk, raw, velocity, spot) {
    const { command } = this;
    const { geometry } = disk;
    const local = (geometry.trackSectors.get(spot.track) ?? 0) + spot.sector;
    command[CMD.RAW_VELOCITY] = velocity;
    command[CMD.RAW_ANGLE] = raw.angle;
    command[CMD.RAW_RADIUS] = raw.radius;
    command[CMD.RAW_STACK] = raw.height;
    command[CMD.SECTOR_GLOBAL] = geometry.sectors * spot.stack + local;
    command[CMD.SECTOR] = spot.sector;
    command[CMD.TRACK] = spot.track;
    command[CMD.STACK] = spot.stack;
    command[CMD.ADDRESS_GLOBAL] = command[CMD.SECTOR_GLOBAL] * BYTES_PER_BLOCK;
    command[CMD.ADDRESS] = local * BYTES_PER_BLOCK;

    if (command[CMD.WRITE] !== 0 || command[CMD.READ] !== 0) {
      this.spot = spot;
      this.disk = disk;
      this.doJob();
    }
  }

  /** The sector a job waits for, if it went past the beam during the last `turn`. */
  findPassedSector(spot, angle, turn, disk) {
    const { command } = this;
    if (command[CMD.READY] === 0 || turn === 0) return null;
    if (command[CMD.WRITE] === 0 && command[CMD.READ] === 0) return null;

    let sector = null;
    if (command[CMD.WAIT_SECTOR] !== 0) {
      if (command[CMD.TARGET_TRACK] === spot.track) sector = command[CMD.TARGET_SECTOR];
    } else if (command[CMD.WAIT_ADDRESS] !== 0) {
      const first = disk.geometry.trackSectors.get(spot.track) ?? 0;
      sector = command[CMD.TARGET_ADDRESS] / BYTES_PER_BLOCK - first;
    }
    if (!Number.isInteger(sector) || sector < 0 || sector >= sectorsOnTrack(spot.track)) return null;
    if (sector === spot.sector) return null;

    // A turn of the disc by +x moves the beam by +x along the sector angles
    const from = turn > 0 ? angle - turn : angle;
    const to = from + Math.min(Math.abs(turn), TAU);
    const start = sector / spot.track;
    const end = Math.min(TAU, (sector + 1) / spot.track);
    const hit = [-1, 0, 1].some((k) => from < end + k * TAU && to > start + k * TAU);
    return hit ? { ...spot, sector } : null;
  }

  updateOutputs() {
    const { command } = this;
    this.setOutput("Data", this.writeBuffer[0] ?? 0);
    this.setOutput("Sector", command[CMD.SECTOR_GLOBAL]);
    this.setOutput("LocalSector", command[CMD.SECTOR]);
    this.setOutput("Track", command[CMD.TRACK]);
    this.setOutput("Stack", command[CMD.STACK]);
    this.setOutput("Address", command[CMD.ADDRESS_GLOBAL]);
  }

  /** Our own output: place of the ray in the axes of the prop it stands on. */
  setLocalPos(pos) {
    const [x, y, z] = toTriple(pos);
    const prev = this.outputs.get("LocalPos")?.value;
    if (!prev || (prev.x === x && prev.y === y && prev.z === z)) return;
    this.setOutput("LocalPos", makeVec(x, y, z));
  }
}
