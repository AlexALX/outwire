// js/glua/render/renderer.js
// What the libraries surface, render and cam of the game draw: the state that they keep, and triangles out of it. It knows neither Lua nor a page,
// the work on the graphics card is done by a device (webgl_device.js).
//
// Everything that is drawn with the same look goes to the device at once. Places are calculated here, so that hundreds of small things with a
// matrix each are one call of the device.
// The first row of a picture is the upper one, in all textures.

import { createGameMaterial, Material, Texture } from "./materials.js";
import { createCameraProjection, createPlaneProjection, createView, IDENTITY, multiply } from "./matrix.js";
import { Fonts } from "./text.js";

/** Numbers of a vertex: place (4), place in the texture (2), color (4). */
export const VERTEX_SIZE = 10;
/** The same in a mesh that stays on the graphics card: place (4), place in the texture (2), color (4), normal (3). */
export const MESH_VERTEX_SIZE = 13;
const MAX_VERTICES = 65536;
const SMALL_MESH = 300; // vertices that are faster with everything else than as a call of their own
const MAX_DEPTH = 32; // of stacks that a broken script fills

const POINTS = 0, LINES = 1, TRIANGLES = 2, TRIANGLE_STRIP = 3, LINE_STRIP = 4, LINE_LOOP = 5, POLYGON = 6, QUADS = 7; // MATERIAL_ of the game
const ALWAYS = 8, KEEP = 1; // STENCIL_
const POINT_FILTER = 1; // TEXFILTER, and NONE is less
const WHITE = [255, 255, 255, 255];
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];

const NO_STENCIL = { isOn: false, compare: ALWAYS, fail: KEEP, zFail: KEEP, pass: KEEP, reference: 0, testMask: 255, writeMask: 255 };

/** Numbers of the vertices that a shape of `count` vertices is made of, and whether these are lines. */
function listVertices(shape, count) {
  const list = [];
  switch (shape) {
    case POINTS: return { list, isLines: false };
    case LINES:
    case LINE_STRIP:
    case LINE_LOOP:
      if (shape === LINES) for (let i = 0; i + 1 < count; i += 2) list.push(i, i + 1);
      else for (let i = 0; i + 1 < count; i += 1) list.push(i, i + 1);
      if (shape === LINE_LOOP && count > 2) list.push(count - 1, 0);
      return { list, isLines: true };
    case TRIANGLE_STRIP:
      for (let i = 0; i + 2 < count; i += 1) list.push(...(i % 2 ? [i + 1, i, i + 2] : [i, i + 1, i + 2]));
      return { list, isLines: false };
    case POLYGON:
      for (let i = 1; i + 1 < count; i += 1) list.push(0, i, i + 1);
      return { list, isLines: false };
    case QUADS:
      for (let i = 0; i + 3 < count; i += 4) list.push(i, i + 1, i + 2, i, i + 2, i + 3);
      return { list, isLines: false };
    default:
      for (let i = 0; i + 2 < count; i += 3) list.push(i, i + 1, i + 2);
      return { list, isLines: false };
  }
}

const popStack = (stack) => (stack.length > 1 ? stack.pop() : null);
const pushStack = (stack, value) => {
  if (stack.length >= MAX_DEPTH) throw new Error("Something is pushed again and again, but never popped.");
  stack.push(value);
};

export class Renderer {
  #device;
  #vertices = new Float32Array(1024 * VERTEX_SIZE);
  #count = 0; // vertices that wait
  #batch = null; // how they look
  #batchKey = "";
  #isChanged = true; // something that is part of the key may be different since the last vertex
  #drawnWith = null; // the material of the last vertex, and whether it was a line
  #drawnLines = false;
  #drawnTwoSided = false;
  #textureIds = new WeakMap();
  #lastTextureId = 0;
  #clip = null; // matrix from the model to the picture

  #targets; // stack of { target, view }
  #models = [IDENTITY];
  #cameras = []; // { matrix, place, models, restore }
  #nextView = null; // of useViewForCamera()
  #filters = { mag: [], min: [] };
  #captured = null; // { width, height, pixels } of CapturePixels()

  /**
   * @param {object} options
   * @param {object|null} options.device createWebGlDevice(), without it nothing is drawn
   * @param {object} [options.painter] of letters, see text.js
   * @param {() => number[]} [options.getScreenSize] width and height of the game
   */
  constructor({ device = null, painter = null, getScreenSize = () => [1280, 720] } = {}) {
    this.#device = device;
    this.getScreenSize = getScreenSize;
    this.white = new Texture("color/white", 1, 1, { paint: () => WHITE });
    this.colorMaterial = createGameMaterial("color");
    this.flatMaterial = createGameMaterial("vgui/white");
    this.flatMaterial.set("$ignorez", 1);
    this.flatMaterial.set("$nocull", 1);
    this.material = this.colorMaterial; // of render.SetMaterial()
    this.surfaceMaterial = this.flatMaterial;
    this.stencil = { ...NO_STENCIL };
    this.scissor = null;
    this.blending = null; // of OverrideBlend()
    this.depth = null; // of OverrideDepthEnable(): { writes }
    this.cullsClockwise = false;
    this.tint = [1, 1, 1, 1]; // color modulation and blend, of meshes
    this.light = { isOn: true, box: Array.from({ length: 6 }, () => [1, 1, 1]) };
    // What is drawn while no target is there: nobody sees it
    this.nowhere = new Texture("nowhere", 1, 1, { isTarget: true });
    this.#targets = [{ target: null, view: null }];
    this.fonts = new Fonts({
      painter: device ? painter : null,
      write: (texture, x, y, picture) => device.writePicture(texture, x, y, picture),
      beforeReset: (textures) => {
        this.flush();
        for (const texture of textures) device.remove(texture);
      }
    });
  }

  // Targets

  /** The texture that is drawn on, null: the screen of the game. */
  get target() {
    return this.#targets.at(-1).target;
  }

  /** The part of the target that is used. @returns {{ x: number, y: number, width: number, height: number }} */
  get view() {
    const [width, height] = this.target ? [this.target.width, this.target.height] : this.getScreenSize();
    return this.#targets.at(-1).view ?? { x: 0, y: 0, width, height };
  }

  pushTarget(target, view = null) {
    pushStack(this.#targets, { target, view });
    this.#change();
  }

  popTarget() {
    popStack(this.#targets);
    this.#change();
  }

  setTarget(target) {
    this.#targets[this.#targets.length - 1] = { target, view: null };
    this.#change();
  }

  setView(x, y, width, height) {
    this.#targets.at(-1).view = { x, y, width, height };
    this.#change();
  }

  // Cameras and matrices

  /** The next camera has a part of the target for itself, which ends with it. */
  useViewForCamera(x, y, width, height) {
    const before = this.#targets.at(-1);
    const { view } = before;
    this.setView(x, y, width, height);
    this.#nextView = () => { if (before === this.#targets.at(-1)) before.view = view; };
  }

  /** From here on x and y are pixels of the view. */
  startPlane(ortho = null) {
    const { width, height } = this.view;
    this.#startCamera(ortho
      ? createPlaneProjection(ortho.left, ortho.top, ortho.right, ortho.bottom)
      : createPlaneProjection(0, 0, width, height), IDENTITY, null);
  }

  /** From here on places are in the world. @param {object} camera origin, angles, fov, aspect, near, far, and part or ortho */
  startCamera({ origin = [0, 0, 0], angles = [0, 0, 0], fov = 90, aspect, near = 1, far = 32768, part = null, ortho = null }) {
    const { width, height } = this.view;
    const projection = ortho
      ? createPlaneProjection(ortho.left, ortho.top, ortho.right, ortho.bottom, near, far)
      : createCameraProjection(fov, aspect || width / height, near, far, part);
    this.#startCamera(projection, createView(origin, angles), { origin, angles });
  }

  #startCamera(projection, view, place) {
    if (this.#cameras.length >= MAX_DEPTH) throw new Error("Cameras are started again and again, but never ended.");
    this.#cameras.push({ matrix: multiply(projection, view), place, models: this.#models, restore: this.#nextView });
    this.#nextView = null;
    this.#models = [IDENTITY];
    this.#change();
  }

  endCamera() {
    const camera = this.#cameras.pop();
    if (camera) {
      this.#models = camera.models;
      camera.restore?.();
    }
    this.#change();
  }

  /** Where the eyes are, null: a plane. */
  get cameraPlace() {
    return this.#cameras.at(-1)?.place ?? null;
  }

  get model() {
    return this.#models.at(-1);
  }

  pushModel(matrix, isInside) {
    pushStack(this.#models, isInside ? multiply(this.model, matrix) : matrix);
    this.#clip = null;
  }

  popModel() {
    popStack(this.#models);
    this.#clip = null;
  }

  /** Where a place is in the view, and whether it is in front of the eyes. @returns {{ x: number, y: number, isVisible: boolean }} */
  toView([x, y, z]) {
    const m = this.#getClip(), { width, height } = this.view;
    const w = m[12] * x + m[13] * y + m[14] * z + m[15];
    const [clipX, clipY] = [0, 4].map((row) => (m[row] * x + m[row + 1] * y + m[row + 2] * z + m[row + 3]) / (Math.abs(w) || 1));
    return { x: ((clipX + 1) / 2) * width, y: ((clipY + 1) / 2) * height, isVisible: w > 0 && Math.abs(clipX) <= 1 && Math.abs(clipY) <= 1 };
  }

  #getClip() {
    if (!this.#clip) {
      const { width, height } = this.view;
      const camera = this.#cameras.at(-1)?.matrix ?? createPlaneProjection(0, 0, width, height);
      this.#clip = multiply(camera, this.model);
    }
    return this.#clip;
  }

  // State

  /** Changes something that only the next things that are drawn have: stencil, scissor, blending, depth, cullsClockwise, tint, light. */
  set(name, value) {
    this[name] = value;
    this.#isChanged = true;
  }

  setStencil(values) {
    Object.assign(this.stencil, values);
    this.#isChanged = true;
  }

  /** @param {"mag"|"min"} kind @param {number} filter TEXFILTER */
  pushFilter(kind, filter) {
    pushStack(this.#filters[kind], filter);
    this.#isChanged = true;
  }

  popFilter(kind) {
    this.#filters[kind].pop();
    this.#isChanged = true;
  }

  /** A value of a material has changed. */
  setMaterialValue(material, key, value) {
    material.set(key, value);
    this.#isChanged = true;
  }

  #change() {
    this.#clip = null;
    this.#isChanged = true;
  }

  // Drawing

  /**
   * Draws vertices of a shape with the matrices of now.
   * @param {number} shape MATERIAL_TRIANGLES and others
   * @param {number[]} data of each vertex: x, y, z, u, v, red, green, blue, alpha (0 to 255)
   */
  draw(shape, data, material = this.material) {
    const { list, isLines } = listVertices(shape, data.length / 9);
    if (material.look.isWireframe && !isLines) this.#add(material, data, list.flatMap((_, i) => [list[i], list[i % 3 === 2 ? i - 2 : i + 1]]), true);
    else this.#add(material, data, list, isLines);
  }

  /** A rectangle as those of surface: both sides are seen. @param {number[]} part of the texture: left, top, right, bottom */
  drawRect(x, y, width, height, color, material = this.flatMaterial, [u1, v1, u2, v2] = [0, 0, 1, 1]) {
    const data = [];
    for (const [right, down] of CORNERS) data.push(x + width * right, y + height * down, 0, right ? u2 : u1, down ? v2 : v1, ...color);
    this.#add(material, data, [0, 1, 2, 0, 2, 3], false, true);
  }

  /** ... turned around its middle, which is at x, y. */
  drawRotatedRect(x, y, width, height, degrees, color, material = this.flatMaterial) {
    const angle = (-degrees * Math.PI) / 180, cos = Math.cos(angle), sin = Math.sin(angle), data = [];
    for (const [u, v] of CORNERS) {
      const [right, down] = [(u - 0.5) * width, (v - 0.5) * height];
      data.push(x + right * cos - down * sin, y + right * sin + down * cos, 0, u, v, ...color);
    }
    this.#add(material, data, [0, 1, 2, 0, 2, 3], false, true);
  }

  /** A line of surface goes through the middles of its first and its last pixel. */
  drawLine(x1, y1, x2, y2, color) {
    const length = Math.hypot(x2 - x1, y2 - y1), [alongX, alongY] = length ? [(x2 - x1) / length / 2, (y2 - y1) / length / 2] : [0.5, 0];
    const data = [];
    for (const [x, y, along, side] of [[x1, y1, -1, -1], [x2, y2, 1, -1], [x2, y2, 1, 1], [x1, y1, -1, 1]]) {
      data.push(x + 0.5 + alongX * along - alongY * side, y + 0.5 + alongY * along + alongX * side, 0, 0, 0, ...color);
    }
    this.#add(this.flatMaterial, data, [0, 1, 2, 0, 2, 3], false, true);
  }

  /** @returns {number} where the next letter would be */
  drawLetters(font, text, x, y, color) {
    const scale = this.target?.scale ?? 1;
    return this.fonts.layOut(font, text, Math.trunc(x), Math.trunc(y), scale, (texture, left, top, width, height, part) => {
      font.materials ??= new Map();
      let material = font.materials.get(texture);
      if (!material) {
        material = new Material("letters", "UnlitGeneric");
        const values = { $basetexture: texture, $vertexcolor: 1, $vertexalpha: 1, $ignorez: 1, $nocull: 1, ...(font.additive ? { $additive: 1 } : {}) };
        for (const [key, value] of Object.entries(values)) material.set(key, value);
        font.materials.set(texture, material);
      }
      this.drawRect(left, top, width, height, color, material, part);
    });
  }

  /**
   * Keeps vertices on the graphics card. @param {number[]} data as of draw(), and the normal behind each vertex (3)
   * @returns {object} for drawMesh()
   */
  createMesh(shape, data) {
    const size = 12, { list, isLines } = listVertices(shape, data.length / size);
    return { data, size, list, isLines, handle: null };
  }

  drawMesh(mesh, material = this.material) {
    const { data, size, list, isLines } = mesh, { look } = material;
    if (!list.length) return;
    if (list.length <= SMALL_MESH && !look.isLit) {
      this.#add(material, data, list, isLines, false, size, this.tint);
      return;
    }
    if (!this.#device) return;
    this.flush();
    mesh.handle ??= this.#device.createMesh(this.#packMesh(mesh), isLines);
    const batch = this.#describe(material, isLines);
    if (batch) this.#device.drawMesh(batch, mesh.handle, { matrix: this.#getClip(), model: this.model, tint: this.tint, light: look.isLit && this.light.isOn ? this.light.box : null });
  }

  removeMesh(mesh) {
    if (mesh.handle) this.#device.removeMesh(mesh.handle);
    mesh.handle = null;
  }

  #packMesh({ data, size, list }) {
    const packed = new Float32Array(list.length * MESH_VERTEX_SIZE);
    list.forEach((number, i) => {
      const from = number * size, [x, y, z, u, v, r, g, b, a, ...normal] = data.slice(from, from + size);
      packed.set([x, y, z, 1, u, v, r / 255, g / 255, b / 255, a / 255, ...normal], i * MESH_VERTEX_SIZE);
    });
    return packed;
  }

  /** Puts vertices to those that wait. */
  #add(material, data, list, isLines, isTwoSided = false, size = 9, tint = null) {
    if (!this.#device || !this.target || !list.length) return;
    if (this.#isChanged || this.#drawnWith !== material || this.#drawnLines !== isLines || this.#drawnTwoSided !== isTwoSided) {
      this.#startBatch(this.#describe(material, isLines, isTwoSided));
      this.#isChanged = false;
      this.#drawnWith = material;
      this.#drawnLines = isLines;
      this.#drawnTwoSided = isTwoSided;
    }
    if (this.#count + list.length > MAX_VERTICES) this.#send();
    this.#reserve(list.length);
    const { look } = material, { transform: t } = look, m = this.#getClip(), [red, green, blue, alpha] = look.color;
    const [tintRed, tintGreen, tintBlue, tintAlpha] = tint ?? [1, 1, 1, 1], vertices = this.#vertices;
    let at = this.#count * VERTEX_SIZE;
    for (const number of list) {
      const i = number * size, x = data[i], y = data[i + 1], z = data[i + 2], u = data[i + 3], v = data[i + 4];
      vertices[at] = m[0] * x + m[1] * y + m[2] * z + m[3];
      vertices[at + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
      vertices[at + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
      vertices[at + 3] = m[12] * x + m[13] * y + m[14] * z + m[15];
      vertices[at + 4] = t ? t[0] * u + t[1] * v + t[3] : u;
      vertices[at + 5] = t ? t[4] * u + t[5] * v + t[7] : v;
      vertices[at + 6] = (look.hasVertexColor ? data[i + 5] / 255 : 1) * red * tintRed;
      vertices[at + 7] = (look.hasVertexColor ? data[i + 6] / 255 : 1) * green * tintGreen;
      vertices[at + 8] = (look.hasVertexColor ? data[i + 7] / 255 : 1) * blue * tintBlue;
      vertices[at + 9] = (look.hasVertexAlpha ? data[i + 8] / 255 : 1) * alpha * tintAlpha;
      at += VERTEX_SIZE;
    }
    this.#count += list.length;
  }

  #reserve(count) {
    const size = (this.#count + count) * VERTEX_SIZE;
    if (size <= this.#vertices.length) return;
    const vertices = new Float32Array(Math.max(size, this.#vertices.length * 2));
    vertices.set(this.#vertices.subarray(0, this.#count * VERTEX_SIZE));
    this.#vertices = vertices;
  }

  /** Everything that the device has to know to draw with a material now. */
  #describe(material, isLines, isTwoSided = false) {
    if (!this.target) return null;
    const { look } = material, [mag, min] = ["mag", "min"].map((kind) => this.#filters[kind].at(-1));
    return {
      target: this.target,
      view: this.view,
      scissor: this.scissor,
      stencil: this.stencil.isOn ? { ...this.stencil } : null,
      texture: look.texture ?? this.white,
      second: look.second,
      effect: look.effect,
      values: look.values,
      alphaTest: look.alphaTest,
      blend: this.blending ?? look.blend,
      testsDepth: this.depth ? true : look.testsDepth,
      writesDepth: this.depth ? this.depth.writes : look.writesDepth,
      isCulled: look.isCulled && !isTwoSided && !isLines,
      cullsClockwise: this.cullsClockwise,
      isSmooth: { mag: !(mag <= POINT_FILTER), min: !(min <= POINT_FILTER) },
      hasVertexColor: look.hasVertexColor,
      hasVertexAlpha: look.hasVertexAlpha,
      color: look.color,
      transform: look.transform,
      isLines
    };
  }

  #getKey(batch) {
    const getId = (texture) => {
      if (!texture) return 0;
      if (!this.#textureIds.has(texture)) this.#textureIds.set(texture, this.#lastTextureId += 1);
      return this.#textureIds.get(texture);
    };
    // These are already in the vertices
    const { target, texture, second, color: _color, transform: _transform, hasVertexColor: _has, hasVertexAlpha: _alpha, ...rest } = batch;
    return `${getId(target)} ${getId(texture)} ${getId(second)} ${JSON.stringify(rest)}`;
  }

  #startBatch(batch) {
    const key = this.#getKey(batch);
    if (this.#batch && key === this.#batchKey) return;
    this.#send();
    this.#batch = batch;
    this.#batchKey = key;
  }

  #send() {
    if (this.#count) this.#device.draw(this.#batch, this.#vertices.subarray(0, this.#count * VERTEX_SIZE));
    this.#count = 0;
  }

  /** Everything that was drawn until now gets to the device. */
  flush() {
    this.#send();
    this.#batch = null;
    this.#drawnWith = null;
    this.#isChanged = true;
  }

  // Clearing and reading

  /** @param {number[]|null} color null: it stays @param {boolean} [depth] @param {number|null} [stencil] the value that is everywhere then */
  clear(color, depth = false, stencil = null, { obeysStencil = false } = {}) {
    if (!this.#device || !this.target) return;
    const { x, y, width, height } = this.view;
    if (color && !depth && stencil === null && !obeysStencil) {
      this.#fill(color, x, y, width, height);
      return;
    }
    this.flush();
    this.#device.clear(this.target, { x, y, width, height }, {
      color: color?.map((part) => part / 255) ?? null, depth, stencil, obeys: obeysStencil ? { ...this.stencil } : null
    });
  }

  /** Scripts draw pictures by clearing a view of one pixel after another: those are rectangles that go together. */
  #fill(color, x, y, width, height) {
    const { target } = this;
    if (this.#batch?.effect !== "fill" || this.#batch.target !== target || this.#count + 6 > MAX_VERTICES) {
      this.#send();
      this.#batch = {
        target, view: { x: 0, y: 0, width: target.width, height: target.height }, scissor: null, stencil: null, texture: this.white, second: null,
        effect: "fill", values: [], alphaTest: 0, blend: null, testsDepth: false, writesDepth: false, isCulled: false, isSmooth: { mag: true, min: true },
        isLines: false
      };
      this.#batchKey = "fill";
    }
    this.#drawnWith = null;
    this.#reserve(6);
    const [left, right] = [x, x + width].map((at) => (at / target.width) * 2 - 1), [top, bottom] = [y, y + height].map((at) => (at / target.height) * 2 - 1);
    const [red, green, blue, alpha] = color.map((part) => part / 255), vertices = this.#vertices;
    let at = this.#count * VERTEX_SIZE;
    for (const number of [0, 1, 2, 0, 2, 3]) {
      vertices[at] = number === 1 || number === 2 ? right : left;
      vertices[at + 1] = number > 1 ? bottom : top;
      vertices[at + 2] = vertices[at + 4] = vertices[at + 5] = 0;
      vertices[at + 3] = 1;
      vertices[at + 6] = red;
      vertices[at + 7] = green;
      vertices[at + 8] = blue;
      vertices[at + 9] = alpha;
      at += VERTEX_SIZE;
    }
    this.#count += 6;
  }

  /** render.CapturePixels() */
  capturePixels() {
    const { target } = this;
    if (!target) return;
    const width = target.width * target.scale, height = target.height * target.scale;
    this.#captured = { target, width, height, pixels: this.#device ? this.#read(target, 0, 0, width, height) : new Uint8Array(width * height * 4) };
  }

  /** render.ReadPixel() @returns {number[]} */
  readPixel(x, y) {
    if (!this.#captured) return [0, 0, 0, 255];
    const { width, height, pixels, target } = this.#captured;
    const [column, row] = [x, y].map((at) => Math.floor(at * target.scale));
    if (!(column >= 0 && row >= 0 && column < width && row < height)) return [0, 0, 0, 255];
    const at = (row * width + column) * 4;
    return [...pixels.subarray(at, at + 4)];
  }

  #read(target, x, y, width, height) {
    this.flush();
    return this.#device.readPixels(target, x, y, width, height);
  }

  /** render.Capture() @returns {Uint8Array|null} a file, null: nothing to take it from */
  capture({ x = 0, y = 0, width, height, type, quality }) {
    const { target } = this;
    if (!target || !this.#device) return null;
    const [left, top, right, bottom] = [x, y, x + width, y + height].map((at, i) =>
      Math.min(Math.max(Math.floor(at * target.scale), 0), (i % 2 ? target.height : target.width) * target.scale));
    if (right <= left || bottom <= top) return null;
    return this.#device.encode(this.#read(target, left, top, right - left, bottom - top), right - left, bottom - top, type, quality);
  }

  /** Smears a texture. */
  blur(texture, x, y, passes) {
    if (!this.#device) return;
    this.flush();
    for (let i = 0; i < Math.min(passes, 8); i += 1) this.#device.blur(texture, x, y);
  }

  /** Puts a picture of the browser into a texture. */
  writePicture(texture, x, y, picture) {
    if (!this.#device) return;
    this.flush();
    this.#device.writePicture(texture, x, y, picture);
  }

  /** Frees what the device has for a texture. */
  removeTexture(texture) {
    if (!texture.handle) return;
    this.flush();
    this.#device.remove(texture);
  }

  /** Shows a target on a canvas of the page. */
  show(target, canvas) {
    if (!this.#device) return;
    this.flush();
    this.#device.show(target, canvas);
  }

  /** The graphics card has forgotten everything, as the game sees it after another program had the screen. */
  forget() {
    this.#count = 0;
    this.fonts.forget();
    this.flush();
  }

  /** Every picture starts with what the game has before it runs a hook: whatever a script has left is gone. */
  reset() {
    this.stencil = { ...NO_STENCIL };
    Object.assign(this, { scissor: null, blending: null, depth: null, cullsClockwise: false, tint: [1, 1, 1, 1] });
    this.light = { isOn: true, box: Array.from({ length: 6 }, () => [1, 1, 1]) };
    this.#filters = { mag: [], min: [] };
    this.#cameras = [];
    this.#nextView = null;
    this.#models = [IDENTITY];
    this.#targets.length = 1;
    this.#change();
  }
}
