// js/wire/egp/objects.js
// EGP object classes, ported from lua/entities/gmod_wire_egp/lib/objects/*.lua
// and the base object of lib/egplib/objects.lua.
//
// Field semantics follow the Lua tables: an object only accepts edits to fields
// it owns (a field set to `undefined` in a class does not exist on it, like a
// field set to nil in Lua). Class flags (CanTopLeft, HasUV, verticesindex, ...)
// live on the prototype and are never edited.

import { luaMod } from "../../libs/lua/math.js";
import { clamp, deg, localToWorld2D } from "./geometry.js";
import { getCenterFrom, getGlobalPos, getGlobalVertices, worldToLocal } from "./egplib.js";

export const TEXFILTER = Object.freeze({ NONE: 0, POINT: 1, LINEAR: 2, ANISOTROPIC: 3 });

function luaTruthy(value) {
  return value !== undefined && value !== null && value !== false;
}

function has(value) {
  return value !== undefined && value !== null;
}

function cloneValue(value) {
  if (Array.isArray(value)) return value.map((item) => cloneValue(item));
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = cloneValue(v);
    return out;
  }
  return value;
}

function counterclockwise(a, b, c) {
  return (a.x - c.x) * (b.y - c.y) - (b.x - c.x) * (a.y - c.y) > 0;
}

// ---------------------------------------------------------------------------
// Base object
// ---------------------------------------------------------------------------

export class EgpObject {
  static Name = "Base";
  static ID = 0;
  static CanTopLeft = false;
  static verticesindex = null;
  static HasUV = false;
  static NeedsConstantUpdate = false;
  static ownFields = {
    x: 0,
    y: 0,
    angle: 0,
    r: 255,
    g: 255,
    b: 255,
    a: 255,
    filtering: TEXFILTER.ANISOTROPIC,
    parent: 0,
    material: "",
    EGP: null
  };

  /** Default field values of this class, merged along the inheritance chain. */
  static get defaults() {
    if (Object.prototype.hasOwnProperty.call(this, "_defaults")) return this._defaults;
    const parent = Object.getPrototypeOf(this);
    const merged = { ...(parent && parent.defaults ? parent.defaults : {}) };
    if (Object.prototype.hasOwnProperty.call(this, "ownFields")) {
      for (const [k, v] of Object.entries(this.ownFields)) {
        if (v === undefined) delete merged[k];
        else merged[k] = v;
      }
    }
    this._defaults = merged;
    return merged;
  }

  constructor() {
    for (const [k, v] of Object.entries(this.constructor.defaults)) {
      this[k] = cloneValue(v);
    }
  }

  get Name() { return this._empty ? undefined : this.constructor.Name; }
  get ID() { return this._empty ? undefined : this.constructor.ID; }
  get CanTopLeft() { return this.constructor.CanTopLeft; }
  get verticesindex() { return this.constructor.verticesindex; }
  get HasUV() { return this.constructor.HasUV; }
  get NeedsConstantUpdate() { return this.constructor.NeedsConstantUpdate; }

  /** True when the object exists on the Lua side (EGPObject:IsValid). */
  isValid() {
    return !this._empty && this.constructor.ID !== 0;
  }

  /** Whether the object owns field `k` (self[k] ~= nil). */
  hasField(k) {
    return Object.prototype.hasOwnProperty.call(this, k) && this[k] !== undefined;
  }

  /** table.Empty(obj): the object becomes invalid for every reference to it. */
  empty() {
    for (const k of Object.keys(this)) delete this[k];
    this._empty = true;
  }

  /** table.Copy(obj) */
  clone() {
    const copy = Object.create(Object.getPrototypeOf(this));
    for (const [k, v] of Object.entries(this)) copy[k] = cloneValue(v);
    return copy;
  }

  /** All fields as a plain table (pairs(obj) in Lua). */
  toArgs() {
    const out = {};
    for (const [k, v] of Object.entries(this)) out[k] = cloneValue(v);
    return out;
  }

  /** Data that describes the object (used for queue merges and frames). */
  dataStreamInfo() {
    return {
      x: this.x, y: this.y, angle: this.angle,
      r: this.r, g: this.g, b: this.b, a: this.a,
      material: this.material, parent: this.parent
    };
  }

  contains(_x, _y) {
    return false;
  }

  /** EGPObject:EditObject(args). Returns whether a field changed. */
  editObject(input) {
    const args = { ...input };
    let ret = false;
    if (has(args.x) || has(args.y) || has(args.angle)) {
      ret = this.setPos(args.x ?? this.x, args.y ?? this.y, args.angle ?? this.angle);
      delete args.x;
      delete args.y;
      delete args.angle;
    }
    for (const [k, v] of Object.entries(args)) {
      if (v === undefined) continue;
      if (this.hasField(k) && this[k] !== v) {
        this[k] = v;
        ret = true;
      }
    }
    return ret;
  }

  initialize(args) {
    this.editObject(args);
  }

  /** EGPObject:SetPos(x, y, angle). Returns whether the position changed. */
  setPos(x, y, angle) {
    let ret = false;
    if (has(x) && this.x !== x) { this.x = x; ret = true; }
    if (has(y) && this.y !== y) { this.y = y; ret = true; }
    if (has(angle)) {
      angle = luaMod(angle, 360);
      if (this.angle !== angle) { this.angle = angle; ret = true; }
    }
    if (this._x !== undefined) {
      if (has(x)) this._x = x;
      if (has(y)) this._y = y;
      if (has(angle)) this._angle = angle;
    }
    return ret;
  }

  /** EGPObject:Set(k, v): sets a single field. Position goes through setPos. */
  set(k, v) {
    const kx = k === "x";
    const ky = k === "y";
    const ka = k === "angle";
    if (kx || ky || ka) {
      return this.setPos(kx ? v : this.x, ky ? v : this.y, ka ? v : this.angle);
    }
    if (this.hasField(k) && luaTruthy(this[k]) && this[k] !== v) {
      this[k] = v;
      return true;
    }
    return false;
  }

  toString() {
    return `[EGPObject] ${this.Name ?? "NULL"}`;
  }
}

/** The invalid EGPObject (EGP.Objects.NULL_EGPOBJECT). */
class EgpNullObject extends EgpObject {
  static Name = "NULL";
  static ID = 0;
  static ownFields = {};

  constructor() {
    super();
    for (const k of Object.keys(this)) delete this[k];
    this._empty = true;
  }

  get Name() { return undefined; }
  get ID() { return undefined; }
  isValid() { return false; }
  editObject() { return false; }
  setPos() { return false; }
  set() { return false; }
}

export const NULL_EGPOBJECT = Object.freeze(new EgpNullObject());

export function isEgpObject(value) {
  return value instanceof EgpObject;
}

export function isValidEgpObject(value) {
  return isEgpObject(value) && value.isValid();
}

// ---------------------------------------------------------------------------
// Object classes
// ---------------------------------------------------------------------------

export class EgpTracker3D extends EgpObject {
  static Name = "3DTracker";
  static NeedsConstantUpdate = true;
  static ownFields = {
    material: undefined,
    filtering: undefined,
    target_x: 0,
    target_y: 0,
    target_z: 0,
    r: undefined,
    g: undefined,
    b: undefined,
    a: undefined,
    parententity: null,
    directionality: 0
  };

  dataStreamInfo() {
    return {
      target_x: this.target_x, target_y: this.target_y, target_z: this.target_z,
      parententity: this.parententity, directionality: this.directionality
    };
  }
}

export class EgpBox extends EgpObject {
  static Name = "Box";
  static CanTopLeft = true;
  static ownFields = { w: 0, h: 0 };

  dataStreamInfo() {
    return { w: this.w, h: this.h, ...super.dataStreamInfo() };
  }

  contains(px, py) {
    let [x, y] = worldToLocal(this, px, py);
    const w = this.w / 2;
    const h = this.h / 2;
    if (this.EGP?.TopLeft) { x -= w; y -= h; }
    return -w <= x && x <= w && -h <= y && y <= h;
  }
}

export class EgpBoxOutline extends EgpBox {
  static Name = "BoxOutline";
  static ownFields = { size: 1 };

  dataStreamInfo() {
    return { size: this.size, ...super.dataStreamInfo() };
  }
}

export class EgpCircle extends EgpBox {
  static Name = "Circle";
  static CanTopLeft = false;
  static ownFields = { angle: 0, fidelity: 180 };

  dataStreamInfo() {
    return { fidelity: this.fidelity, ...super.dataStreamInfo() };
  }

  contains(px, py) {
    // Angle does not affect circles
    const [, realpos] = getGlobalPos(this.EGP, this);
    const x = (px - realpos.x) / this.w;
    const y = (py - realpos.y) / this.h;
    return x * x + y * y <= 1;
  }
}

export class EgpCircleOutline extends EgpCircle {
  static Name = "CircleOutline";
  static ownFields = { size: 1 };

  dataStreamInfo() {
    return { size: this.size, ...super.dataStreamInfo() };
  }
}

export class EgpLine extends EgpObject {
  static Name = "Line";
  static verticesindex = [["x", "y"], ["x2", "y2"]];
  static ownFields = { material: undefined, filtering: undefined, x2: 0, y2: 0, size: 1 };

  dataStreamInfo() {
    return {
      x: this.x, y: this.y, x2: this.x2, y2: this.y2, angle: this.angle,
      r: this.r, g: this.g, b: this.b, a: this.a, size: this.size, parent: this.parent
    };
  }

  editObject(input) {
    const args = { ...input };
    let ret = false;
    if (has(args.x) || has(args.y) || has(args.angle) || has(args.x2) || has(args.y2)) {
      ret = this.setPos(
        args.x ?? this.x,
        args.y ?? this.y,
        args.angle ?? this.angle,
        args.x2 ?? this.x2,
        args.y2 ?? this.y2
      );
      for (const k of ["x", "y", "x2", "y2", "angle"]) delete args[k];
      if (has(args._x)) {
        for (const k of ["_x", "_x2", "_y", "_y2", "_angle"]) delete args[k];
      }
    }
    for (const [k, v] of Object.entries(args)) {
      if (v === undefined) continue;
      if (this.hasField(k) && this[k] !== v) {
        this[k] = v;
        ret = true;
      }
    }
    return ret;
  }

  /** Line:SetPos: moving the start point moves (and rotates) the end point with it. */
  setPos(x, y, angle, x2, y2) {
    const sx = this.x, sx2 = this.x2, sy = this.y, sy2 = this.y2, sa = this.angle;
    if (!has(x)) x = sx;
    if (!has(y)) y = sy;
    angle = has(angle) ? luaMod(angle, 360) : sa;
    if (sx === x && sy === y && sa === angle && sx2 === x2 && sy2 === y2) return false;

    x = clamp(x, -32768, 32767);
    y = clamp(y, -32768, 32767);

    if (!(has(x2) || has(y2))) {
      const vec = localToWorld2D(sx2 - sx, sy2 - sy, 0, x, y, sa - angle);
      this.x2 = vec.x;
      this.y2 = vec.y;
    } else {
      this.x2 = x2;
      this.y2 = y2;
    }

    this.x = x;
    this.y = y;
    this.angle = angle;

    if (this._x !== undefined) {
      this._x = x; this._y = y; this._angle = angle; this._x2 = x2; this._y2 = y2;
    }
    return true;
  }
}

export class EgpPoly extends EgpObject {
  static Name = "Poly";
  static verticesindex = "vertices";
  static HasUV = true;
  static ownFields = { vertices: [] };

  dataStreamInfo() {
    return {
      material: this.material, r: this.r, g: this.g, b: this.b, a: this.a,
      filtering: this.filtering, parent: this.parent,
      x: this.x, y: this.y, angle: this.angle, vertices: this.vertices
    };
  }

  contains(px, py) {
    if (this.vertices.length < 3) return false;
    const point = { x: px, y: py };
    const vertices = getGlobalVertices(this.EGP, this).vertices;

    // The point must be on the inner side of every edge. This only works for
    // convex polygons, but so does surface.DrawPoly.
    const inside = counterclockwise(vertices[0], vertices[1], vertices[2])
      ? counterclockwise
      : (a, b, c) => counterclockwise(b, a, c);

    for (let i = 0; i < vertices.length - 1; i++) {
      if (!inside(vertices[i], vertices[i + 1], point)) return false;
    }
    return inside(vertices[vertices.length - 1], vertices[0], point);
  }

  _setVertices(vertices) {
    this.vertices = vertices;
    [this.x, this.y] = getCenterFrom(this);
    if (this.IsParented) {
      this._x = this.x;
      this._y = this.y;
    }
    this.angle = 0;
  }

  editObject(input) {
    const args = { ...input };
    let ret = false;
    if (has(args.vertices)) {
      this._setVertices(args.vertices);
      delete args.vertices;
      ret = true;
    }
    if (has(args.x) || has(args.y) || has(args.angle)) {
      // Like the Lua code, the position is not applied when vertices were set.
      ret = ret || this.setPos(args.x ?? this.x, args.y ?? this.y, args.angle ?? this.angle);
      delete args.x;
      delete args.y;
      delete args.angle;
      if (this._x !== undefined) {
        delete args._x;
        delete args._y;
        delete args._angle;
      }
    }
    for (const [k, v] of Object.entries(args)) {
      if (v === undefined) continue;
      if (this.hasField(k) && this[k] !== v) {
        this[k] = v;
        ret = true;
      }
    }
    return ret;
  }

  initialize(args) {
    this.editObject(args);
  }

  /** Poly:SetPos: moves and rotates every vertex around the center. */
  setPos(x, y, angle) {
    const sx = this.x, sy = this.y, sa = this.angle;
    if (!has(x)) x = sx;
    if (!has(y)) y = sy;
    angle = has(angle) ? luaMod(angle, 360) : sa;
    if (sx === x && sy === y && sa === angle) return false;

    x = clamp(x, -32768, 32767);
    y = clamp(y, -32768, 32767);

    for (const v of this.vertices) {
      const vec = localToWorld2D(v.x - sx, v.y - sy, 0, x, y, sa - angle);
      v.x = vec.x;
      v.y = vec.y;
    }
    this.x = x;
    this.y = y;
    this.angle = angle;
    if (this._x !== undefined) {
      this._x = x; this._y = y; this._angle = angle;
    }
    return true;
  }

  set(key, value) {
    if (key === "vertices") {
      this._setVertices(value);
      return true;
    }
    if (key === "x") return this.setPos(value, this.y, this.angle);
    if (key === "y") return this.setPos(this.x, value, this.angle);
    if (key === "angle") return this.setPos(this.x, this.y, value);
    if (this.hasField(key) && this[key] !== value) {
      this[key] = value;
      return true;
    }
    return false;
  }
}

export class EgpPolyOutline extends EgpPoly {
  static Name = "PolyOutline";
  static HasUV = false;
  static ownFields = { size: 1 };

  dataStreamInfo() {
    return { size: this.size, ...super.dataStreamInfo() };
  }

  contains() {
    return false;
  }
}

export class EgpLineStrip extends EgpPolyOutline {
  static Name = "LineStrip";
}

export class EgpRoundedBox extends EgpBox {
  static Name = "RoundedBox";
  static ownFields = { radius: 16, fidelity: 36 };

  dataStreamInfo() {
    return { ...super.dataStreamInfo(), radius: this.radius, fidelity: this.fidelity };
  }

  contains(px, py) {
    let [x, y] = worldToLocal(this, px, py);
    const w = this.w / 2;
    const h = this.h / 2;
    if (this.EGP?.TopLeft) { x -= w; y -= h; }

    const r = Math.min(Math.min(w, h), this.radius);
    x = Math.abs(x);
    y = Math.abs(y);
    if (x > w || y > h) return false;
    x = x - w + r;
    y = y - h + r;
    if (x < 0 || y < 0) return true;
    // Same as the Lua code, which divides by the half height here.
    x /= h;
    y /= h;
    return x * x + y * y <= 1;
  }
}

export class EgpRoundedBoxOutline extends EgpRoundedBox {
  static Name = "RoundedBoxOutline";
  static ownFields = { size: 1, filtering: undefined };

  dataStreamInfo() {
    return { size: this.size, ...super.dataStreamInfo() };
  }
}

export class EgpText extends EgpObject {
  static Name = "Text";
  static ownFields = {
    material: undefined,
    text: "",
    font: "WireGPU_ConsoleFont",
    size: 18,
    valign: 0,
    halign: 0
  };

  dataStreamInfo() {
    return {
      x: this.x, y: this.y, angle: this.angle, valign: this.valign, halign: this.halign,
      size: this.size, r: this.r, g: this.g, b: this.b, a: this.a,
      text: this.text, font: this.font, parent: this.parent
    };
  }
}

export class EgpTextLayout extends EgpText {
  static Name = "TextLayout";
  static CanTopLeft = true;
  static ownFields = { h: 512, w: 512 };

  dataStreamInfo() {
    return { w: this.w, h: this.h, ...super.dataStreamInfo() };
  }
}

export class EgpWedge extends EgpCircle {
  static Name = "Wedge";
  static ownFields = { size: 45 };

  dataStreamInfo() {
    return { ...super.dataStreamInfo(), size: this.size };
  }

  contains(px, py) {
    let [x, y] = worldToLocal(this, px, py);
    x /= this.w;
    y /= this.h;
    if (x * x + y * y > 1) return false;
    const theta = deg(Math.atan2(y, x));
    return theta <= -this.size || theta >= 0;
  }
}

export class EgpWedgeOutline extends EgpWedge {
  static Name = "WedgeOutline";
}

// ---------------------------------------------------------------------------
// Registry (EGP.Objects). IDs follow the order Wiremod loads the object files
// in: alphabetical, with LineStrip last because it waits for PolyOutline.
// ---------------------------------------------------------------------------

const CLASS_ORDER = [
  EgpTracker3D,
  EgpBox,
  EgpBoxOutline,
  EgpCircle,
  EgpCircleOutline,
  EgpLine,
  EgpPoly,
  EgpPolyOutline,
  EgpRoundedBox,
  EgpRoundedBoxOutline,
  EgpText,
  EgpTextLayout,
  EgpWedge,
  EgpWedgeOutline,
  EgpLineStrip
];

/** Object classes by name and by ID. */
export const EGP_OBJECTS = new Map();
/** Object classes in ID order. */
export const EGP_OBJECT_CLASSES = [];

CLASS_ORDER.forEach((Cls, i) => {
  Cls.ID = i + 1;
  EGP_OBJECTS.set(Cls.Name, Cls);
  EGP_OBJECTS.set(Cls.ID, Cls);
  EGP_OBJECT_CLASSES.push(Cls);
});

export function getObjectClass(id) {
  return EGP_OBJECTS.get(id) ?? null;
}
