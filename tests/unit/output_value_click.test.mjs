import test from "node:test";
import assert from "node:assert/strict";
import { ReteWorldView } from "../../js/ui/nodes/rete_adapter.js";
import { formatPortValue } from "../../js/ui/nodes/canvas/port_value.js";
import { Entity } from "../../js/world/entities.js";
import { makeVec } from "../../js/world/vector.js";
import { toE2Array } from "../../js/wire/wirelib.js";

test("clicking input and output ports previews or opens their full values", () => {
  let clickHandler, openName;
  const card = { dataset: { entityId: "node-1" } };
  const row = {
    dataset: { portOut: "Result" },
    closest: (selector) => selector === ".entity-card" ? card : null
  };
  const target = {
    closest(selector) {
      if (selector === ".port-row--out[data-port-out], .port-row--in[data-port-in]") return row;
      return null;
    }
  };
  const texts = { "out.Result": "full output ".repeat(20) };
  const view = {
    _overlayHost: {
      addEventListener: (_name, handler) => { clickHandler = handler; }
    },
    _readouts: new Map([["node-1", { getText: (side, name) => texts[`${side}.${name}`] }]]),
    world: {
      entities: new Map([["node-1", { id: "node-1", inputs: new Map([["Short", { type: "s" }]]), outputs: new Map([["Result", { type: "n" }]]) }]]),
      getDisplayName: () => "Reader"
    },
    _describePort: ReteWorldView.prototype._describePort,
    _describePortOf: ReteWorldView.prototype._describePortOf,
    _getPortTexts: ReteWorldView.prototype._getPortTexts,
    _portPopups: { has: ({ name }) => name === openName },
    showValueWindow(texts) {
      this.opened = texts;
    },
    _toggleValuePopup(port) {
      this.popup = port;
    }
  };

  ReteWorldView.prototype._bindPortValueClicks.call(view);
  let prevented = false;
  clickHandler({
    target,
    preventDefault: () => { prevented = true; },
    stopPropagation() {}
  });

  assert.equal(prevented, true);
  assert.deepEqual(view.opened, {
    name: "Result", type: "n", note: "number output of Reader",
    value: "full output ".repeat(20)
  });

  delete row.dataset.portOut;
  row.dataset.portIn = "Short";
  texts["in.Short"] = "short";
  clickHandler({
    target,
    preventDefault() {},
    stopPropagation() {}
  });
  assert.deepEqual(view.popup, { id: "node-1", side: "in", name: "Short", type: "s", note: "string input of Reader", value: "short" });

  const longInput = "full input ".repeat(20);
  texts["in.Short"] = longInput;
  clickHandler({
    target,
    preventDefault() {},
    stopPropagation() {}
  });
  assert.deepEqual(view.opened, {
    name: "Short", type: "s", note: "string input of Reader",
    value: longInput
  });

  view.opened = null;
  openName = "Short"; // its small window is open, and the click closes it although the value is long now
  clickHandler({
    target,
    preventDefault() {},
    stopPropagation() {}
  });
  assert.equal(view.opened, null);
  assert.equal(view.popup.value, longInput);
});

test("formats E2 table values as table entries", () => {
  const table = {
    s: { step: 1, progressTask: "Reading events in Track 1/7" },
    stypes: { step: "n", progressTask: "s" },
    n: {},
    ntypes: {},
    size: 2
  };

  assert.equal(
    formatPortValue(table),
    // Same text as table:toString() in Wiremod (string keys are not quoted).
    `step\t=\t1\nprogressTask\t=\tReading events in Track 1/7`
  );
});

test("formats virtual entities compactly instead of showing their full data", () => {
  const entity = new Entity({ entIndex: 11, className: "prop_physics" });

  assert.equal(formatPortValue(entity), "prop_physics [11]");
});

test("arrays of E2 are shown from their first element, also with entities in them", () => {
  assert.equal(formatPortValue(toE2Array([65, "b"])), '[65,"b"]');
  assert.equal(formatPortValue([]), "[]");
  assert.equal(formatPortValue([1, 0, 0, 1]), "[1,0,0,1]", "a matrix starts at 0");
  assert.equal(formatPortValue([undefined, 1, undefined, 3]), "[1,null,3]");

  const entity = new Entity({ entIndex: 11, className: "prop_physics" });
  entity.world = { entity }; // it knows its world, which knows it
  assert.equal(formatPortValue(toE2Array([entity, makeVec(1, 2, 3), toE2Array([1])])), "[prop_physics [11],(1, 2, 3),[1]]");
});
