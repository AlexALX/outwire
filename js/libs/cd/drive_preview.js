// js/libs/cd/drive_preview.js
// A small program that plays the role of a firmware in the drive editor: it spins the
// disc up and lets the rays read random sectors, to show whether the drive can work.

import { TAU, getTrackEdges, sectorsOnTrack } from "./disc.js";
import { PHYSICS_STEP, stepSpin } from "./drive_physics.js";
import { createSceneRay } from "./drive_view.js";
import { getMatrix } from "./layout.js";
import { getVisibleStacks } from "./surface.js";
import { dot } from "../transform.js";

const SPIN_UP_TIME = 1.2; // seconds
const RAY_SPEED = 40; // units per second
const SPIN_UP_SPEED = 400; // degrees per second
const SETTLE_STEPS = 3;
const TRAIL_TIME = 0.5; // seconds that a read sector fades

const mod = (v, n) => ((v % n) + n) % n;

export class DrivePreview {
  constructor(layout) {
    this.layout = layout;
    this.enabled = true;
    this.insert(null);
  }

  /** Puts a disc into the holder and starts again. */
  insert(disc) {
    this.wanted = disc;
    this.disc = null;
    this.error = "";
    this.message = "No disc";
    this.stage = "stop"; // "spin" and then "read"
    this.time = 0;
    this.job = null;
    this.queue = [];
    this.places = null;
    this.trail = [];
    this.flash = 0;
    this.spin ??= { gearSpeed: 0, lockSpeed: 0, gearAngle: 0, lockAngle: 0 };
    this.offsets = new Map();
    this.layout.invalidate();
    if (!disc) return;

    const obstacle = this.layout.lock && this.layout.findObstacle(disc.geometry.radius);
    if (!this.layout.lock) this._fail("No CD Lock");
    else if (obstacle) this._fail(`The disc hits ${this.layout.getLabel(obstacle)}`);
    else {
      this.disc = disc;
      this.stage = "spin";
      this.message = "Spinning up";
    }
    if (!this.enabled) this._rest();
  }

  restart() {
    this.insert(this.wanted);
  }

  /** Everything goes home while a part is being moved; restart() goes on. */
  hold() {
    this.stage = "stop";
    this.job = null;
    this.offsets.clear();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    this.restart();
  }

  _fail(message) {
    this.error = message;
    this.message = message;
    this.stage = "stop";
  }

  /** With the simulation off everything stands at home, problems are still named. */
  _rest() {
    Object.assign(this.spin, { gearSpeed: 0, lockSpeed: 0 });
    this.offsets.clear();
    if (!this.disc) return;
    const problem = this.layout.findProblem();
    if (problem) this._fail(problem);
    else this.message = "Stopped";
    this.stage = "stop";
  }

  /**
   * The ray that can stand over the middle of a track, and how far it has to move.
   * The spot of a beam goes over the disc in a straight line.
   */
  _findRay(track, stack) {
    const { layout, disc } = this;
    const [inner, outer] = getTrackEdges(disc.geometry, track);
    const matrix = getMatrix(layout.lock);
    for (const ray of layout.rays) {
      const aim = layout.aim(ray);
      if (aim.error || (aim.top ? getVisibleStacks(disc.geometry) - 1 : 0) !== stack) continue;
      const axis = layout.getAxis(ray);
      const move = matrix.map((m) => dot(m, axis));
      const step = [0, 1].map((i) => move[i] - (aim.direction[i] * move[2]) / aim.direction[2]);
      const goal = (inner + outer) / 2;
      const a = step[0] ** 2 + step[1] ** 2;
      const b = aim.hit[0] * step[0] + aim.hit[1] * step[1];
      const root = Math.sqrt(Math.max(0, b * b - a * (aim.hit[0] ** 2 + aim.hit[1] ** 2 - goal ** 2)));
      const reach = layout.getReach(ray);
      const candidates = a > 1e-6 ? [(-b + root) / a, (-b - root) / a, 0, reach] : [0];
      for (const candidate of candidates) {
        const offset = Math.max(0, Math.min(reach, candidate));
        const spot = [0, 1].map((i) => aim.hit[i] + step[i] * offset);
        const r = Math.hypot(...spot);
        const fits = r >= inner && r < outer;
        if (fits && !layout.aim(ray, offset).error) {
          return { ray, offset, spot: Math.PI + Math.atan2(...spot) };
        }
      }
    }
    return null;
  }

  /** Tracks that the rays can reach. */
  _findPlaces() {
    const { firstUsable, lastUsable } = this.disc.geometry;
    const places = [];
    for (let stack = 0; stack < getVisibleStacks(this.disc.geometry); stack += 1) {
      for (let track = firstUsable; track <= lastUsable; track += 1) {
        const place = this._findRay(track, stack);
        if (place) places.push({ track, stack, ...place });
      }
    }
    return places;
  }

  _nextJob() {
    if (!this.queue.length) {
      const places = (this.places ??= this._findPlaces());
      if (!places.length) {
        this.job = null;
        return;
      }
      // A few neighbouring sectors of one random track
      const place = places[Math.floor(Math.random() * places.length)];
      const count = sectorsOnTrack(place.track);
      const first = Math.floor(Math.random() * count);
      for (let i = 0; i < Math.min(6, count); i += 1) {
        this.queue.push({ ...place, sector: (first + i) % count });
      }
    }
    this.job = { ...this.queue.shift(), wait: SETTLE_STEPS };
  }

  step() {
    if (!this.enabled) return;
    const { spin, layout } = this;
    const running = this.stage !== "stop";
    const { lastUsable = 1 } = this.disc?.geometry ?? {};
    const readSpeed = Math.max(300, Math.min(2000, Math.round(70 / Math.max(1, lastUsable)) * 100));
    const goal = running ? (this.stage === "spin" ? SPIN_UP_SPEED : readSpeed) : 0;
    // The firmware pushes the gear, and the disc turns with a negative yaw
    if (-spin.gearSpeed < goal) spin.gearSpeed -= (goal + spin.gearSpeed) * 0.0675;
    const before = spin.lockAngle;
    stepSpin(spin, { joined: layout.joined, driven: goal > 0 });

    this.flash = Math.max(0, this.flash - PHYSICS_STEP);
    for (const mark of this.trail) mark.life -= PHYSICS_STEP / TRAIL_TIME;
    this.trail = this.trail.filter((mark) => mark.life > 0);
    this._moveRays();
    if (!running) return;

    if (this.stage === "spin") {
      this.time += PHYSICS_STEP;
      if (this.time <= SPIN_UP_TIME) return;
      const problem = layout.findProblem();
      if (problem) {
        this._fail(problem);
        return;
      }
      this.stage = "read";
      this._nextJob();
      return;
    }
    this._read(before);
  }

  _moveRays() {
    const { job } = this;
    for (const ray of this.layout.rays) {
      const offset = this.offsets.get(ray.id) ?? 0;
      const goal = job ? (job.ray === ray ? job.offset : offset) : 0;
      const step = Math.min(Math.abs(goal - offset), RAY_SPEED * PHYSICS_STEP);
      this.offsets.set(ray.id, offset + Math.sign(goal - offset) * step);
    }
  }

  _read(before) {
    const { job, spin } = this;
    if (!job) {
      this.message = "No sectors within reach";
      return;
    }
    if (Math.abs(this.offsets.get(job.ray.id) - job.offset) > 0.05) {
      this.message = "Seek";
      return;
    }
    this.message = "Read";
    if (job.wait > 0) {
      job.wait -= 1;
      return;
    }
    // Did the wanted sector pass under the ray during this step?
    const turn = (spin.lockSpeed * PHYSICS_STEP * Math.PI) / 180;
    const angle = mod(job.spot + (before * Math.PI) / 180, TAU);
    const from = Math.min(angle, angle + turn);
    const to = Math.max(angle, angle + turn);
    const start = job.sector / job.track;
    const end = Math.min(TAU, (job.sector + 1) / job.track);
    if (![-TAU, 0, TAU].some((k) => from < end + k && to >= start + k)) return;
    this.trail.push({ sector: job.sector, track: job.track, write: false, life: 1 });
    this.flash = 0.12;
    this._nextJob();
  }

  getScene(selected = null) {
    const { layout, disc, job, spin } = this;
    const active = this.stage === "read" ? job?.ray : null;
    const rays = layout.rays.map((ray) => {
      const offset = this.offsets.get(ray.id) ?? 0;
      const aim = layout.lock ? layout.aim(ray, offset) : { error: "No CD Lock" };
      return createSceneRay(layout, ray, {
        offset,
        mode: ray === active ? "read" : "idle",
        hit: aim.error ? null : aim.pos,
        blocked: Boolean(aim.error)
      });
    });
    return {
      layout,
      disc,
      ghost: disc ? null : this.wanted,
      discSpin: (spin.lockAngle * Math.PI) / 180,
      gearSpin: (spin.gearAngle * Math.PI) / 180,
      rays,
      springs: layout.hydraulics.map((part) => {
        const ray = layout.getById(part.config.ent1);
        return { part, ends: layout.getEnds(part, this.offsets.get(ray?.id) ?? 0) };
      }),
      trail: this.trail,
      flash: this.flash > 0,
      faded: false,
      selected
    };
  }

  /** Second line of the status: what the disc and the rays are doing. */
  getDetails() {
    const { job, spin, disc, layout } = this;
    const speed = (v) => `${Math.round(Math.abs(v))}°/s`;
    if (this.stage === "read" && job) {
      const stack = getVisibleStacks(disc.geometry) > 1 ? `  Stack ${job.stack}` : "";
      return `T ${job.track}  S ${job.sector}${stack}  ${speed(spin.lockSpeed)}`;
    }
    if (Math.abs(spin.gearSpeed) > 5 && !layout.joined) {
      return `Gear ${speed(spin.gearSpeed)}, holder ${speed(spin.lockSpeed)}`;
    }
    return disc ? speed(spin.lockSpeed) : "";
  }
}

