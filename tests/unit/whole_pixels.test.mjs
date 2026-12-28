import test from "node:test";
import assert from "node:assert/strict";
import { showAtWholePixels, toWholePixels } from "../../js/ui/nodes/canvas/whole_pixels.js";

test("lengths become whole pixels of the screen, not of the page", () => {
  assert.equal(toWholePixels(10.4, 1), 10);
  assert.equal(toWholePixels(-10.6, 1), -11);
  for (const ratio of [1.1, 1.25, 1.5, 2.25]) {
    for (const length of [0, 7, 33.3, -120.7]) {
      const shown = toWholePixels(length, ratio) * ratio;
      assert.ok(Math.abs(shown - Math.round(shown)) < 1e-9, `${length} at ${ratio}`);
      assert.ok(Math.abs(shown - length * ratio) <= 0.5 + 1e-9, "the nearest one");
    }
  }
});

test("the canvas is shown at whole pixels, but small steps do not get lost", (t) => {
  const before = globalThis.devicePixelRatio;
  globalThis.devicePixelRatio = 1.25;
  t.after(() => { globalThis.devicePixelRatio = before; });
  const holder = { style: {} };
  const area = { content: { holder }, transform: { x: 0, y: 0, k: 1.1 }, update() {} };
  const getShown = () => holder.style.transform.match(/-?[\d.]+/g).map(Number);

  showAtWholePixels(area);
  assert.deepEqual(getShown(), [0, 0, 1.1]);

  for (let i = 0; i < 10; i++) {
    area.transform.x += 0.3;
    area.transform.y -= 1;
    area.update();
    const [x, y] = getShown();
    for (const place of [x, y]) assert.ok(Math.abs(place * 1.25 - Math.round(place * 1.25)) < 1e-9);
    assert.ok(Math.abs(x - area.transform.x) <= 0.4 + 1e-9 && Math.abs(y - area.transform.y) <= 0.4 + 1e-9);
  }
  assert.ok(Math.abs(area.transform.x - 3) < 1e-9, "the exact place stays");
  assert.deepEqual(getShown(), [3.2, -9.6, 1.1]);
});
