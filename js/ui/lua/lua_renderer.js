// js/ui/lua/lua_renderer.js
// What draws the pictures of Lua addons on the page, Starfall and the EGP of Wiremod: the options "createRenderer" and "readPicture" of LuaAddon.

import { createCanvasPainter } from "../../glua/render/text.js";
import { Renderer } from "../../glua/render/renderer.js";
import { createWebGlDevice } from "../../glua/render/webgl_device.js";

function createCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Without WebGL 2 scripts run, but nothing is to be seen.
 * @param {{ getScreenSize?: () => number[] }} [options] the size of the screen of the game
 */
export function createRenderer(options = {}) {
  const device = createWebGlDevice({ createCanvas, onRestore: () => renderer.forget() });
  const renderer = new Renderer({ device, painter: device && createCanvasPainter(createCanvas), ...options });
  return renderer;
}

export const readPicture = (bytes) => createImageBitmap(new Blob([bytes]), { premultiplyAlpha: "none" });
