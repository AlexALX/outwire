// js/libs/cd/surface.js
// Draws the surface of a CD Disk with its real grid of sectors.
//
// The canvas looks at the disc along its axis: screen right is the local Y axis and
// screen down is the local X axis. The CD Ray counts sector angles as pi + atan2(x, y),
// so sector s of track t spans the canvas angles s / t - pi ... (s + 1) / t - pi.

import { DISC_HOLE, TAU, getTrackEdges, sectorKey, sectorsOnTrack } from "./disc.js";

const COLORS = Object.freeze({
  gridBack: "#0000002b",
  gridCell: "#ffffff2b",
  gridPlain: "#ffffff24",
  grooves: ["#ffffff30", "#00000026"],
  data: "#0b1030",
  read: "#ff6a4d",
  write: "#5aa0ff"
});
const GROOVES_PER_UNIT = 2;
const LENS_RADIUS = 62;
const HUB_RADIUS = DISC_HOLE * 1.22; // a ring around the hole, for looks

/** Stacks that can be reached: one from each side of the disc. */
export const getVisibleStacks = (geometry) => Math.min(2, geometry.stacks);

function createLayer(size) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.translate(size / 2, size / 2);
  return ctx;
}

function strokeArc(ctx, radius, from, to, width, color) {
  if (radius <= 0 || width <= 0 || to <= from) return;
  ctx.beginPath();
  ctx.arc(0, 0, radius, from, to);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

const sectorAngles = (sector, track) => [
  sector / track - Math.PI,
  Math.min(TAU, (sector + 1) / track) - Math.PI
];

/** Draws sectors of one disc at one scale around (0, 0), not turned. */
class SectorPainter {
  constructor(geometry, scale, pixelRatio) {
    this.geometry = geometry;
    this.scale = scale; // pixels of the picture per unit
    this.pixelRatio = pixelRatio;
    const cell = (geometry.precision * scale) / pixelRatio;
    this.gap = (cell >= 14 ? 1.8 : cell >= 8 ? 1.2 : cell >= 4 ? 0.75 : 0) * pixelRatio;
    this.dataAlpha = getVisibleStacks(geometry) > 1 ? 0.38 : 0.56;
    // Fine rings on every track, but not closer than 3 pixels
    this.grooves = Math.min(Math.floor(cell / 3), geometry.precision * GROOVES_PER_UNIT);
  }

  _trackEdges(track) {
    return getTrackEdges(this.geometry, track).map((edge) => edge * this.scale);
  }

  /** @param {number[][]} spots [sector, track] of each; one path, see drawGrid() */
  _fillSectors(ctx, spots, color) {
    const inset = this.gap ? this.gap / 2 : -0.4;
    ctx.beginPath();
    for (const [sector, track] of spots) {
      const edges = this._trackEdges(track);
      const [inner, outer] = [edges[0] + inset, edges[1] - inset];
      const [start, end] = sectorAngles(sector, track);
      const half = this.gap / (edges[0] + edges[1]);
      const [from, to] = [start + half, end - half];
      if (outer <= inner || to <= from) continue;
      ctx.moveTo(inner * Math.cos(from), inner * Math.sin(from));
      ctx.arc(0, 0, inner, from, to);
      ctx.arc(0, 0, outer, to, from, true);
      ctx.closePath();
    }
    ctx.fillStyle = color;
    ctx.fill();
  }

  _fillTracks(ctx, first, last, color) {
    const [inner] = this._trackEdges(first);
    const [, outer] = this._trackEdges(last);
    strokeArc(ctx, (inner + outer) / 2, 0, TAU, outer - inner, color);
  }

  /**
   * All lines between the sectors are one path: a stroke for every sector takes hundreds
   * of milliseconds in Firefox.
   * @param {number[][]} spots the sectors to draw, as [sector, track]
   */
  drawGrid(ctx, spots) {
    const { scale, pixelRatio } = this;
    const { firstUsable, lastUsable } = this.geometry;
    if (lastUsable < firstUsable) return;
    this._fillTracks(ctx, firstUsable, lastUsable, this.gap ? COLORS.gridCell : COLORS.gridPlain);
    if (this.gap) {
      ctx.beginPath();
      for (const [sector, track] of spots) {
        const [from, to] = this._trackEdges(track);
        const [angle] = sectorAngles(sector, track);
        ctx.moveTo(from * Math.cos(angle), from * Math.sin(angle));
        ctx.lineTo(to * Math.cos(angle), to * Math.sin(angle));
      }
      for (const track of new Set(spots.map((spot) => spot[1]))) {
        if (track === firstUsable) continue;
        const [radius] = this._trackEdges(track);
        ctx.moveTo(-radius, 0);
        ctx.arc(0, 0, radius, -Math.PI, Math.PI);
      }
      ctx.lineWidth = this.gap;
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "#000";
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = COLORS.gridBack;
      ctx.stroke();
    }

    // Mark at sector 0, where the numbering starts: before the first track, if there is room
    const [inner] = this._trackEdges(firstUsable);
    const mark = Math.max(DISC_HOLE * scale, inner - 1.8 * scale);
    ctx.beginPath();
    ctx.moveTo(-mark, 0);
    ctx.lineTo(-(mark + 1.8 * scale), 0);
    ctx.lineWidth = 2 * pixelRatio;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
  }

  /**
   * Light and dark rings in turn, to be seen on a disc of any colour. Only a few for each
   * track: a stroke of a large ring is slow in Firefox.
   */
  drawGrooves(ctx, spots) {
    const step = (this.geometry.precision * this.scale) / this.grooves;
    for (const track of new Set(spots.map((spot) => spot[1]))) {
      const [inner, outer] = this._trackEdges(track);
      for (let i = 0; i < this.grooves; i += 1) {
        const radius = inner + (i + 0.5) * step;
        if (radius < outer) strokeArc(ctx, radius, 0, TAU, 0.8 * this.pixelRatio, COLORS.grooves[i % 2]);
      }
    }
  }

  /** @param {number[][][]} stacks written sectors of each stack, as [sector, track] */
  drawWritten(data, mask, stacks) {
    data.globalAlpha = this.dataAlpha;
    for (const spots of stacks) this._fillSectors(data, spots, COLORS.data);
    data.globalAlpha = 1;
    this._fillSectors(mask, stacks.flat(), "#fff");
  }
}

/**
 * Pictures of one disc at one scale: the grid, the grooves, the written sectors and their
 * mask.
 * `disc` is anything with { geometry, memory }, e.g. a CD Disk entity.
 */
export class DiscTexture {
  constructor(disc, scale, pixelRatio) {
    const { geometry } = disc;
    this.geometry = geometry;
    this.scale = scale; // pixels of the picture per unit
    this.size = Math.ceil(geometry.radius * scale) * 2 + 2;
    this.painter = new SectorPainter(geometry, scale, pixelRatio);
    this.temp = new Map(); // scratch canvases, see drawDisc()

    this.grid = createLayer(this.size);
    this.grooves = this.painter.grooves > 0 ? createLayer(this.size) : null;
    const all = getSectorsAround(geometry, { radius: 0, angle: 0, reach: geometry.radius });
    this.painter.drawGrid(this.grid, all);
    if (this.grooves) this.painter.drawGrooves(this.grooves, all);
    this._resetData();
    this.update(disc);
  }

  /** The layers of an empty disc are not created: they take a lot of memory. */
  _resetData() {
    this.data = null;
    this.mask = null;
    this.written = new Set();
  }

  get hasData() {
    return Boolean(this.mask);
  }

  /** Draws sectors written since the last call; starts again if some are gone. */
  update({ memory }) {
    for (const key of this.written) {
      if (memory.has(key)) continue;
      this._resetData();
      break;
    }
    if (this.written.size === memory.size) return;

    const { firstUsable, lastUsable } = this.geometry;
    const stacks = getVisibleStacks(this.geometry);
    const added = Array.from({ length: stacks }, () => []);
    for (const key of memory.keys()) {
      if (this.written.has(key)) continue;
      this.written.add(key);
      const [sector, track, stack] = key.split(".").map(Number);
      const visible =
        track >= firstUsable && track <= lastUsable && stack < stacks && sector < sectorsOnTrack(track);
      if (visible) added[stack].push([sector, track]);
    }
    if (!added.some((spots) => spots.length)) return;
    this.data ??= createLayer(this.size);
    this.mask ??= createLayer(this.size);
    this.painter.drawWritten(this.data, this.mask, added);
  }

  /** Draws the layer "grid", "grooves", "data" or "mask" of the disc around (x, y). */
  drawLayer(ctx, name, { x, y, scale, rotation }) {
    const layer = this[name];
    if (!layer) return;
    const size = (this.size * scale) / this.scale;
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.drawImage(layer.canvas, -size / 2, -size / 2, size, size);
    ctx.rotate(-rotation);
    ctx.translate(-x, -y);
  }

  getTemp(key, width, height) {
    return getScratch(this.temp, key, width, height);
  }
}

/** A canvas that is used again in the next frames. */
function getScratch(map, key, width, height) {
  let ctx = map.get(key);
  if (!ctx || ctx.canvas.width < width || ctx.canvas.height < height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    ctx = canvas.getContext("2d");
    map.set(key, ctx);
  }
  return ctx;
}

/**
 * Picture of the small part of a disc that is under the magnifier. It is drawn anew for
 * every frame: a picture of the whole disc would have to be made again on every step of
 * the zoom, and the browser stops for as long as that takes.
 */
export class LensPicture {
  constructor() {
    this.scratch = new Map();
    this.layers = new Set(); // names of the layers that are in use now
  }

  get hasData() {
    return this.layers.has("mask");
  }

  /**
   * @param {object} view box [x, y, w, h] and the centre (x, y) of the disc on the canvas,
   *   scale (pixels per unit), rotation, pixelRatio
   */
  update(disc, view) {
    const { box, x, y, scale, rotation, pixelRatio } = view;
    const { geometry, memory } = disc;
    const [left, top, width, height] = box;
    this.box = box;
    this.pixels = [width * pixelRatio, height * pixelRatio];
    const painter = new SectorPainter(geometry, scale * pixelRatio, pixelRatio);
    this.layers.clear();
    const begin = (name) => {
      this.layers.add(name);
      const ctx = this.getTemp(name, ...this.pixels.map(Math.ceil));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.translate((x - left) * pixelRatio, (y - top) * pixelRatio);
      ctx.rotate(rotation);
      return ctx;
    };

    const dx = left + width / 2 - x;
    const dy = top + height / 2 - y;
    const seen = getSectorsAround(geometry, {
      radius: Math.hypot(dx, dy) / scale,
      angle: Math.atan2(dy, dx) - rotation,
      reach: Math.hypot(width, height) / 2 / scale
    });
    painter.drawGrid(begin("grid"), seen);
    if (painter.grooves > 0) painter.drawGrooves(begin("grooves"), seen);

    const written = Array.from({ length: getVisibleStacks(geometry) }, (_, stack) =>
      seen.filter(([sector, track]) => memory.has(sectorKey(sector, track, stack)))
    );
    if (written.some((spots) => spots.length)) {
      painter.drawWritten(begin("data"), begin("mask"), written);
    }
    return this;
  }

  drawLayer(ctx, name) {
    if (!this.layers.has(name)) return;
    ctx.drawImage(this.scratch.get(name).canvas, 0, 0, ...this.pixels, ...this.box);
  }

  getTemp(key, width, height) {
    return getScratch(this.scratch, key, width, height);
  }
}

/**
 * Sectors not farther than `reach` from a point of the disc, as [sector, track].
 * @param {{ radius: number, angle: number, reach: number }} spot in units and canvas radians
 */
export function getSectorsAround({ precision, firstUsable, lastUsable }, { radius, angle, reach }) {
  const found = [];
  const first = Math.max(firstUsable, Math.floor((radius - reach) / precision));
  const last = Math.min(lastUsable, Math.floor((radius + reach) / precision));
  const middle = (((angle + Math.PI) % TAU) + TAU) % TAU;
  const half = reach < radius ? Math.asin(reach / radius) : Math.PI;
  // The numbers start again at the angle 0, so the part may consist of two pieces
  const pieces =
    half >= Math.PI
      ? [[0, TAU]]
      : [-TAU, 0, TAU]
          .map((turn) => [Math.max(0, middle - half + turn), Math.min(TAU, middle + half + turn)])
          .filter(([from, to]) => to > from);
  for (let track = first; track <= last; track += 1) {
    const count = sectorsOnTrack(track);
    const sectors = new Set();
    for (const [from, to] of pieces) {
      const end = Math.min(count - 1, Math.floor(to * track));
      for (let sector = Math.floor(from * track); sector <= end; sector += 1) sectors.add(sector);
    }
    for (const sector of sectors) found.push([sector, track]);
  }
  return found;
}

/** Keeps the texture of a disc; makes a new one when the disc or the scale changes. */
export class DiscTextureCache {
  constructor() {
    this.texture = null;
    this.disc = null;
    this.rebuildAt = 0;
  }

  /**
   * @param {number} [delay] ms to keep a stretched picture after the scale has changed,
   *   so that zooming does not redraw the grid on every frame
   */
  get(disc, scale, pixelRatio, delay = 0) {
    const { texture } = this;
    const usable = texture && this.disc === disc && texture.geometry === disc.geometry;
    if (usable && texture.scale === scale) {
      this.rebuildAt = 0;
    } else if (usable && delay > 0) {
      const now = performance.now();
      if (this.wantedScale !== scale || !this.rebuildAt) this.rebuildAt = now + delay;
      this.wantedScale = scale;
      if (now >= this.rebuildAt) this._rebuild(disc, scale, pixelRatio);
    } else {
      this._rebuild(disc, scale, pixelRatio);
    }
    this.texture.update(disc);
    return this.texture;
  }

  _rebuild(disc, scale, pixelRatio) {
    this.texture = new DiscTexture(disc, scale, pixelRatio);
    this.disc = disc;
    this.rebuildAt = 0;
  }

  /** True while a stretched picture is waiting for its redraw. */
  get pending() {
    return this.rebuildAt > 0;
  }
}

/** Without it, in Safari before 16.1, a disc has no reflections. */
const createConicGradient = (ctx, angle, x, y) => ctx.createConicGradient?.(angle, x, y) ?? null;

// The light stays still while the disc turns under it
function getLight(ctx, x, y) {
  const gradient = createConicGradient(ctx, 0.55, x, y);
  if (!gradient) return "#00000000";
  for (const half of [0, 0.5]) {
    const stops = [
      [0, "#00000047"],
      [0.1, "#00000012"],
      [0.16, "#ffffff30"],
      [0.2, half ? "#ffffff80" : "#ffffffa6"],
      [0.24, "#ffffff30"],
      [0.32, "#00000012"],
      [0.499, "#00000047"]
    ];
    for (const [offset, color] of stops) gradient.addColorStop(half + offset, color);
  }
  return gradient;
}

function getRainbow(ctx, x, y) {
  const gradient = createConicGradient(ctx, 0.1, x, y);
  if (!gradient) return "#00000000";
  const colors = [
    "#7a4dff00", "#7a4dff", "#3f7dff", "#2fd6e8", "#4fe07a", "#f2e24a", "#ff9a3d", "#ff4f6a", "#ff4f6a00"
  ];
  for (const half of [0, 0.5]) {
    colors.forEach((color, i) => gradient.addColorStop(half + 0.06 + i * 0.043, color));
  }
  return gradient;
}

/**
 * Draws a disc around (x, y).
 * @param {object} o
 *   disc, texture (DiscTexture or LensPicture), x, y, scale (pixels per unit), pixelRatio,
 *   rotation (canvas radians, clockwise),
 *   box [x, y, w, h]: the part of the canvas that is seen,
 *   tempKey: name of the scratch canvas (one per disc drawn in a frame),
 *   trail: [{ sector, track, write, life }] sectors read or written just now, life is
 *     their brightness: 1 is full, 0 is gone
 */
export function drawDisc(ctx, o) {
  const { disc, texture, x, y, scale, rotation, pixelRatio, box, tempKey = "main", trail = [] } = o;
  const { geometry } = disc;
  const hole = DISC_HOLE * scale;
  const radius = geometry.radius * scale;
  const fillBody = (style, alpha = 1) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 7);
    ctx.arc(x, y, hole, 7, 0, true);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = style;
    ctx.fill("evenodd");
    ctx.globalAlpha = 1;
  };
  const circle = (r, width, color) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  };

  fillBody(disc.color ?? disc.config?.color ?? "#b4c0ca");
  const place = { x, y, scale, rotation };
  texture.drawLayer(ctx, "grid", place);
  texture.drawLayer(ctx, "data", place);

  // Written sectors shine with all colours
  const [bx, by, bw, bh] = box;
  const ratio = Math.min(pixelRatio, 2400 / Math.max(bw, bh));
  const w = Math.ceil(bw * ratio);
  const h = Math.ceil(bh * ratio);
  if (w > 0 && h > 0 && texture.hasData) {
    const temp = texture.getTemp(tempKey, w, h);
    temp.setTransform(ratio, 0, 0, ratio, -bx * ratio, -by * ratio);
    temp.globalCompositeOperation = "copy";
    texture.drawLayer(temp, "mask", place);
    temp.globalCompositeOperation = "source-in";
    temp.fillStyle = getRainbow(temp, x, y);
    temp.fillRect(bx, by, bw, bh);
    ctx.globalAlpha = 0.42;
    ctx.globalCompositeOperation = "screen";
    ctx.drawImage(temp.canvas, 0, 0, w, h, bx, by, w / ratio, h / ratio);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }

  texture.drawLayer(ctx, "grooves", place);
  fillBody(getLight(ctx, x, y), 0.6);
  circle(hole, 1, "#ffffff59");
  // Between sectors the ring would look like the edge of a track
  if (getTrackEdges(geometry, geometry.firstUsable)[0] > HUB_RADIUS) {
    circle(HUB_RADIUS * scale, 1, "#00000038");
  }
  circle(radius - 0.75, 1.5, "#ffffff52");

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  for (const mark of trail) {
    const [inner, outer] = getTrackEdges(geometry, mark.track).map((edge) => edge * scale);
    const [from, to] = sectorAngles(mark.sector, mark.track);
    ctx.globalAlpha = 0.7 * Math.max(0, Math.min(1, mark.life));
    strokeArc(ctx, (inner + outer) / 2, from, to, outer - inner, mark.write ? COLORS.write : COLORS.read);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** Position on the disc of a point of its picture: { radius, track, sector }. */
export function locateOnDisc({ geometry }, dx, dy, rotation) {
  const radius = Math.hypot(dx, dy);
  const angle = (((Math.atan2(dy, dx) - rotation + Math.PI) % TAU) + TAU) % TAU;
  const track = Math.floor(radius / geometry.precision);
  return { radius, track, sector: Math.floor(angle * track) };
}

/** The same for a place that has a sector, otherwise null. */
export function pickSector(disc, dx, dy, rotation) {
  const { radius, track, sector } = locateOnDisc(disc, dx, dy, rotation);
  const { firstUsable, lastUsable } = disc.geometry;
  const [inner, outer] = getTrackEdges(disc.geometry, track);
  const exists = track >= firstUsable && track <= lastUsable && radius >= inner && radius < outer;
  return exists ? { track, sector } : null;
}

/**
 * Magnifier under the cursor: shows the disc flat and names the sector.
 * @param {object} o disc, picture (LensPicture of the view), scale, pixelRatio,
 *   rotation, trail, x, y (cursor), dx, dy (the same point relative to the centre of
 *   the disc, before perspective), width of the canvas
 */
export function drawLens(ctx, o) {
  const { disc, picture, x, y, dx, dy, scale, rotation, pixelRatio, width } = o;
  const { geometry } = disc;
  const spot = locateOnDisc(disc, dx / scale, dy / scale, rotation);
  if (spot.radius > geometry.radius || spot.radius < DISC_HOLE) return;

  const zoom = Math.max(1.6, Math.min(6, 24 / (geometry.precision * scale)));
  const cx = x - dx * zoom;
  const cy = y - dy * zoom;
  const view = {
    x: cx,
    y: cy,
    scale: scale * zoom,
    rotation,
    pixelRatio,
    box: [x - LENS_RADIUS, y - LENS_RADIUS, 2 * LENS_RADIUS, 2 * LENS_RADIUS]
  };
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, LENS_RADIUS, 0, 7);
  ctx.fillStyle = "#141414";
  ctx.fill();
  ctx.clip();
  drawDisc(ctx, { ...o, ...view, texture: picture.update(disc, view), tempKey: "rainbow" });
  const { track, sector } = spot;
  const exists = track >= geometry.firstUsable;
  if (exists) {
    const [inner, outer] = getTrackEdges(geometry, track).map((edge) => edge * scale * zoom);
    const [from, to] = sectorAngles(sector, track);
    ctx.translate(cx, cy);
    ctx.rotate(rotation);
    ctx.beginPath();
    ctx.arc(0, 0, inner, from, to);
    ctx.arc(0, 0, outer, to, from, true);
    ctx.closePath();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, LENS_RADIUS, 0, 7);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#e8e8e8";
  ctx.stroke();

  drawLabel(ctx, exists ? describeSector(disc, sector, track) : "No sectors here", x, y, width);
}

function describeSector({ geometry, memory }, sector, track) {
  const stacks = getVisibleStacks(geometry);
  const written = Array.from({ length: stacks }, (_, stack) => stack).filter((stack) =>
    memory.has(sectorKey(sector, track, stack))
  );
  let state = written.length ? "written" : "empty";
  if (stacks > 1 && written.length) {
    state += written.length > 1 ? ", both stacks" : `, stack ${written[0]}`;
  }
  return `T ${track}  S ${sector}  ${state}`;
}

function drawLabel(ctx, text, x, y, width) {
  ctx.font = "13px Consolas, monospace";
  const w = ctx.measureText(text).width + 16;
  const left = Math.max(4, Math.min(width - w - 4, x - w / 2));
  const top = y > LENS_RADIUS + 34 ? y - LENS_RADIUS - 28 : y + LENS_RADIUS + 6;
  ctx.fillStyle = "#000d";
  ctx.fillRect(left, top, w, 22);
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + 8, top + 11.5);
}
