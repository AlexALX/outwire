// js/wire/egp/draw.js
// Canvas 2D renderer for EGP objects, ported from the Obj:Draw functions in
// lua/entities/gmod_wire_egp/lib/objects/*.lua and EGP:DrawLine / EGP:DrawPath
// (usefulfunctions.lua). All coordinates are in the 512x512 EGP space.

import { luaMod } from "../../libs/lua/math.js";
import { clamp } from "./geometry.js";
import { drawTextAt, drawTextLayout, fontMetrics, textSize } from "../fonts.js";

const DEG2RAD = Math.PI / 180;

export const EGP_RESOLUTION = 512;

// ---------------------------------------------------------------------------
// Colors and fonts
// ---------------------------------------------------------------------------

function rgba(obj, alpha = obj.a) {
  const r = clamp(obj.r ?? 255, 0, 255);
  const g = clamp(obj.g ?? 255, 0, 255);
  const b = clamp(obj.b ?? 255, 0, 255);
  const a = clamp(alpha ?? 255, 0, 255) / 255;
  return `rgba(${r},${g},${b},${a})`;
}

/** EGP.CreateFont(font, size): EGP fonts are created with weight 800. */
export function cssFont(font, size) {
  return fontMetrics(font, size, 800).css;
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

// Materials that look like a plain white texture (no change from NoTexture).
const PLAIN_MATERIALS = new Set([
  "vgui/white",
  "vgui/white_additive",
  "models/debug/debugwhite",
  "models/shiny",
  "lights/white"
]);

// White gradients: [from (opaque) side, to (transparent) side] in a 0..1 box.
const GRADIENT_MATERIALS = {
  "gui/gradient": { x0: 0, y0: 0, x1: 1, y1: 0 },
  "vgui/gradient-l": { x0: 0, y0: 0, x1: 1, y1: 0 },
  "vgui/gradient-r": { x0: 1, y0: 0, x1: 0, y1: 0 },
  "vgui/gradient-u": { x0: 0, y0: 0, x1: 0, y1: 1 },
  "vgui/gradient-d": { x0: 0, y0: 1, x1: 0, y1: 0 },
  "gui/gradient_down": { x0: 0, y0: 0, x1: 0, y1: 1 },
  "gui/gradient_up": { x0: 0, y0: 1, x1: 0, y1: 0 }
};

/**
 * What EGP:SetMaterial would bind for a material value: null (no texture), a
 * procedural texture, or another EGP screen (egpMaterialFromScreen).
 */
export function resolveMaterial(material) {
  if (!material) return null;
  if (typeof material === "object") {
    return typeof material.getScreenCanvas === "function" ? { kind: "screen", ent: material } : null;
  }
  const path = String(material).trim().toLowerCase().replace(/\\/g, "/").replace(/\.vmt$/, "");
  if (!path || PLAIN_MATERIALS.has(path)) return null;
  if (path === "expression 2/cog") return { kind: "cog" };
  if (path === "gui/center_gradient") return { kind: "center_gradient" };
  if (GRADIENT_MATERIALS[path]) return { kind: "gradient", ...GRADIENT_MATERIALS[path] };
  // Unknown materials render as the "missing texture" checkerboard, like in game
  return { kind: "missing" };
}

function traceCog(ctx, cx, cy, radius) {
  const teeth = 8;
  const outer = radius;
  const inner = radius * 0.78;
  ctx.beginPath();
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2;
    const r = i % 4 < 2 ? outer : inner;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.moveTo(cx + radius * 0.35, cy);
  ctx.arc(cx, cy, radius * 0.35, 0, Math.PI * 2, true);
}

/** Paints a texture tinted with the object color over the box [x, y, w, h]. */
function paintTexture(ctx, tex, obj, [x, y, w, h]) {
  if (tex.kind === "gradient" || tex.kind === "center_gradient") {
    let grad;
    if (tex.kind === "gradient") {
      grad = ctx.createLinearGradient(x + tex.x0 * w, y + tex.y0 * h, x + tex.x1 * w, y + tex.y1 * h);
      grad.addColorStop(0, rgba(obj));
      grad.addColorStop(1, rgba(obj, 0));
    } else {
      grad = ctx.createLinearGradient(x, y, x + w, y);
      grad.addColorStop(0, rgba(obj, 0));
      grad.addColorStop(0.5, rgba(obj));
      grad.addColorStop(1, rgba(obj, 0));
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
  } else if (tex.kind === "cog") {
    ctx.fillStyle = rgba(obj);
    traceCog(ctx, x + w / 2, y + h / 2, Math.min(Math.abs(w), Math.abs(h)) / 2);
    ctx.fill("evenodd");
  } else if (tex.kind === "missing") {
    const cells = 8;
    const cw = w / cells;
    const ch = h / cells;
    const tint = { r: (obj.r ?? 255), g: 0, b: (obj.b ?? 255), a: obj.a };
    for (let i = 0; i < cells; i++) {
      for (let j = 0; j < cells; j++) {
        ctx.fillStyle = (i + j) % 2 === 0 ? rgba(tint) : rgba({ r: 0, g: 0, b: 0, a: obj.a });
        ctx.fillRect(x + i * cw, y + j * ch, cw, ch);
      }
    }
  } else if (tex.kind === "screen") {
    const canvas = tex.ent.getScreenCanvas();
    if (canvas) {
      ctx.globalAlpha *= clamp(obj.a ?? 255, 0, 255) / 255;
      ctx.imageSmoothingEnabled = obj.filtering === undefined || obj.filtering >= 2;
      ctx.drawImage(canvas, x, y, w, h);
    }
  }
}

/** Fills a traced shape with the object color or material. */
function fillShape(ctx, obj, trace, bbox) {
  const tex = resolveMaterial(obj.material);
  if (!tex) {
    ctx.fillStyle = rgba(obj);
    trace(ctx);
    ctx.fill();
    return;
  }
  ctx.save();
  trace(ctx);
  ctx.clip();
  paintTexture(ctx, tex, obj, bbox);
  ctx.restore();
}

function bboxOf(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return [minX, minY, maxX - minX, maxY - minY];
}

function tracePolygon(points, closed = true) {
  return (ctx) => {
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    if (closed) ctx.closePath();
  };
}

/** EGP:DrawLine(x, y, x2, y2, size) */
function drawLine(ctx, x, y, x2, y2, size) {
  ctx.lineWidth = Math.max(1, size);
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/** EGP:DrawPath(vertices, size, closed): thick outline with mitered corners. */
function drawPath(ctx, vertices, size, closed) {
  if (!vertices.length) return;
  ctx.lineWidth = Math.max(1, size);
  ctx.lineJoin = "miter";
  ctx.miterLimit = 2;
  ctx.lineCap = "butt";
  tracePolygon(vertices, closed)(ctx);
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Object drawing
// ---------------------------------------------------------------------------

function withRotation(ctx, x, y, angle, fn) {
  ctx.save();
  ctx.translate(x, y);
  if (angle) ctx.rotate(-angle * DEG2RAD);
  fn();
  ctx.restore();
}

function circlePoints(obj) {
  const step = Math.max(1, Math.floor(360 / obj.fidelity));
  const points = [];
  for (let i = 0; i <= 360; i += step) {
    const r = i * DEG2RAD;
    points.push({ x: Math.cos(r) * obj.w, y: Math.sin(r) * obj.h });
  }
  return points;
}

function wedgePoints(obj) {
  const points = [{ x: 0, y: 0 }];
  for (let ii = 0; ii <= obj.fidelity; ii++) {
    const r = ((ii * (360 - obj.size)) / obj.fidelity) * DEG2RAD;
    points.push({ x: Math.cos(r) * obj.w, y: Math.sin(r) * obj.h });
  }
  return points;
}

/** RoundedBox:Calculate(): the outline in screen coordinates. */
function roundedBoxPoints(obj) {
  const xs = obj.x, ys = obj.y, sx = obj.w, sy = obj.h;
  const source = [{ x: -1, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }];
  const radius = Math.max(0, Math.min(Math.min(sx, sy) / 2, obj.radius));
  const div = 360 / obj.fidelity;
  const angle = -obj.angle * DEG2RAD;
  const points = [];
  for (let c = 1; c <= 4; c++) {
    for (let i = 0; i <= (obj.fidelity + 1) / 4; i++) {
      const srx = source[c - 1].x;
      const sry = source[c - 1].y;
      let scx = (srx * (sx - radius * 2)) / 2;
      let scy = (sry * (sy - radius * 2)) / 2;
      [scx, scy] = [scx * Math.cos(angle) - scy * Math.sin(angle), scx * Math.sin(angle) + scy * Math.cos(angle)];
      const a = (div * i + c * 90) * DEG2RAD;
      const dir = { x: Math.sin(-(a + angle)), y: Math.cos(-(a + angle)) };
      points.push({ x: xs + scx + dir.x * radius, y: ys + scy + dir.y * radius });
    }
  }
  return points;
}

const DRAWERS = {
  Box(ctx, o) {
    if (!(o.a > 0)) return;
    withRotation(ctx, o.x, o.y, o.angle, () => {
      const bbox = [-o.w / 2, -o.h / 2, o.w, o.h];
      fillShape(ctx, o, (c) => { c.beginPath(); c.rect(...bbox); }, bbox);
    });
  },

  BoxOutline(ctx, o) {
    if (!(o.a > 0 && o.w > 0 && o.h > 0)) return;
    const s = o.size;
    withRotation(ctx, o.x, o.y, o.angle, () => {
      const w = o.w, h = o.h;
      const trace = (c) => {
        c.beginPath();
        c.rect(-w / 2, -h / 2, w, s); // top
        c.rect(-w / 2, h / 2 - s, w, s); // bottom
        if (h - s * 2 > 0) {
          c.rect(-w / 2, -h / 2 + s, s, h - s * 2); // left
          c.rect(w / 2 - s, -h / 2 + s, s, h - s * 2); // right
        }
      };
      fillShape(ctx, o, trace, [-w / 2, -h / 2, w, h]);
    });
  },

  Circle(ctx, o) {
    if (!(o.a > 0 && o.w > 0 && o.h > 0)) return;
    withRotation(ctx, o.x, o.y, o.angle, () => {
      fillShape(ctx, o, tracePolygon(circlePoints(o)), [-o.w, -o.h, o.w * 2, o.h * 2]);
    });
  },

  CircleOutline(ctx, o) {
    if (!(o.a > 0 && o.w > 0 && o.h > 0)) return;
    const points = [];
    const step = (2 * Math.PI) / o.fidelity;
    for (let r = 0; r <= 2 * Math.PI * (1 - 0.5 / o.fidelity); r += step) {
      points.push({ x: Math.cos(r) * o.w, y: Math.sin(r) * o.h });
    }
    withRotation(ctx, o.x, o.y, o.angle, () => {
      ctx.strokeStyle = rgba(o);
      drawPath(ctx, points, o.size, true);
    });
  },

  Wedge(ctx, o) {
    if (!(o.a > 0 && o.w > 0 && o.h > 0 && o.size !== 360)) return;
    withRotation(ctx, o.x, o.y, o.angle, () => {
      fillShape(ctx, o, tracePolygon(wedgePoints(o)), [-o.w, -o.h, o.w * 2, o.h * 2]);
    });
  },

  WedgeOutline(ctx, o) {
    if (!(o.a > 0 && o.w > 0 && o.h > 0 && o.size !== 360)) return;
    withRotation(ctx, o.x, o.y, o.angle, () => {
      ctx.strokeStyle = rgba(o);
      drawPath(ctx, wedgePoints(o), 1, true);
    });
  },

  RoundedBox(ctx, o) {
    const points = roundedBoxPoints(o);
    fillShape(ctx, o, tracePolygon(points), bboxOf(points));
  },

  RoundedBoxOutline(ctx, o) {
    ctx.strokeStyle = rgba(o);
    drawPath(ctx, roundedBoxPoints(o), o.size, true);
  },

  Line(ctx, o) {
    if (!(o.a > 0)) return;
    ctx.strokeStyle = rgba(o);
    drawLine(ctx, o.x, o.y, o.x2, o.y2, o.size);
  },

  Poly(ctx, o) {
    if (!(o.a > 0 && o.vertices.length > 2)) return;
    fillShape(ctx, o, tracePolygon(o.vertices), bboxOf(o.vertices));
  },

  PolyOutline(ctx, o) {
    if (!(o.a > 0 && o.vertices.length > 0 && o.size > 0)) return;
    ctx.strokeStyle = rgba(o);
    drawPath(ctx, o.vertices, o.size, true);
  },

  LineStrip(ctx, o) {
    if (!(o.a > 0 && o.vertices.length > 0 && o.size > 0)) return;
    ctx.strokeStyle = rgba(o);
    drawPath(ctx, o.vertices, o.size, false);
  },

  Text(ctx, o) {
    if (!o.text) return;
    ctx.fillStyle = rgba(o);
    const metrics = fontMetrics(o.font, o.size, 800);
    ctx.font = metrics.css;
    // surface.DrawText does not break lines
    const text = String(o.text).replace(/\n/g, "");
    const { w, h } = textSize(ctx, text, metrics);
    const ox = o.halign !== 0 ? w * (luaMod(o.halign, 10) / 2) : 0;
    const oy = h * (luaMod(o.valign, 10) / 2);
    if (o.angle === 0) {
      drawTextAt(ctx, text, o.x - ox, o.y - oy, metrics);
    } else {
      withRotation(ctx, o.x, o.y, o.angle, () => drawTextAt(ctx, text, -ox, -oy, metrics));
    }
  },

  TextLayout(ctx, o) {
    if (!o.text) return;
    ctx.fillStyle = rgba(o);
    const metrics = fontMetrics(o.font, o.size, 800);
    ctx.font = metrics.css;
    const x = o.x - o.w / 2;
    const y = o.y - o.h / 2;
    if (o.angle === 0) {
      drawTextLayout(ctx, o.text, x, y, o.w, o.h, o.halign, o.valign, metrics);
    } else {
      withRotation(ctx, x, y, o.angle, () =>
        drawTextLayout(ctx, o.text, 0, 0, o.w, o.h, o.halign, o.valign, metrics)
      );
    }
  },

  // 3D trackers only give a position to their children; without a 3D view
  // they are not on the screen.
  "3DTracker"() {}
};

/** Draws one object (Obj:Draw). */
export function drawObject(ctx, obj) {
  const drawer = DRAWERS[obj.Name];
  if (!drawer) return;
  ctx.save();
  try {
    drawer(ctx, obj);
  } finally {
    ctx.restore();
  }
}

/** Draws the objects of a render view where they are, over what is there. */
export function drawObjects(ctx, view) {
  for (const obj of view.RenderTable) {
    const valid = [obj.x, obj.y].every((v) => v === undefined || Number.isFinite(v));
    if (valid) drawObject(ctx, obj);
  }
}

/**
 * Draws a render view (see buildRenderView) on a canvas context, scaled from
 * 512x512 to the canvas size. Non-translucent screens have a black background.
 */
export function drawEgpScreen(ctx, view, { width = EGP_RESOLUTION, height = EGP_RESOLUTION, translucent = false } = {}) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (!translucent) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.scale(width / EGP_RESOLUTION, height / EGP_RESOLUTION);
  ctx.beginPath();
  ctx.rect(0, 0, EGP_RESOLUTION, EGP_RESOLUTION);
  ctx.clip();
  drawObjects(ctx, view);
  ctx.restore();
}
