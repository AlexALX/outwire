// What the canvas shows after a blueprint was opened, on a page of the same size and on others.
import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprintCamera } from "../../js/circuit/blueprint.js";
import { Viewport } from "../../js/ui/nodes/canvas/viewport.js";
import { ReteWorldView } from "../../js/ui/nodes/rete_adapter.js";

const DESKTOP = { clientWidth: 1200, clientHeight: 800 }, PHONE = { clientWidth: 390, clientHeight: 700 };
const card = (x, y) => ({ x, y, width: 230, height: 100 });

/** A canvas where that of a blueprint has already been put, as importBlueprint() does it. */
function createPage(container, boxes, { x, y, k } = { x: 0, y: 0, k: 1 }, coveredWidth = 0) {
  const transform = { x, y, k };
  const area = {
    transform,
    translate: async (newX, newY) => { Object.assign(transform, { x: newX, y: newY }); },
    zoom: async (zoom, dx, dy) => { Object.assign(transform, { k: zoom, x: transform.x + dx, y: transform.y + dy }); }
  };
  const view = Object.assign(Object.create(ReteWorldView.prototype), { area: { area, container }, coveredWidth, getBoxes: () => boxes });
  const isSeen = (box) => {
    const seen = view.getViewportWorldRect();
    return box.x >= seen.x && box.y >= seen.y && box.x + box.width <= seen.x + seen.width && box.y + box.height <= seen.y + seen.height;
  };
  return { view, transform, viewport: new Viewport(view), getSeen: () => boxes.map(isSeen) };
}

const boxes = [card(1000, 500), card(1800, 900), card(9000, 9000)];
const saved = { x: -900, y: -400, k: 1 };

test("a circuit is shown as it was saved on a page of the same size", async () => {
  const camera = exportBlueprintCamera(createPage(DESKTOP, boxes, saved).view);
  assert.deepEqual(camera, { ...saved, seen: { x: 900, y: 400, width: 1200, height: 800 } });
  const same = createPage(DESKTOP, boxes, camera);
  await same.viewport.showSaved(camera);
  assert.deepEqual(same.transform, saved);

  const withLibrary = createPage(DESKTOP, boxes, camera, 240);
  await withLibrary.viewport.showSaved(camera);
  assert.deepEqual(withLibrary.transform, { ...saved, x: saved.x + 120 }, "in the middle of what is not below it");
});

test("a phone shows the cards that could be seen on a big page", async () => {
  const camera = exportBlueprintCamera(createPage(DESKTOP, boxes, saved).view);
  const phone = createPage(PHONE, boxes, camera);
  assert.deepEqual(phone.getSeen(), [true, false, false], "the same transform is another place there");
  await phone.viewport.showSaved(camera);
  assert.deepEqual(phone.getSeen(), [true, true, false]);

  const single = [card(1850, 1000)]; // at the edge of the big page
  const other = createPage(PHONE, single, camera);
  await other.viewport.showSaved(camera);
  assert.deepEqual([other.getSeen(), other.transform.k], [[true], 1], "not bigger than it was");
});

test("the place of a circuit is known before its cards are there, and they do not move it any more", async () => {
  const camera = exportBlueprintCamera(createPage(DESKTOP, boxes, saved).view);
  for (const container of [DESKTOP, PHONE]) {
    const cards = [], page = createPage(container, cards, camera, 40), content = { x: 1000, y: 500, width: 8230, height: 8600 };
    await page.viewport.showSaved(camera, content);
    const { x, y, k } = page.transform;
    cards.push(...boxes);
    await page.viewport.showSaved(camera);
    assert.deepEqual(page.transform, { x, y, k });
  }
});

test("the canvas gets smaller for a new part that has no room, and never bigger", async () => {
  const big = { x: 3000, y: 2000, width: 3000, height: 1000 };
  const page = createPage(DESKTOP, [big], saved);
  await page.viewport.showNew(big);
  assert.deepEqual([page.getSeen(), page.transform.k < 1], [[true], true]);

  const small = createPage(DESKTOP, [card(5000, 5000)], { x: 0, y: 0, k: 0.5 });
  await small.viewport.showNew(card(5000, 5000));
  assert.deepEqual([small.getSeen(), small.transform.k], [[true], 0.5]);
  const { x, y } = small.transform;
  await small.viewport.showNew(card(5000, 5000));
  assert.deepEqual([small.transform.x, small.transform.y], [x, y], "it can be seen already");
});

test("everything is shown if a file does not say what could be seen, and if there was nothing", async () => {
  const near = boxes.slice(0, 2);
  const nothing = { x: 5000, y: 0, k: 1, seen: { x: -5000, y: 0, width: 1200, height: 800 } };
  for (const container of [DESKTOP, PHONE]) {
    for (const camera of [saved, nothing, null]) { // null: a part
      const page = createPage(container, near, camera ?? undefined);
      await page.viewport.showSaved(camera);
      assert.deepEqual(page.getSeen(), [true, true]);
    }
  }
});
