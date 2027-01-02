// js/wire/egp/egplib.js
// Core EGP library ported from lua/entities/gmod_wire_egp/lib/egplib/
// (objects.lua, parenting.lua, usefulfunctions.lua, framecontrol.lua).
//
// Wiremod keeps the authoritative RenderTable on the server and sends copies to
// the clients, which apply scaling, "draw from top left" and parenting before
// drawing. Here the world owns the RenderTable directly (like the digital
// screen owns its memory) and buildRenderView() makes the drawn copies.

import { luaRound } from "../../libs/lua/math.js";
import { isValidEntity } from "../../world/entities.js";
import { clamp, localToWorld2D, num } from "./geometry.js";
import { EGP_OBJECTS, NULL_EGPOBJECT, isEgpObject, EgpBox, EgpText } from "./objects.js";

const CONVARS = Object.freeze({
  wire_egp_max_objects: { value: 300, min: 1 },
  wire_egp_max_bytes_per_sec: { value: 10000, min: 0 },
  wire_egp_max_poly_vertices: { value: 1024, min: 3 }
});

/** EGP text length limit of the E2 functions (egpfunctions.lua). */
export const EGP_TEXT_LIMIT = 512;

/** Maximum frames a player can save (framecontrol.lua). */
const MAX_FRAMES = 256;

/** Adds the convars of EGP to those of a world. */
export function defineEgpConVars(convars) {
  for (const [name, { value, min }] of Object.entries(CONVARS)) convars.define(name, value, { type: "integer", min });
}

// Each world has its own convars. Without them, as for a screen in no world, these are the default values.
const readConVar = (convars, name) => convars?.getNumber(name) ?? CONVARS[name].value;

export const getMaxObjects = (convars) => readConVar(convars, "wire_egp_max_objects");
export const getMaxPerSec = (convars) => readConVar(convars, "wire_egp_max_bytes_per_sec");
export const getMaxVertices = (convars) => readConVar(convars, "wire_egp_max_poly_vertices");

// ---------------------------------------------------------------------------
// Validity / ownership
// ---------------------------------------------------------------------------

/** EGP:ValidEGP(ent) */
export function validEGP(ent) {
  return ent?.IsEGP === true && isValidEntity(ent);
}

/** An entity or a wirelink of E2 as a screen, null if it is not one. */
export const resolveScreen = (ent) => (validEGP(ent) ? ent : null);

/** E2Lib.isFriend for the singleplayer world: everything owned locally is shared. */
export function isFriend(ownerA, ownerB) {
  const a = ownerA ?? "local";
  const b = ownerB ?? "local";
  return a === b || a === "local" || b === "local";
}

/** EGP:IsAllowed(E2, ent) */
export function isAllowed(state, ent) {
  if (!validEGP(ent)) return false;
  const owner = state?.ownerId ?? state?.entity?.ownerId ?? "local";
  return isFriend(owner, ent.ownerId ?? "local");
}

// ---------------------------------------------------------------------------
// Objects on a screen
// ---------------------------------------------------------------------------

/**
 * EGP.HasObject(egp, index). `index` is an object index or an EGPObject.
 * @returns {[boolean, number, object|null]} found, 0-based RenderTable slot, object
 */
export function hasObject(egp, index) {
  if (!validEGP(egp)) return [false, -1, null];
  const renderTable = egp.RenderTable;
  if (!renderTable || renderTable.length === 0) return [false, -1, null];

  if (isEgpObject(index)) {
    if (index.EGP === egp) index = index.index;
    else return [false, -1, null];
  }

  const idx = luaRound(clamp(index ?? 1, 1, getMaxObjects(egp.convars)));
  for (let k = 0; k < renderTable.length; k++) {
    if (renderTable[k].index === idx) return [true, k, renderTable[k]];
  }
  return [false, -1, null];
}

/**
 * EGP.Create(id, settings, egp): creates the object or edits the existing one
 * with the same index.
 * @returns {[boolean, object]} whether something changed, the object
 */
export function create(id, settings, egp) {
  if (!validEGP(egp)) return [false, NULL_EGPOBJECT];

  const Cls = EGP_OBJECTS.get(id);
  if (!Cls) {
    console.error(`Trying to create nonexistant object! Object ${typeof id === "number" ? "ID" : "name"}: ${id}`);
    return [false, NULL_EGPOBJECT];
  }

  const args = { ...settings };
  const index = luaRound(clamp(args.index ?? 1, 1, getMaxObjects(egp.convars)));
  delete args.index;
  args.EGP = egp;

  const [found, k, existing] = hasObject(egp, index);
  if (found) {
    if (existing.ID !== Cls.ID) {
      // Not the same kind of object: replace it
      const obj = new Cls();
      obj.initialize(args);
      obj.index = index;
      egp.RenderTable[k] = obj;
      return [true, obj];
    }
    return [existing.editObject(args), existing];
  }

  const obj = new Cls();
  obj.initialize(args);
  obj.index = index;
  egp.RenderTable.push(obj);
  return [true, obj];
}

/** Removes the object with `index` and unparents its children (DoAction "RemoveObject"). */
export function removeObject(egp, index, state = null) {
  let removeSlot = -1;
  const rt = egp.RenderTable;
  for (let i = 0; i < rt.length; i++) {
    state?.spendPrf?.(0.3);
    const v = rt[i];
    if (v.index === index) removeSlot = i;
    else if (v.parent === index) unParent(egp, v);
  }
  if (removeSlot >= 0) rt.splice(removeSlot, 1);
  return removeSlot >= 0;
}

// ---------------------------------------------------------------------------
// Object order
// ---------------------------------------------------------------------------

/**
 * EGP.SetOrder(ent, from, to, dir). `from` is a 0-based slot, `to` a 1-based
 * position (dir 0) or the index of the object to order around (dir 1 / -1).
 * The order changes when the screen is updated (performReorder).
 */
export function setOrder(ent, from, to, dir = 0) {
  if (!ent.RenderTable || ent.RenderTable.length === 0) return false;
  const obj = ent.RenderTable[from];
  if (!obj) return false;
  const target = clamp(luaRound(to ?? 1), 1, ent.RenderTable.length);
  obj.ChangeOrder = { target, dir };
  return true;
}

/** EGP.PerformReorder(ent): applies every pending ChangeOrder. */
export function performReorder(ent) {
  const rt = ent.RenderTable;
  const maxn = rt.length;
  const alreadyReordered = new Map(); // object index -> 1-based position

  const reorder = (originIdx) => {
    const obj = rt[originIdx - 1];
    if (!obj) return undefined;
    const idx = obj.index;
    if (alreadyReordered.has(idx)) return alreadyReordered.get(idx);
    alreadyReordered.set(idx, originIdx);

    if (!obj.ChangeOrder) return undefined;
    const { target, dir } = obj.ChangeOrder;

    let targetIdx = 0;
    if (dir === 0) {
      targetIdx = target;
    } else {
      const [found, k] = hasObject(ent, target);
      if (found) {
        const pos = reorder(k + 1) ?? k + 1;
        targetIdx = pos + dir;
      } else {
        targetIdx = target;
      }
    }

    if (targetIdx > 0) {
      targetIdx = clamp(targetIdx, 1, maxn);
      if (originIdx !== targetIdx) {
        const [moved] = rt.splice(originIdx - 1, 1);
        rt.splice(targetIdx - 1, 0, moved);
      }
      delete obj.ChangeOrder;
      alreadyReordered.set(idx, targetIdx);
      return targetIdx;
    }
    return originIdx;
  };

  for (let i = 1; i <= rt.length; i++) reorder(i);
}

// ---------------------------------------------------------------------------
// Parenting (parenting.lua)
// ---------------------------------------------------------------------------

function vertexKeyPairs(v) {
  return Array.isArray(v.verticesindex) ? v.verticesindex : null;
}

/** Copies the u/v of the object's vertices into `t` (Polygon uv fix). */
export function addUV(v, t) {
  if (typeof v.verticesindex !== "string") return;
  const src = v[v.verticesindex] || [];
  for (let k = 0; k < t.length; k++) {
    t[k].u = src[k]?.u;
    t[k].v = src[k]?.v;
  }
}

/**
 * Flat [x1, y1, x2, y2, ...] list of the object's vertices. Like the Lua code,
 * nil values are skipped.
 */
export function makeArray(v, fakepos) {
  const ret = [];
  const push = (value) => { if (value !== undefined && value !== null) ret.push(value); };
  if (typeof v.verticesindex === "string") {
    const key = v.verticesindex;
    const list = !fakepos && v[`_${key}`] ? v[`_${key}`] : v[key];
    for (const p of list || []) { push(p.x); push(p.y); }
  } else {
    for (const [kx, ky] of vertexKeyPairs(v) || []) {
      push(fakepos ? v[`_${kx}`] : v[kx]);
      push(fakepos ? v[`_${ky}`] : v[ky]);
    }
  }
  return ret;
}

/** Inverse of makeArray. */
export function makeTable(v, data) {
  if (typeof v.verticesindex === "string") {
    const ret = [];
    for (let i = 0; i + 1 < data.length; i += 2) ret.push({ x: data[i], y: data[i + 1] });
    return ret;
  }
  const ret = {};
  let n = 0;
  for (const [kx, ky] of vertexKeyPairs(v) || []) {
    ret[kx] = data[n];
    ret[ky] = data[n + 1];
    n += 2;
  }
  return ret;
}

/** Center of a polygon object (EGP.getCenterFrom). */
export function getCenterFrom(obj) {
  const vertices = obj.vertices || [];
  let cx = 0;
  let cy = 0;
  for (const v of vertices) {
    cx += v.x;
    cy += v.y;
  }
  return [cx / vertices.length, cy / vertices.length];
}

/**
 * EGP:GetGlobalPos(ent, index): position and angle of the object on the
 * screen, following its parents.
 * @returns {[boolean, {x: number, y: number, angle: number}]} has vertices, position
 */
export function getGlobalPos(ent, index) {
  let obj;
  let found;
  if (index && typeof index === "object") {
    obj = index;
    found = true;
  } else {
    [found, , obj] = hasObject(ent, index);
  }
  if (!found) return [false, { x: 0, y: 0, angle: 0 }];

  const hasVertices = obj.verticesindex != null;
  if (obj.parent && obj.parent !== 0) {
    if (obj.parent === -1) {
      // Parented to the cursor of the player looking at the screen
      const cursor = ent?.renderCursor ?? null;
      const x = cursor ? cursor[0] : 0;
      const y = cursor ? cursor[1] : 0;
      const w = localToWorld2D(num(obj._x ?? 0), num(obj._y ?? 0), num(obj._angle ?? 0), x, y, 0);
      return [hasVertices, { x: w.x, y: w.y, angle: -w.yaw }];
    }
    const [, , parentObj] = hasObject(ent, obj.parent);
    const [, data] = getGlobalPos(ent, parentObj ?? undefined);
    const w = localToWorld2D(
      num(obj._x ?? 0), num(obj._y ?? 0), -num(obj._angle ?? 0),
      data.x, data.y, -num(data.angle ?? 0)
    );
    return [hasVertices, { x: w.x, y: w.y, angle: -w.yaw }];
  }
  return [hasVertices, { x: obj.x, y: obj.y, angle: obj.angle ?? 0 }];
}

/** EGP.GetGlobalVertices(ent, obj) */
export function getGlobalVertices(ent, obj) {
  if (obj.verticesindex == null) return undefined;
  const [, globalpos] = getGlobalPos(ent, obj);
  const { x: gx, y: gy, angle: gang } = globalpos;
  const ox = obj.x;
  const oy = obj.y;
  const deltaAng = obj.angle - gang;

  const r = makeArray(obj, obj.parent !== 0);
  for (let i = 0; i + 1 < r.length; i += 2) {
    const vec = localToWorld2D(r[i] - ox, r[i + 1] - oy, 0, gx, gy, deltaAng);
    r[i] = vec.x;
    r[i + 1] = vec.y;
  }

  if (typeof obj.verticesindex === "string") {
    const temp = makeTable(obj, r);
    addUV(obj, temp);
    return { [obj.verticesindex]: temp };
  }
  return makeTable(obj, r);
}

/** Stores the local position the parented object keeps relative to its parent. */
export function addParentIndexes(v) {
  if (v.verticesindex != null) {
    if (typeof v.verticesindex === "string") {
      v[`_${v.verticesindex}`] = (v[v.verticesindex] || []).map((p) => ({ ...p }));
    } else {
      for (const [kx, ky] of v.verticesindex) {
        v[`_${kx}`] = v[kx];
        v[`_${ky}`] = v[ky];
      }
    }
  }
  v._x = v.x;
  v._y = v.y;
  v._angle = v.angle;
  v.IsParented = true;
}

export function removeParentIndexes(v, hasVertices) {
  if (hasVertices) {
    if (typeof v.verticesindex === "string") {
      delete v[`_${v.verticesindex}`];
    } else {
      for (const [kx, ky] of v.verticesindex || []) {
        delete v[`_${kx}`];
        delete v[`_${ky}`];
      }
    }
  }
  delete v._x;
  delete v._y;
  delete v._angle;
  delete v.IsParented;
}

function getChildren(ent, obj) {
  return ent.RenderTable.filter((v) => v.parent === obj.index);
}

function checkParents(ent, obj, parentIndex, checked) {
  if (obj.index === parentIndex) return false;
  if (checked.has(obj.index)) return false;
  checked.add(obj.index);
  for (const child of getChildren(ent, obj)) {
    if (!checkParents(ent, child, parentIndex, checked)) return false;
  }
  return true;
}

/**
 * EGP:SetParent(ent, index, parentindex). `index` / `parentindex` are object
 * indexes or EGPObjects; parentindex -1 parents to the cursor.
 * @returns {[boolean, object|null]}
 */
export function setParent(ent, index, parentIndex) {
  let found;
  let v;
  if (typeof index === "number") {
    [found, , v] = hasObject(ent, index);
  } else {
    found = index != null;
    v = index;
  }
  if (!found) return [false, null];

  if (parentIndex === -1) {
    if (v.set("parent", -1)) return [true, v];
    return [false, null];
  }

  let parentFound;
  if (typeof parentIndex === "number") {
    [parentFound] = hasObject(ent, parentIndex);
  } else {
    parentFound = parentIndex != null;
    parentIndex = parentIndex?.index;
  }
  if (!parentFound) return [false, null];

  addParentIndexes(v);
  parentIndex = clamp(parentIndex, 1, getMaxObjects(ent.convars));

  // Already parented to that object
  if (v.parent && v.parent === parentIndex) return [false, null];
  // Parenting the object to itself
  if (v.parent && v.parent === v.index) return [false, null];
  // A circle of parents would loop forever
  if (!checkParents(ent, v, parentIndex, new Set())) return [false, null];

  if (v.set("parent", parentIndex)) return [true, v];
  return [false, null];
}

/** EGP:UnParent(ent, index): keeps the object where it is on the screen. */
export function unParent(ent, index) {
  let found = false;
  let v;
  if (typeof index === "number") {
    [found, , v] = hasObject(ent, index);
  } else {
    found = Boolean(index && typeof index === "object");
    v = index;
    index = v?.index;
  }
  if (!found) return [false, null];

  const [hasVertices, data] = getGlobalPos(ent, index);
  removeParentIndexes(v, hasVertices);

  if (!v.parent || v.parent === 0) return [false, null];
  data.parent = 0;
  if (v.editObject(data)) return [true, v];
  return [false, null];
}

/** EGP.WorldToLocal(object, x, y): screen point in the object's local space. */
export function worldToLocal(object, x, y) {
  const [, realpos] = getGlobalPos(object.EGP, object);
  let lx = x - realpos.x;
  let ly = y - realpos.y;
  const theta = (realpos.angle * Math.PI) / 180;
  if (theta !== 0) {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    [lx, ly] = [lx * c - ly * s, ly * c + lx * s];
  }
  return [lx, ly];
}

// ---------------------------------------------------------------------------
// Scaling / draw from top left (usefulfunctions.lua)
// ---------------------------------------------------------------------------

/** EGP:SetScale(ent, x, y) */
export function setScale(ent, xScale, yScale) {
  if (!validEGP(ent) || !xScale || !yScale) return;
  ent.xScale = [xScale[0], xScale[1]];
  ent.yScale = [yScale[0], yScale[1]];
  ent.Scaling = !(xScale[0] === 0 && xScale[1] === 512 && yScale[0] === 0 && yScale[1] === 512);
}

/** EGP:ScaleObject(ent, v): converts the object from the E2 scale to 0..512. */
export function scaleObject(ent, v) {
  const xScale = ent.xScale;
  const yScale = ent.yScale;
  if (!xScale || !yScale) return;
  const [xMin, xMax] = xScale;
  const [yMin, yMax] = yScale;
  const xMul = 512 / (xMax - xMin);
  const yMul = 512 / (yMax - yMin);
  const sx = (x) => (x - xMin) * xMul;
  const sy = (y) => (y - yMin) * yMul;

  if (typeof v.verticesindex === "string") {
    const key = v.verticesindex;
    v[key] = (v[key] || []).map((p) => ({ ...p, x: sx(p.x), y: sy(p.y) }));
    [v.x, v.y] = getCenterFrom(v);
  } else if (Array.isArray(v.verticesindex)) {
    for (const [kx, ky] of v.verticesindex) {
      v[kx] = sx(v[kx]);
      v[ky] = sy(v[ky]);
    }
  } else {
    if (v.x !== undefined) v.x = sx(v.x);
    if (v.y !== undefined) v.y = sy(v.y);
    if (v.w !== undefined) v.w = Math.abs(v.w * xMul);
    if (v.h !== undefined) v.h = Math.abs(v.h * yMul);
  }
}

/** EGP.MoveTopLeft(ent, obj): moves boxes so x/y is their top left corner. */
export function moveTopLeft(ent, obj) {
  let t = null;
  if (obj.CanTopLeft && obj.x !== undefined && obj.y !== undefined && obj.w !== undefined && obj.h !== undefined) {
    const w = localToWorld2D(obj.w / 2, obj.h / 2, 0, obj.x, obj.y, -(obj.angle ?? 0));
    t = { x: w.x, y: w.y };
    if (obj.angle !== undefined) t.angle = -w.yaw;
  }
  if (obj.IsParented) {
    const [found, , parent] = hasObject(ent, obj.parent);
    if (found && parent.CanTopLeft && parent.w !== undefined && parent.h !== undefined) {
      if (!t) t = { x: obj.x, y: obj.y, angle: obj.angle };
      t.x -= parent.w / 2;
      t.y -= parent.h / 2;
    }
  }
  if (t) obj.editObject(t);
}

/** Converts a 0..512 cursor position to the E2 scale of the screen. */
export function scaleCursor(ent, x, y) {
  if (ent.Scaling) {
    const [xMin, xMax] = ent.xScale;
    const [yMin, yMax] = ent.yScale;
    x = (x * (xMax - xMin)) / 512 + xMin;
    y = (y * (yMax - yMin)) / 512 + yMin;
  }
  return [x, y];
}

/** Cursor value returned when the player does not aim at the screen. */
export function cursorFailure(ent) {
  if (ent?.Scaling) return [ent.xScale[0] - 1, ent.yScale[0] - 1];
  return [-1, -1];
}

/**
 * EGP:EGPCursor(ent, ply). The screen knows where the local player's mouse is
 * (0..512 on both axes, or null when the mouse is not over it).
 */
export function egpCursor(ent, ply) {
  if (!validEGP(ent)) return [-1, -1];
  if (!ply || ply.valid === false || !ply.isPlayer) return cursorFailure(ent);
  const cursor = typeof ent.getCursor === "function" ? ent.getCursor(ply) : null;
  if (!cursor) return cursorFailure(ent);
  return scaleCursor(ent, cursor[0], cursor[1]);
}

// ---------------------------------------------------------------------------
// Frames (framecontrol.lua)
// ---------------------------------------------------------------------------

/** Per-player frame storage (EGP.Frames / EGP.FrameCounts). */
export class EgpFrameStore {
  constructor() {
    this.frames = new Map(); // player key -> Map(name -> objects)
  }

  _bucket(ply) {
    const key = ply ?? "local";
    let bucket = this.frames.get(key);
    if (!bucket) {
      bucket = new Map();
      this.frames.set(key, bucket);
    }
    return bucket;
  }

  /** EGP:SaveFrame(ply, ent, index) */
  save(ply, ent, index) {
    const bucket = this._bucket(ply);
    if (bucket.size > MAX_FRAMES && !bucket.has(index)) return false;
    bucket.set(index, ent.RenderTable.map((obj) => obj.clone()));
    return true;
  }

  /** EGP:LoadFrame(ply, nil, index): a copy of the saved frame, or null. */
  load(ply, index) {
    const frame = this._bucket(ply).get(index);
    if (!frame) return null;
    return frame.map((obj) => obj.clone());
  }

  clear(ply) {
    this.frames.delete(ply ?? "local");
  }
}

/**
 * EGP:IsDifferent(tbl1, tbl2). The Lua check ends up true for any non-empty
 * pair of tables, so only "both empty" counts as equal.
 */
export function isDifferent(tbl1, tbl2) {
  const empty1 = !tbl1 || tbl1.length === 0;
  const empty2 = !tbl2 || tbl2.length === 0;
  return !(empty1 && empty2);
}

// ---------------------------------------------------------------------------
// Home screen and drawing support
// ---------------------------------------------------------------------------

/** EGP.HomeScreen: what a screen shows before anything was drawn on it. */
export function createHomeScreen(ent) {
  const box = new EgpBox();
  box.editObject({ x: 256, y: 256, h: 356, w: 356, material: "expression 2/cog", r: 150, g: 34, b: 34, a: 255 });
  box.index = 1;
  const text = new EgpText();
  text.editObject({
    x: 256, y: 256, text: "EGP 3", font: "WireGPU_ConsoleFont",
    valign: 1, halign: 1, size: 50, r: 135, g: 135, b: 135, a: 255
  });
  text.index = 2;
  for (const obj of [box, text]) obj.EGP = ent;
  return [box, text];
}

const PARENT_KEYS = ["_x", "_y", "_angle", "_x2", "_y2", "_vertices"];

/**
 * Copies of the screen's objects ready to draw: scaled to 0..512, moved for
 * "draw from top left" and resolved to global positions through their parents,
 * like the Wiremod client does with the objects it receives.
 * @param {object} ent the EGP screen
 * @param {{cursor?: number[]|null, objects?: object[], stretch?: number[]}} [options]
 *   cursor: egpCursor() of the local player, used for objects parented to it
 *   stretch: [width, height] that 512 units get, see the input "0 to 512" of an EGP HUD
 */
export function buildRenderView(ent, { cursor = null, objects = null, stretch = null } = {}) {
  // Objects look for their parents in it, so it has to be a valid screen with the limits of the real one
  const view = {
    IsEGP: true,
    entIndex: ent.entIndex,
    convars: ent.convars,
    TopLeft: Boolean(ent.TopLeft),
    Scaling: Boolean(ent.Scaling),
    xScale: ent.xScale,
    yScale: ent.yScale,
    renderCursor: cursor,
    RenderTable: []
  };

  const source = objects ?? ent.RenderTable ?? [];
  for (const obj of source) {
    if (!obj || obj._nodraw) continue;
    const copy = obj.clone();
    for (const k of PARENT_KEYS) delete copy[k];
    copy.EGP = view;
    view.RenderTable.push(copy);
  }

  if (!objects) {
    if (view.Scaling) for (const v of view.RenderTable) scaleObject(view, v);
    if (view.TopLeft) for (const v of view.RenderTable) moveTopLeft(view, v);
    if (stretch) {
      const [xScale, yScale] = stretch.map((size) => [0, 512 * 512 / size]);
      for (const v of view.RenderTable) scaleObject({ xScale, yScale }, v);
    }
  }

  const parented = view.RenderTable.filter((v) => v.parent && v.parent !== 0);
  for (const v of view.RenderTable) delete v.IsParented;
  for (const v of parented) addParentIndexes(v);
  const globals = parented.map((v) => getGlobalPos(view, v)[1]);
  parented.forEach((v, i) => {
    const data = globals[i];
    // setPos on a render copy must not touch the stored local position
    const saved = [v._x, v._y, v._angle];
    delete v._x;
    v.setPos(data.x, data.y, data.angle);
    [v._x, v._y, v._angle] = saved;
  });

  return view;
}

/** True when the screen must redraw every frame (cursor parenting, 3D trackers). */
export function needsConstantUpdate(ent) {
  return (ent.RenderTable || []).some((obj) => obj.parent === -1 || obj.NeedsConstantUpdate);
}
