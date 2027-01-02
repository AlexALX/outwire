// What Starfall draws, js/glua/render/: the places, the state and what gets to the graphics card together. The card itself is only noted here.
import test from "node:test";
import assert from "node:assert/strict";
import { Texture } from "../../js/glua/render/materials.js";
import { Renderer, VERTEX_SIZE } from "../../js/glua/render/renderer.js";

const RED = [255, 0, 0, 255], BLUE = [0, 0, 255, 255];

function start() {
  const calls = [], shown = [];
  const note = (name) => (...args) => void calls.push([name, ...args]);
  const device = Object.fromEntries(["writePicture", "remove", "createMesh", "drawMesh", "removeMesh", "clear", "blur"].map((name) => [name, note(name)]));
  device.draw = (batch, vertices) => {
    const points = [];
    for (let i = 0; i < vertices.length; i += VERTEX_SIZE) points.push([...vertices.slice(i, i + VERTEX_SIZE)]);
    calls.push(["draw", batch, points]);
  };
  device.show = (target, canvas) => shown.push([target, canvas]);
  const renderer = new Renderer({ device });
  const target = new Texture("picture", 512, 512, { isTarget: true });
  renderer.pushTarget(target);
  renderer.startPlane();
  const draws = () => {
    renderer.flush();
    return calls.splice(0).filter(([name]) => name === "draw").map(([, batch, points]) => ({ batch, points }));
  };
  return { renderer, target, calls, shown, draws };
}

/** Left, top, right and bottom of vertices, in pixels of a view. */
function getBounds(points, width = 512, height = 512) {
  const x = points.map(([value, , , w]) => Math.round(((value / w + 1) / 2) * width));
  const y = points.map(([, value, , w]) => Math.round(((value / w + 1) / 2) * height));
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
}

test("rectangles are where they have to be, and those with the same look go together", () => {
  const { renderer, target, draws } = start();
  renderer.drawRect(10, 20, 30, 40, RED);
  renderer.drawRect(100, 100, 50, 50, BLUE);
  const [{ batch, points }, ...others] = draws();
  assert.deepEqual([others.length, batch.target, points.length], [0, target, 12]);
  assert.deepEqual([getBounds(points.slice(0, 6)), getBounds(points.slice(6))], [[10, 20, 40, 60], [100, 100, 150, 150]]);
  assert.deepEqual([points[0].slice(6), points[6].slice(6)], [[1, 0, 0, 1], [0, 0, 1, 1]]);
});

test("another state or another target is another call, in the right order", () => {
  const { renderer, target, draws } = start();
  const other = new Texture("other", 64, 64, { isTarget: true });
  renderer.drawRect(0, 0, 1, 1, RED);
  renderer.set("scissor", { x: 0, y: 0, width: 5, height: 5 });
  renderer.drawRect(0, 0, 1, 1, RED);
  renderer.pushTarget(other);
  renderer.drawRect(0, 0, 1, 1, RED);
  renderer.popTarget();
  renderer.drawRect(0, 0, 1, 1, RED);
  const found = draws();
  assert.deepEqual(found.map(({ batch }) => batch.target), [target, target, other, target]);
  assert.deepEqual(found.map(({ batch }) => Boolean(batch.scissor)), [false, true, true, true]);
});

test("a picture that is made of cleared pixels is one call", () => {
  const { renderer, draws } = start();
  for (let i = 0; i < 1000; i += 1) {
    renderer.setView(i % 32, Math.floor(i / 32), 1, 1);
    renderer.clear([i % 256, 0, 0, 255]);
  }
  const found = draws();
  assert.deepEqual([found.length, found[0].points.length], [1, 6000]);
  assert.deepEqual(getBounds(found[0].points), [0, 0, 32, 32]);
});

test("matrices are inside of each other, and a camera has its own part of the picture", () => {
  const { renderer, draws } = start();
  const move = (x, y) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, 0, 0, 0, 0, 1];
  renderer.pushModel(move(100, 0), true);
  renderer.pushModel(move(0, 50), true);
  renderer.drawRect(0, 0, 10, 10, RED);
  renderer.popModel();
  renderer.popModel();
  assert.deepEqual(getBounds(draws()[0].points), [100, 50, 110, 60]);
  const whole = renderer.view;
  renderer.useViewForCamera(10, 20, 100, 100);
  renderer.startCamera({ origin: [0, 0, 0], angles: [0, 0, 0], fov: 90 });
  assert.deepEqual(renderer.view, { x: 10, y: 20, width: 100, height: 100 });
  // Forward is x, left is y, up is z
  const { x, y, isVisible } = renderer.toView([10, 0, 0]);
  assert.deepEqual([Math.round(x), Math.round(y), isVisible], [50, 50, true]);
  assert.ok(renderer.toView([10, 5, 0]).x < 50 && renderer.toView([10, 0, 5]).y < 50 && !renderer.toView([-10, 0, 0]).isVisible);
  renderer.endCamera();
  assert.deepEqual(renderer.view, whole);
  renderer.drawRect(0, 0, 10, 10, RED);
  assert.deepEqual(getBounds(draws()[0].points), [0, 0, 10, 10]);
});

test("what a script pushes again and again is an error, and nothing is drawn without a graphics card", () => {
  const { renderer } = start();
  assert.throws(() => {
    for (let i = 0; i < 100; i += 1) renderer.pushTarget(null);
  }, /never popped/);
  const blind = new Renderer();
  blind.pushTarget(new Texture("picture", 8, 8, { isTarget: true }));
  blind.startPlane();
  blind.drawRect(0, 0, 1, 1, RED);
  blind.clear(RED, true, 0);
  blind.flush();
  blind.endCamera();
});
