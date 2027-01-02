// js/glua/game/render_api.js
// What JavaScript does for lua/drawing.js: materials, textures, fonts and everything that draws, with a renderer of js/glua/render/.

import { decodeBase64 } from "../../libs/base64.js";
import { encodeByteText } from "../../libs/lua/byte_text.js";
import { createGameMaterial, Material, Texture } from "../render/materials.js";
import { Renderer } from "../render/renderer.js";
import { createBeam, createBox, createBoxLines, createFacingQuad, createQuad, createSphere, createSprite, SHAPES } from "../render/shapes.js";
import { LuaRef, LuaResults } from "../lua_state.js";

const triple = (ref) => [ref.get(1), ref.get(2), ref.get(3)];
const toObject = (ref) => Object.fromEntries(ref.entries());
const MAX_TEXTURE = 4096;
const PICTURE_SCALE = 2; // pixels of a screen on the page for each of its own, so that it stays sharp with zoom

/** What is in an address that starts with "data:". */
async function readDataAddress(address) {
  const [, kind, content] = /^data:([^,]*),(.*)$/s.exec(address) ?? [];
  if (content === undefined) throw new Error("This is no picture");
  return kind.endsWith(";base64") ? decodeBase64(content.replace(/\s+/g, "")) : encodeByteText(decodeURIComponent(content));
}

/**
 * @param {import("./realm.js").Realm} realm
 * @param {{ renderer?: Renderer, http?: Function, readPicture?: (bytes: Uint8Array) => Promise<ImageBitmap> }} options
 * @returns {Record<string, Function>} functions of `host` in Lua
 */
export function createRenderApi(realm, { renderer = new Renderer(), readPicture, http }) {
  realm.renderer = renderer;
  const [materials, textures] = [Object.create(null), Object.create(null)]; // Lua knows their numbers, and has no other names to ask for
  let lastNumber = 0;
  const keep = (list, item) => {
    lastNumber += 1;
    list[lastNumber] = item;
    return lastNumber;
  };
  const color = (r, g, b, a) => [r, g, b, a];
  let drawColor = [255, 255, 255, 255], textColor = [255, 255, 255, 255];
  let font = renderer.fonts.get("default"), textPlace = [0, 0];
  let shape = SHAPES.TRIANGLES, vertices = [], beam = []; // of mesh.Begin() and render.StartBeam()
  const draw = (kind, data, material) => renderer.draw(kind, data, material);
  /** Shapes that have their own material in the game: with or without depth. */
  const withDepth = (isSolid, run) => {
    const { depth } = renderer;
    if (!depth) renderer.set("depth", isSolid === false ? null : { writes: isSolid === true });
    run();
    renderer.set("depth", depth);
  };

  realm.onClose(() => {
    for (const texture of Object.values(textures)) if (texture) renderer.removeTexture(texture);
  });

  const loadPicture = (id, getBytes, done) => {
    const finish = (...size) => {
      if (!realm.isClosed) realm.protect(() => done.call(...size));
    };
    const read = async () => {
      if (!readPicture) throw new Error("There are no pictures here");
      const picture = await readPicture(await getBytes());
      if (realm.isClosed) return [];
      renderer.removeTexture(textures[id]);
      Object.assign(textures[id], { width: picture.width, height: picture.height, picture, paint: null });
      return [picture.width, picture.height];
    };
    read().then((size) => finish(...size), () => finish());
  };
  const loadAddress = async (address) => {
    if (address.startsWith("data:")) return readDataAddress(address);
    if (!/^https?:/i.test(address) || !http) throw new Error("There is no such picture");
    const answer = await http(address, { method: "GET", headers: {} });
    return answer.body ?? answer;
  };

  return {
    // Pictures of screens and HUDs, for lua/client.js

    /** @param {number} [scale] pixels for each of its own */
    create_picture: (width, height, scale = PICTURE_SCALE) => keep(textures, new Texture("picture", width, height, { isTarget: true, scale })),
    remove_picture(id) {
      renderer.removeTexture(textures[id]);
      textures[id] = null;
    },
    /** It is complete: the canvas of the page gets it. */
    show_picture(id) {
      if (realm.canvas) renderer.show(textures[id], realm.canvas);
      renderer.reset();
    },

    // Materials and textures

    create_material: (name, shader) => keep(materials, new Material(name, shader)),
    game_material: (name) => {
      const material = createGameMaterial(name), texture = material.get("$basetexture");
      return new LuaResults(keep(materials, material), texture ? keep(textures, texture) : undefined, material.shader);
    },
    /** @param {number|string|LuaRef|undefined} value a list for vectors and matrices @param {boolean} isTexture `value` is the number of one */
    set_material: (id, key, value, isTexture) =>
      renderer.setMaterialValue(materials[id], key, isTexture ? textures[value] : value instanceof LuaRef ? value.entries().map(([, part]) => part) : value),
    create_target: (name, width, height) =>
      keep(textures, new Texture(name, ...[width, height].map((size) => Math.min(Math.max(Math.trunc(size), 1), MAX_TEXTURE)), { isTarget: true })),
    create_texture: (name) => keep(textures, new Texture(name, 1, 1, { paint: () => [255, 255, 255, 255] })),
    white_texture: () => keep(textures, renderer.white),
    use_surface_material(id) {
      renderer.surfaceMaterial = id === undefined ? renderer.flatMaterial : materials[id];
    },
    use_material(id) {
      renderer.material = id === undefined ? renderer.colorMaterial : materials[id];
    },

    // surface

    screen_size: () => new LuaResults(...renderer.getScreenSize()),
    view_size: () => new LuaResults(renderer.view.width, renderer.view.height),
    draw_color: (...parts) => void (drawColor = color(...parts)),
    text_color: (...parts) => void (textColor = color(...parts)),
    text_place: (x, y) => void (textPlace = [x, y]),
    create_font: (name, options) => renderer.fonts.create(name, toObject(options)),
    use_font: (name) => void (font = renderer.fonts.get(name)),
    text_size: (text) => new LuaResults(...renderer.fonts.getSize(font, text)),
    draw_text(text) {
      textPlace[0] = renderer.drawLetters(font, text, ...textPlace, textColor);
    },
    draw_rect: (x, y, width, height) => renderer.drawRect(x, y, width, height, drawColor),
    draw_picture: (x, y, width, height, ...part) => renderer.drawRect(x, y, width, height, drawColor, renderer.surfaceMaterial, part.length ? part : undefined),
    draw_turned: (x, y, width, height, degrees) => renderer.drawRotatedRect(x, y, width, height, degrees, drawColor, renderer.surfaceMaterial),
    draw_line: (x1, y1, x2, y2) => renderer.drawLine(x1, y1, x2, y2, drawColor),
    draw_ring(x, y, radius, r, g, b, a) {
      const steps = Math.min(Math.max(Math.ceil(Math.abs(radius) * 2), 12), 128), ring = color(r, g, b, a);
      const at = (i) => [x + radius * Math.cos((i / steps) * Math.PI * 2), y + radius * Math.sin((i / steps) * Math.PI * 2)];
      for (let i = 0; i < steps; i += 1) renderer.drawLine(...at(i), ...at(i + 1), ring);
    },
    /** @param {LuaRef} list x, y, u, v of each corner */
    draw_poly(list) {
      const parts = list.entries().sort(([a], [b]) => a - b).map(([, part]) => part), data = [];
      for (let i = 0; i + 3 < parts.length; i += 4) data.push(parts[i], parts[i + 1], 0, parts[i + 2], parts[i + 3], ...drawColor);
      draw(6, data, renderer.surfaceMaterial);
    },

    // mesh

    begin_mesh(kind) {
      shape = kind;
      vertices = [];
    },
    add_vertex: (...parts) => void vertices.push(...parts),
    /** It is drawn at once. */
    end_mesh() {
      const flat = [];
      for (let i = 0; i + 11 < vertices.length; i += 12) for (let j = 0; j < 9; j += 1) flat.push(vertices[i + j]);
      draw(shape, flat);
      vertices = [];
    },
    /** It is for later. @returns {number} */
    keep_mesh() {
      const mesh = renderer.createMesh(shape, vertices);
      vertices = [];
      return keep(textures, { mesh, handle: null });
    },
    draw_mesh: (id) => renderer.drawMesh(textures[id].mesh),
    remove_mesh(id) {
      renderer.removeMesh(textures[id].mesh);
      textures[id] = null;
    },

    // cam

    next_camera_view: (x, y, width, height) => renderer.useViewForCamera(x, y, width, height),
    start_plane: (ortho) => renderer.startPlane(ortho && toObject(ortho)),
    start_camera: (origin, angles, more) => {
      const { part, ortho, ...numbers } = toObject(more);
      renderer.startCamera({ origin: triple(origin), angles: triple(angles), ...numbers, part: part && toObject(part), ortho: ortho && toObject(ortho) });
    },
    end_camera: () => renderer.endCamera(),
    push_model: (isInside, ...matrix) => renderer.pushModel(matrix, isInside),
    pop_model: () => renderer.popModel(),
    get_model: () => new LuaResults(...renderer.model),
    to_screen: (x, y, z) => {
      const place = renderer.toView([x, y, z]);
      return new LuaResults(place.x, place.y, place.isVisible);
    },

    // render

    push_target: (id, ...view) => renderer.pushTarget(id === undefined ? null : textures[id],
      view.length === 4 ? { x: view[0], y: view[1], width: view[2], height: view[3] } : null),
    pop_target: () => renderer.popTarget(),
    set_target: (id) => renderer.setTarget(id === undefined ? null : textures[id]),
    set_view: (x, y, width, height) => renderer.setView(x, y, width, height),
    clear: (r, g, b, a, depth, stencil) => renderer.clear([r, g, b, a], Boolean(depth), stencil ? 0 : null),
    clear_depth: (stencil) => renderer.clear(null, true, stencil ? 0 : null),
    clear_stencil: () => renderer.clear(null, false, 0),
    clear_obeying: (r, g, b, a, depth) => renderer.clear([r, g, b, a], Boolean(depth), null, { obeysStencil: renderer.stencil.isOn }),
    clear_stencil_rect(x1, y1, x2, y2, value) {
      const { view } = renderer;
      renderer.pushTarget(renderer.target, { x: view.x + x1, y: view.y + y1, width: x2 - x1, height: y2 - y1 });
      renderer.clear(null, false, value);
      renderer.popTarget();
    },
    set_stencil: (name, value) => renderer.setStencil({ [name]: value }),
    set_scissor: (x1, y1, x2, y2, isOn) => renderer.set("scissor", isOn ? { x: x1, y: y1, width: x2 - x1, height: y2 - y1 } : null),
    override_blend: (isOn, ...parts) => renderer.set("blending", isOn ? parts.filter((part) => part !== undefined) : null),
    override_depth: (isOn, writes) => renderer.set("depth", isOn ? { writes: Boolean(writes) } : null),
    cull_clockwise: (isOn) => renderer.set("cullsClockwise", isOn),
    set_tint: (...tint) => renderer.set("tint", tint),
    set_light: (isOn, box) => renderer.set("light", { isOn, box: box ? box.entries().map(([, side]) => triple(side)) : renderer.light.box }),
    push_filter: (kind, filter) => renderer.pushFilter(kind, filter),
    pop_filter: (kind) => renderer.popFilter(kind),
    capture_pixels: () => renderer.capturePixels(),
    read_pixel: (x, y) => new LuaResults(...renderer.readPixel(x, y)),
    capture: (x, y, width, height, type, quality) => renderer.capture({ x, y, width, height, type, quality }) ?? undefined,
    blur: (id, x, y, passes) => renderer.blur(textures[id], x, y, passes),

    draw_quad(x1, y1, z1, x2, y2, z2, x3, y3, z3, x4, y4, z4, r, g, b, a) {
      draw(SHAPES.QUADS, createQuad([[x1, y1, z1], [x2, y2, z2], [x3, y3, z3], [x4, y4, z4]], color(r, g, b, a)));
    },
    draw_facing_quad: (pos, normal, width, height, r, g, b, a, degrees) =>
      draw(SHAPES.QUADS, createFacingQuad(triple(pos), triple(normal), width, height, color(r, g, b, a), degrees)),
    draw_box: (origin, angles, mins, maxs, r, g, b, a) => draw(SHAPES.QUADS, createBox(...[origin, angles, mins, maxs].map(triple), color(r, g, b, a))),
    draw_box_lines: (origin, angles, mins, maxs, r, g, b, a, writes) => withDepth(writes, () =>
      draw(SHAPES.LINES, createBoxLines(...[origin, angles, mins, maxs].map(triple), color(r, g, b, a)), renderer.colorMaterial)),
    draw_line_3d: (from, to, r, g, b, a, writes) => withDepth(writes, () =>
      draw(SHAPES.LINES, [...triple(from), 0, 0, r, g, b, a, ...triple(to), 0, 0, r, g, b, a], renderer.colorMaterial)),
    draw_sphere: (pos, radius, longitudes, latitudes, r, g, b, a) =>
      draw(SHAPES.QUADS, createSphere(triple(pos), radius, Math.floor(longitudes), Math.floor(latitudes), color(r, g, b, a))),
    draw_sphere_lines: (pos, radius, longitudes, latitudes, r, g, b, a, writes) => withDepth(writes, () =>
      draw(SHAPES.LINES, createSphere(triple(pos), radius, Math.floor(longitudes), Math.floor(latitudes), color(r, g, b, a), true), renderer.colorMaterial)),
    draw_sprite: (pos, width, height, r, g, b, a) => draw(SHAPES.QUADS, createSprite(triple(pos), width, height, color(r, g, b, a), renderer.cameraPlace)),
    start_beam: () => void (beam = []),
    add_beam: (pos, width, u, r, g, b, a) => void beam.push({ pos: triple(pos), width, u, color: color(r, g, b, a) }),
    end_beam() {
      draw(SHAPES.QUADS, createBeam(beam, renderer.cameraPlace?.origin ?? null));
      beam = [];
    },

    /**
     * Gives a texture the picture of a file as soon as the browser has read it.
     * @param {(width?: number, height?: number) => void} done without numbers: it is no picture
     */
    load_picture: (id, data, done) => loadPicture(id, async () => (typeof data === "string" ? encodeByteText(data) : data), done),
    /** The same with a picture from the Internet, or an address that has the picture in it. */
    load_address: (id, address, done) => loadPicture(id, () => loadAddress(address), done),
    /**
     * Draws the picture of a texture into a target, as a page of a browser with this picture in it: the rest stays transparent.
     * @param {boolean} isSmooth false: with sharp pixels
     */
    place_picture(target, id, x, y, width, height, isSmooth) {
      const material = new Material("picture", "UnlitGeneric");
      material.set("$basetexture", textures[id]);
      renderer.pushTarget(textures[target]);
      renderer.startPlane();
      renderer.clear([0, 0, 0, 0]);
      for (const kind of ["mag", "min"]) renderer.pushFilter(kind, isSmooth ? 2 : 1);
      renderer.drawRect(x, y, width, height, [255, 255, 255, 255], material);
      for (const kind of ["mag", "min"]) renderer.popFilter(kind);
      renderer.endCamera();
      renderer.popTarget();
    }
  };
}
