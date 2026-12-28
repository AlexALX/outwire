// The keyboard on the screen: it has all keys, and one finger is enough for Shift with a letter.
import test from "node:test";
import assert from "node:assert/strict";
import { KEYBOARD_KEYS } from "../../js/entities/keyboard_picture.js";
import { PlayerInputController } from "../../js/platform/keyboard.js";
import { FIXED_KEYS, getKeyLabel, KEY_PAGES, ScreenKeys } from "../../js/ui/common/screen_keyboard.js";
import { createTestCircuit } from "./test_circuit.mjs";

const getCodes = (rows) => rows.flat().filter((key) => typeof key !== "number").map((key) => [key].flat()[0]);

async function createKeyboard(config = {}) {
  const target = new EventTarget();
  const playerInput = new PlayerInputController(target, new EventTarget());
  const { world } = createTestCircuit();
  world.playerInput = playerInput;
  const keyboard = await world.spawnEntity("gmod_wire_keyboard", { config });
  playerInput.useDevice(keyboard, world);
  return { keyboard, playerInput, keys: new ScreenKeys(playerInput), getText: () => keyboard.outputs.get("Output").value };
}

test("every key of a real keyboard is on one of the pages, and only Enter twice on one", () => {
  const pages = Object.values(KEY_PAGES).map(({ rows }) => getCodes(rows));
  const fixed = getCodes([FIXED_KEYS]);
  const all = new Set([...fixed, ...pages.flat()]);
  assert.deepEqual([...KEYBOARD_KEYS.keys()].filter((code) => !all.has(code)), []);
  assert.deepEqual([...all].filter((code) => !KEYBOARD_KEYS.has(code)), []);
  assert.ok(fixed.includes("Enter"), "beside the arrows of every page");
  for (const codes of pages) {
    const shown = [...fixed, ...codes];
    assert.deepEqual(shown.filter((code, i) => shown.indexOf(code) !== i && code !== "Enter"), []);
  }
  for (const code of all) assert.match(getKeyLabel(code), /^\S{1,5}$/, code);
});

test("a tap on Shift is for the next key, a longer one only as long as it lasts", async () => {
  const { keyboard, keys, getText } = await createKeyboard();
  const tap = (code, now, length = 50) => {
    keys.press(1, code, now);
    keys.release(1, now + length);
  };
  tap("KeyA", 0);
  tap("ShiftLeft", 100);
  assert.equal(keys.isDown("ShiftLeft"), true);
  assert.equal(getKeyLabel("Digit1", keyboard), "!");
  tap("KeyB", 200);
  assert.equal(keys.isDown("ShiftLeft"), false);
  assert.equal(getKeyLabel("Digit1", keyboard), "1");
  tap("KeyC", 300);
  tap("ShiftLeft", 400);
  tap("ShiftLeft", 500); // off again
  tap("KeyD", 600);
  tap("ShiftLeft", 700, 1000);
  tap("KeyE", 2000);
  assert.equal(getText(), "aBcde");

  // Two fingers
  keys.press(1, "ShiftLeft", 3000);
  keys.press(2, "KeyF", 3050);
  keys.release(2, 3100);
  keys.press(2, "KeyG", 3150);
  keys.release(2, 3200);
  keys.release(1, 3250);
  assert.equal(keys.isDown("ShiftLeft"), false);
  tap("KeyH", 3300);
  assert.equal(getText(), "aBcdeFGh");
});

test("several keys are held at once, and all of them are released when it goes", async () => {
  const { keyboard, keys } = await createKeyboard();
  keys.press(1, "ArrowLeft", 0);
  keys.press(2, "Space", 0);
  keys.press(3, "Space", 0); // it is down already
  keys.release(3, 1);
  assert.deepEqual([...keyboard.activeKeys], ["ArrowLeft", "Space"]);
  keys.release(1, 10, true);
  assert.deepEqual([...keyboard.activeKeys], ["Space"]);
  keys.press(1, "ControlLeft", 20);
  keys.release(1, 30);
  keys.releaseAll();
  assert.deepEqual([...keyboard.activeKeys], []);
  assert.equal(keys.isDown("ControlLeft"), false);
});

test("the leave key leaves the keyboard and does not stay down for the player", async () => {
  const { keyboard, playerInput, keys } = await createKeyboard();
  playerInput.enable(); // by hand, so that it stays on
  keys.press(1, "AltLeft", 0);
  keys.release(1, 50);
  assert.equal(keyboard.inUse, false);
  assert.equal(playerInput.enabled, true);
  assert.equal(keys.isDown("AltLeft"), false);
});

test("the keys show what a layout types", async () => {
  const { keyboard } = await createKeyboard({ layout: "German" });
  assert.equal(getKeyLabel("KeyZ", keyboard), "y");
  assert.equal(getKeyLabel("Enter", keyboard), "\u23ce");
  assert.equal(getKeyLabel("Space", keyboard), "Space");
  assert.equal(getKeyLabel("Numpad7", keyboard), "7");
  assert.equal(getKeyLabel("KeyZ"), "Z");
});
