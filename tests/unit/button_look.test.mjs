// The color and the text of a Wire Button, which Wiremod does not have.
import test from "node:test";
import assert from "node:assert/strict";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { WireButtonEntity } from "../../js/entities/gmod_wire_button.js";

const Button = ENTITY_CLASSES.get("gmod_wire_button");

test("a button has the usual look by default, as that of Wiremod", () => {
  const button = new Button({ id: "b", config: { toggle: true } });
  assert.deepEqual(button.getLook(), { color: "", text: "" });
  assert.equal(button.config.toggle, true);
  const original = new WireButtonEntity({ id: "o", config: { color: "#112233", text: "x" } });
  assert.deepEqual(original.getLook(), { color: "", text: "" });
  assert.equal("color" in original.config, false);
});

test("a look is a part of the settings, and only what is valid", () => {
  const button = new Button({ id: "b", config: { color: "#4A86E8", text: "Start" } });
  assert.deepEqual(button.getLook(), { color: "#4a86e8", text: "Start" });
  assert.deepEqual(new Button({ id: "c", config: JSON.parse(JSON.stringify(button.config)) }).getLook(), button.getLook());

  button.setLook({ text: "a".repeat(100) });
  assert.equal(button.config.text.length, 40);
  assert.equal(button.config.color, "#4a86e8");
  button.setLook({ color: "red; background: url(x)", text: null });
  assert.deepEqual(button.getLook(), { color: "", text: "" });
});
