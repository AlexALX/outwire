// js/libs/cd/disc_view.js
// A CD Disk seen from above on a square canvas, optionally with a magnifier.

import { DiscTextureCache, LensPicture, drawDisc, drawLens, pickSector } from "./surface.js";

const MARGIN = 6;

export class DiscView {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ lens?: boolean, onPick?: (spot: { track: number, sector: number }) => void }} [options]
   *   onPick: a sector was clicked
   */
  constructor(canvas, { lens = false, onPick = null } = {}) {
    this.canvas = canvas;
    this.textures = new DiscTextureCache();
    this.lens = new LensPicture();
    this.hover = null; // { x, y } of the cursor
    if (!lens) return;
    canvas.addEventListener("pointermove", (e) => {
      this.hover = { x: e.offsetX, y: e.offsetY };
      if (onPick) canvas.style.cursor = this.pickSector(e.offsetX, e.offsetY) ? "pointer" : "";
      this.draw(this.disc);
    });
    canvas.addEventListener("pointerleave", () => {
      this.hover = null;
      this.draw(this.disc);
    });
    if (!onPick) return;
    canvas.addEventListener("click", (e) => {
      const spot = this.pickSector(e.offsetX, e.offsetY);
      if (spot) onPick(spot);
    });
  }

  /** The sector { track, sector } at a point of the canvas, or null. */
  pickSector(x, y) {
    const { disc } = this;
    const middle = this.canvas.clientWidth / 2;
    if (!disc || !middle) return null;
    const scale = (middle - MARGIN) / disc.geometry.radius;
    return pickSector(disc, (x - middle) / scale, (y - middle) / scale, 0);
  }

  /** @param {object} disc { geometry, memory, color } or a CD Disk entity */
  draw(disc, pixelRatio = Math.min(2, window.devicePixelRatio || 1)) {
    this.disc = disc;
    const { canvas, hover } = this;
    const width = canvas.clientWidth;
    if (!disc || !width) return;
    const pixels = Math.round(width * pixelRatio);
    if (canvas.width !== pixels || canvas.height !== pixels) {
      canvas.width = pixels;
      canvas.height = pixels;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, width, width);
    const middle = width / 2;
    const scale = (middle - MARGIN) / disc.geometry.radius;
    const common = { disc, scale, pixelRatio, rotation: 0 };
    const texture = this.textures.get(disc, scale * pixelRatio, pixelRatio);
    drawDisc(ctx, { ...common, texture, x: middle, y: middle, box: [0, 0, width, width] });
    if (!hover) return;
    drawLens(ctx, {
      ...common,
      picture: this.lens,
      ...hover,
      dx: hover.x - middle,
      dy: hover.y - middle,
      width
    });
  }
}
