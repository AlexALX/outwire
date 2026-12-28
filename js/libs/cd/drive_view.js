// js/libs/cd/drive_view.js
// Draws a CD drive from above and, below that, from the side.
//
// Both views share the horizontal axis: screen right is Y, the way the rays move.
// The top view has X going down, the side view has Z going up.

import { angleMatrix, dot, localToWorld } from "../transform.js";
import { DISC_SURFACE_Z } from "./disc.js";
import { DiscTextureCache, LensPicture, drawDisc, drawLens, pickSector } from "./surface.js";
import { getCentre, getCollider, getCorners, getCylinderBounds, getMatrix, getRims, toDrive, toPart } from "./layout.js";

const COLORS = Object.freeze({
  frame: "#35372f",
  edge: "#5b5e55",
  upperEdge: "#7d8272",
  side: "#1a1b1a",
  divider: "#3a3a3a",
  read: "#ff5a4d",
  write: "#5aa0ff",
  ray: "#9aa0a8",
  place: "#5a5a5a"
});
const TURN = 2 * Math.PI;
const MARGIN = 12;
// Above this scale the magnifier is of no use in the editor
const LENS_MAX_ZOOM = 1.5;
// Largest radius of the picture of a disc
const MAX_DISC_PIXELS = 1200;

/** Outline of points on the screen (convex hull). */
export function getHull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-6) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Corners of a prop or the rims of a round part. */
export function getOutline(part) {
  const collider = getCollider(part);
  return collider.type === "ring"
    ? getRims(part, collider.radius, collider.z0, collider.z1)
    : getCorners(part);
}

/** Maps drive coordinates to the canvas and back. */
export class Projection {
  constructor({ width, topHeight, height, camera }) {
    Object.assign(this, { width, topHeight, height, camera, scale: camera.scale });
    this.sideMiddle = (topHeight + height) / 2;
  }

  x(y) {
    return this.width / 2 + (y - this.camera.y) * this.scale;
  }

  top = (pos) => [this.x(pos[1]), this.topHeight / 2 + (pos[0] - this.camera.x) * this.scale];

  side = (pos) => [this.x(pos[1]), this.sideMiddle - (pos[2] - this.camera.z) * this.scale];

  project(view) {
    return view === "top" ? this.top : this.side;
  }

  /** Drive coordinates of a canvas point; the axis that is not seen is undefined. */
  unproject(px, py) {
    const y = this.camera.y + (px - this.width / 2) / this.scale;
    return py < this.topHeight
      ? { view: "top", y, x: this.camera.x + (py - this.topHeight / 2) / this.scale }
      : { view: "side", y, z: this.camera.z - (py - this.sideMiddle) / this.scale };
  }
}

/** Screen direction of a vector. */
export const flatten = (view, v) => (view === "top" ? [v[1], v[0]] : [v[1], -v[2]]);

const applyInverse = ([a, b, c, d, e, f], x, y) => {
  const q = a * d - b * c;
  return [(d * (x - e) - c * (y - f)) / q, (a * (y - f) - b * (x - e)) / q];
};

/**
 * What to draw:
 * @typedef {object} DriveScene
 * @property {import("./layout.js").DriveLayout} layout
 * @property {object|null} disc   CD Disk in the holder: { geometry, memory, color }
 * @property {object|null} ghost  a disc that does not fit or is not in yet, drawn as a shadow
 * @property {number} [room]      radius to leave space for while there is no such disc
 * @property {number} discSpin    turn of the holder around its up axis, radians
 * @property {number} gearSpin
 * @property {{ part, pos, matrix, mode: "idle"|"read"|"write", hit: number[]|null }[]} rays
 * @property {{ part, ends: number[][] }[]} springs
 * @property {object[]} trail     see drawDisc()
 * @property {boolean} flash      a sector was read or written just now
 * @property {boolean} faded      hydraulics are not in use
 */
export class DriveView {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ editor?: boolean }} [options] editor: the canvas has a height of its own
   *   that is shared equally by both views, there is a camera, idle beams are shown
   */
  constructor(canvas, { editor = false } = {}) {
    this.canvas = canvas;
    this.editor = editor;
    this.camera = null; // null: the whole drive fits
    this.holdExtent = false; // keep the scale while a part is dragged
    this.hover = null; // { x, y } of the cursor
    this.showLens = true;
    this.textures = new DiscTextureCache();
    this.lens = new LensPicture();
    this.projection = null;
    this.fitScale = 1;
    this.discOutline = null; // outline of the disc in the top view
    this.drawn = null; // { disc, plane, rotation } of the disc in the last picture
  }

  /** The sector { track, sector } at a point of the last picture, or null. */
  pickSector(x, y) {
    if (!this.drawn || y >= this.projection.topHeight) return null;
    const { disc, plane, rotation } = this.drawn;
    const [dx, dy] = applyInverse(plane, x, y).map((v) => v / this.projection.scale);
    return pickSector(disc, dx, dy, rotation);
  }

  /** True while the view has to be drawn again even if nothing moves. */
  get pending() {
    return this.textures.pending;
  }

  _getExtent({ layout, disc, ghost, room = 0 }) {
    if (this.holdExtent && this.extent) return this.extent;
    const { editor } = this;
    const radius = Math.max((disc ?? ghost)?.geometry.radius ?? 0, room);
    const holder = layout.lock ?? layout.gear;
    const [axisX, axisY] = holder ? holder.config.pos : [-5.93, 0];
    const boxes = layout.parts.map((part) => layout.getBounds(part));
    if (radius && layout.lock) {
      boxes.push(getCylinderBounds(layout.lock, radius, ...DISC_SURFACE_Z));
    }
    const low = (i, limit) => Math.min(limit, ...boxes.map((b) => b.min[i]));
    const high = (i, limit) => Math.max(limit, ...boxes.map((b) => b.max[i]));

    const halfX = Math.max(
      editor ? 27 : 21,
      radius ? radius + 1 : 0,
      ...layout.props.map((part) => {
        const { min, max } = layout.getBounds(part);
        return Math.max(axisX - min[0], max[0] - axisX) + (editor ? 8 : 1);
      })
    );
    const space = editor ? 8 : 1;
    this.extent = {
      axisX,
      halfX,
      minY: low(1, axisY - halfX + 1) - (editor ? 4 : 1),
      maxY: high(1, axisY + halfX - 1) + space,
      minZ: low(2, 0) - (editor ? 3 : 0),
      maxZ: high(2, editor ? 20 : 25) + (editor ? 6 : 1)
    };
    return this.extent;
  }

  _createProjection(scene, width) {
    const { minY, maxY, minZ, maxZ, axisX, halfX } = this._getExtent(scene);
    const pad = 2 * MARGIN;
    let fit = (width - pad) / (maxY - minY);
    let topHeight;
    let height;
    if (this.editor) {
      height = this.canvas.clientHeight;
      topHeight = Math.round(height / 2);
      fit = Math.min(fit, (topHeight - pad) / (2 * halfX), (topHeight - pad) / (maxZ - minZ));
    } else {
      topHeight = Math.round(2 * halfX * fit + pad);
      height = Math.round(topHeight + (maxZ - minZ) * fit + pad);
    }
    this.fitScale = fit;
    const camera = this.camera ?? {
      scale: fit,
      y: (minY + maxY) / 2,
      x: axisX,
      z: (minZ + maxZ) / 2
    };
    return new Projection({ width, topHeight, height, camera });
  }

  /**
   * @param {DriveScene} scene
   * @param {number} [pixelRatio]
   * @param {number} [discRatio] pixel ratio of the picture of the disc. It takes long to
   *   make, so it should not follow a pixelRatio that changes with the zoom.
   * @returns {Projection|null} null when the canvas is not visible
   */
  draw(scene, pixelRatio = Math.min(2, globalThis.devicePixelRatio || 1), discRatio = pixelRatio) {
    const { canvas } = this;
    const width = canvas.clientWidth;
    if (!width || (this.editor && !canvas.clientHeight)) return null;
    const projection = this._createProjection(scene, width);
    const { height, topHeight, scale } = projection;
    this.projection = projection;

    const pixelWidth = Math.round(width * pixelRatio);
    const pixelHeight = Math.round(height * pixelRatio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      if (!this.editor) canvas.style.height = `${height}px`;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const { disc } = scene;
    let texture = null;
    if (disc) {
      const pixels = Math.min(scale * discRatio, MAX_DISC_PIXELS / disc.geometry.radius);
      texture = this.textures.get(disc, pixels, discRatio, this.camera ? 140 : 0);
    }
    const painter = new DrivePainter({ ctx, projection, scene, texture, pixelRatio, editor: this.editor });
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, topHeight);
    ctx.clip();
    const discPlane = painter.drawTop();
    ctx.restore();

    ctx.fillStyle = COLORS.side;
    ctx.fillRect(0, topHeight, width, height - topHeight);
    ctx.fillStyle = COLORS.divider;
    ctx.fillRect(0, topHeight, width, 1);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, topHeight + 1, width, height);
    ctx.clip();
    painter.drawSide();
    ctx.restore();

    this.drawn = disc && discPlane ? { disc, plane: discPlane, rotation: -scene.discSpin } : null;
    this.discOutline = disc
      ? getHull(getRims(scene.layout.lock, disc.geometry.radius, ...DISC_SURFACE_Z).map(projection.top))
      : null;
    const { hover } = this;
    const zoomedIn = this.editor && scale > LENS_MAX_ZOOM * this.fitScale;
    if (disc && discPlane && hover && hover.y < topHeight && this.showLens && !zoomedIn) {
      const [dx, dy] = applyInverse(discPlane, hover.x, hover.y);
      drawLens(ctx, {
        disc,
        picture: this.lens,
        scale,
        pixelRatio,
        rotation: -scene.discSpin,
        trail: scene.trail,
        x: hover.x,
        y: hover.y,
        dx,
        dy,
        width
      });
    }
    return projection;
  }
}

class DrivePainter {
  constructor(options) {
    Object.assign(this, options);
    this.layout = this.scene.layout;
    const { lock } = this.layout;
    this.lockUp = lock ? getMatrix(lock)[2] : [0, 0, 1];
  }

  _polygon(points) {
    const { ctx } = this;
    ctx.beginPath();
    for (const p of points) ctx.lineTo(...p);
    ctx.closePath();
  }

  _box(x, y, w, h, fill) {
    const { ctx } = this;
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = COLORS.edge;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  _disk(radius) {
    this.ctx.beginPath();
    this.ctx.arc(0, 0, radius, 0, TURN);
  }

  _prop(part, view) {
    this._polygon(getHull(getCorners(part).map(this.projection.project(view))));
    this.ctx.fillStyle = COLORS.frame;
    this.ctx.fill();
    this.ctx.strokeStyle = COLORS.edge;
    this.ctx.lineWidth = 1;
    this.ctx.stroke();
  }

  /** Silhouette of a cylinder around the up axis of a part. */
  _cylinder(part, radius, z0, z1, view, fill) {
    this._polygon(getHull(getRims(part, radius, z0, z1).map(this.projection.project(view))));
    this.ctx.fillStyle = fill;
    this.ctx.fill();
  }

  /** Canvas transform that puts (0, 0) on the axis of a part at height z, in its plane. */
  _plane(part, z, view) {
    const m = getMatrix(part);
    return [
      ...flatten(view, m[1]),
      ...flatten(view, m[0]),
      ...this.projection.project(view)(toDrive(part, [0, 0, z]))
    ];
  }

  _onPlane(transform, paint) {
    this.ctx.save();
    this.ctx.transform(...transform);
    paint();
    this.ctx.restore();
  }

  /** The side of the disc that faces the viewer. Returns its plane, or null. */
  _discFace(view) {
    const { disc, discSpin, trail } = this.scene;
    const { scale, width, topHeight, height } = this.projection;
    const facing = this.lockUp[view === "top" ? 2 : 0];
    if (!disc || Math.abs(facing) < 0.12) return null;

    const [z0, z1] = DISC_SURFACE_Z;
    const plane = this._plane(this.layout.lock, facing > 0 ? z1 : z0, view);
    // Only the part of the disc that is on the screen is drawn
    const [y0, y1] = view === "top" ? [0, topHeight] : [topHeight, height];
    const radius = disc.geometry.radius * scale;
    const corners = [[0, y0], [width, y0], [0, y1], [width, y1]].map((p) => applyInverse(plane, ...p));
    const limits = [0, 1].map((i) => [
      Math.max(-radius, Math.min(...corners.map((c) => c[i]))),
      Math.min(radius, Math.max(...corners.map((c) => c[i])))
    ]);
    const box = [limits[0][0], limits[1][0], limits[0][1] - limits[0][0], limits[1][1] - limits[1][0]];
    if (box[2] > 1 && box[3] > 1) {
      this._onPlane(plane, () =>
        drawDisc(this.ctx, {
          disc,
          texture: this.texture,
          x: 0,
          y: 0,
          scale,
          rotation: -discSpin,
          pixelRatio: this.pixelRatio,
          box,
          tempKey: view,
          trail
        })
      );
    }
    return plane;
  }

  // --- Top view ----------------------------------------------------------------

  /** A prop above the disc would hide it, so it is not drawn. */
  _isVisibleFromTop(part) {
    const { disc, ghost } = this.scene;
    return isPropVisible(this.layout, part, (disc ?? ghost)?.geometry.radius);
  }

  drawTop() {
    const { layout, scene } = this;
    const byHeight = [...layout.props].sort(
      (a, b) => layout.getBounds(a).max[2] - layout.getBounds(b).max[2]
    );
    for (const part of byHeight) {
      if (this._isVisibleFromTop(part) || part === scene.selected) this._prop(part, "top");
    }
    let plane = null;
    const steps = [
      () => this._gearTop(),
      () => {
        plane = this._discTop();
      },
      () => this._lockTop()
    ];
    // An upside-down holder is seen from its other side
    for (const step of this.lockUp[2] < 0 ? steps.reverse() : steps) step();
    for (const ray of scene.rays) this._rayTop(ray);
    return plane;
  }

  _gearTop() {
    const { gear } = this.layout;
    if (!gear) return;
    const { ctx, scene } = this;
    const { scale } = this.projection;
    const { z0, z1, radius } = getCollider(gear);
    const facing = getMatrix(gear)[2][2];
    if (Math.abs(facing) < 0.999) this._cylinder(gear, radius - 0.3, z0, z1, "top", "#54585f");
    if (Math.abs(facing) <= 0.05) return;
    this._onPlane(this._plane(gear, facing > 0 ? z1 : z0, "top"), () => {
      ctx.rotate(-scene.gearSpin);
      ctx.fillStyle = "#6d7178";
      ctx.beginPath();
      for (let i = 0; i < 36; i += 1) {
        const a = (i / 36) * TURN;
        const r = (i % 4 < 2 ? radius + 0.1 : radius - 1.3) * scale;
        ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#c8ccd2";
      ctx.fillRect(4.6 * scale, -0.5 * scale, 1.5 * scale, scale);
    });
  }

  /** Outline of the disc that would fit, while the drive is empty. */
  _discPlace(view) {
    const { layout, scene, ctx, projection } = this;
    if (!layout.lock || !scene.room || scene.disc || scene.ghost) return;
    const rims = getRims(layout.lock, scene.room, ...DISC_SURFACE_Z);
    this._polygon(getHull(rims.map(projection.project(view))));
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = COLORS.place;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  _discTop() {
    const { disc, ghost } = this.scene;
    this._discPlace("top");
    if (!disc) {
      if (ghost && this.layout.lock) this._ghostTop(ghost);
      return null;
    }
    if (Math.abs(this.lockUp[2]) < 0.999) {
      this._cylinder(this.layout.lock, disc.geometry.radius, ...DISC_SURFACE_Z, "top", getColor(disc));
      this.ctx.fillStyle = "#0007";
      this.ctx.fill();
    }
    return this._discFace("top");
  }

  _ghostTop(ghost) {
    this.ctx.globalAlpha = 0.35;
    this._cylinder(this.layout.lock, ghost.geometry.radius, ...DISC_SURFACE_Z, "top", getColor(ghost));
    this.ctx.globalAlpha = 1;
  }

  _lockTop() {
    const { lock } = this.layout;
    if (!lock) return;
    const { ctx, scene } = this;
    const { scale } = this.projection;
    const { radius, z1 } = getCollider(lock);
    const facing = this.lockUp[2];
    if (Math.abs(facing) < 0.999) {
      this._cylinder(lock, radius, facing > 0 ? DISC_SURFACE_Z[1] : 0, facing > 0 ? z1 : DISC_SURFACE_Z[0], "top", "#454a52");
    }
    if (Math.abs(facing) <= 0.05) return;
    this._onPlane(this._plane(lock, facing > 0 ? z1 : 0, "top"), () => {
      ctx.rotate(-scene.discSpin);
      this._disk(radius * scale);
      ctx.fillStyle = "#2a2c30";
      ctx.fill();
      ctx.strokeStyle = "#6d7178";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#e8e8e8";
      ctx.fillRect(3.6 * scale, -0.5 * scale, 2.2 * scale, scale);
    });
  }

  _rayTop({ pos, hit, mode }) {
    const { ctx, scene } = this;
    const lit = mode !== "idle" && hit;
    ctx.beginPath();
    ctx.arc(...this.projection.top(hit ?? pos), Math.max(4, 1.7 * this.projection.scale), 0, TURN);
    ctx.fillStyle = lit ? (scene.flash ? "#fff" : COLORS[mode]) : "#17181a";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = lit ? "#fff" : COLORS.ray;
    ctx.stroke();
  }

  // --- Side view ---------------------------------------------------------------

  drawSide() {
    const { layout, scene } = this;
    for (const part of layout.props) {
      this._prop(part, "side");
      this._upperEdge(part);
    }
    // Round parts and the disc from the far one to the near one
    const facing = this.lockUp[0];
    const holderTop = layout.lock ? getCollider(layout.lock).z1 : 0;
    const gear = () => this._gearSide();
    const disc = () => this._discSide();
    const lock = (z0, z1) => () => this._lockSide(z0, z1);
    const [z0, z1] = DISC_SURFACE_Z;
    let steps = [gear, lock(0, holderTop), disc];
    if (facing > 0.05) steps = [gear, lock(0, z0), disc, lock(z1, holderTop)];
    else if (facing < -0.05) steps = [lock(z1, holderTop), disc, lock(0, z0), gear];
    for (const step of steps) step();
    for (const spring of scene.springs) this._spring(spring);
    for (const ray of scene.rays) this._raySide(ray);
  }

  /** A light edge marks the upper side of a prop. */
  _upperEdge(part) {
    const m = getMatrix(part);
    if (Math.abs(m[2][0]) > 0.05) return;
    const { ctx, projection } = this;
    const { min, max } = getCollider(part);
    const z = max[2] - 1.5 / projection.scale;
    const points = [[min[0], min[1] + 0.1], [max[0], min[1] + 0.1], [min[0], max[1] - 0.1], [max[0], max[1] - 0.1]]
      .map(([x, y]) => projection.side(toDrive(part, [x, y, z])));
    let longest = [points[0], points[1]];
    const span = ([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    for (const a of points) {
      for (const b of points) if (span([a, b]) > span(longest)) longest = [a, b];
    }
    ctx.strokeStyle = COLORS.upperEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(...longest[0]);
    ctx.lineTo(...longest[1]);
    ctx.stroke();
  }

  /** Transform for things painted on a round part seen from the side: x along, y up is -. */
  _strip(part) {
    const up = getMatrix(part)[2];
    const l = Math.hypot(up[1], up[2]);
    const along = l > 0.02 ? [0, up[2] / l, -up[1] / l] : [0, 1, 0];
    return [
      ...flatten("side", along),
      ...flatten("side", up).map((v) => -v),
      ...this.projection.side(part.config.pos)
    ];
  }

  _barrel(part, radius, z0, z1, fill, details) {
    const { ctx } = this;
    const { scale } = this.projection;
    const facing = getMatrix(part)[2][0];
    const tilted = Math.abs(facing) > 0.05;
    if (tilted) {
      this._cylinder(part, radius, z0, z1, "side", fill);
      ctx.strokeStyle = COLORS.edge;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    this._onPlane(this._strip(part), () => {
      if (!tilted) this._box(-radius * scale, -z1 * scale, 2 * radius * scale, (z1 - z0) * scale, fill);
      details?.();
    });
    if (!tilted) return;
    this._onPlane(this._plane(part, facing > 0 ? z1 : z0, "side"), () => {
      this._disk(radius * scale);
      ctx.fillStyle = "#2a2c30";
      ctx.fill();
      ctx.strokeStyle = "#6d7178";
      ctx.stroke();
    });
  }

  _gearSide() {
    const { gear } = this.layout;
    if (!gear) return;
    const { ctx, scene } = this;
    const { scale } = this.projection;
    const { radius, z0, z1 } = getCollider(gear);
    this._barrel(gear, radius, z0, z1, "#6d7178", () => {
      ctx.fillStyle = "#3b3e43";
      for (let i = 0; i < 6; i += 1) {
        const turn = (scene.gearSpin / TURN) * 9 + i;
        const q = ((((turn % 6) + 6) % 6) / 6) * 2 - 1;
        const w = Math.max(1, 1.1 * scale * Math.cos(q * 1.5));
        ctx.fillRect((radius - 0.5) * Math.sin(q * 1.45) * scale, -z1 * scale + 1, w, z1 * scale - 2);
      }
    });
  }

  _lockSide(z0, z1) {
    const { lock } = this.layout;
    if (!lock) return;
    const { ctx, scene } = this;
    const { scale } = this.projection;
    this._barrel(lock, getCollider(lock).radius, z0, z1, "#454a52", () => {
      // The mark of the holder, while it is on the near side
      if (Math.sin(scene.discSpin) >= 0 || z1 <= 5) return;
      ctx.fillStyle = "#e8e8e8";
      ctx.fillRect(5.4 * Math.cos(scene.discSpin) * scale - 1, -5.2 * scale, 2, (5.2 - z0) * scale);
    });
  }

  _discSide() {
    const { disc, ghost } = this.scene;
    const shown = disc ?? ghost;
    const { lock } = this.layout;
    this._discPlace("side");
    if (!shown || !lock) return;
    const { ctx } = this;
    const { scale } = this.projection;
    const { radius, stacks } = shown.geometry;
    const middle = (DISC_SURFACE_Z[0] + DISC_SURFACE_Z[1]) / 2;
    const half = Math.max((DISC_SURFACE_Z[1] - DISC_SURFACE_Z[0]) / 2, 1.5 / scale);
    if (!disc) ctx.globalAlpha = 0.35;
    this._cylinder(lock, radius, middle - half, middle + half, "side", getColor(shown));
    if (Math.abs(this.lockUp[0]) < 0.12) {
      this._onPlane(this._strip(lock), () => {
        ctx.fillStyle = "#ffffff70";
        ctx.fillRect(-radius * scale, -(middle + half) * scale, 2 * radius * scale, 1);
        if (stacks > 1) {
          ctx.fillStyle = "#0008";
          ctx.fillRect(-radius * scale, -middle * scale - 0.5, 2 * radius * scale, 1);
        }
      });
    } else {
      ctx.fillStyle = "#0007";
      ctx.fill();
      this._discFace("side");
    }
    ctx.globalAlpha = 1;
  }

  _spring({ part, ends }) {
    if (!ends) return;
    const { ctx, editor, layout, projection, scene } = this;
    const { scale } = projection;
    const [a, b] = ends;
    const now = Math.hypot(...a.map((v, i) => v - b[i]));
    // The body has a set length, the rod is what is left up to the ray
    const share = Math.min(1, (0.55 * layout.getLength(part)) / Math.max(0.1, now));
    const joint = b.map((v, i) => v + (a[i] - v) * share);
    const line = (from, to, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(...projection.side(from));
      ctx.lineTo(...projection.side(to));
      ctx.stroke();
    };
    ctx.globalAlpha = scene.faded && !editor ? 0.45 : 1;
    ctx.lineCap = "round";
    line(b, joint, "#111", Math.max(4, 1.5 * scale));
    line(b, joint, "#8d94a0", Math.max(2.5, 1.1 * scale));
    // The rod ends at the side of the ray that looks at the prop
    const ray = scene.rays.find((r) => r.part.id === part.config.ent1);
    let end = a;
    if (ray) {
      const side = dot(b.map((v, i) => v - a[i]), ray.matrix[1]) > 0 ? 2 : -2;
      end = localToWorld(ray.pos, ray.matrix, [part.config.lpos1[0], side, part.config.lpos1[2]]);
    }
    line(joint, end, "#d5d9df", Math.max(1.2, 0.45 * scale));
    ctx.lineCap = "butt";
    ctx.globalAlpha = 1;
  }

  _raySide({ part, pos, matrix, hit, mode, blocked }) {
    const { ctx, editor, projection, scene } = this;
    const { scale } = projection;
    const [x, y] = projection.side(pos);
    const [dx, dy] = flatten("side", matrix[2]);
    const size = Math.max(4, 3 * scale);
    const lit = mode !== "idle";
    if (lit && hit) {
      ctx.strokeStyle = scene.flash ? "#fff" : COLORS[mode];
      ctx.lineWidth = scene.flash ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(x + dx * size, y + dy * size);
      ctx.lineTo(...projection.side(hit));
      ctx.stroke();
    } else if (editor) {
      const reach = hit ? Math.hypot(...hit.map((v, i) => v - pos[i])) : 12;
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = blocked ? "#f0606099" : "#ff5a4d88";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx * reach * scale, y + dy * reach * scale);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(dx, -dy));
    ctx.fillStyle = lit ? COLORS[mode] : COLORS.ray;
    ctx.fillRect(-Math.max(4, 2.5 * scale), -size, Math.max(8, 5 * scale), size);
    ctx.restore();
  }
}

const getColor = (disc) => disc.color ?? disc.config?.color ?? "#b4c0ca";

/** Is a prop drawn in the top view? One above the disc would hide it. */
export function isPropVisible(layout, part, discRadius) {
  const { lock } = layout;
  if (!lock || !discRadius) return true;
  const box = layout.getBounds(part);
  const disc = getCylinderBounds(lock, discRadius, ...DISC_SURFACE_Z);
  const up = getMatrix(lock)[2][2];
  return (
    box.min[2] < disc.max[2] ||
    box.min[1] >= disc.max[1] ||
    Math.abs(up) < 0.5 ||
    toPart(lock, getCentre(part))[2] * up < 0
  );
}

/** Rays of a scene that stand at `offsets` from their home places. */
export function createSceneRay(layout, ray, { offset = 0, mode = "idle", hit = null, blocked = false } = {}) {
  return {
    part: ray,
    pos: layout.getRayPos(ray, offset),
    matrix: angleMatrix(ray.config.angles),
    mode,
    hit,
    blocked
  };
}

