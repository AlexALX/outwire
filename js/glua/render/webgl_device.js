// js/glua/render/webgl_device.js
// Draws for renderer.js with WebGL 2. One context is enough for all screens: each of them is a texture, and show() copies it to a canvas.

import { decodeBase64 } from "../../libs/base64.js";
import { Texture } from "./materials.js";
import { MESH_VERTEX_SIZE, VERTEX_SIZE } from "./renderer.js";

const VERTEX_SHADER = `#version 300 es
in vec4 a_place;
in vec2 a_uv;
in vec4 a_color;
in vec3 a_normal;
uniform mat4 u_matrix;
uniform mat3 u_normals;
uniform mat3 u_uv;
uniform vec4 u_color;
uniform bvec2 u_usesColor;
uniform bool u_isLit;
uniform vec3 u_light[6];
out vec2 v_uv;
out vec4 v_color;
void main() {
  gl_Position = u_matrix * a_place;
  v_uv = (u_uv * vec3(a_uv, 1.0)).xy;
  vec4 color = vec4(u_usesColor.x ? a_color.rgb : vec3(1.0), u_usesColor.y ? a_color.a : 1.0) * u_color;
  if (u_isLit) {
    vec3 n = u_normals * a_normal;
    n = length(n) > 0.0 ? normalize(n) : vec3(0.0, 0.0, 1.0);
    vec3 share = n * n;
    color.rgb *= share.x * u_light[n.x > 0.0 ? 0 : 1] + share.y * u_light[n.y > 0.0 ? 2 : 3] + share.z * u_light[n.z > 0.0 ? 4 : 5];
  }
  v_color = color;
}`;

// The effects come near to the shaders of the game, which are not the same in all of its versions
const FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_uv;
in vec4 v_color;
uniform sampler2D u_texture;
uniform sampler2D u_second;
uniform int u_effect;
uniform float u_values[10];
uniform float u_alphaTest;
out vec4 o_color;
float grey(vec3 color) { return dot(color, vec3(0.299, 0.587, 0.114)); }
void main() {
  if (u_effect == 1) { o_color = v_color; return; }
  vec4 pixel = texture(u_texture, v_uv);
  if (u_effect == 2) {
    vec3 color = pixel.rgb * u_values[5] + u_values[3];
    color = mix(vec3(grey(color)), color, u_values[4]);
    color = mix(color, 1.0 - color, u_values[6]);
    pixel.rgb = color + vec3(u_values[0], u_values[1], u_values[2]) + color * vec3(u_values[7], u_values[8], u_values[9]);
  } else if (u_effect == 3) {
    pixel.rgb = mix(vec3(grey(pixel.rgb)), pixel.rgb, u_values[3]) * vec3(u_values[0], u_values[1], u_values[2]);
  } else if (u_effect == 4) {
    pixel.rgb = max(pixel.rgb - u_values[0], 0.0) * u_values[1];
  } else if (u_effect == 5) {
    vec2 size = vec2(textureSize(u_second, 0));
    float count = max(floor(size.x / size.y), 1.0);
    float step = min(floor(grey(pixel.rgb) * count), count - 1.0);
    pixel.rgb = texture(u_second, vec2((step + fract(v_uv.x * u_values[0])) / count, fract(v_uv.y * u_values[1]))).rgb;
  } else if (u_effect == 6) {
    vec4 sum = vec4(0.0);
    vec2 step = vec2(u_values[0], u_values[1]) / vec2(textureSize(u_texture, 0));
    float weights = 0.0;
    for (int i = -4; i <= 4; i++) {
      float weight = exp(-float(i * i) / 8.0);
      sum += texture(u_texture, v_uv + step * float(i) / 4.0) * weight;
      weights += weight;
    }
    pixel = sum / weights;
  } else if (u_effect == 7) {
    pixel.a = 1.0;
  }
  pixel *= v_color;
  if (pixel.a < u_alphaTest) discard;
  o_color = pixel;
}`;

const EFFECTS = { "": 0, fill: 1, colour: 2, bloom: 3, downsample: 4, texturize: 5, blur: 6, opaque: 7 };
const ATTRIBUTES = { a_place: 4, a_uv: 2, a_color: 4, a_normal: 3 };
const UNIT_MATRIX = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], UNIT_UV = [1, 0, 0, 0, 1, 0, 0, 0, 1];
// Two triangles over everything, with the first row of the texture below (0) or above (1)
const FULL = [0, 1].map((isUpright) => new Float32Array([[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].flatMap(([x, y]) =>
  [x, y, 0, 1, (x + 1) / 2, isUpright ? (1 - y) / 2 : (y + 1) / 2, 1, 1, 1, 1])));

const transpose4 = (m) => [0, 1, 2, 3].flatMap((column) => [0, 4, 8, 12].map((row) => m[row + column]));

/**
 * @param {object} options
 * @param {(width: number, height: number) => HTMLCanvasElement} options.createCanvas
 * @param {() => void} [options.onRestore] the graphics card has lost everything, and works again
 * @returns {object|null} null: this browser has no WebGL 2
 */
export function createWebGlDevice({ createCanvas, onRestore = () => {} }) {
  const canvas = createCanvas(512, 512);
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
  if (!gl) return null;
  const device = new WebGlDevice(gl, canvas, createCanvas);
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => {
    device.start();
    onRestore();
  });
  return device;
}

class WebGlDevice {
  #gl;
  #canvas;
  #createCanvas;
  #uniforms;
  #generation = 0; // what the graphics card has made before this one is lost
  #stream; // { array, buffer } for vertices that are drawn once
  #samplers;
  #blank = new Texture("blank", 1, 1); // for shaders that need no texture, the last one could be what they draw on
  #spare = null; // a texture for what reads and writes the same one

  constructor(gl, canvas, createCanvas) {
    this.#gl = gl;
    this.#canvas = canvas;
    this.#createCanvas = createCanvas;
    this.start();
  }

  start() {
    const gl = this.#gl;
    this.#generation += 1;
    this.#spare = null;
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX_SHADER], [gl.FRAGMENT_SHADER, FRAGMENT_SHADER]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    Object.keys(ATTRIBUTES).forEach((name, i) => gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.#uniforms = Object.fromEntries("matrix normals uv color usesColor isLit light texture second effect values alphaTest".split(" ")
      .map((name) => [name, gl.getUniformLocation(program, `u_${name}`)]));
    gl.uniform1i(this.#uniforms.texture, 0);
    gl.uniform1i(this.#uniforms.second, 1);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.frontFace(gl.CCW);
    gl.depthFunc(gl.LEQUAL);
    gl.clearDepth(1);
    this.#stream = this.#createArray(VERTEX_SIZE);
    this.#samplers = new Map();
  }

  /** @param {number} size numbers of a vertex */
  #createArray(size) {
    const gl = this.#gl, array = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let offset = 0;
    Object.values(ATTRIBUTES).forEach((count, i) => {
      if (offset >= size) return;
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, count, gl.FLOAT, false, size * 4, offset * 4);
      offset += count;
    });
    return { array, buffer };
  }

  // Textures

  #getHandle(texture) {
    if (texture.handle?.generation === this.#generation) return texture.handle;
    const gl = this.#gl, { width, height, scale, isTarget, paint, picture } = texture;
    const handle = { generation: this.#generation, texture: gl.createTexture(), width: width * scale, height: height * scale, frame: null, depth: null };
    texture.handle = handle;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, handle.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, handle.width, handle.height);
    if (picture) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    if (paint) {
      const pixels = new Uint8Array(handle.width * handle.height * 4);
      for (let y = 0; y < handle.height; y += 1) {
        for (let x = 0; x < handle.width; x += 1) {
          pixels.set(paint(x / Math.max(1, handle.width - 1), y / Math.max(1, handle.height - 1)), (y * handle.width + x) * 4);
        }
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, handle.width, handle.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    }
    if (isTarget) {
      handle.frame = gl.createFramebuffer();
      handle.depth = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, handle.frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, handle.texture, 0);
      gl.bindRenderbuffer(gl.RENDERBUFFER, handle.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, handle.width, handle.height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, handle.depth);
      this.#unmask();
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clearStencil(0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    }
    return handle;
  }

  remove(texture) {
    const gl = this.#gl, { handle } = texture;
    texture.handle = null;
    if (handle?.generation !== this.#generation) return;
    gl.deleteTexture(handle.texture);
    if (handle.frame) gl.deleteFramebuffer(handle.frame);
    if (handle.depth) gl.deleteRenderbuffer(handle.depth);
  }

  writePicture(texture, x, y, picture) {
    const gl = this.#gl, handle = this.#getHandle(texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, handle.texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  }

  #getSampler(isSmooth, clamps) {
    const key = `${isSmooth.mag} ${isSmooth.min} ${clamps}`;
    let sampler = this.#samplers.get(key);
    if (!sampler) {
      const gl = this.#gl;
      sampler = gl.createSampler();
      gl.samplerParameteri(sampler, gl.TEXTURE_MAG_FILTER, isSmooth.mag ? gl.LINEAR : gl.NEAREST);
      gl.samplerParameteri(sampler, gl.TEXTURE_MIN_FILTER, isSmooth.min ? gl.LINEAR : gl.NEAREST);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(sampler, side, clamps ? gl.CLAMP_TO_EDGE : gl.REPEAT);
      this.#samplers.set(key, sampler);
    }
    return sampler;
  }

  #bind(unit, texture, isSmooth, target) {
    const gl = this.#gl;
    let handle = this.#getHandle(texture);
    // Nothing can be read while it is written
    if (texture === target) handle = this.#copy(handle);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, handle.texture);
    gl.bindSampler(unit, this.#getSampler(isSmooth, texture.clamps));
  }

  #copy({ width, height, frame }) {
    const gl = this.#gl;
    if (this.#spare?.width !== width || this.#spare.height !== height) {
      if (this.#spare) gl.deleteTexture(this.#spare.texture);
      this.#spare = { texture: gl.createTexture(), width, height };
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.#spare.texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#spare.texture);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
    return this.#spare;
  }

  // Drawing

  #unmask() {
    const gl = this.#gl;
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.stencilMask(255);
  }

  #prepare(batch, { matrix, normals, uv, color, usesColor, light }) {
    const gl = this.#gl, uniforms = this.#uniforms, { target, view, scissor, stencil, blend, values } = batch;
    const blendFactors = [gl.ZERO, gl.ONE, gl.DST_COLOR, gl.ONE_MINUS_DST_COLOR, gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.DST_ALPHA, gl.ONE_MINUS_DST_ALPHA,
      gl.SRC_ALPHA_SATURATE, gl.SRC_COLOR, gl.ONE_MINUS_SRC_COLOR];
    const blendKinds = [gl.FUNC_ADD, gl.FUNC_SUBTRACT, gl.FUNC_REVERSE_SUBTRACT, gl.MIN, gl.MAX];
    this.#bind(0, batch.texture ?? this.#blank, batch.isSmooth, target);
    this.#bind(1, batch.second ?? this.#blank, batch.isSmooth, target);
    const handle = this.#getHandle(target);
    gl.bindFramebuffer(gl.FRAMEBUFFER, handle.frame);
    gl.viewport(view.x * target.scale, view.y * target.scale, Math.max(0, view.width * target.scale), Math.max(0, view.height * target.scale));
    this.#toggle(gl.SCISSOR_TEST, scissor !== null);
    if (scissor) this.#setScissor(target, scissor);
    this.#setStencil(stencil);
    this.#toggle(gl.BLEND, blend !== null);
    if (blend) {
      const [from, to, kind, fromAlpha = from, toAlpha = to, alphaKind = kind] = blend;
      gl.blendFuncSeparate(...[from, to, fromAlpha, toAlpha].map((factor) => blendFactors[factor] ?? gl.ONE));
      gl.blendEquationSeparate(...[kind, alphaKind].map((equation) => blendKinds[equation] ?? gl.FUNC_ADD));
    }
    gl.colorMask(true, true, true, true);
    this.#toggle(gl.DEPTH_TEST, batch.testsDepth || batch.writesDepth);
    gl.depthFunc(batch.testsDepth ? gl.LEQUAL : gl.ALWAYS);
    gl.depthMask(batch.writesDepth);
    this.#toggle(gl.CULL_FACE, batch.isCulled);
    gl.cullFace(batch.cullsClockwise ? gl.FRONT : gl.BACK);
    gl.uniform1i(uniforms.effect, EFFECTS[batch.effect]);
    if (values.length) gl.uniform1fv(uniforms.values, [...values, ...new Array(10).fill(0)].slice(0, 10));
    gl.uniform1f(uniforms.alphaTest, batch.alphaTest);
    gl.uniformMatrix4fv(uniforms.matrix, false, matrix);
    gl.uniformMatrix3fv(uniforms.normals, false, normals);
    gl.uniformMatrix3fv(uniforms.uv, false, uv);
    gl.uniform4fv(uniforms.color, color);
    gl.uniform2i(uniforms.usesColor, ...usesColor);
    gl.uniform1i(uniforms.isLit, light ? 1 : 0);
    if (light) gl.uniform3fv(uniforms.light, light.flat());
  }

  #toggle(what, isOn) {
    if (isOn) this.#gl.enable(what);
    else this.#gl.disable(what);
  }

  #setScissor({ scale }, { x, y, width, height }) {
    this.#gl.scissor(Math.round(x * scale), Math.round(y * scale), Math.max(0, Math.round(width * scale)), Math.max(0, Math.round(height * scale)));
  }

  #setStencil(stencil) {
    const gl = this.#gl;
    this.#toggle(gl.STENCIL_TEST, stencil !== null);
    if (!stencil) return;
    const compares = [gl.NEVER, gl.LESS, gl.EQUAL, gl.LEQUAL, gl.GREATER, gl.NOTEQUAL, gl.GEQUAL, gl.ALWAYS];
    const actions = [gl.KEEP, gl.ZERO, gl.REPLACE, gl.INCR, gl.DECR, gl.INVERT, gl.INCR_WRAP, gl.DECR_WRAP];
    gl.stencilFunc(compares[stencil.compare - 1] ?? gl.ALWAYS, stencil.reference, stencil.testMask);
    gl.stencilOp(...[stencil.fail, stencil.zFail, stencil.pass].map((action) => actions[action - 1] ?? gl.KEEP));
    gl.stencilMask(stencil.writeMask);
  }

  /** @param {Float32Array} vertices of VERTEX_SIZE numbers each, which are where they have to be */
  draw(batch, vertices) {
    const gl = this.#gl;
    this.#prepare(batch, { matrix: UNIT_MATRIX, normals: UNIT_UV, uv: UNIT_UV, color: [1, 1, 1, 1], usesColor: [1, 1], light: null });
    this.#drawStream(vertices, batch.isLines ? gl.LINES : gl.TRIANGLES);
  }

  #drawStream(vertices, kind) {
    const gl = this.#gl;
    gl.bindVertexArray(this.#stream.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#stream.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STREAM_DRAW);
    gl.drawArrays(kind, 0, vertices.length / VERTEX_SIZE);
  }

  /** @param {Float32Array} vertices of MESH_VERTEX_SIZE numbers each */
  createMesh(vertices, isLines) {
    const gl = this.#gl, mesh = { ...this.#createArray(MESH_VERTEX_SIZE), isLines, count: vertices.length / MESH_VERTEX_SIZE, generation: this.#generation };
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    return mesh;
  }

  drawMesh(batch, mesh, { matrix, model, tint, light }) {
    if (mesh.generation !== this.#generation) return;
    const gl = this.#gl, { transform: t } = batch;
    this.#prepare(batch, {
      matrix: transpose4(matrix),
      normals: [0, 1, 2].flatMap((column) => [0, 4, 8].map((row) => model[row + column])),
      uv: t ? [t[0], t[4], 0, t[1], t[5], 0, t[3], t[7], 1] : UNIT_UV,
      color: batch.color.map((part, i) => part * tint[i]),
      usesColor: [batch.hasVertexColor, batch.hasVertexAlpha].map(Number),
      light
    });
    gl.bindVertexArray(mesh.array);
    gl.drawArrays(mesh.isLines ? gl.LINES : gl.TRIANGLES, 0, mesh.count);
  }

  removeMesh(mesh) {
    if (mesh.generation !== this.#generation) return;
    this.#gl.deleteVertexArray(mesh.array);
    this.#gl.deleteBuffer(mesh.buffer);
  }

  /** @param {object|null} what.obeys a stencil that says where it is cleared */
  clear(target, view, { color, depth, stencil, obeys }) {
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#getHandle(target).frame);
    this.#unmask();
    if (obeys) {
      // The graphics card cannot do that, so it is a rectangle at the far end
      if (color || depth) {
        this.#prepare({
          target, view, scissor: null, stencil: { ...obeys, fail: 1, zFail: 1, pass: 1 }, texture: null, second: null, effect: "fill", values: [], alphaTest: 0,
          blend: null, testsDepth: false, writesDepth: depth, isCulled: false, cullsClockwise: false, isSmooth: { mag: true, min: true }
        }, { matrix: UNIT_MATRIX, normals: UNIT_UV, uv: UNIT_UV, color: color ?? [0, 0, 0, 0], usesColor: [0, 0], light: null });
        if (!color) gl.colorMask(false, false, false, false);
        const far = FULL[0].slice();
        for (let i = 2; i < far.length; i += VERTEX_SIZE) far[i] = 1;
        this.#drawStream(far, gl.TRIANGLES);
      }
      return;
    }
    gl.enable(gl.SCISSOR_TEST);
    this.#setScissor(target, view);
    if (color) gl.clearColor(...color);
    if (stencil !== null) gl.clearStencil(stencil);
    gl.clear((color ? gl.COLOR_BUFFER_BIT : 0) | (depth ? gl.DEPTH_BUFFER_BIT : 0) | (stencil !== null ? gl.STENCIL_BUFFER_BIT : 0));
  }

  readPixels(target, x, y, width, height) {
    const gl = this.#gl, pixels = new Uint8Array(width * height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#getHandle(target).frame);
    gl.readPixels(x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  }

  /** @param {"png"|"jpeg"} type @returns {Uint8Array} a file */
  encode(pixels, width, height, type, quality = 0.9) {
    const canvas = this.#createCanvas(width, height);
    canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), width, height), 0, 0);
    return decodeBase64(canvas.toDataURL(`image/${type}`, quality).split(",")[1]);
  }

  blur(texture, x, y) {
    for (const values of [[x, 0], [0, y]]) {
      this.#prepare({
        target: texture, view: { x: 0, y: 0, width: texture.width, height: texture.height }, scissor: null, stencil: null, texture, second: null, effect: "blur", values,
        alphaTest: 0, blend: null, testsDepth: false, writesDepth: false, isCulled: false, cullsClockwise: false, isSmooth: { mag: true, min: true }
      }, { matrix: UNIT_MATRIX, normals: UNIT_UV, uv: UNIT_UV, color: [1, 1, 1, 1], usesColor: [1, 1], light: null });
      this.#drawStream(FULL[0], this.#gl.TRIANGLES);
    }
  }

  /** Copies a target to a canvas of the page, which gets as big as the target. */
  show(target, canvas) {
    const gl = this.#gl, { width, height } = this.#getHandle(target);
    // It only grows: each change of its size costs time
    if (this.#canvas.width < width) this.#canvas.width = width;
    if (this.#canvas.height < height) this.#canvas.height = height;
    this.#bind(0, target, { mag: true, min: true }, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, this.#canvas.height - height, width, height);
    for (const state of [gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE]) gl.disable(state);
    this.#unmask();
    const uniforms = this.#uniforms;
    gl.uniform1i(uniforms.effect, target.isOpaque ? EFFECTS.opaque : EFFECTS[""]);
    gl.uniform1f(uniforms.alphaTest, 0);
    gl.uniformMatrix4fv(uniforms.matrix, false, UNIT_MATRIX);
    gl.uniformMatrix3fv(uniforms.uv, false, UNIT_UV);
    gl.uniform4fv(uniforms.color, [1, 1, 1, 1]);
    gl.uniform2i(uniforms.usesColor, 1, 1);
    gl.uniform1i(uniforms.isLit, 0);
    this.#drawStream(FULL[1], gl.TRIANGLES);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.globalCompositeOperation = "copy";
    ctx.drawImage(this.#canvas, 0, 0, width, height, 0, 0, width, height);
  }
}
