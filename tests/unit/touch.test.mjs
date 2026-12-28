// Fingers on the pages: two of them zoom the canvas wherever they are, one moves it, and a tap is for what is below it. What a narrow
// page shows.
import test from "node:test";
import assert from "node:assert/strict";
import { createPressEvents } from "../../js/entities/press_events.js";
import { NARROW, ViewSettings } from "../../js/ui/nodes/page/view_settings.js";

class FakePointerEvent extends Event {
  constructor(type, { pointerId = 1, pointerType = "touch", clientX = 0, clientY = 0, button = 0, ...options } = {}) {
    super(type, { cancelable: true, ...options });
    Object.assign(this, { pointerId, pointerType, clientX, clientY, button });
  }
}
globalThis.window = new EventTarget();
globalThis.PointerEvent = FakePointerEvent;
const { CanvasZoom } = await import("../../js/ui/nodes/canvas/canvas_zoom.js");
const { attachContextMenu } = await import("../../js/ui/common/context_menu.js");
const { isNearPress } = await import("../../js/ui/common/pointers.js");
const { TapWatch } = await import("../../js/ui/nodes/canvas/selection_frame.js");

/** A canvas with cards, whose fingers are events of these elements. */
function createCanvas() {
  const container = new EventTarget();
  const zooms = [], received = [];
  const zoom = new CanvasZoom();
  zoom.initialize(container, { getBoundingClientRect: () => ({ left: 0, top: 0 }) }, (delta) => zooms.push(delta));
  container.addEventListener("pointerdown", (e) => received.push(e.pointerId));
  const createCard = (isButton = false) => {
    const cancelled = [];
    const card = {
      isConnected: true, cancelled,
      closest: () => (isButton ? card : null),
      dispatchEvent: (e) => {
        cancelled.push(e.pointerId);
        window.dispatchEvent(new FakePointerEvent(e.type, e));
      }
    };
    return card;
  };
  const press = (pointerId, target, clientX, clientY, pointerType = "touch") => {
    const event = new FakePointerEvent("pointerdown", { pointerId, pointerType, clientX, clientY });
    Object.defineProperty(event, "target", { get: () => target });
    container.dispatchEvent(event);
  };
  const send = (type, pointerId, clientX = 0, clientY = 0) => window.dispatchEvent(new FakePointerEvent(type, { pointerId, clientX, clientY }));
  return { zoom, zooms, received, createCard, press, send };
}

test("two fingers zoom the canvas, also on cards, and the first one lets go of its card", () => {
  const { zoom, zooms, received, createCard, press, send } = createCanvas();
  const card = createCard(), other = createCard();
  press(1, card, 100, 100);
  assert.equal(zoom.isTranslating(), false);
  press(2, other, 200, 100);
  assert.equal(zoom.isTranslating(), true);
  assert.deepEqual(card.cancelled, [1]);
  assert.deepEqual(received, [1], "nobody else gets the second finger");

  send("pointermove", 2, 200, 100);
  send("pointermove", 2, 300, 100);
  assert.deepEqual(zooms, [1], "twice as far apart");

  press(3, card, 0, 0);
  assert.deepEqual(received, [1], "a third one does nothing");
  send("pointerup", 2);
  assert.equal(zoom.isTranslating(), false);
  send("pointermove", 1, 500, 500);
  assert.equal(zooms.length, 1);
  send("pointerup", 1);
  assert.deepEqual(zoom.pointers, []);
});

test("two buttons can be pressed at once, and a mouse is no finger", () => {
  const { zoom, received, createCard, press } = createCanvas();
  const button = createCard(true);
  press(7, createCard(), 0, 0, "mouse");
  assert.deepEqual(zoom.pointers, []);
  press(1, button, 100, 100);
  press(2, createCard(true), 200, 100);
  assert.equal(zoom.isTranslating(), false);
  assert.deepEqual(button.cancelled, []);
  assert.deepEqual(received, [7, 1, 2]);
});

test("a finger that stays opens the menu, once, and is no tap any more", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const el = new EventTarget();
  const opened = [], cancelled = [];
  let hasMenu = true;
  const button = { closest: () => button };
  const card = { isConnected: true, closest: () => null, dispatchEvent: (e) => cancelled.push(e.type) };
  el.contains = () => true;
  attachContextMenu(el, (target, place, isFinger) => {
    if (hasMenu) opened.push([target === card, place.x, isFinger]);
    return hasMenu;
  });
  const send = (type, props = {}, target = card, to = window) => {
    const event = new FakePointerEvent(type, { clientX: 50, ...props });
    event.isPrimary = props.isPrimary ?? true;
    Object.defineProperty(event, "target", { get: () => target });
    to.dispatchEvent(event);
    return event;
  };

  send("pointerdown");
  t.mock.timers.tick(499);
  assert.deepEqual(opened, []);
  t.mock.timers.tick(1);
  assert.deepEqual(opened.splice(0), [[true, 50, true]]);
  assert.deepEqual(cancelled.splice(0), ["pointercancel"]);
  assert.equal(send("contextmenu", {}, card, el).defaultPrevented, true); // some browsers send it too
  assert.deepEqual(opened, []);
  send("pointerup");
  assert.equal(send("click").defaultPrevented, true, "the menu is below the finger now");

  send("pointerdown"); // a tap in the menu
  send("pointerup");
  assert.equal(send("click").defaultPrevented, false);
  for (const end of ["pointerup", "pointercancel"]) {
    send("pointerdown");
    send(end);
    t.mock.timers.tick(1000);
  }
  send("pointerdown");
  send("pointermove", { clientX: 80 });
  t.mock.timers.tick(1000);
  send("pointerdown"); // two fingers
  send("pointerdown", { pointerId: 2, isPrimary: false });
  t.mock.timers.tick(1000);
  send("pointerdown", {}, button); // it is held down
  t.mock.timers.tick(1000);
  send("pointerdown", { pointerType: "mouse" });
  t.mock.timers.tick(1000);
  assert.deepEqual(opened, []);

  assert.equal(send("contextmenu", {}, card, el).defaultPrevented, true);
  assert.deepEqual(opened.splice(0), [[true, 50, false]]);
  hasMenu = false;
  assert.equal(send("contextmenu", {}, card, el).defaultPrevented, false, "the mouse gets the menu of the browser");
  hasMenu = true;
  send("pointerdown"); // the event of the browser may be the first one
  send("contextmenu", {}, card, el);
  t.mock.timers.tick(1000);
  assert.deepEqual(opened.splice(0), [[true, 50, true]]);
  hasMenu = false;
  cancelled.length = 0;
  send("pointerdown");
  t.mock.timers.tick(1000);
  assert.deepEqual(cancelled, []);
});

test("a tap may move a bit more than a click", () => {
  const press = { clientX: 0, clientY: 0 };
  assert.equal(isNearPress({ ...press, pointerType: "mouse" }, { clientX: 6, clientY: 0 }), false);
  assert.equal(isNearPress({ ...press, pointerType: "touch" }, { clientX: 6, clientY: 0 }), true);
  assert.equal(isNearPress({ ...press, pointerType: "touch" }, { clientX: 8, clientY: 8 }), false);
});

test("a finger that has moved or was taken away is no tap", () => {
  const taps = new TapWatch();
  let count = 0;
  const send = (type, clientX, pointerId = 1) => window.dispatchEvent(new FakePointerEvent(type, { pointerId, clientX }));
  const press = () => taps.await(new FakePointerEvent("pointerdown", { clientX: 50 }), () => { count += 1; });
  press();
  send("pointerup", 50, 2); // another finger
  send("pointerup", 53);
  send("pointerup", 53);
  assert.equal(count, 1);
  press();
  send("pointermove", 90);
  send("pointermove", 50);
  send("pointerup", 50);
  press();
  send("pointercancel", 50);
  send("pointerup", 50);
  assert.equal(count, 1);
});

test("a mouse presses a screen at once, a finger with a tap", () => {
  const presses = [];
  const events = createPressEvents((e, { entity }) => presses.push([e.type, entity]));
  const send = (type, props) => {
    const event = { type, button: 0, pointerId: 1, clientX: 0, clientY: 0, isStopped: false, isPrevented: false, ...props };
    event.stopPropagation = () => { event.isStopped = true; };
    event.preventDefault = () => { event.isPrevented = true; };
    events[type](event, { entity: "screen" });
    return event;
  };
  assert.equal(send("pointerdown", { pointerType: "mouse" }).isStopped, true);
  send("pointerup", { pointerType: "mouse" });
  assert.deepEqual(presses.splice(0), [["pointerdown", "screen"]]);

  const finger = { pointerType: "touch" };
  const down = send("pointerdown", finger);
  assert.equal(down.isStopped, false, "the canvas has to get it");
  assert.equal(down.isPrevented, true);
  assert.deepEqual(presses, []);
  send("pointerup", finger);
  assert.deepEqual(presses.splice(0), [["pointerup", "screen"]]);
  const click = () => {
    const event = new Event("click", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.deepEqual([click(), click()], [true, false], "only the click of this tap is for nobody");

  send("pointerdown", finger);
  send("pointerup", { ...finger, clientX: 40 });
  send("pointerdown", finger);
  send("pointercancel", finger);
  send("pointerup", finger);
  assert.deepEqual(presses, []);
});

test("a narrow page starts with closed panels, opens one big one at a time and forgets them", (t) => {
  const saved = new Map();
  globalThis.localStorage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, text) => saved.set(key, text) };
  t.after(() => { delete globalThis.localStorage; });
  const settings = new ViewSettings();
  const getOpen = () => ["library", "map", "inspector", "status"].filter((key) => settings.get(key));
  const usual = getOpen();
  let calls = 0;
  settings.watch(() => { calls += 1; });

  settings.setNarrow(true);
  assert.equal(calls, 2);
  assert.deepEqual(getOpen(), []);
  settings.toggle("map");
  settings.toggle("library");
  assert.deepEqual(getOpen(), ["library", "map"]);
  settings.set({ inspector: true, cardText: "l" });
  assert.deepEqual(getOpen(), ["map", "inspector"]);
  assert.equal(settings.get("cardText"), "l");

  settings.setNarrow(false);
  assert.deepEqual(getOpen(), usual);
  assert.equal(new ViewSettings().get("inspector"), true);
  assert.equal(new ViewSettings().get("cardText"), "l");
  assert.match(NARROW, /pointer: coarse/);
});
