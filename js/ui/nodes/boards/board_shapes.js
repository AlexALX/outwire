// js/ui/nodes/boards/board_shapes.js
// Colors and pictures of boards. The pictures are pixels and not drawn by CSS or as SVG: the browser would draw them again
// for every step of a canvas that is moved.

/** Colors to choose from, any other one is possible too. */
export const BOARD_COLORS = Object.freeze(["#2f7a4d", "#2b5f96", "#8a2f3a", "#7a5a2f", "#5b3f8c", "#4a4d57", "#2a2c33"]);

const SHARPNESS = 2; // pixels of a picture for one of the canvas, which can also be zoomed in

/** Draws a picture of this size and returns its address. */
function drawTile(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width * SHARPNESS;
  canvas.height = height * SHARPNESS;
  const ctx = canvas.getContext("2d");
  ctx.scale(SHARPNESS, SHARPNESS);
  draw(ctx);
  return canvas.toDataURL();
}

// Lines of a circuit board with the holes at their ends, for a tile of 180 x 140 that has nothing at its edges
const TRACES = "M16,24H52L70,42V78M16,38H46L58,50V96L70,108H96M100,16V34L116,50H160M112,16V30L122,40H152M24,120V98L38,84"
  + "M130,124V92L146,76H166M88,60V84L104,100";
const HOLES = [
  [12, 24], [70, 82], [12, 38], [100, 108], [100, 12], [164, 50], [112, 12], [156, 40], [24, 124], [41, 81], [130, 128],
  [170, 76], [88, 56], [107, 103]
];
const TRACES_SCALE = 1.5;

/** The size of a tile is that of .board--pcb in nodes.css. */
export const drawTraces = () => drawTile(270, 210, (ctx) => {
  ctx.scale(TRACES_SCALE, TRACES_SCALE);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
  ctx.lineWidth = 1.6;
  const path = new Path2D(TRACES);
  for (const [x, y] of HOLES) {
    path.moveTo(x + 4, y);
    path.arc(x, y, 4, 0, 2 * Math.PI);
  }
  ctx.stroke(path); // all at once, or the lines would be brighter where they cross
});

/** The size of a tile is that of .board--metal in nodes.css. */
export const drawBrushedMetal = () => drawTile(16, 200, (ctx) => {
  for (let y = 0; y < 200; y++) {
    const shade = Math.abs(Math.sin(y * 12.9898) * 43758.5453) % 1; // looks random, and is always the same
    ctx.fillStyle = `rgba(255, 255, 255, ${(shade * 0.07).toFixed(3)})`;
    ctx.fillRect(0, y, 16, 1);
  }
});
