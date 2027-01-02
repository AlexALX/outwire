// js/glua/render/materials.js
// Materials and textures of the game for the renderer. A material is a shader with values by their names ("$basetexture"), as in its .vmt files.
// The files of the game are not here, so a material out of them is white, except for the few below that are easy to draw.

import { IDENTITY } from "./matrix.js";

/** A picture that can be drawn and drawn on. */
export class Texture {
  /** @type {*} what the device has for it, null: nothing yet */
  handle = null;

  /**
   * @param {object} options
   * @param {number} [options.scale] pixels for each unit of its size
   * @param {boolean} [options.isTarget] it can be drawn on
   * @param {(x: number, y: number) => number[]} [options.paint] color of its pixels, 0 to 255, the place goes from 0 to 1
   */
  constructor(name, width, height, { scale = 1, isTarget = false, paint = null, picture = null, clamps = isTarget } = {}) {
    Object.assign(this, { name, width, height, scale, isTarget, paint, picture, clamps });
  }
}

const SIZE = 64; // of pictures that are only a gradient
const shade = (getAlpha) => (x, y) => [255, 255, 255, Math.round(255 * Math.min(1, Math.max(0, getAlpha(x, y))))];
const center = (at) => 1 - Math.abs(at * 2 - 1);

/** The gear of a new EGP screen: eight teeth and a hole. */
const COG_SIZE = 256;
const cog = shade((x, y) => {
  const [right, down] = [x * 2 - 1, y * 2 - 1], distance = Math.hypot(right, down);
  const step = ((Math.atan2(down, right) / (Math.PI * 2) + 1) * 32) % 32, i = Math.floor(step), getRadius = (at) => (at % 4 < 2 ? 0.98 : 0.77);
  const edge = getRadius(i) + (getRadius(i + 1) - getRadius(i)) * (step - i);
  return Math.min((edge - distance) * COG_SIZE / 2, (distance - 0.35) * COG_SIZE / 2) + 0.5;
});

/** Pictures of the game that are easy to draw. */
const PAINTED = {
  __proto__: null, // a script gives the name
  "expression 2/cog": cog,
  "vgui/gradient-l": shade((x) => 1 - x),
  "vgui/gradient-r": shade((x) => x),
  "vgui/gradient-u": shade((_x, y) => 1 - y),
  "vgui/gradient-d": shade((_x, y) => y),
  "gui/gradient": shade((x) => 1 - x),
  "gui/gradient_up": shade((_x, y) => y),
  "gui/gradient_down": shade((_x, y) => 1 - y),
  "gui/center_gradient": shade((x) => center(x)),
  "sprites/light_glow02_add": shade((x, y) => (1 - Math.hypot(x * 2 - 1, y * 2 - 1)) ** 2),
  "sprites/orangecore1": shade((x, y) => 1 - Math.hypot(x * 2 - 1, y * 2 - 1))
};

/** Blending: how much of the new and of the old color, "add", and the same for the opacity. The numbers are BLEND_ and BLENDFUNC_. */
export const BLENDS = Object.freeze({
  // The game writes the opacity as it does the color. This is what one sees of a picture with transparent places
  alpha: [4, 5, 0, 1, 5, 0],
  add: [4, 1, 0, 1, 1, 0],
  screenAdd: [1, 1, 0, 1, 1, 0],
  subtract: [1, 1, 2, 0, 1, 0],
  multiply: [2, 0, 0, 0, 1, 0],
  multiplyTwice: [2, 9, 0, 0, 1, 0]
});

const FLAGS = { ignoresDepth: 32768, vertexColor: 16, vertexAlpha: 32, noCull: 8192, additive: 128, alphaTest: 256, translucent: 2097152 };
const isOn = (value) => Number(value) > 0;
const toVector = (value) => (Array.isArray(value) ? value : typeof value === "number" ? [value, value, value] : [1, 1, 1]);

/** What these shaders do is in the shader of the device, by these names. */
const EFFECTS = {
  __proto__: null,
  "pp/add": { blend: BLENDS.screenAdd, texture: "$basetexture" },
  "pp/sub": { blend: BLENDS.subtract, texture: "$basetexture" },
  "pp/bloom": { effect: "bloom", blend: BLENDS.screenAdd, texture: "$basetexture", values: ["$levelr", "$levelg", "$levelb", "$colormul"] },
  "pp/downsample": { effect: "downsample", texture: "$fbtexture", values: ["$darken", "$multiply"] },
  "pp/texturize": { effect: "texturize", texture: "$fbtexture", second: "$basetexture", values: ["$scalex", "$scaley"] },
  "pp/colour": {
    effect: "colour",
    texture: "$fbtexture",
    values: "addr addg addb brightness colour contrast inv mulr mulg mulb".split(" ").map((name) => `$pp_colour_${name}`)
  }
};

/** What the renderer has to know of a material. @typedef {object} Look */

export class Material {
  #values = new Map();
  #look = null;

  constructor(name, shader) {
    this.name = name;
    this.shader = shader;
  }

  get(key) {
    return this.#values.get(key);
  }

  /** @param {number|string|number[]|Texture|undefined} value a vector has 3 numbers, a matrix 16 */
  set(key, value) {
    if (value === undefined) this.#values.delete(key);
    else this.#values.set(key, value);
    this.#look = null;
  }

  /** @returns {Look} */
  get look() {
    this.#look ??= this.#getLook();
    return this.#look;
  }

  #getLook() {
    const effect = EFFECTS[this.name];
    const texture = (key) => (this.#values.get(key) instanceof Texture ? this.#values.get(key) : null);
    const flags = Number(this.#values.get("$flags")) || 0;
    const has = (key, flag) => isOn(this.#values.get(key)) || Boolean(flags & flag);
    const alpha = Number(this.#values.get("$alpha") ?? 1);
    const isAdditive = has("$additive", FLAGS.additive), alphaTest = has("$alphatest", FLAGS.alphaTest);
    const isTranslucent = has("$translucent", FLAGS.translucent) || has("$vertexalpha", FLAGS.vertexAlpha) || alpha < 1;
    const colors = ["$color", "$color2"].map((key) => toVector(this.#values.get(key)));
    const transform = this.#values.get("$basetexturetransform");
    return {
      texture: texture(effect?.texture ?? "$basetexture"),
      second: effect?.second ? texture(effect.second) : null,
      effect: effect?.effect ?? "",
      values: effect?.values?.map((key) => Number(this.#values.get(key)) || 0) ?? [],
      transform: Array.isArray(transform) && transform.length === 16 && transform.some((part, i) => part !== IDENTITY[i]) ? transform : null,
      color: [0, 1, 2].map((i) => colors[0][i] * colors[1][i]).concat(alpha),
      hasVertexColor: has("$vertexcolor", FLAGS.vertexColor) || Boolean(effect),
      hasVertexAlpha: has("$vertexalpha", FLAGS.vertexAlpha) || has("$translucent", FLAGS.translucent),
      blend: effect?.blend ?? (this.shader.startsWith("Modulate") ? BLENDS.multiplyTwice
        : isAdditive ? BLENDS.add : isTranslucent && !alphaTest ? BLENDS.alpha : null),
      alphaTest: alphaTest ? Number(this.#values.get("$alphatestreference")) || 0.5 : 0,
      testsDepth: !effect && !has("$ignorez", FLAGS.ignoresDepth),
      writesDepth: !isTranslucent && !isAdditive && !effect,
      isCulled: !has("$nocull", FLAGS.noCull),
      isLit: this.shader === "VertexLitGeneric",
      isWireframe: this.shader === "Wireframe" || isOn(this.#values.get("$wireframe"))
    };
  }
}

/** A material of the game by its name, as a script gets it with Material(). */
export function createGameMaterial(name) {
  const material = new Material(name, name.startsWith("pp/") ? "screenspace_general" : "UnlitGeneric");
  const paint = PAINTED[name];
  const size = paint === cog ? COG_SIZE : SIZE;
  if (paint) material.set("$basetexture", new Texture(name, size, size, { paint, clamps: true }));
  for (const key of ["$vertexcolor", "$vertexalpha"]) material.set(key, 1);
  if (name.endsWith("_add")) material.set("$additive", 1);
  return material;
}
