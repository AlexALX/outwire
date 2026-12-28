// Cards outside of the part of the canvas that can be seen: they are hidden there, and their values wait.
import test from "node:test";
import assert from "node:assert/strict";
import { OffScreenCards } from "../../js/ui/nodes/canvas/off_screen_cards.js";
import { ReteWorldView } from "../../js/ui/nodes/rete_adapter.js";

globalThis.cancelAnimationFrame = () => {};

function createCard(width = 200, height = 100) {
  const classes = new Set();
  const classList = { toggle: (name, isOn) => (isOn ? classes.add(name) : classes.delete(name)), contains: (name) => classes.has(name) };
  return { offsetWidth: width, offsetHeight: height, classList, get isOff() { return classes.has("is-off-screen"); } };
}

/** Cards at places of the canvas, null: inside of another card. */
function createCards(places) {
  const cards = new Map(), positions = new Map();
  for (const [id, place] of Object.entries(places)) {
    cards.set(id, createCard());
    positions.set(id, place && { x: place[0], y: place[1] });
  }
  const area = { x: 0, y: 0, width: 1000, height: 800 };
  const inUse = new Set();
  const offScreen = new OffScreenCards({
    getCards: () => cards, getPosition: (id) => positions.get(id), getArea: () => area, isInUse: (el) => inUse.has(el)
  });
  const getHidden = () => [...cards].filter(([, el]) => el.isOff).map(([id]) => id);
  return { cards, positions, area, inUse, offScreen, getHidden };
}

test("only cards that are far enough outside are hidden, and those that come back are named", () => {
  const { cards, area, offScreen, getHidden } = createCards({
    inside: [400, 300], edge: [-199, 0], beside: [1050, 0], left: [-301, 0], right: [1101, 0], above: [0, -201], below: [0, 901]
  });
  assert.deepEqual(offScreen.update(), []);
  assert.deepEqual(getHidden(), [], "nobody knows their sizes yet");
  assert.equal(offScreen.measure(), true);
  assert.deepEqual(offScreen.update(), []);
  assert.deepEqual(getHidden(), ["left", "right", "above", "below"]);
  assert.equal(offScreen.isHidden(cards.get("left")), true);
  assert.equal(offScreen.isHidden(cards.get("inside")), false);
  assert.equal(offScreen.isHidden(undefined), false);

  area.x = 200;
  assert.deepEqual(offScreen.update(), ["right"]);
  assert.deepEqual(getHidden(), ["edge", "left", "above", "below"]);
  area.width = 0; // the page is not laid out
  assert.deepEqual(offScreen.update(), []);
  assert.deepEqual(getHidden(), ["edge", "left", "above", "below"]);
});

test("a card that grows into the screen is shown, and only other sizes are changes", () => {
  const { cards, offScreen, getHidden } = createCards({ card: [-400, 0] });
  offScreen.measure();
  offScreen.update();
  assert.deepEqual(getHidden(), ["card"]);
  assert.equal(offScreen.measure(), false);
  cards.get("card").offsetWidth = 350;
  assert.equal(offScreen.measure(), true);
  assert.deepEqual(getHidden(), ["card"]);
  assert.deepEqual(offScreen.update(), ["card"]);
  assert.deepEqual(getHidden(), []);
});

test("cards in the hand stay, parts of other cards are hidden by those, and a card that comes back is a new one", () => {
  const { cards, positions, inUse, offScreen, getHidden } = createCards({ held: [5000, 0], part: null, disc: [5000, 0] });
  inUse.add(cards.get("held"));
  offScreen.measure();
  offScreen.update();
  assert.deepEqual(getHidden(), ["disc"]);
  inUse.clear();
  offScreen.update();
  assert.deepEqual(getHidden(), ["held", "disc"]);
  inUse.add(cards.get("held")); // a hidden one does not come back for that
  positions.set("disc", null); // it went into a drive
  assert.deepEqual(offScreen.update(), ["disc"]);
  assert.deepEqual(getHidden(), ["held"]);

  positions.set("held", { x: 0, y: 0 });
  cards.set("held", createCard());
  assert.deepEqual(offScreen.update(), []);
  assert.equal(offScreen.isHidden(cards.get("held")), false);
});

/** A view that only counts what it does for the values of ticks. */
function createView(count, hidden, props = {}) {
  const entities = new Map(Array.from({ length: count }, (_, i) => [`e${i}`, { id: `e${i}` }]));
  const done = { cards: [], wires: 0, edges: 0 };
  const view = Object.assign(Object.create(ReteWorldView.prototype), {
    world: { entities, wires: new Map() },
    cardEls: new Map([...entities.keys()].map((id) => [id, id])),
    _readouts: new Map(entities),
    _readoutsTurn: 0,
    _boardDocks: { getFixedIds: () => { done.edges += 1; return new Set(); } },
    _offScreenCards: { isHidden: (id) => hidden.includes(id), measure: () => false },
    _refreshCard: (id) => { done.cards.push(id); return false; },
    redrawWires: () => { done.wires += 1; },
    _showWires() {},
    ...props
  });
  view._mirrors = view._createMirrors();
  return { view, done };
}

test("values of hidden cards are shown in turns, and the wires are only measured if a card has changed", () => {
  const hidden = Array.from({ length: 40 }, (_, i) => `e${i + 2}`);
  const { view, done } = createView(42, hidden);
  const times = new Map();
  for (let i = 0; i < 20; i++) {
    done.cards.length = 0;
    view._refreshValues();
    assert.ok(done.cards.includes("e0") && done.cards.includes("e1"));
    assert.ok(done.cards.length <= 5, "not all at once");
    for (const id of done.cards) times.set(id, (times.get(id) ?? 0) + 1);
  }
  assert.deepEqual([times.get("e0"), times.size], [20, 42]);
  assert.ok(hidden.every((id) => times.get(id) === 1));
  assert.deepEqual([done.wires, done.edges], [1, 1]);

  done.cards.length = 0;
  view.refreshReadouts();
  assert.equal(done.cards.length, 42, "after a change all of them at once");

  for (const props of [{ _refreshCard: (id) => id === "e0" }, { _offScreenCards: { isHidden: () => false, measure: () => true } }]) {
    const other = createView(2, [], props);
    other.view._refreshValues();
    assert.equal(other.done.wires, 1);
  }
});

test("a picture that is shown elsewhere is painted there with every refresh, and then on its card again", () => {
  const createSlot = () => ({
    dataset: {}, els: [], get firstChild() { return this.els[0]; }, append(el) { this.els.push(el); }, replaceChildren(...els) { this.els = els; }
  });
  const { view, done } = createView(42, ["e41"]);
  const entity = Object.assign(view.world.entities.get("e41"), { renderCardPreview: () => ({ previewKey: "a" }) });
  const card = createSlot(), big = createSlot();
  const isElsewhere = { classList: { toggle(name, isOn) { this[name] = isOn; } } };
  let made = 0;
  view._readouts.set("e41", { el: isElsewhere, previewSlot: card });
  view._buildPreviewEl = () => `picture ${++made}`;
  view._refreshCard = (id) => { done.cards.push(id); if (id === "e41") view._refreshPreview(entity, view._readouts.get(id)); return false; };
  view.refreshReadouts();
  assert.deepEqual([card.els, big.els], [["picture 1"], []]);

  const putBack = view.showPictureIn("e41", big);
  assert.deepEqual([card.els, big.els], [["picture 1"], ["picture 2"]], "the card keeps its size");
  assert.equal(isElsewhere.classList["is-in-window"], true);
  done.cards.length = 0;
  view._refreshValues();
  view._refreshValues();
  assert.equal(done.cards.filter((id) => id === "e41").length, 2, "also if the card is off the screen");
  card.els = []; // it was made again
  view.refreshReadouts();
  assert.deepEqual([card.els, big.els], [["picture 3"], ["picture 2"]]);

  const scene = createSlot();
  const leaveScene = view.showPictureIn("e41", scene);
  assert.deepEqual([scene.els, big.els], [["picture 4"], ["picture 2"]], "the newest place gets it");
  leaveScene();
  assert.deepEqual(big.els, ["picture 5"]);
  putBack();
  assert.deepEqual(card.els, ["picture 6"]);
  assert.equal(isElsewhere.classList["is-in-window"], false);
});

test("the text of a value is that of the card, or the newest one if the card is hidden or does not show the port", () => {
  const hidden = [];
  const { view } = createView(1, hidden);
  const entity = Object.assign(view.world.entities.get("e0"), { inputs: new Map(), outputs: new Map([["Out", { value: 5 }], ["Other", { value: 7 }]]) });
  view._readouts.set("e0", { getText: (side, name) => (name === "Out" ? "4" : undefined) });
  assert.equal(view._getPortText(entity, "out", "Out"), "4");
  assert.equal(view._getPortText(entity, "out", "Other"), "7");
  assert.equal(view._getPortText(entity, "in", "Out"), undefined);
  assert.equal(view._getPortText(undefined, "in", "Out"), undefined);
  hidden.push("e0");
  assert.equal(view._getPortText(entity, "out", "Out"), "5");
});

test("a port keeps its place until it really moves, as browsers measure it a bit differently each time", () => {
  let left = 100;
  const dot = { getBoundingClientRect: () => ({ left, top: 50, width: 10, height: 10 }) };
  const view = Object.assign(Object.create(ReteWorldView.prototype), {
    _readouts: new Map([["e", { getDot: () => dot }]]), _portPlaces: new WeakMap(), _getZoom: () => 0.5
  });
  const getPlace = () => view._getPortCenter("e", "out", "Out", (x, y) => ({ x: x * 2, y: y * 2 }));
  const first = getPlace();
  assert.deepEqual(first, { x: 210, y: 110 });
  first.direction = 1; // whoever gets it may write into it
  left = 100.02;
  assert.deepEqual(getPlace(), { x: 210, y: 110 });
  left = 100.04;
  assert.deepEqual(getPlace(), { x: 210, y: 110 });
  left = 100.06;
  assert.notEqual(getPlace().x, 210);
});
