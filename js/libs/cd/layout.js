// js/libs/cd/layout.js
// Geometry of a CD drive: where its parts stand and how they work together.
//
// A part is { id, className, label, config }, the same shape as an entity node and
// as an entity record of a dupe. config.pos and config.angles are relative to the
// drive, so all coordinates here are "drive coordinates" (Source axes and units).

import {
  add,
  angleMatrix,
  dot,
  length,
  localToWorld,
  matrixAngles,
  normalizeAngle,
  scale,
  sub,
  worldToLocal
} from "../transform.js";
import { DISC_MODELS, DISC_SURFACE_Z, TAU } from "./disc.js";
import { GEAR_HEIGHT, PART_MODELS, getColliderBounds, getPartModel } from "./models.js";

export const PART_CLASSES = Object.freeze({
  prop: "prop_physics",
  gear: "prop_physics",
  lock: "gmod_wire_cd_lock",
  ray: "gmod_wire_cd_ray",
  hydraulic: "gmod_wire_hydraulic"
});

// A holder sits on a gear when it is this close to its place
const JOINT_RADIUS = 1.5;
const JOINT_HEIGHT = 1.2;
const JOINT_COS = 0.985;

export function getPartKind(part) {
  if (part.className === "gmod_wire_cd_lock") return "lock";
  if (part.className === "gmod_wire_cd_ray") return "ray";
  if (part.className === "gmod_wire_hydraulic") return "hydraulic";
  return part.config.model === PART_MODELS.gear ? "gear" : "prop";
}

export const getMatrix = (part) => angleMatrix(part.config.angles);
export const toDrive = (part, local) => localToWorld(part.config.pos, getMatrix(part), local);
export const toPart = (part, pos) => worldToLocal(part.config.pos, getMatrix(part), pos);

// For a prop with a model of unknown size
const UNKNOWN_BOX = Object.freeze({ type: "box", min: [-6, -6, -6], max: [6, 6, 6] });

export const getCollider = (part) =>
  part.config.collider ?? getPartModel(part.config.model).collider ?? UNKNOWN_BOX;

const clampAbs = (v, limit) => Math.max(-limit, Math.min(limit, v));

/** Centre and size of a part in its own axes. */
export function getBox(part) {
  const { min, max } = getColliderBounds(getCollider(part));
  return {
    centre: min.map((v, i) => (v + max[i]) / 2),
    size: min.map((v, i) => max[i] - v)
  };
}

/** Middle of a part; a ray has no size here, so it is its origin. */
export function getCentre(part) {
  const kind = getPartKind(part);
  if (kind === "prop") return toDrive(part, getBox(part).centre);
  if (kind === "ray" || kind === "hydraulic") return [...part.config.pos];
  const { z0, z1 } = getCollider(part);
  return toDrive(part, [0, 0, (z0 + z1) / 2]);
}

export function getCorners(part) {
  const { min, max } = getCollider(part);
  const m = getMatrix(part);
  return Array.from({ length: 8 }, (_, i) =>
    localToWorld(part.config.pos, m, [0, 1, 2].map((k) => ((i >> k) & 1 ? max[k] : min[k])))
  );
}

/** Points on the rims of a cylinder around the up axis of a part. */
export function getRims(part, radius, ...heights) {
  const m = getMatrix(part);
  return heights.flatMap((z) =>
    Array.from({ length: 40 }, (_, i) => {
      const a = (i / 20) * Math.PI;
      return localToWorld(part.config.pos, m, [radius * Math.sin(a), radius * Math.cos(a), z]);
    })
  );
}

/** Limits of a cylinder around the up axis of a part: { min, max }. */
export function getCylinderBounds(part, radius, z0, z1) {
  const up = getMatrix(part)[2];
  const { pos } = part.config;
  const reach = up.map((n) => radius * Math.sqrt(Math.max(0, 1 - n * n)));
  return {
    min: pos.map((o, i) => o + Math.min(up[i] * z0, up[i] * z1) - reach[i]),
    max: pos.map((o, i) => o + Math.max(up[i] * z0, up[i] * z1) + reach[i])
  };
}

/** Is a point inside a prop? A positive margin makes the prop smaller. */
export function isInside(part, pos, margin = 0) {
  const { centre, size } = getBox(part);
  return toPart(part, pos).every((v, i) => Math.abs(v - centre[i]) < size[i] / 2 - margin);
}

/** The point of a prop closest to a point, both in the axes of the prop. */
export function getNearest(part, local) {
  const { centre, size } = getBox(part);
  return local.map((v, i) => centre[i] + clampAbs(v - centre[i], size[i] / 2));
}

function getDistance(part, pos) {
  const local = toPart(part, pos);
  return length(sub(local, getNearest(part, local)));
}

const round = (value, digits = 2) => {
  const k = 10 ** digits;
  return Math.round(value * k) / k || 0;
};

/** Turns a part around its middle. Axis 0 is the side view, axis 2 the top view. */
export function turnPart(part, axis, degrees, from = getMatrix(part)) {
  const c = Math.cos((degrees * Math.PI) / 180);
  const s = Math.sin((degrees * Math.PI) / 180);
  const turned = from.map(([x, y, z]) =>
    axis === 2 ? [x * c - y * s, x * s + y * c, z] : [x, y * c - z * s, y * s + z * c]
  );
  const centre = getCentre(part);
  part.config.angles = matrixAngles(turned).map((a) => round(normalizeAngle(a)));
  part.config.pos = add(part.config.pos, sub(centre, getCentre(part)));
}

export class DriveLayout {
  /** @param {(part: object) => string} [getLabel] how a message calls a part */
  constructor(parts = [], getLabel = (part) => part.label) {
    this.parts = parts;
    this.getLabel = getLabel;
    this._cache = new Map();
  }

  /** Call after a part was moved, changed, added or removed. */
  invalidate() {
    this._cache.clear();
  }

  _cached(key, compute) {
    if (!this._cache.has(key)) this._cache.set(key, compute());
    return this._cache.get(key);
  }

  ofKind(kind) {
    return this._cached(`kind:${kind}`, () => this.parts.filter((p) => getPartKind(p) === kind));
  }

  get props() {
    return this.ofKind("prop");
  }

  get rays() {
    return this.ofKind("ray");
  }

  get hydraulics() {
    return this.ofKind("hydraulic");
  }

  get lock() {
    return this.ofKind("lock")[0] ?? null;
  }

  get gear() {
    return this.ofKind("gear")[0] ?? null;
  }

  getById(id) {
    return this.parts.find((p) => p.id === id) ?? null;
  }

  /** The gear turns the holder only when the holder sits on it. */
  get joined() {
    return this._cached("joined", () => {
      const { gear, lock } = this;
      if (!gear || !lock) return false;
      const [x, y, z] = toPart(gear, lock.config.pos);
      return (
        Math.hypot(x, y) < JOINT_RADIUS &&
        Math.abs(z - GEAR_HEIGHT) < JOINT_HEIGHT &&
        dot(getMatrix(gear)[2], getMatrix(lock)[2]) > JOINT_COS
      );
    });
  }

  // --- Rays ------------------------------------------------------------------

  /** The prop a ray stands on; a ray in the air takes the closest one. */
  getBase(ray) {
    return this._cached(`base:${ray.id}`, () => {
      const under = sub(ray.config.pos, scale(getMatrix(ray)[2], 0.3));
      let best = null;
      let bestDistance = Infinity;
      for (const prop of this.props) {
        const distance = getDistance(prop, under);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = prop;
        }
      }
      return best;
    });
  }

  /** Rays move along the Y axis of the prop they stand on. */
  getAxis(ray) {
    const base = this.getBase(ray);
    return base ? getMatrix(base)[1] : [0, 1, 0];
  }

  getRayPos(ray, offset = 0) {
    return add(ray.config.pos, scale(this.getAxis(ray), offset));
  }

  /** Free way of a ray: while there is a prop under it and none in front of it. */
  getFreeWay(ray) {
    return this._cached(`way:${ray.id}`, () => {
      const base = this.getBase(ray);
      const axis = this.getAxis(ray);
      let normal = getMatrix(ray)[2];
      if (base) {
        // The side of the prop that the ray stands on
        const { centre, size } = getBox(base);
        const side = toPart(base, ray.config.pos).map((v, i) => (v - centre[i]) / size[i]);
        const k = Math.abs(side[0]) > Math.abs(side[2]) ? 0 : 2;
        normal = scale(getMatrix(base)[k], side[k] < 0 ? -1 : 1);
      }
      const at = (offset, height) =>
        add(add(ray.config.pos, scale(axis, offset)), scale(normal, height));
      const supported = (offset) => this.props.some((p) => isInside(p, at(offset, -0.6), -0.05));
      const blocked = (offset) => this.props.some((p) => isInside(p, at(offset, 1.5)));
      const onProp = supported(0);
      const limit = onProp ? 160 : 60;
      let way = 0;
      while (way < limit && !blocked(way + 3.5) && (!onProp || supported(way + 3.5))) way += 0.1;
      return way;
    });
  }

  /** How far a ray may move: the setting of the ray or its free way. */
  getReach(ray) {
    return ray.config.track ?? this.getFreeWay(ray);
  }

  /** entity(DriveBase):toLocal(Reader:pos()): the constant ReaderPos of a firmware. */
  getLocalPos(ray) {
    const base = this.getBase(ray);
    return (base ? toPart(base, ray.config.pos) : [...ray.config.pos]).map((v) => round(v));
  }

  /** Lowest position of a firmware, where outwards is negative: the shortest way of all rays. */
  getMaxPos() {
    const ways = this.rays.map((ray) => this.getReach(ray));
    return ways.length ? -round(Math.min(...ways), 1) : 0;
  }

  /**
   * Where the beam of a ray meets the disc, in the axes of the holder.
   * @returns {{ error: string } | { hit: number[], direction: number[], pos: number[],
   *   length: number, top: boolean }}
   */
  aim(ray, offset = 0) {
    const { lock } = this;
    const matrix = getMatrix(lock);
    const from = this.getRayPos(ray, offset);
    const beam = getMatrix(ray)[2];
    const p = toPart(lock, from);
    const q = matrix.map((axis) => dot(axis, beam));
    const [z0, z1] = DISC_SURFACE_Z;
    const below = p[2] <= (z0 + z1) / 2;
    const gap = below ? z0 - p[2] : p[2] - z1;
    if (gap < 0 || (below ? q[2] : -q[2]) < 0.05) {
      return { error: `${this.getLabel(ray)} does not face the disc` };
    }
    const distance = gap / Math.abs(q[2]);
    const range = Number(ray.config.range) || 0;
    if (distance > range) {
      return {
        error: `${this.getLabel(ray)}: range is ${round(range, 1)}, the disc is ${Math.round(distance)} away`
      };
    }
    for (let i = 1; i < 20; i += 1) {
      const point = add(from, scale(beam, (distance * i) / 20));
      const wall = this.props.find((prop) => isInside(prop, point, 0.2));
      if (wall) return { error: `${this.getLabel(ray)} is blocked by ${this.getLabel(wall)}` };
    }
    return {
      hit: [p[0] + q[0] * distance, p[1] + q[1] * distance],
      direction: q,
      pos: add(from, scale(beam, distance)),
      length: distance,
      top: !below
    };
  }

  // --- Disc ------------------------------------------------------------------

  /** The prop that a disc of this radius would hit. Props may stand at any angle. */
  findObstacle(radius) {
    const { lock } = this;
    if (!lock) return null;
    return this._cached(`obstacle:${radius}`, () => {
      const [z0, z1] = DISC_SURFACE_Z;
      const disc = getCylinderBounds(lock, radius, z0, z1);
      const m = getMatrix(lock);
      const touches = (prop) => {
        const box = this.getBounds(prop);
        if (box.min.some((v, i) => v > disc.max[i] || box.max[i] < disc.min[i])) return false;
        for (let r = radius; r > 0; r -= 2) {
          const steps = Math.ceil((TAU * r) / 2);
          for (let i = 0; i < steps; i += 1) {
            const a = (i / steps) * TAU;
            for (const z of [z0 + 0.1, (z0 + z1) / 2, z1 - 0.1]) {
              const point = localToWorld(lock.config.pos, m, [r * Math.sin(a), r * Math.cos(a), z]);
              if (isInside(prop, point)) return true;
            }
          }
        }
        return false;
      };
      return this.props.find(touches) ?? null;
    });
  }

  /** Radius of the disc model that fits the drive best, 0 without a CD Lock. */
  getDiscRoom() {
    const { lock } = this;
    if (!lock) return 0;
    return this._cached("room", () => {
      const reach = Math.max(
        0,
        ...this.rays.map((ray) => {
          const [x, y] = toPart(lock, this.getRayPos(ray, this.getReach(ray)));
          return Math.hypot(x, y);
        })
      );
      const radii = DISC_MODELS.map((m) => m.radius).filter((r) => !this.findObstacle(r));
      const distance = (radius) => Math.abs(radius - reach);
      return radii.reduce((best, r) => (distance(r) < distance(best) ? r : best), radii[0] ?? 0);
    });
  }

  /** What keeps the drive from reading a disc, or "". */
  findProblem() {
    if (!this.lock) return "No CD Lock";
    if (!this.gear) return "No gear";
    if (!this.joined) return "The gear does not touch the holder";
    if (!this.rays.length) return "No CD Ray";
    const aims = this.rays.map((ray) => this.aim(ray));
    return aims.every((a) => a.error) ? aims[0].error : "";
  }

  // --- Hydraulics ------------------------------------------------------------

  getHydraulic(ray) {
    return this.hydraulics.find((h) => h.config.ent1 === ray.id) ?? null;
  }

  /** Ends of a hydraulic when its ray has moved by `offset`, or null. */
  getEnds(hydraulic, offset = 0) {
    const ray = this.getById(hydraulic.config.ent1);
    const prop = this.getById(hydraulic.config.ent2);
    if (!ray || !prop) return null;
    return [
      localToWorld(this.getRayPos(ray, offset), getMatrix(ray), hydraulic.config.lpos1),
      toDrive(prop, hydraulic.config.lpos2)
    ];
  }

  getLength(hydraulic, offset = 0) {
    const ends = this.getEnds(hydraulic, offset);
    return ends ? length(sub(ends[1], ends[0])) : 0;
  }

  /** Value of the Length input that keeps the ray at home. */
  getHomeLength(hydraulic) {
    return round((hydraulic.config.negate ? -1 : 1) * this.getLength(hydraulic));
  }

  /** Does the hydraulic pull its ray outwards when it gets shorter? */
  pullsOutwards(hydraulic) {
    const ends = this.getEnds(hydraulic);
    const ray = this.getById(hydraulic.config.ent1);
    return Boolean(ends) && dot(sub(ends[1], ends[0]), this.getAxis(ray)) > 0;
  }

  /** Default end of a hydraulic: next to the end of the prop that the ray slides on. */
  attachHydraulic(hydraulic) {
    const ray = this.getById(hydraulic.config.ent1);
    const prop = this.getById(hydraulic.config.ent2);
    const base = ray && this.getBase(ray);
    if (!ray || !prop || !base) return;
    const { centre, size } = getBox(base);
    const outwards = dot(sub(getCentre(prop), ray.config.pos), getMatrix(base)[1]) > 0 ? 1 : -1;
    const local = toPart(base, toDrive(ray, [0, 0, hydraulic.config.lpos1[2]]));
    local[1] = centre[1] + (outwards * size[1]) / 2;
    hydraulic.config.lpos2 = getNearest(prop, toPart(prop, toDrive(base, local))).map((v) => round(v));
  }

  // --- Size ------------------------------------------------------------------

  /** Limits of a part in drive coordinates: { min, max }. */
  getBounds(part) {
    const kind = getPartKind(part);
    if (kind === "hydraulic") {
      const [a, b] = this.getEnds(part) ?? [[0, 0, 0], [0, 0, 0]];
      return { min: a.map((v, i) => Math.min(v, b[i]) - 0.4), max: a.map((v, i) => Math.max(v, b[i]) + 0.4) };
    }
    if (kind === "ray") {
      // A small box that stands on its base with the beam upwards
      const { pos } = part.config;
      const [, , up] = getMatrix(part);
      const spread = up.map((n) => 2.5 * Math.sqrt(Math.max(0, 1 - n * n)));
      return {
        min: pos.map((o, i) => o + Math.min(0, 3 * up[i]) - spread[i]),
        max: pos.map((o, i) => o + Math.max(0, 3 * up[i]) + spread[i])
      };
    }
    if (kind === "prop") {
      const corners = getCorners(part);
      return {
        min: [0, 1, 2].map((i) => Math.min(...corners.map((c) => c[i]))),
        max: [0, 1, 2].map((i) => Math.max(...corners.map((c) => c[i])))
      };
    }
    const { radius, z0, z1 } = getCollider(part);
    return getCylinderBounds(part, radius, z0, z1);
  }
}
