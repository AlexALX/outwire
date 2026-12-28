// js/expression2/core/color.js
import { getColor, setColor } from "../../world/entity_methods.js";
import { isEntityOwner } from "./entity.js";
import { isValidEntity } from "../../world/entities.js";
import { registerMethod } from "./init.js";
import { toTriple } from "../../libs/transform.js";

function clamp(v, min, max) {
  const n = Number(v);
  if (Number.isNaN(n)) return min;
  return n < min ? min : n > max ? max : n;
}

function rgbClamp(r, g, b) {
  return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)];
}

function vec3(x = 0, y = 0, z = 0) {
  return [Number(x) || 0, Number(y) || 0, Number(z) || 0];
}

const RENDER_MODES = Object.freeze({
  RENDERMODE_NORMAL: 0,
  RENDERMODE_TRANSCOLOR: 1,
  RENDERMODE_TRANSTEXTURE: 2,
  RENDERMODE_GLOW: 3,
  RENDERMODE_TRANSALPHA: 4,
  RENDERMODE_TRANSADD: 5,
  RENDERMODE_ENVIROMENTAL: 6,
  RENDERMODE_TRANSADDFRAMEBLEND: 7,
  RENDERMODE_TRANSALPHADD: 8,
  RENDERMODE_WORLDGLOW: 9,
  RENDERMODE_NONE: 10
});

const RENDER_FX = Object.freeze({
  RENDERFX_NONE: 0,
  RENDERFX_PULSE_SLOW: 1,
  RENDERFX_PULSE_FAST: 2,
  RENDERFX_PULSE_SLOW_WIDE: 3,
  RENDERFX_PULSE_FAST_WIDE: 4,
  RENDERFX_FADE_SLOW: 5,
  RENDERFX_FADE_FAST: 6,
  RENDERFX_SOLID_SLOW: 7,
  RENDERFX_SOLID_FAST: 8,
  RENDERFX_STROBE_SLOW: 9,
  RENDERFX_STROBE_FAST: 10,
  RENDERFX_STROBE_FASTER: 11,
  RENDERFX_FLICKER_SLOW: 12,
  RENDERFX_FLICKER_FAST: 13,
  RENDERFX_NO_DISSIPATION: 14,
  RENDERFX_DISTORT: 15,
  RENDERFX_HOLOGRAM: 16,
  RENDERFX_PULSE_FAST_WIDER: 24
});

function hsvToRgb(h, s, v) {
  const hue = (clamp(Number(h) % 360, 0, 360) / 360) * 6;
  const sat = clamp(s, 0, 1);
  const val = clamp(v, 0, 1);
  const i = Math.floor(hue);
  const f = hue - i;
  const p = val * (1 - sat);
  const q = val * (1 - f * sat);
  const t = val * (1 - (1 - f) * sat);
  let r = 0, g = 0, b = 0;
  switch (i % 6) {
    case 0: r = val; g = t; b = p; break;
    case 1: r = q; g = val; b = p; break;
    case 2: r = p; g = val; b = t; break;
    case 3: r = p; g = q; b = val; break;
    case 4: r = t; g = p; b = val; break;
    case 5: r = val; g = p; b = q; break;
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function rgbToHsv(r, g, b) {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  const s = max === 0 ? 0 : d / max;
  return [h * 360, s, max];
}

function hue2rgb(p, q, t) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

function hslToRgb(h, s, l) {
  const hn = (Number(h) || 0) / 360;
  const sn = Number(s) || 0;
  const ln = Number(l) || 0;
  let r, g, b;
  if (sn === 0) {
    r = g = b = ln;
  } else {
    const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
    const p = 2 * ln - q;
    r = hue2rgb(p, q, hn + 1 / 3);
    g = hue2rgb(p, q, hn);
    b = hue2rgb(p, q, hn - 1 / 3);
  }
  return rgbClamp(Math.floor(r * 255), Math.floor(g * 255), Math.floor(b * 255));
}

function rgbToHsl(r, g, b) {
  const [rc, gc, bc] = rgbClamp(r, g, b);
  const rn = rc / 255, gn = gc / 255, bn = bc / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = (max + min) / 2;
  const l = h;
  let s = h;
  if (max === min) {
    h = s = 0;
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }
  return [Math.floor(h * 360), s, l];
}

function rgbToDigi(r, g, b, mode, state) {
  const m = Number(mode);
  if (m === 0) {
    const ri = clamp(Math.floor(r / 28), 0, 9);
    const gi = clamp(Math.floor(g / 28), 0, 9);
    const bi = clamp(Math.floor(b / 28), 0, 9);
    return ri * 100000 + gi * 10000 + bi * 1000;
  }
  if (m === 2) return Math.floor(r) * 65536 + Math.floor(g) * 256 + Math.floor(b);
  if (m === 3) return Math.floor(r) * 1000000 + Math.floor(g) * 1000 + Math.floor(b);
  state?.throw?.(`Mode ${mode} does not exist!`);
  return 0;
}

export function registerColorLib(registry) {
  for (const [name, value] of Object.entries({ ...RENDER_MODES, ...RENDER_FX })) {
    registry.__e2.registerConstant(name, value);
  }

  const regFn = (name, params, ret, cost, fn, attrs = null) =>
    registry.__e2.defineFunction({ signature: `${name}(${params})`, ret: ret || "", cost, attrs }, fn);

  const regMethod = (name, params, ret, cost, fn) =>
    registerMethod(registry, "entity", `${name}(${params})`, fn, cost, ret ?? "");

  const resolveEntity = (state, ent, fallback) => {
    if (isValidEntity(ent)) return ent;
    state?.throw?.("Invalid entity!");
    return fallback;
  };

  const checkOwner = (state, rec, msg = "You do not own this entity!") => {
    if (isEntityOwner(state, rec)) return true;
    state?.throw?.(msg);
    return false;
  };

  regMethod("getColor", "", "v", 2, (state, [ent]) => {
    const rec = resolveEntity(state, ent, null);
    if (!rec) return vec3(0, 0, 0);
    const c = getColor(rec);
    return vec3(c.r, c.g, c.b);
  });

  regMethod("getColor4", "", "xv4", 2, (state, [ent]) => {
    const rec = resolveEntity(state, ent, null);
    if (!rec) return [0, 0, 0, 0];
    const c = getColor(rec);
    return [c.r, c.g, c.b, c.a];
  });

  regMethod("getAlpha", "", "n", 2, (state, [ent]) => {
    const rec = resolveEntity(state, ent, null);
    if (!rec) return 0;
    return getColor(rec).a;
  });

  for (const [params, apply] of [
    ["nnn", (rec, [r, g, b]) => setColor(rec, r, g, b)],
    ["nnnn", (rec, [r, g, b, a]) => setColor(rec, r, g, b, a)],
    ["v", (rec, [c]) => setColor(rec, ...toTriple(c))],
    ["vn", (rec, [c, a]) => setColor(rec, ...toTriple(c), a)],
    ["xv4", (rec, [c]) => setColor(rec, c?.x, c?.y, c?.z, c?.w)]
  ]) {
    regMethod("setColor", params, null, 2, (state, [ent, ...args]) => {
      const rec = resolveEntity(state, ent, null);
      if (!rec || !checkOwner(state, rec)) return;
      apply(rec, args);
    });
  }

  regMethod("setAlpha", "n", null, 2, (state, [ent, a]) => {
    const rec = resolveEntity(state, ent, null);
    if (!rec || !checkOwner(state, rec)) return;
    if (rec.isPlayer) return state?.throw?.("You cannot set the alpha of a player!");
    const c = getColor(rec);
    setColor(rec, c.r, c.g, c.b, a);
  });

  regMethod("setRenderMode", "n", null, 2, (state, [ent, mode]) => {
    const rec = resolveEntity(state, ent, null);
    if (!rec || !checkOwner(state, rec)) return;
    if (rec.isPlayer) return state?.throw?.("You cannot set the render mode of a player!");
    rec.renderMode = Number(mode) || 0;
  });

  regMethod("getRenderMode", "", "n", 2, (state, [ent]) => {
    const rec = resolveEntity(state, ent, null);
    if (!rec) return -1;
    return rec.renderMode ?? 0;
  });

  regMethod("setRenderFX", "n", null, 2, (state, [ent, fx]) => {
    const rec = resolveEntity(state, ent, null);
    if (!rec || !checkOwner(state, rec)) return;
    if (rec.isPlayer) return state?.throw?.("You cannot set the RenderFX of a player!");
    const f = Math.floor(Number(fx));
    if ((f < 0 || f > 16) && f !== 24) return state?.throw?.("Cannot use that RenderFX!");
    rec.renderFX = f;
  });

  regMethod("getRenderFX", "", "n", 2, (state, [ent]) => {
    const rec = resolveEntity(state, ent, null);
    if (!rec) return -1;
    return rec.renderFX ?? 0;
  });

  for (const [fnName, prop, setErr, setMsg] of [
    ["PlayerColor", "playerColor", "You cannot set other player's colors!", "You cannot set the player color of non-players!"],
    ["WeaponColor", "weaponColor", "You cannot set other player's weapon colors!", "You cannot set the weapon color of non-players!"]
  ]) {
    regMethod(`get${fnName}`, "", "v", 2, (state, [ent]) => {
      const rec = resolveEntity(state, ent, null);
      if (!rec) return vec3(0, 0, 0);
      if (!rec.isPlayer) return state?.throw?.("Expected player but got an entity") ?? vec3(0, 0, 0);
      const c = rec[prop] ?? [1, 1, 1];
      return vec3(...rgbClamp(Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255)));
    });
    regMethod(`set${fnName}`, "v", null, 2, (state, [ent, c]) => {
      const rec = resolveEntity(state, ent, null);
      if (!rec || !checkOwner(state, rec, setErr)) return;
      if (!rec.isPlayer) return state?.throw?.(setMsg);
      const [r, g, b] = rgbClamp(...toTriple(c));
      rec[prop] = [r / 255, g / 255, b / 255];
    });
  }

  regFn("hsv2rgb", "v", "v", 2, (_, [hsv]) => vec3(...hsvToRgb(...toTriple(hsv))));
  regFn("hsv2rgb", "nnn", "v", 2, (_, [h, s, v]) => vec3(...hsvToRgb(h, s, v)));
  regFn("rgb2hsv", "v", "v", 2, (_, [rgb]) => vec3(...rgbToHsv(...toTriple(rgb))));
  regFn("rgb2hsv", "nnn", "v", 2, (_, [r, g, b]) => vec3(...rgbToHsv(r, g, b)));

  regFn("hsl2rgb", "v", "v", 2, (_, [hsl]) => vec3(...hslToRgb(...toTriple(hsl))));
  regFn("hsl2rgb", "nnn", "v", 2, (_, [h, s, l]) => vec3(...hslToRgb(h, s, l)));
  regFn("rgb2hsl", "v", "v", 2, (_, [rgb]) => vec3(...rgbToHsl(...toTriple(rgb))));
  regFn("rgb2hsl", "nnn", "v", 2, (_, [r, g, b]) => vec3(...rgbToHsl(r, g, b)));

  regFn("rgb2digi", "vn", "n", 2, (state, [rgb, mode]) => rgbToDigi(...toTriple(rgb), mode, state), { nodiscard: true });
  regFn("rgb2digi", "nnnn", "n", 2, (state, [r, g, b, mode]) => rgbToDigi(r, g, b, mode, state), { nodiscard: true });
}