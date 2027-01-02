// js/expression2/core/egpfunctions.js
// EGP functions of the E2 wirelink type, ported from
// lua/entities/gmod_wire_expression2/core/egpfunctions.lua.
//
// Wiremod sends every change to the clients through a bandwidth-limited queue.
// Here the screen is part of the same world: functions edit the screen's
// RenderTable directly and the screen redraws after the chip's execution
// (postexecute), when Wiremod would send its queue. The queue is therefore
// always empty and the queue functions report that.

import { isVec2, isVec4, makeVec, makeVec2, makeVec4 } from "../../world/vector.js";
import {
  EGP_TEXT_LIMIT,
  EgpFrameStore,
  create,
  egpCursor,
  getGlobalPos,
  getGlobalVertices,
  getMaxObjects,
  getMaxPerSec,
  getMaxVertices,
  hasObject,
  isAllowed,
  isDifferent,
  isFriend,
  performReorder,
  removeObject,
  resolveScreen,
  setOrder,
  setParent,
  setScale,
  unParent,
  validEGP
} from "../../wire/egp/egplib.js";
import { localToWorld2D, clamp } from "../../wire/egp/geometry.js";
import { NULL_EGPOBJECT, TEXFILTER } from "../../wire/egp/objects.js";
import { isValidPlayer } from "../../world/players.js";
import { luaEntityToString } from "../../world/tostring.js";

// ---------------------------------------------------------------------------
// Value helpers (E2 values <-> Lua-style tuples)
// ---------------------------------------------------------------------------

export function v2(v) {
  return [Number(v?.x ?? 0), Number(v?.y ?? 0)];
}

export function v3(v) {
  return [Number(v?.x ?? 0), Number(v?.y ?? 0), Number(v?.z ?? 0)];
}

export function v4(v) {
  return [Number(v?.x ?? 0), Number(v?.y ?? 0), Number(v?.z ?? 0), Number(v?.w ?? 0)];
}

/** Builds a 1-based E2 array. */
export function e2Array(list) {
  const out = [];
  list.forEach((v, i) => { out[i + 1] = v; });
  return out;
}

/** Iterates the values of a 1-based E2 array. */
export function* e2ArrayValues(arr) {
  if (!Array.isArray(arr)) return;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] !== undefined) yield arr[i];
  }
}

/** Vertices from an array of vector2 / vector4 values (u, v from vector4). */
export function verticesFromArray(state, arr) {
  const max = getMaxVertices(state.registry.world.convars);
  const vertices = [];
  for (const v of e2ArrayValues(arr)) {
    if (vertices.length > max) break;
    if (isVec2(v)) vertices.push({ x: v.x, y: v.y });
    else if (isVec4(v)) vertices.push({ x: v.x, y: v.y, u: v.z, v: v.w });
  }
  return vertices;
}

/** Vertices from variadic arguments; only vector2 / vector4 arguments count. */
export function verticesFromArgs(state, values, types) {
  const max = getMaxVertices(state.registry.world.convars);
  const vertices = [];
  values.forEach((v, i) => {
    if (vertices.length > max) return;
    const ty = types[i];
    if (ty === "xv2") vertices.push({ x: v.x, y: v.y });
    else if (ty === "xv4") vertices.push({ x: v.x, y: v.y, u: v.z, v: v.w });
  });
  return vertices;
}

// ---------------------------------------------------------------------------
// Per-chip state and shared EGP runtime
// ---------------------------------------------------------------------------

function getEgpData(state) {
  if (!state) return null;
  state.data = state.data || Object.create(null);
  if (!state.data.EGP) {
    state.data.EGP = { RunOnEGP: new Map(), UpdatesNeeded: new Set() };
  }
  return state.data.EGP;
}

/** Update(self, this): the screen redraws after the execution. */
export function markUpdate(state, screen) {
  if (screen) getEgpData(state)?.UpdatesNeeded.add(screen);
}

/** EGP:DoAction(ent, E2, "SendObject", obj) */
export function sendObject(state, screen, obj) {
  if (!obj || obj._nodraw) return;
  state?.spendPrf?.(30);
  markUpdate(state, screen);
}

/** Player that owns the chip (self.player in Wiremod). */
function chipPlayer(registry, state) {
  return registry?.world?.players?.getById?.(1) ?? registry?.world?.localPlayer ?? state?.owner ?? null;
}

/** Shared EGP state of one registry (frames, queue triggers, HUD anti spam). */
export function getEgpRuntime(registry) {
  if (!registry.__egp) {
    registry.__egp = {
      frames: new EgpFrameStore(),
      // Set while chips run because a screen finished updating (egpQueueClk)
      queueRun: null,
      hudAntispam: new Map()
    };
  }
  return registry.__egp;
}

function playerKey(state) {
  return state?.ownerId ?? state?.entity?.ownerId ?? "local";
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

export function createEgpRegistrar(registry) {
  const e2 = registry.__e2;

  const reg = (signature, ret, cost, fn, attrs = null) => {
    const entry = e2.defineFunction({ signature, ret: ret || "", cost, attrs: attrs || undefined }, fn);
    // Variadic builtins are looked up as name(type:args...) by the compiler
    const m = signature.match(/^([^:(]+):([^(]+)\((.*?),?\.\.\.\)$/);
    if (m) registry.functions[`${m[2]}(${m[1]}:${m[3].split(",").join("")}...)`] = entry;
    return entry;
  };

  return { reg };
}

/** Throws like self:throw("Invalid wirelink!", fallback) unless the screen is valid. */
function screenOrThrow(state, ref, fallback) {
  const screen = resolveScreen(ref);
  if (!validEGP(screen)) return { screen: null, value: state?.throw?.("Invalid wirelink!", fallback) ?? fallback };
  return { screen, value: undefined };
}

function egpToWorld(screen, pos) {
  // models/kobilica/wiremonitorbig.mdl, the default EGP model (wiremonitors.lua)
  const monitor = { offset: [0.2, 0, 13], RS: 0.045 / 2, RatioX: (24.5 - 1.6) / (11.6 + 11.5) };
  let [x, y] = pos;
  if (screen.Scaling) {
    const [xMin, xMax] = screen.xScale;
    const [yMin, yMax] = screen.yScale;
    x = ((x - xMin) * 512) / (xMax - xMin) - xMax;
    y = ((y - yMin) * 512) / (yMax - yMin) - yMax;
  } else {
    x -= 256;
    y -= 256;
  }
  x = (x * monitor.RS) / monitor.RatioX;
  y *= monitor.RS;
  // Vector(x, -y, 0):Rotate(Angle(0, 90, 90)) = (0, x, -y) rotated: yaw 90, roll 90
  const local = [monitor.offset[0] + y * 0, monitor.offset[1] + x, monitor.offset[2] - y];
  const base = screen.pos;
  return makeVec(base[0] + local[0], base[1] + local[1], base[2] + local[2]);
}

export function registerEgpFunctions(registry, { getScreenSize = null } = {}) {
  if (!registry?.__e2) return;
  const e2 = registry.__e2;
  const { reg } = createEgpRegistrar(registry);
  const runtime = getEgpRuntime(registry);
  const { clock, convars } = registry.world;

  for (const [name, value] of Object.entries(TEXFILTER)) {
    e2.registerConstant(`TEXFILTER_${name}`, value, "n");
  }

  // Validity helpers shared by most functions
  const allowed = (state, ref) => {
    const screen = resolveScreen(ref);
    return isAllowed(state, screen) ? screen : null;
  };
  const getObj = (ref, index) => {
    const screen = resolveScreen(ref);
    const [found, k, obj] = hasObject(screen, index);
    return found ? { screen, k, obj } : null;
  };
  const editAndSend = (state, ref, index, patch) => {
    const screen = allowed(state, ref);
    if (!screen) return;
    const [found, , obj] = hasObject(screen, index);
    if (found && obj.editObject(typeof patch === "function" ? patch(obj) : patch)) sendObject(state, screen, obj);
  };
  const createAndSend = (state, ref, className, settings) => {
    const screen = allowed(state, ref);
    if (!screen) return NULL_EGPOBJECT;
    const [changed, obj] = create(className, settings, screen);
    if (changed) sendObject(state, screen, obj);
    return obj;
  };

  // ---------------------------------------------------------------- Frames
  const saveFrame = (state, ref, name) => {
    const screen = resolveScreen(ref);
    if (!validEGP(screen)) return state.throw("Invalid wirelink!");
    if (name === "") return state.throw("Invalid index!");
    const frame = runtime.frames.load(playerKey(state), name);
    if (frame && !isDifferent(screen.RenderTable, frame)) return;
    state.spendPrf(10);
    runtime.frames.save(playerKey(state), screen, name);
    markUpdate(state, screen);
  };
  const loadFrame = (state, ref, name) => {
    const screen = allowed(state, ref);
    if (!screen || name === "") return;
    const frame = runtime.frames.load(playerKey(state), name);
    if (!frame || !isDifferent(screen.RenderTable, frame)) return;
    state.spendPrf(10);
    for (const obj of frame) obj.EGP = screen;
    screen.RenderTable = frame;
    markUpdate(state, screen);
  };
  reg("xwl:egpSaveFrame(s)", "", 15, (s, [ref, name]) => saveFrame(s, ref, String(name)));
  reg("xwl:egpSaveFrame(n)", "", 15, (s, [ref, name]) => saveFrame(s, ref, String(name)));
  reg("xwl:egpLoadFrame(s)", "", 15, (s, [ref, name]) => loadFrame(s, ref, String(name)));
  reg("xwl:egpLoadFrame(n)", "", 15, (s, [ref, name]) => loadFrame(s, ref, String(name)));

  // ---------------------------------------------------------------- Order
  reg("xwl:egpOrder(n,n)", "", 15, (s, [ref, index, order]) => {
    const screen = allowed(s, ref);
    const [found, k, obj] = hasObject(screen, index);
    if (found && setOrder(screen, k, order)) sendObject(s, screen, obj);
  });
  reg("xwl:egpOrder(n)", "n", 15, (s, [ref, index]) => {
    const screen = allowed(s, ref);
    const [found, k] = hasObject(screen, index);
    return found ? k + 1 : -1;
  });
  for (const [name, dir] of [["egpOrderAbove", 1], ["egpOrderBelow", -1]]) {
    reg(`xwl:${name}(n,n)`, "", 15, (s, [ref, index, other]) => {
      const screen = allowed(s, ref);
      const [found, k, obj] = hasObject(screen, index);
      if (found && hasObject(screen, other)[0] && setOrder(screen, k, other, dir)) sendObject(s, screen, obj);
    });
  }

  // ---------------------------------------------------------------- Shapes
  const boxLike = [
    ["egpBox", "Box"],
    ["egpBoxOutline", "BoxOutline"],
    ["egpRoundedBox", "RoundedBox"],
    ["egpRoundedBoxOutline", "RoundedBoxOutline"],
    ["egpCircle", "Circle"],
    ["egpCircleOutline", "CircleOutline"],
    ["egpWedge", "Wedge"],
    ["egpWedgeOutline", "WedgeOutline"]
  ];
  for (const [fnName, className] of boxLike) {
    reg(`xwl:${fnName}(n,xv2,xv2)`, "xeo", 15, (s, [ref, index, pos, size]) => {
      const [x, y] = v2(pos);
      const [w, h] = v2(size);
      return createAndSend(s, ref, className, { index, x, y, w, h });
    });
  }

  reg("xwl:egpRadius(n,n)", "", 15, (s, [ref, index, radius]) => editAndSend(s, ref, index, { radius }));

  const limitText = (text) => {
    const str = String(text ?? "");
    return str.length > EGP_TEXT_LIMIT ? str.slice(0, EGP_TEXT_LIMIT) : str;
  };
  reg("xwl:egpText(n,s,xv2)", "xeo", 15, (s, [ref, index, text, pos]) => {
    const [x, y] = v2(pos);
    return createAndSend(s, ref, "Text", { index, text: limitText(text), x, y });
  });
  reg("xwl:egpTextLayout(n,s,xv2,xv2)", "xeo", 15, (s, [ref, index, text, pos, size]) => {
    const [x, y] = v2(pos);
    const [w, h] = v2(size);
    return createAndSend(s, ref, "TextLayout", { index, text: limitText(text), x, y, w, h });
  });

  reg("xwl:egpSetText(n,s)", "", 10, (s, [ref, index, text]) => editAndSend(s, ref, index, { text: limitText(text) }));
  reg("xwl:egpAlign(n,n)", "", 10, (s, [ref, index, h]) => editAndSend(s, ref, index, { halign: clamp(h, 0, 2) }));
  reg("xwl:egpAlign(n,n,n)", "", 10, (s, [ref, index, h, v]) =>
    editAndSend(s, ref, index, { valign: clamp(v, 0, 2), halign: clamp(h, 0, 2) })
  );
  reg("xwl:egpFiltering(n,n)", "", 10, (s, [ref, index, f]) => editAndSend(s, ref, index, { filtering: clamp(f, 0, 3) }));
  reg("xwl:egpGlobalFiltering(n)", "", 10, (s, [ref, f]) => {
    const screen = allowed(s, ref);
    if (screen?.className === "gmod_wire_egp") {
      screen.GPU_texture_filtering = clamp(f, 0, 3);
      markUpdate(s, screen);
    }
  });

  const checkFont = (s, font) => {
    if (font.length > 30) {
      s.throw("Font string is too long!");
      return false;
    }
    return true;
  };
  reg("xwl:egpFont(n,s)", "", 10, (s, [ref, index, font]) => {
    if (!allowed(s, ref) || !checkFont(s, String(font))) return;
    editAndSend(s, ref, index, { font: String(font) });
  });
  reg("xwl:egpFont(n,s,n)", "", 10, (s, [ref, index, font, size]) => {
    if (!allowed(s, ref) || !checkFont(s, String(font))) return;
    editAndSend(s, ref, index, { font: String(font), size });
  });

  // ---------------------------------------------------------------- Polys
  const polyFns = [["egpPoly", "Poly", 3], ["egpPolyOutline", "PolyOutline", 3], ["egpLineStrip", "LineStrip", 2]];
  for (const [fnName, className, minCount] of polyFns) {
    reg(`xwl:${fnName}(n,...)`, "xeo", 20, (s, [ref, index, ...rest], types = []) => {
      if (!allowed(s, ref)) return NULL_EGPOBJECT;
      if (rest.length < minCount) return NULL_EGPOBJECT;
      return createAndSend(s, ref, className, { index, vertices: verticesFromArgs(s, rest, types.slice(1)) });
    });
    reg(`xwl:${fnName}(n,r)`, "xeo", 20, (s, [ref, index, arr]) => {
      if (!allowed(s, ref)) return NULL_EGPOBJECT;
      if (!Array.isArray(arr) || arr.length - 1 < minCount) return NULL_EGPOBJECT;
      return createAndSend(s, ref, className, { index, vertices: verticesFromArray(s, arr) });
    });
  }

  reg("xwl:egpAddVertices(n,r)", "", 20, (s, [ref, index, arr]) => {
    const screen = allowed(s, ref);
    if (!screen || !Array.isArray(arr) || arr.length - 1 < 3) return;
    const [found, , obj] = hasObject(screen, index);
    if (found && obj.editObject({ vertices: verticesFromArray(s, arr) })) markUpdate(s, screen);
  });

  reg("xwl:egpLine(n,xv2,xv2)", "xeo", 15, (s, [ref, index, p1, p2]) => {
    const [x, y] = v2(p1);
    const [x2, y2] = v2(p2);
    return createAndSend(s, ref, "Line", { index, x, y, x2, y2 });
  });
  for (const [fnName, className] of [["egpTriangle", "Poly"], ["egpTriangleOutline", "PolyOutline"]]) {
    reg(`xwl:${fnName}(n,xv2,xv2,xv2)`, "xeo", 15, (s, [ref, index, a, b, c]) => {
      const vertices = [a, b, c].map((p) => ({ x: v2(p)[0], y: v2(p)[1] }));
      return createAndSend(s, ref, className, { index, vertices });
    });
  }

  reg("xwl:egp3DTracker(n,v)", "xeo", 15, (s, [ref, index, pos]) => {
    const [target_x, target_y, target_z] = v3(pos);
    return createAndSend(s, ref, "3DTracker", { index, target_x, target_y, target_z, directionality: 0 });
  });
  reg("xwl:egp3DTracker(n,v,n)", "xeo", 15, (s, [ref, index, pos, dir]) => {
    const [target_x, target_y, target_z] = v3(pos);
    const directionality = dir > 0 ? 1 : dir < 0 ? -1 : dir;
    return createAndSend(s, ref, "3DTracker", { index, target_x, target_y, target_z, directionality });
  });

  // ---------------------------------------------------------------- Setters
  reg("xwl:egpPos(n,v)", "", 10, (s, [ref, index, pos]) => {
    const [target_x, target_y, target_z] = v3(pos);
    editAndSend(s, ref, index, { target_x, target_y, target_z });
  });
  reg("xwl:egpSize(n,xv2)", "", 10, (s, [ref, index, size]) => {
    const [w, h] = v2(size);
    editAndSend(s, ref, index, { w, h });
  });
  reg("xwl:egpSize(n,n)", "", 10, (s, [ref, index, size]) => editAndSend(s, ref, index, { size }));
  reg("xwl:egpPos(n,xv2)", "", 10, (s, [ref, index, pos]) => {
    const screen = allowed(s, ref);
    const [found, , obj] = hasObject(screen, index);
    const [x, y] = v2(pos);
    if (found && obj.setPos(x, y)) sendObject(s, screen, obj);
  });
  reg("xwl:egpAngle(n,n)", "", 10, (s, [ref, index, angle]) => {
    const screen = allowed(s, ref);
    const [found, , obj] = hasObject(screen, index);
    if (found && obj.setPos(undefined, undefined, angle)) sendObject(s, screen, obj);
  });
  reg("xwl:egpAngle(n,xv2,xv2,n)", "", 10, (s, [ref, index, worldpos, axispos, angle]) => {
    const screen = allowed(s, ref);
    const [found, , obj] = hasObject(screen, index);
    if (!found || obj.x === undefined || obj.y === undefined) return;
    const [wx, wy] = v2(worldpos);
    const [ax, ay] = v2(axispos);
    const w = localToWorld2D(ax, ay, 0, wx, wy, -angle);
    const t = { x: w.x, _x: w.x, y: w.y, _y: w.y };
    if (obj.angle !== undefined) {
      t.angle = -w.yaw;
      t._angle = -w.yaw;
    }
    if (obj.editObject(t)) sendObject(s, screen, obj);
  });

  reg("xwl:egpColor(n,xv4)", "", 10, (s, [ref, index, c]) => {
    const [r, g, b, a] = v4(c);
    editAndSend(s, ref, index, { r, g, b, a });
  });
  reg("xwl:egpColor(n,v)", "", 10, (s, [ref, index, c]) => {
    const [r, g, b] = v3(c);
    editAndSend(s, ref, index, { r, g, b });
  });
  reg("xwl:egpColor(n,n,n,n,n)", "", 10, (s, [ref, index, r, g, b, a]) => editAndSend(s, ref, index, { r, g, b, a }));
  reg("xwl:egpAlpha(n,n)", "", 10, (s, [ref, index, a]) => editAndSend(s, ref, index, { a }));
  reg("xwl:egpMaterial(n,s)", "", 10, (s, [ref, index, material]) => editAndSend(s, ref, index, { material: String(material ?? "") }));
  reg("xwl:egpMaterialFromScreen(n,e)", "", 10, (s, [ref, index, gpu]) => {
    const target = resolveScreen(gpu);
    if (!target) return;
    editAndSend(s, ref, index, { material: target });
  });
  reg("xwl:egpFidelity(n,n)", "", 10, (s, [ref, index, f]) => editAndSend(s, ref, index, { fidelity: clamp(f, 3, 180) }));
  reg("xwl:egpFidelity(n)", "n", 10, (s, [ref, index]) => {
    if (!allowed(s, ref)) return -1;
    return getObj(ref, index)?.obj.fidelity ?? -1;
  });

  // ---------------------------------------------------------------- Parenting
  reg("xwl:egpParent(n,n)", "", 10, (s, [ref, index, parentIndex]) => {
    const screen = allowed(s, ref);
    if (!screen) return;
    const [ok, obj] = setParent(screen, index, parentIndex);
    if (ok) sendObject(s, screen, obj);
  });
  reg("xwl:egpParent(n,e)", "", 10, (s, [ref, index, parent]) => {
    if (!parent || parent.valid === false) return;
    const screen = allowed(s, ref);
    const [found, , obj] = hasObject(screen, index);
    if (found && obj.NeedsConstantUpdate && obj.parententity !== parent) {
      obj.parententity = parent;
      sendObject(s, screen, obj);
    }
  });
  reg("xwl:egpTrackerParent(n)", "e", 10, (_s, [ref, index]) => {
    const found = getObj(ref, index);
    if (!found?.obj.NeedsConstantUpdate) return null;
    const parent = found.obj.parententity;
    return parent && parent.valid !== false ? parent : null;
  });
  reg("xwl:egpParentToCursor(n)", "", 10, (s, [ref, index]) => {
    const screen = allowed(s, ref);
    if (!screen) return;
    const [ok, obj] = setParent(screen, index, -1);
    if (ok) sendObject(s, screen, obj);
  });
  reg("xwl:egpUnParent(n)", "", 10, (s, [ref, index]) => {
    const screen = allowed(s, ref);
    if (!screen) return;
    const [ok, obj] = unParent(screen, index);
    if (ok) sendObject(s, screen, obj);
  });
  reg("xwl:egpParent(n)", "n", 10, (_s, [ref, index]) => getObj(ref, index)?.obj.parent ?? -1);

  // ---------------------------------------------------------------- Clear & remove
  reg("xwl:egpClear()", "", 10, (s, [ref]) => {
    const screen = allowed(s, ref);
    if (!screen) return;
    s.spendPrf(20);
    screen.RenderTable = [];
    markUpdate(s, screen);
  });
  reg("xwl:egpRemove(n)", "", 10, (s, [ref, index]) => {
    const screen = allowed(s, ref);
    const [found, , obj] = hasObject(screen, index);
    if (!found) return;
    removeObject(screen, obj.index, s);
    markUpdate(s, screen);
  });

  // ---------------------------------------------------------------- Getters
  reg("xwl:egpPos(n)", "xv2", 5, (_s, [ref, index]) => {
    const obj = getObj(ref, index)?.obj;
    return obj && obj.x !== undefined && obj.y !== undefined ? makeVec2(obj.x, obj.y) : makeVec2(-1, -1);
  });
  reg("xwl:egpGlobalPos(n)", "v", 20, (_s, [ref, index]) => {
    const [, pos] = getGlobalPos(resolveScreen(ref), index);
    return makeVec(pos.x, pos.y, pos.angle);
  });
  reg("xwl:egpGlobalVertices(n)", "r", 20, (s, [ref, index]) => {
    const found = getObj(ref, index);
    if (found && found.obj.verticesindex != null) {
      const data = getGlobalVertices(found.screen, found.obj);
      if (data.vertices) {
        s.spendPrf(0.1 * data.vertices.length);
        return e2Array(data.vertices.map((p) => makeVec2(p.x, p.y)));
      }
      if (data.x !== undefined && data.x2 !== undefined) {
        return e2Array([makeVec2(data.x, data.y), makeVec2(data.x2, data.y2)]);
      }
    }
    return e2Array([0, 0, 0]);
  });
  reg("xwl:egpSize(n)", "xv2", 5, (_s, [ref, index]) => {
    const obj = getObj(ref, index)?.obj;
    return obj && obj.w !== undefined && obj.h !== undefined ? makeVec2(obj.w, obj.h) : makeVec2(-1, -1);
  });
  reg("xwl:egpSizeNum(n)", "n", 5, (_s, [ref, index]) => getObj(ref, index)?.obj.size ?? -1);
  reg("xwl:egpColor4(n)", "xv4", 5, (_s, [ref, index]) => {
    const obj = getObj(ref, index)?.obj;
    return obj && obj.a !== undefined ? makeVec4(obj.r, obj.g, obj.b, obj.a) : makeVec4(-1, -1, -1, -1);
  });
  reg("xwl:egpColor(n)", "v", 5, (_s, [ref, index]) => {
    const obj = getObj(ref, index)?.obj;
    return obj && obj.r !== undefined ? makeVec(obj.r, obj.g, obj.b) : makeVec(-1, -1, -1);
  });
  reg("xwl:egpAlpha(n)", "n", 5, (_s, [ref, index]) => getObj(ref, index)?.obj.a ?? -1);
  reg("xwl:egpAngle(n)", "n", 5, (_s, [ref, index]) => getObj(ref, index)?.obj.angle ?? -1);
  reg("xwl:egpMaterial(n)", "s", 5, (_s, [ref, index]) => materialToString(getObj(ref, index)?.obj.material));
  reg("xwl:egpRadius(n)", "n", 5, (_s, [ref, index]) => getObj(ref, index)?.obj.radius ?? -1);
  reg("xwl:egpVertices(n)", "r", 10, (_s, [ref, index]) => {
    const obj = getObj(ref, index)?.obj;
    return obj ? objectVertices(obj) : e2Array([]);
  });

  // ---------------------------------------------------------------- Indexes & types
  reg("xwl:egpObjectIndexes()", "r", 1, (s, [ref]) => {
    const { screen, value } = screenOrThrow(s, ref, e2Array([]));
    if (!screen) return value;
    s.spendPrf(screen.RenderTable.length / 3);
    return e2Array(screen.RenderTable.map((obj) => obj.index));
  });
  reg("xwl:egpObjectTypes()", "r", 1, (s, [ref]) => {
    const { screen, value } = screenOrThrow(s, ref, e2Array([]));
    if (!screen) return value;
    const out = [];
    for (const obj of screen.RenderTable) out[obj.index] = obj.Name ?? "unknown";
    s.spendPrf(screen.RenderTable.length / 3);
    return out;
  });
  reg("xwl:egpObjectType(n)", "s", 10, (_s, [ref, index]) => getObj(ref, index)?.obj.Name ?? "");

  // ---------------------------------------------------------------- Misc
  reg("xwl:egpCopy(n,n)", "xeo", 15, (s, [ref, index, fromIndex]) => {
    const screen = allowed(s, ref);
    const [found, , from] = hasObject(screen, fromIndex);
    if (!found) return NULL_EGPOBJECT;
    const copy = from.toArgs();
    copy.index = index;
    const [changed, obj] = create(from.ID, copy, screen);
    if (!changed) return NULL_EGPOBJECT;
    sendObject(s, screen, obj);
    return obj;
  });
  reg("xwl:egpCursor(e)", "xv2", 20, (_s, [ref, ply]) => makeVec2(...egpCursor(resolveScreen(ref), ply)));

  const scrSize = (ply) => (isValidPlayer(ply) && ply === registry.world.localPlayer ? getScreenSize?.() : null);
  reg("egpScrSize(e)", "xv2", 10, (_s, [ply]) => makeVec2(...(scrSize(ply) ?? [-1, -1])));
  reg("egpScrW(e)", "n", 10, (_s, [ply]) => scrSize(ply)?.[0] ?? -1);
  reg("egpScrH(e)", "n", 10, (_s, [ply]) => scrSize(ply)?.[1] ?? -1);

  reg("xwl:egpHasObject(n)", "n", 15, (_s, [ref, index]) => (getObj(ref, index) ? 1 : 0));
  reg("xwl:egpObjectContainsPoint(n,xv2)", "n", 20, (_s, [ref, index, point]) => {
    const obj = getObj(ref, index)?.obj;
    const [x, y] = v2(point);
    return obj && obj.contains(x, y) ? 1 : 0;
  });

  const checkScale = (xs, ys) => {
    if (xs[1] - xs[0] === 0 || ys[1] - ys[0] === 0) throw new Error("Invalid EGP scale");
  };
  reg("xwl:egpScale(xv2,xv2)", "", 10, (s, [ref, xScale, yScale]) => {
    const screen = allowed(s, ref);
    if (!screen) return;
    const xs = v2(xScale);
    const ys = v2(yScale);
    checkScale(xs, ys);
    setScale(screen, xs, ys);
    markUpdate(s, screen);
  });
  reg("xwl:egpResolution(xv2,xv2)", "", 10, (s, [ref, topleft, bottomright]) => {
    const screen = allowed(s, ref);
    if (!screen) return;
    const [x1, y1] = v2(topleft);
    const [x2, y2] = v2(bottomright);
    checkScale([x1, x2], [y1, y2]);
    setScale(screen, [x1, x2], [y1, y2]);
    markUpdate(s, screen);
  });
  reg("xwl:egpOrigin()", "xv2", 10, (s, [ref]) => {
    const screen = allowed(s, ref);
    if (!screen) return makeVec2(0, 0);
    const [x1, x2] = screen.xScale;
    const [y1, y2] = screen.yScale;
    return makeVec2(x1 + (x2 - x1) / 2, y1 + (y2 - y1) / 2);
  });
  reg("xwl:egpSize()", "xv2", 10, (s, [ref]) => {
    const screen = allowed(s, ref);
    if (!screen) return makeVec2(0, 0);
    return makeVec2(Math.abs(screen.xScale[0] - screen.xScale[1]), Math.abs(screen.yScale[0] - screen.yScale[1]));
  });
  reg("xwl:egpDrawTopLeft(n)", "", 10, (s, [ref, onoff]) => {
    const screen = allowed(s, ref);
    if (!screen) return;
    screen.TopLeft = onoff !== 0;
    markUpdate(s, screen);
  });
  reg("xwl:egpToWorld(xv2)", "v", 20, (s, [ref, pos]) => {
    const { screen, value } = screenOrThrow(s, ref, makeVec(0, 0, 0));
    if (!screen) return value;
    if (screen.className !== "gmod_wire_egp") return makeVec(0, 0, 0);
    return egpToWorld(screen, v2(pos));
  });

  // ---------------------------------------------------------------- HUD users
  e2.registerEvent("egpHudConnect", [["Screen", "xwl"], ["Player", "e"], ["Connected", "n"]]);

  const hudConnect = (screen, connect, ply) => {
    if (connect) {
      if (!screen.Users) screen.Users = new Set();
      screen.Users.add(ply);
    } else if (screen.Users?.has(ply)) {
      screen.Users.delete(ply);
      if (screen.Users.size === 0 && !screen.IsEGPHUD) screen.Users = null;
    } else {
      return;
    }
    e2.triggerEvent("egpHudConnect", [screen, ply, connect ? 1 : 0]);
    if (ply === registry.world.localPlayer) {
      const text = `[EGP] EGP HUD ${connect ? "Connected" : "Disconnected"}.`;
      registry.world.chat.emitOutput({ destination: "chat", segments: [{ color: null, text }], text });
    }
  };
  // ENT:Use() of an EGP HUD
  registry.world.players.on("use", (ply, ent) => {
    if (ent.IsEGPHUD && !ent.luaScreen) hudConnect(ent, !ent.Users?.has(ply), ply);
  });
  const hudAction = (s, ref, decide) => {
    const { screen } = screenOrThrow(s, ref, undefined);
    if (!screen) return;
    const ply = chipPlayer(registry, s);
    const now = clock.nowSec();
    const key = ply ?? playerKey(s);
    if ((runtime.hudAntispam.get(key) ?? 0) > now) return;
    runtime.hudAntispam.set(key, now + 0.1);
    clock.createTimer(0, () => {
      if (validEGP(screen)) hudConnect(screen, decide(screen, ply), ply);
    });
  };
  reg("xwl:egpHudToggle()", "", 25, (s, [ref]) => hudAction(s, ref, (screen, ply) => !screen.Users?.has(ply)));
  reg("xwl:egpHudEnable(n)", "", 25, (s, [ref, enable]) => hudAction(s, ref, () => enable !== 0));
  reg("xwl:egpConnectedUsers()", "r", 25, (s, [ref]) => {
    const { screen, value } = screenOrThrow(s, ref, e2Array([]));
    if (!screen) return value;
    return e2Array(screen.Users ? Array.from(screen.Users) : []);
  });

  // ---------------------------------------------------------------- Limits & queue
  reg("xwl:egpNumObjects()", "n", 10, (s, [ref]) => {
    const { screen, value } = screenOrThrow(s, ref, -1);
    return screen ? screen.RenderTable.length : value;
  });
  reg("egpMaxObjects()", "n", 10, () => getMaxObjects(convars));
  reg("egpMaxUmsgPerSecond()", "n", 10, () => getMaxPerSec(convars));
  // Nothing is sent over a network, so the whole budget is always left.
  reg("egpBytesLeft()", "n", 10, () => getMaxPerSec(convars));
  reg("egpCanSendUmsg()", "n", 5, () => 1);
  reg("egpClearQueue()", "n", 5, () => 0);
  reg("egpQueue()", "n", 10, () => 0);

  reg("xwl:egpRunOnQueue(n)", "", 10, (s, [ref, yesno]) => {
    const { screen } = screenOrThrow(s, ref, undefined);
    if (screen) getEgpData(s).RunOnEGP.set(screen, yesno !== 0);
  });
  const queueRun = () => runtime.queueRun;
  reg("egpQueueClk()", "n", 10, () => (queueRun() ? 1 : 0));
  reg("egpQueueClk(xwl)", "n", 10, (_s, [ref]) => (queueRun() && queueRun().screen === resolveScreen(ref) ? 1 : 0));
  reg("egpQueueClk(e)", "n", 10, (_s, [ent]) => (queueRun() && queueRun().screen === resolveScreen(ent) ? 1 : 0));
  reg("egpQueueScreen()", "e", 10, () => queueRun()?.screen ?? null);
  reg("egpQueueScreenWirelink()", "xwl", 10, () => queueRun()?.screen ?? null);
  reg("egpQueuePlayer()", "e", 10, () => queueRun()?.ply ?? null);
  reg("egpQueueClkPly(e)", "n", 10, (_s, [ply]) => (queueRun() && queueRun().ply === ply ? 1 : 0));

  /**
   * Runs the chips that called egpRunOnQueue(1) for `screen`, like Wiremod
   * does when the queue finished sending everything for the screen.
   */
  const runQueueFinished = (screen, ply, ownerId) => {
    runtime.queueRun = { screen, ply };
    try {
      for (const ctx of e2.getContexts()) {
        if (ctx.data.EGP?.RunOnEGP?.get(screen) !== true) continue;
        if (isFriend(ownerId, ctx.entity.ownerId)) ctx.chip.execute();
      }
    } finally {
      runtime.queueRun = null;
    }
  };

  // ---------------------------------------------------------------- Callbacks
  e2.registerCallback("construct", (state) => {
    if (state?.data) state.data.EGP = { RunOnEGP: new Map(), UpdatesNeeded: new Set() };
  });
  e2.registerCallback("postexecute", (state) => {
    const data = state?.data?.EGP;
    if (!data || data.UpdatesNeeded.size === 0) return;
    const ply = chipPlayer(registry, state);
    const ownerId = playerKey(state);
    for (const screen of data.UpdatesNeeded) {
      if (!validEGP(screen)) continue;
      performReorder(screen);
      screen.egpUpdate?.();
      // Like the queue finishing: chips waiting for it run on the next world tick
      screen.requestQueueFinished?.(() => runQueueFinished(screen, ply, ownerId));
    }
    data.UpdatesNeeded.clear();
  });
}

/** tostring(obj.material) */
export function materialToString(material) {
  if (!material) return "";
  if (typeof material === "object") return luaEntityToString(material);
  return String(material);
}

/** Vertices of an object as an E2 array of vector2 (egpVertices / getVertices). */
export function objectVertices(obj) {
  if (obj.vertices) return e2Array(obj.vertices.map((p) => makeVec2(p.x, p.y)));
  if (obj.x !== undefined && obj.y !== undefined && obj.x2 !== undefined && obj.y2 !== undefined) {
    return e2Array([makeVec2(obj.x, obj.y), makeVec2(obj.x2, obj.y2)]);
  }
  return e2Array([]);
}
