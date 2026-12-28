// What a card shows, and that it leaves alone what has not changed.
import test from "node:test";
import assert from "node:assert/strict";
import { CardReadouts } from "../../js/ui/nodes/canvas/card_readouts.js";
import { getCardColor } from "../../js/ui/nodes/component_kinds.js";

let writes = 0; // changes of the page

class FakeElement {
  #classes = new Set();
  #text = "";
  children = [];
  dataset = {};
  hidden = false;
  style = { setProperty: () => { writes += 1; } };
  classList = {
    toggle: (name, isOn) => {
      writes += 1;
      if (isOn) this.#classes.add(name);
      else this.#classes.delete(name);
    },
    contains: (name) => this.#classes.has(name)
  };

  set className(names) { this.#classes = new Set(names.split(" ")); }
  get textContent() { return this.#text + this.children.map((child) => child.textContent ?? child).join(""); }
  set textContent(text) {
    writes += 1;
    this.children = [];
    this.#text = text;
  }

  append(...children) {
    writes += children.length;
    for (const child of children) if (child instanceof FakeElement) child.parent = this;
    this.children.push(...children);
  }

  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }

  hasChildNodes() { return this.children.length > 0; }
  remove() { this.parent.children = this.parent.children.filter((child) => child !== this); }

  find(name) {
    for (const child of this.children) {
      if (!(child instanceof FakeElement)) continue;
      const found = child.classList.contains(name) ? child : child.find(name);
      if (found) return found;
    }
    return null;
  }
}

globalThis.document = { createElement: () => new FakeElement() };

const port = (name, value, { type = "n", wired = false } = {}) => ({ name, type, value, wired });

function createCard(options = {}) {
  const el = new FakeElement();
  const formatted = [];
  const card = new CardReadouts(el, {
    className: "gmod_wire_button",
    label: "Button",
    format: (value) => {
      formatted.push(value);
      return JSON.stringify(value ?? "");
    },
    ...options
  });
  const show = (state) => card.show({
    title: "Button", error: "", view: "full", classes: {}, isHidden: false, inputs: [], outputs: [], ...state
  });
  const countWrites = (state) => {
    writes = 0;
    show(state);
    return writes;
  };
  return { el, card, formatted, show, countWrites };
}

test("a card shows its title, ports and values", () => {
  const { el, card, show } = createCard({ customPorts: ["Extra"] });
  show({ inputs: [port("Set", 5, { wired: true })], outputs: [port("Out", "a", { type: "s" }), port("Extra", 0)] });

  assert.equal(el.find("entity-title").textContent, "Button");
  assert.equal(el.find("entity-class").textContent, "Button");
  assert.equal(el.find("entity-class").dataset.hint, "gmod_wire_button");
  assert.equal(el.find("ports-group--in").textContent, "Set (n)5");
  assert.equal(el.find("ports-group--out").textContent, 'Out (s)"a"Extra (n) e2_js0');
  assert.equal(card.getText("in", "Set"), "5");
  assert.equal(card.getText("out", "Set"), undefined);
  assert.ok(card.getDot("out", "Out").classList.contains("port-type--s"));
  assert.ok(el.find("port-row--in").classList.contains("is-wired"));
});

test("only what is different gets to the page", () => {
  const { formatted, show, countWrites } = createCard();
  const state = (out, more) => ({ classes: { "is-error": false }, inputs: [port("A", 1)], outputs: [port("Out", out)], ...more });
  show(state(0));

  formatted.length = 0;
  assert.equal(countWrites(state(0)), 0);
  assert.equal(countWrites(state(NaN)), 1);
  assert.equal(countWrites(state(NaN)), 0);
  assert.equal(countWrites(state(7)), 1);
  assert.deepEqual(formatted, [NaN, 7]);
  assert.equal(countWrites(state(7, { title: "Power" })), 1);
  assert.equal(countWrites(state(7, { title: "Power", classes: { "is-error": true } })), 1);
});

test("a list that has changed is still the same object", () => {
  const { card, show, countWrites } = createCard();
  const list = [1];
  const state = { outputs: [port("Out", list, { type: "r" })] };
  show(state);
  assert.equal(countWrites(state), 0);
  list.push(2);
  assert.equal(countWrites(state), 1);
  assert.equal(card.getText("out", "Out"), "[1,2]");
});

test("other ports get new rows with their values", () => {
  const { el, card, show } = createCard();
  show({ outputs: [port("Out", 1)] });
  const dot = card.getDot("out", "Out");

  show({ outputs: [port("Out", 1, { type: "s" })] }); // another type
  assert.notEqual(card.getDot("out", "Out"), dot);
  assert.equal(card.getText("out", "Out"), "1");

  show({ outputs: [port("B", 2), port("Out", 1, { type: "s" })] });
  show({ outputs: [port("Out", 1, { type: "s" }), port("B", 2)] }); // another order
  assert.equal(el.find("ports-group--out").textContent, "Out (s)1B (n)2");

  show({});
  assert.equal(el.find("card-ports-slot").textContent, "no outputs");
  assert.equal(card.getDot("out", "Out"), undefined);
  show({ view: "compact" });
  assert.equal(el.find("card-ports-slot").textContent, "");
});

test("an error is shown until it is gone", () => {
  const { el, show } = createCard();
  show({ error: "one" });
  show({ error: "two" });
  assert.equal(el.find("entity-card-error").textContent, "two");
  show({});
  assert.equal(el.find("entity-card-error"), null);
  show({ error: "three" });
  assert.equal(el.find("entity-card-error").textContent, "three");
});

test("a card has the color of its entity, or else the one that the user has chosen", () => {
  const getColor = (entity, color = "") => getCardColor({ entity, color });
  const painted = (r, g, b) => ({ color: { r, g, b, a: 255 } });
  assert.equal(getColor(painted(200, 255, 200)), "rgb(200 255 200)");
  assert.equal(getColor(painted(200, 255, 200), "#ff0000"), "rgb(200 255 200)");
  assert.equal(getColor(painted(255, 255, 255)), "");
  assert.equal(getColor(painted(255, 255, 255), "#ff0000"), "rgb(255 0 0)");
  assert.equal(getColor({}), "");
  assert.equal(getColor({}, "#ffffff"), "rgb(255 255 255)");
  assert.equal(getColor(painted(0, 0, 40)), "rgb(70 70 110)"); // an icon in black could not be seen
  // The color of a lamp is what it shows, not how its card looks
  const lamp = new (class { static hasOwnColor = true; color = { r: 255, g: 0, b: 0, a: 255 }; })();
  assert.deepEqual([getColor(lamp), getColor(lamp, "#00ff00")], ["", "rgb(0 255 0)"]);
});
