// js/ui/nodes/cd/cd_drive_editor.js
// The picture in the window of a CD drive: parts are moved, turned, resized and attached
// with the mouse, in the view from above and in the view from the side. With a finger only the
// selected part, others get selected by a tap, and two fingers zoom.

import {
  DriveLayout,
  getBox,
  getCentre,
  getCollider,
  getMatrix,
  getNearest,
  getPartKind,
  toDrive,
  toPart,
  turnPart
} from "../../../libs/cd/layout.js";
import { DrivePreview } from "../../../libs/cd/drive_preview.js";
import { PHYSICS_STEP } from "../../../libs/cd/drive_physics.js";
import { DriveView, flatten, getHull, getOutline, isPropVisible } from "../../../libs/cd/drive_view.js";
import { GEAR_HEIGHT } from "../../../libs/cd/models.js";
import { dot, matrixAngles, worldToLocal } from "../../../libs/transform.js";
import { getArrowStep } from "../../common/keyboard_shortcuts.js";

const COLOR = "#a0a0f0";
const GRAB = 12; // pixels around a handle
const TOUCH_GRAB = 24;
const TURN_ARM = 24; // pixels between a part and its round handle
const SNAP = 6;
const JOIN = 8;
const MIN_SIZE = 2;
const ARROW_STEPS = Object.freeze({ usual: 1, fast: 5, fine: 0.1 }); // units of the game
const MOVE_START = 3;
const TOUCH_MOVE_START = 10; // a finger never stands still
const DEG = 180 / Math.PI;

const round = (value) => Math.round(value * 100) / 100 || 0;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const roundTo45 = (angle, tolerance) => {
  const near = Math.round(angle / 45) * 45;
  return Math.abs(angle - near) < tolerance ? near : Math.round(angle);
};

/** Direction of a beam in the side view: 0 is up, 90 is right. */
export function getBeamAngle(ray) {
  const [, y, z] = getMatrix(ray)[2];
  return Math.round(Math.atan2(y, z) * DEG * 100) / 100 || 0;
}

export function setBeamAngle(ray, angle) {
  turnPart(ray, 0, getBeamAngle(ray) - angle);
}

/** Is a point inside of a polygon? */
function isWithin(polygon, x, y) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [ax, ay] = polygon[i];
    const [bx, by] = polygon[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function getDistanceToLine([[ax, ay], [bx, by]], x, y) {
  const length = (bx - ax) ** 2 + (by - ay) ** 2;
  const t = length ? clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length, 0, 1) : 0;
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
}

/**
 * A gear and a holder that sit together turn together.
 * Remember their places before one of them is turned, then call follow().
 */
export function capturePair(layout, part) {
  const { gear, lock, joined } = layout;
  const other = joined && (part === lock ? gear : part === gear ? lock : null);
  if (!other) return null;
  const axes = getMatrix(part);
  const pos = toPart(part, other.config.pos);
  const matrix = getMatrix(other).map((a) => axes.map((b) => dot(a, b)));
  return {
    follow() {
      const now = getMatrix(part);
      const turned = matrix.map((row) =>
        [0, 1, 2].map((i) => row[0] * now[0][i] + row[1] * now[1][i] + row[2] * now[2][i])
      );
      other.config.angles = matrixAngles(turned).map(round);
      other.config.pos = toDrive(part, pos);
    }
  };
}

/** The place of a gear or a holder on the other one. */
export function getMate(layout, part) {
  const { gear, lock } = layout;
  if (part === lock && gear) return { other: gear, pos: toDrive(gear, [0, 0, GEAR_HEIGHT]) };
  if (part === gear && lock) return { other: lock, pos: toDrive(lock, [0, 0, -GEAR_HEIGHT]) };
  return null;
}

export class DriveEditor {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} events
   *   onSelect(part): another part (or null) was picked in the picture,
   *   onChange(part, field): numbers of a part have changed, for `field` see changed(),
   *   onRelist(part): a part needs other fields than before,
   *   onDraw(): after every frame
   */
  constructor(canvas, events = {}) {
    this.canvas = canvas;
    this.events = events;
    this.view = new DriveView(canvas, { editor: true });
    this.running = true;
    this.selected = null;
    this.drag = null;
    this.pan = null;
    this.pinch = null; // what two fingers have pressed, see _movePinch()
    this.fingers = new Map(); // pointerId -> [x, y]
    this.isTouch = false; // the last one that has pressed something
    this.hover = null;
    this.time = 0;
    this.left = 0;
    this.load([]);
    this._bindMouse();
    canvas.addEventListener("keydown", (e) => this._onKeyDown(e));
  }

  load(parts, disc = null) {
    this.layout = new DriveLayout(parts);
    this.preview = new DrivePreview(this.layout);
    this.preview.enabled = this.running;
    this.preview.insert(disc);
    this.selected = null;
    this.drag = null;
    this.pan = null;
    this.pinch = null;
    this.fingers.clear();
    this.view.camera = null;
  }

  setDisc(disc) {
    const before = this.preview.wanted;
    if (disc && disc.geometry.radius !== before?.geometry.radius) this.view.camera = null;
    this.preview.insert(disc);
  }

  setRunning(running) {
    this.running = running;
    this.preview.setEnabled(running);
  }

  /**
   * Call after every change of a part.
   * @param {string} [field] what the user changes little by little, by typing or with the arrow keys
   */
  changed(part = null, field = "") {
    this.layout.invalidate();
    // The end of a hydraulic stays on the surface of its prop
    for (const { config } of this.layout.hydraulics) {
      const prop = this.layout.getById(config.ent2);
      if (prop) config.lpos2 = getNearest(prop, config.lpos2).map(round);
    }
    this.preview.restart();
    this.events.onChange?.(part, field);
  }

  /** Shows other parts at the same place of the picture, without any events. */
  replace(parts, selectedId = null) {
    this.layout.parts = parts;
    this.layout.invalidate();
    this.selected = this.layout.getById(selectedId);
    this.preview.restart();
  }

  add(part) {
    this.layout.parts.push(part);
    this.selected = part;
    this.changed(part);
    // Show a part that was put outside of the picture
    const { projection } = this.view;
    if (!this.view.camera || !projection) return;
    const [x, y] = projection.side(getCentre(part));
    const { width, topHeight, height } = projection;
    if (x < 0 || x > width || y < topHeight || y > height) this.view.camera = null;
  }

  /** Removes a part and the hydraulics that hold on to it. */
  remove(part) {
    this.layout.parts = this.layout.parts.filter(
      (p) => p !== part && p.config.ent1 !== part.id && p.config.ent2 !== part.id
    );
    if (!this.layout.parts.includes(this.selected)) this.selected = null;
    this.changed();
  }

  // --- Drawing -------------------------------------------------------------------

  frame(time) {
    this.left += Math.min(0.1, (time - this.time) / 1000 || 0);
    this.time = time;
    while (this.left >= PHYSICS_STEP) {
      this.preview.step();
      this.left -= PHYSICS_STEP;
    }
    const { view, drag, selected } = this;
    view.holdExtent = Boolean(drag);
    view.hover = drag || this.pan || selected ? null : this.hover;
    if (!view.draw(this.preview.getScene(selected))) return;
    if (selected) this._drawSelection(selected);
    this.events.onDraw?.();
  }

  _getOffset(ray) {
    return this.preview.offsets.get(ray?.id) ?? 0;
  }

  _getEnds(hydraulic) {
    const ray = this.layout.getById(hydraulic.config.ent1);
    return this.layout.getEnds(hydraulic, this._getOffset(ray));
  }

  /** Handles of a part in screen pixels: { mode, view, x, y, from, axis, sign }. */
  _getHandles(part) {
    const { projection } = this.view;
    const kind = getPartKind(part);
    if (kind === "ray") {
      const from = projection.side(part.config.pos);
      const [dx, dy] = flatten("side", getMatrix(part)[2]);
      const arm = Math.max(34, 9 * projection.scale) / (Math.hypot(dx, dy) || 1);
      return [{ mode: "aim", view: "side", from, x: from[0] + dx * arm, y: from[1] + dy * arm }];
    }
    if (kind === "hydraulic") {
      return (this._getEnds(part) ?? []).map((end, i) => {
        const [x, y] = projection.side(end);
        return { mode: i ? "end2" : "end1", view: "side", x, y };
      });
    }
    return ["side", "top"].flatMap((view) => this._getBoxHandles(part, kind, view));
  }

  _getBoxHandles(part, kind, view) {
    const { projection } = this.view;
    const { drag, layout } = this;
    const { centre, size } = getBox(part);
    const matrix = getMatrix(part);
    const project = projection.project(view);
    const getFace = (axis, sign) =>
      project(toDrive(part, centre.map((c, i) => (i === axis ? c + (sign * size[i]) / 2 : c))));

    const handles = [];
    let best = null;
    let highest = -1;
    for (let axis = 0; axis < 3; axis += 1) {
      const direction = flatten(view, matrix[axis]);
      for (const sign of [1, -1]) {
        if (kind === "prop" && Math.hypot(...direction) > 0.95) {
          const [x, y] = getFace(axis, sign);
          handles.push({ mode: "size", view, axis, sign, x, y });
        }
        // The round handle is above the part in the side view and below it from the top
        const up = (view === "top" ? 1 : -1) * sign * direction[1];
        if (up > highest + 1e-6) {
          highest = up;
          best = { axis, sign };
        }
      }
    }
    if (drag?.mode === "turn" && drag.view === view) best = { axis: drag.axis, sign: drag.sign };
    const direction = flatten(view, matrix[best.axis]);
    const length = Math.hypot(...direction) || 1;
    // The handle of a gear stands above the holder that sits on it
    const covered = part === layout.gear && layout.joined && best.axis === 2 && best.sign > 0;
    const arm = TURN_ARM + (covered ? getCollider(layout.lock).z1 * projection.scale * length : 0);
    const from = getFace(best.axis, best.sign);
    handles.push({
      mode: "turn",
      view,
      ...best,
      from,
      x: from[0] + ((best.sign * direction[0]) / length) * arm,
      y: from[1] + ((best.sign * direction[1]) / length) * arm
    });
    return handles;
  }

  _drawSelection(part) {
    const { projection } = this.view;
    const { width, topHeight, height, scale } = projection;
    const ctx = this.canvas.getContext("2d");
    const kind = getPartKind(part);
    const handles = this._getHandles(part);
    for (const view of ["top", "side"]) {
      ctx.save();
      ctx.beginPath();
      if (view === "top") ctx.rect(0, 0, width, topHeight);
      else ctx.rect(0, topHeight + 1, width, height);
      ctx.clip();
      ctx.strokeStyle = COLOR;
      ctx.lineWidth = 2;
      if (kind === "ray" && view === "side") {
        const { min, max } = this.layout.getBounds(part);
        const [x, y] = projection.side([0, min[1], max[2]]);
        ctx.strokeRect(x - 2, y - 2, (max[1] - min[1]) * scale + 4, (max[2] - min[2]) * scale + 4);
      } else if (kind !== "ray" && kind !== "hydraulic") {
        ctx.beginPath();
        for (const p of getHull(getOutline(part).map(projection.project(view)))) ctx.lineTo(...p);
        ctx.closePath();
        ctx.stroke();
      }
      for (const handle of handles) if (handle.view === view) this._drawHandle(ctx, handle);
      ctx.restore();
    }
  }

  _drawHandle(ctx, { mode, x, y, from }) {
    ctx.fillStyle = COLOR;
    if (from) {
      ctx.strokeStyle = COLOR;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(...from);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    if (mode === "size") {
      ctx.fillRect(x - 4.5, y - 4.5, 9, 9);
      return;
    }
    ctx.beginPath();
    ctx.arc(x, y, 6.5, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = "#17171f";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // --- What is under the cursor ----------------------------------------------------

  _findHandle(part, view, x, y) {
    const { projection } = this.view;
    const project = projection.project(view);
    const isNear = (handle) => {
      const distance = Math.hypot(handle.x - x, handle.y - y);
      // Inside of a small prop there is still room to grab the prop itself
      const inside = handle.mode === "size" && isWithin(getHull(getOutline(part).map(project)), x, y);
      const size = inside ? getBox(part).size[handle.axis] * projection.scale : Infinity;
      return distance < Math.min(this.isTouch ? TOUCH_GRAB : GRAB, 0.3 * size);
    };
    const near = this._getHandles(part).filter((handle) => handle.view === view && isNear(handle));
    const far = (handle) => Math.hypot(handle.x - x, handle.y - y);
    return near.sort((a, b) => far(a) - far(b))[0] ?? null;
  }

  /** @returns {{ part: object|null, handle: object|null, view: "top"|"side" }} */
  _pick(x, y) {
    const { layout, preview, selected } = this;
    const { projection, discOutline } = this.view;
    const view = y < projection.topHeight ? "top" : "side";
    const handle = selected && this._findHandle(selected, view, x, y);
    if (handle) return { part: selected, handle, view };

    const project = projection.project(view);
    const isOn = (part) => isWithin(getHull(getOutline(part).map(project)), x, y);
    const top = view === "top";
    // From above a disc hides the props under it, they are picked in the side view or in the list
    const covered = top && discOutline && isWithin(discOutline, x, y);

    const ray = layout.rays.find((part) => this._isNearRay(part, view, x, y));
    if (ray) return { part: ray, handle: null, view };

    const round = [layout.lock, layout.gear].filter(
      (part) => part && (part === layout.lock || !covered || part === selected) && isOn(part)
    );
    if (round.length) return { part: round[0], handle: null, view };

    const spring = !top && layout.hydraulics.find((part) => {
      const ends = this._getEnds(part);
      return ends && getDistanceToLine(ends.map(project), x, y) < 7;
    });
    if (spring) return { part: spring, handle: this._findHandle(spring, view, x, y), view };

    if (selected && getPartKind(selected) === "prop" && isOn(selected)) {
      return { part: selected, handle: null, view };
    }
    const radius = (preview.disc ?? preview.wanted)?.geometry.radius;
    const order = (part) => {
      const { min, max } = layout.getBounds(part);
      return top ? max[2] : min[1] - max[1]; // the highest one, or the narrowest one
    };
    const props = layout.props.filter(
      (part) => isOn(part) && (!top || (!covered && isPropVisible(layout, part, radius)))
    );
    return { part: props.sort((a, b) => order(b) - order(a))[0] ?? null, handle: null, view };
  }

  _isNearRay(ray, view, x, y) {
    const { projection } = this.view;
    const pos = this.layout.getRayPos(ray, this._getOffset(ray));
    const [px, py] = projection.project(view)(pos);
    if (view === "top") return Math.hypot(px - x, py - y) < Math.max(9, 2.2 * projection.scale);
    const { min, max } = this.layout.getBounds(ray);
    const shift = pos.map((v, i) => v - ray.config.pos[i]);
    const [left, top] = projection.side([0, min[1] + shift[1], max[2] + shift[2]]);
    const [right, bottom] = projection.side([0, max[1] + shift[1], min[2] + shift[2]]);
    const margin = 4;
    return x > left - margin && x < right + margin && y > top - margin && y < bottom + margin;
  }

  // --- Camera ----------------------------------------------------------------------

  /** Scale of the picture relative to the one where the whole drive fits. */
  get zoom() {
    return this.view.projection ? this.view.projection.scale / this.view.fitScale : 1;
  }

  showAll() {
    this.view.camera = null;
  }

  _setCamera({ scale, x, y, z }) {
    const { minY, maxY, minZ, maxZ, axisX, halfX } = this.view.extent;
    this.view.camera = {
      scale,
      x: clamp(x, axisX - halfX, axisX + halfX),
      y: clamp(y, minY, maxY),
      z: clamp(z, minZ, maxZ)
    };
  }

  _limitScale(scale) {
    return clamp(scale, this.view.fitScale * 0.5, this.view.fitScale * 8);
  }

  /** Zooms around a point of the drive, or around the selected part. */
  zoomBy(factor, anchor = null) {
    const { projection } = this.view;
    if (!projection) return;
    const { camera } = projection;
    let point = anchor;
    if (!point && this.selected && getPartKind(this.selected) !== "hydraulic") {
      const [x, y, z] = getCentre(this.selected);
      point = { x, y, z };
    }
    const { x, y, z } = { ...camera, ...point };
    const scale = this._limitScale(camera.scale * factor);
    const k = camera.scale / scale;
    this._setCamera({
      scale,
      x: x + (camera.x - x) * k,
      y: y + (camera.y - y) * k,
      z: z + (camera.z - z) * k
    });
  }

  // --- Mouse and fingers -----------------------------------------------------------

  _bindMouse() {
    const { canvas } = this;
    const local = (e) => {
      const box = canvas.getBoundingClientRect();
      return [e.clientX - box.left, e.clientY - box.top];
    };
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (!this.view.projection || this.drag || this.pan || !e.deltaY) return;
      const { view: _view, ...point } = this.view.projection.unproject(...local(e));
      this.zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1, point);
    }, { passive: false });
    canvas.addEventListener("mousedown", (e) => {
      if (e.button === 1) e.preventDefault(); // no scrolling with the middle button
    });
    canvas.addEventListener("pointerdown", (e) => {
      if (!this.view.projection) return;
      this.isTouch = e.pointerType === "touch";
      if (this.isTouch) this.fingers.set(e.pointerId, local(e));
      if (this.fingers.size === 2) this._startPinch();
      if (this.drag || this.pan || this.fingers.size > 1 || e.button > 1) return;
      e.preventDefault();
      canvas.focus();
      canvas.setPointerCapture(e.pointerId);
      this._press(e, ...local(e));
    });
    canvas.addEventListener("pointermove", (e) => {
      const [x, y] = local(e);
      if (!this.view.projection) return;
      if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, [x, y]);
      if (this.pinch) this._movePinch();
      else if (this.pan) this._movePan(e);
      else if (this.drag) this._moveDrag(e, x, y);
      else if (e.pointerType !== "touch") this._showCursor(x, y);
    });
    const release = (e) => {
      this.fingers.delete(e.pointerId);
      if (this.fingers.size < 2) this.pinch = null; // the other finger does nothing any more
      this._release();
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("pointerleave", () => {
      this.hover = null;
    });
  }

  _showCursor(x, y) {
    this.hover = { x, y };
    const { part, handle } = this._pick(x, y);
    let cursor = "";
    if (handle) cursor = handle.mode === "size" ? "pointer" : "grab";
    else if (part) cursor = getPartKind(part) === "hydraulic" ? "pointer" : "move";
    this.canvas.style.cursor = cursor;
  }

  _select(part) {
    if (this.selected === part) return;
    this.selected = part;
    this.events.onSelect?.(part);
  }

  _press(e, x, y) {
    const { part, handle, view } = this._pick(x, y);
    // Empty space or the middle button moves the picture, and a finger does it everywhere but on the selected part
    const isForTap = this.isTouch && part !== this.selected;
    if (!part || isForTap || e.button === 1) {
      this.pan = {
        x: e.clientX,
        y: e.clientY,
        view,
        camera: this.view.projection.camera,
        moved: false,
        selects: e.button === 0,
        part: isForTap ? part : null
      };
      return;
    }
    this._select(part);
    if (getPartKind(part) === "hydraulic" && !handle) return;
    this.preview.hold();
    this.drag = {
      mode: "move",
      ...handle,
      view,
      part,
      x: e.clientX,
      y: e.clientY,
      moved: false,
      start: structuredClone(part.config),
      matrix: getMatrix(part),
      pair: handle?.mode === "turn" ? capturePair(this.layout, part) : null,
      grabbed: handle?.mode === "turn" ? this._getTurn(part, view, x, y) : 0
    };
  }

  _getMoveStart() {
    return this.isTouch ? TOUCH_MOVE_START : MOVE_START;
  }

  /** The second finger is there: the first one lets go of what it has. */
  _startPinch() {
    if (this.pan) this.pan.selects = false;
    this._release();
    const { projection } = this.view;
    const [[ax, ay], [bx, by]] = this.fingers.values();
    this.pinch = {
      distance: Math.hypot(ax - bx, ay - by) || 1,
      camera: this.view.camera ?? projection.camera,
      point: projection.unproject((ax + bx) / 2, (ay + by) / 2)
    };
  }

  /** What was in the middle of both fingers stays there. */
  _movePinch() {
    const { distance, camera, point } = this.pinch;
    const { width, topHeight, sideMiddle } = this.view.projection;
    const [[ax, ay], [bx, by]] = this.fingers.values();
    const scale = this._limitScale((camera.scale * Math.hypot(ax - bx, ay - by)) / distance);
    const middle = (ay + by) / 2;
    this._setCamera({
      scale,
      y: point.y - ((ax + bx) / 2 - width / 2) / scale,
      x: point.view === "top" ? point.x - (middle - topHeight / 2) / scale : camera.x,
      z: point.view === "side" ? point.z + (middle - sideMiddle) / scale : camera.z
    });
  }

  _movePan(e) {
    const { pan } = this;
    const dx = e.clientX - pan.x;
    const dy = e.clientY - pan.y;
    if (!pan.moved && Math.hypot(dx, dy) < this._getMoveStart()) return;
    pan.moved = true;
    this.canvas.style.cursor = "grabbing";
    const { scale, x, y, z } = pan.camera;
    this._setCamera({
      scale,
      y: y - dx / scale,
      x: pan.view === "top" ? x - dy / scale : x,
      z: pan.view === "side" ? z + dy / scale : z
    });
  }

  _moveDrag(e, x, y) {
    const { drag, layout } = this;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < this._getMoveStart()) return;
    drag.moved = true;
    const { scale } = this.view.projection;
    const dx = (e.clientX - drag.x) / scale;
    const dy = (e.clientY - drag.y) / scale;
    layout.invalidate();
    if (drag.mode === "move") this._movePart(drag, dx, dy);
    else if (drag.mode === "aim") this._aimRay(drag, x, y);
    else if (drag.mode === "turn") this._turnPart(drag, x, y);
    else if (drag.mode === "size") this._resizePart(drag, dx, dy);
    else this._attach(drag, x, y);
    layout.invalidate();
    this.events.onChange?.(drag.part);
  }

  _release() {
    const { drag, pan } = this;
    this.drag = null;
    this.pan = null;
    if (pan) {
      this.canvas.style.cursor = "";
      if (!pan.moved && pan.selects) this._select(pan.part);
    }
    if (!drag) return;
    this.changed(drag.part);
    if (drag.relist) this.events.onRelist?.(drag.part);
  }

  _movePart({ part, view, start }, dx, dy) {
    const { layout } = this;
    const { config } = part;
    const { scale } = this.view.projection;
    const tolerance = SNAP / scale;
    const kind = getPartKind(part);
    const isRay = kind === "ray";
    const isProp = kind === "prop";
    const [x0, y0, z0] = start.pos;
    // From above a part keeps its X until it is clearly moved sideways
    const sideways = view === "top" && Math.abs(dy) > tolerance;
    config.angles = [...start.angles];
    config.pos = [sideways ? x0 + dy : x0, y0 + dx, view === "side" ? z0 - dy : z0];

    // Near its place on the gear a holder jumps there and takes its tilt, and the other way round
    const mate = getMate(layout, part);
    if (mate) {
      const [x, y, z] = config.pos.map((v, i) => v - mate.pos[i]);
      const near = view === "top"
        ? Math.hypot(x, y) < JOIN / scale && Math.abs(z) < 2
        : Math.hypot(y, z) < JOIN / scale;
      if (near) {
        config.pos = mate.pos;
        config.angles = [...mate.other.config.angles];
        return;
      }
    }
    const bounds = layout.getBounds(part);
    const edges = (axis) => [bounds.min[axis], bounds.max[axis]];
    if (!isRay) config.pos[1] += this._snap(part, isProp ? edges(1) : [config.pos[1]], 1, tolerance);
    if (view === "side") {
      config.pos[2] += this._snap(part, isRay ? [config.pos[2]] : edges(2), 2, tolerance);
    } else if (!isRay && sideways) {
      config.pos[0] += this._snap(part, isProp ? edges(0) : [config.pos[0]], 0, tolerance);
    }
    config.pos = config.pos.map(round);
  }

  /** Way to the closest edge of another part; the axes of round parts stick to each other. */
  _snap(part, values, axis, tolerance) {
    let shift = 0;
    let closest = tolerance;
    const isProp = getPartKind(part) === "prop";
    const { props, gear, lock } = this.layout;
    for (const other of [...props, gear, lock]) {
      if (!other || other === part) continue;
      const otherIsProp = props.includes(other);
      if (axis !== 2 && otherIsProp !== isProp) continue;
      const { min, max } = this.layout.getBounds(other);
      const edges = axis === 2 || otherIsProp ? [min[axis], max[axis]] : [other.config.pos[axis]];
      for (const value of values) {
        for (const edge of edges) {
          if (Math.abs(edge - value) >= closest) continue;
          closest = Math.abs(edge - value);
          shift = edge - value;
        }
      }
    }
    return shift;
  }

  _aimRay({ part }, x, y) {
    const [px, py] = this.view.projection.side(part.config.pos);
    setBeamAngle(part, roundTo45(Math.atan2(x - px, py - y) * DEG, 5));
  }

  _getTurn(part, view, x, y) {
    const [cx, cy] = this.view.projection.project(view)(getCentre(part));
    return Math.atan2(cy - y, x - cx) * DEG;
  }

  _turnPart({ part, view, axis, sign, matrix, grabbed, pair }, x, y) {
    const [dx, dy] = flatten(view, matrix[axis]);
    const from = Math.atan2(-sign * dy, sign * dx) * DEG;
    const to = roundTo45(from + this._getTurn(part, view, x, y) - grabbed, 4);
    turnPart(part, view === "top" ? 2 : 0, to - from, matrix);
    pair?.follow();
  }

  _resizePart(drag, dx, dy) {
    const { part, view, axis, sign, matrix, start } = drag;
    const { config } = part;
    if (!config.collider) drag.relist = true; // the fields of a custom size appear
    drag.box ??= getBox({ ...part, config: start });
    const { centre, size } = drag.box;
    const direction = flatten(view, matrix[axis]);
    const along = (sign * (dx * direction[0] + dy * direction[1])) / (direction[0] ** 2 + direction[1] ** 2);
    const setSize = (value) => {
      const min = centre.map((c, i) => round(c - size[i] / 2));
      const max = centre.map((c, i) => round(c + size[i] / 2));
      if (sign > 0) max[axis] = round(min[axis] + value);
      else min[axis] = round(max[axis] - value);
      config.collider = { type: "box", min, max };
    };
    let value = Math.max(MIN_SIZE, size[axis] + along);
    setSize(value);
    // An edge along one of the world axes sticks to the edges of other props
    const world = matrix[axis].findIndex((v) => Math.abs(v) > 0.999);
    if (world !== -1) {
      const outwards = sign * Math.sign(matrix[axis][world]);
      const { min, max } = this.layout.getBounds(part);
      const edge = outwards > 0 ? max[world] : min[world];
      value += outwards * this._snap(part, [edge], world, SNAP / this.view.projection.scale);
      setSize(Math.max(MIN_SIZE, round(value)));
    }
  }

  /** Moves an end of a hydraulic over its ray or over the props. */
  _attach(drag, x, y) {
    const { layout } = this;
    const { projection } = this.view;
    const { config } = drag.part;
    const { y: py, z: pz } = { z: 0, ...projection.unproject(x, Math.max(y, projection.topHeight)) };
    if (drag.mode === "end1") {
      const ray = layout.getById(config.ent1);
      const pos = layout.getRayPos(ray, this._getOffset(ray));
      const [, side, up] = worldToLocal(pos, getMatrix(ray), [pos[0], py, pz]);
      config.lpos1 = [config.lpos1[0], round(clamp(side, -4, 4)), round(clamp(up, 0, 3))];
      return;
    }
    const isUnder = (prop) => isWithin(getHull(getOutline(prop).map(projection.side)), x, y);
    const current = layout.getById(config.ent2);
    const prop = isUnder(current) ? current : layout.props.find(isUnder) ?? current;
    const [px] = toDrive(current, config.lpos2);
    if (prop !== current) {
      config.ent2 = prop.id;
      drag.relist = true;
    }
    const { centre, size } = getBox(prop);
    const tolerance = SNAP / projection.scale;
    const point = toPart(prop, [prop === current ? px : getCentre(prop)[0], py, pz]);
    config.lpos2 = getNearest(prop, point).map((v, i) => {
      const half = size[i] / 2;
      const from = v - centre[i];
      const atEdge = Math.abs(from) > half - tolerance && half > 2 * tolerance;
      return round(atEdge ? centre[i] + Math.sign(from) * half : v);
    });
  }

  // --- Keyboard ----------------------------------------------------------------------

  _onKeyDown(e) {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (e.metaKey || e.altKey || (e.ctrlKey && !move)) return;
    const zoom = { "+": 1.25, "=": 1.25, "-": 0.8 }[e.key];
    const { selected } = this;
    if (zoom) this.zoomBy(zoom);
    else if (e.key === "0") this.showAll();
    else if (move && selected && getPartKind(selected) !== "hydraulic") {
      const step = getArrowStep(e, ARROW_STEPS);
      const { pos } = selected.config;
      pos[1] = round(pos[1] + move[0] * step);
      pos[2] = round(pos[2] + move[1] * step);
      this.changed(selected, "pos");
    } else return;
    e.preventDefault();
  }
}
