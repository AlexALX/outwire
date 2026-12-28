import test from "node:test";
import assert from "node:assert/strict";
import { importBlueprint, exportBlueprintNode } from "../../js/circuit/blueprint.js";
import { CircuitNode } from "../../js/circuit/circuit_node.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { WireKeyboardEntity, getPrintableChar } from "../../js/entities/gmod_wire_keyboard.js";
import { KEYBOARD_KEYS, drawKeys } from "../../js/entities/keyboard_picture.js";
import { PlayerInputController } from "../../js/platform/keyboard.js";
import { describeCapture } from "../../js/ui/common/player_input_bar.js";
import { KEYBOARD_LAYOUTS } from "../../js/wire/keyboard_remap.js";
import { PlayerWorld } from "../../js/world/players.js";
import { createTestCircuit } from "./test_circuit.mjs";

const code = (ch) => ch.codePointAt(0);

function createKeyboard(config = {}, playerInput = null) {
  const localPlayer = { entIndex: 1, className: "player", valid: true };
  const world = new CircuitWorld(ENTITY_CLASSES, { localPlayer, playerInput });
  const kb = new WireKeyboardEntity({ id: "kb", config });
  kb.initialize(world);
  return { kb, world };
}

function type(kb, ...codes) {
  for (const c of codes) {
    kb._world.step(15); // in one tick an output takes only a few values
    kb.handleKeyDown(c);
    kb.handleKeyUp(c);
  }
}

test("letters do not depend on the system layout and follow the selected layout", () => {
  const { kb } = createKeyboard();
  assert.equal(kb.playerAttach(), true);

  type(kb, "KeyW");
  assert.equal(kb.outputs.get("Memory").value, 0); // last event was the release
  assert.equal(kb.outputs.get("Output").value, "w");

  kb.handleKeyDown("ShiftLeft");
  kb.handleKeyDown("KeyW");
  assert.equal(kb.outputs.get("Memory").value, code("W"));
  kb.handleKeyUp("KeyW");
  kb.handleKeyUp("ShiftLeft");

  kb.updateConfig({ layout: "Russian" });
  type(kb, "KeyW", "Backquote");
  kb.handleKeyDown("ShiftRight");
  kb.handleKeyDown("Digit3");
  assert.equal(kb.outputs.get("OutputChar").value, "№");
  kb.handleKeyUp("Digit3");
  kb.handleKeyUp("ShiftRight");
  assert.equal(kb.outputs.get("Output").value, "wWцё№");

  kb.updateConfig({ layout: "German" });
  type(kb, "KeyZ", "KeyY", "Minus");
  assert.equal(kb.outputs.get("Output").value, "wWцё№yzß");
});

test("special keys map to Wiremod codes and edit the output string", () => {
  const { kb } = createKeyboard({ enterKeyAscii: false });
  kb.playerAttach();

  kb.handleKeyDown("ArrowUp");
  assert.equal(kb.outputs.get("Memory").value, 17);
  assert.equal(kb.outputs.get("OutputChar").value, "");
  kb.handleKeyUp("ArrowUp");

  kb.handleKeyDown("Numpad5");
  assert.equal(kb.outputs.get("Memory").value, 133);
  assert.equal(kb.outputs.get("OutputChar").value, "5");
  kb.handleKeyUp("Numpad5");

  kb.handleKeyDown("Enter");
  assert.equal(kb.outputs.get("Memory").value, 13);
  kb.handleKeyUp("Enter");

  type(kb, "KeyA", "KeyB", "Backspace");
  assert.equal(kb.outputs.get("Output").value, "5\na");
  assert.equal(getPrintableChar(127), "");

  kb.setInput("Reset Output String", 1);
  assert.equal(kb.outputs.get("Output").value, "");
});

test("buffer, ActiveKeys and hi-speed memory follow init.lua", () => {
  const { kb } = createKeyboard();
  kb.playerAttach();

  kb.handleKeyDown("KeyA");
  kb.handleKeyDown("KeyB");
  assert.equal(kb.readCell(0), 2);
  assert.equal(kb.readCell(1), code("a"));
  assert.equal(kb.readCell(2), code("b"));
  assert.equal(kb.readCell(32 + code("a")), 1);
  assert.equal(kb.readCell(32 + code("A")), 1); // upper case maps to the same key
  assert.deepEqual(kb.outputs.get("ActiveKeys").value.slice(1), [code("a"), code("b")]);

  // Automatic buffer clear removes released keys.
  kb.handleKeyUp("KeyA");
  assert.equal(kb.readCell(0), 1);
  assert.equal(kb.readCell(1), code("b"));
  assert.equal(kb.readCell(32 + code("a")), 0);
  kb.handleKeyUp("KeyB");
  assert.equal(kb.readCell(0), 0);

  // Without it, keys stay until removed through memory writes.
  kb.updateConfig({ autoBuffer: false });
  type(kb, "KeyA", "KeyB", "KeyC");
  assert.equal(kb.readCell(0), 3);
  kb.writeCell(0, 1); // remove the first key
  assert.equal(kb.readCell(1), code("b"));
  kb.writeCell(7, code("c")); // remove a specific key
  assert.equal(kb.readCell(0), 1);
  assert.equal(kb.readCell(1), code("b"));
  assert.equal(kb.readCell(300), 0);
});

test("leave key, AltGr exception, kick lock and user outputs", () => {
  const { kb, world } = createKeyboard();
  assert.equal(kb.outputs.get("InUse").value, 0);
  kb.playerAttach();
  assert.equal(kb.outputs.get("InUse").value, 1);
  assert.equal(kb.outputs.get("User").value, world.localPlayer);

  kb.handleKeyDown("ControlLeft");
  assert.equal(kb.handleKeyDown("AltLeft"), true); // Ctrl + LAlt is AltGr, not leave
  kb.handleKeyUp("AltLeft");
  kb.handleKeyUp("ControlLeft");
  assert.equal(kb.handleKeyDown("AltLeft"), "leave");

  kb.updateConfig({ leaveKey: "Escape" });
  assert.equal(kb.handleKeyDown("Escape"), "leave");
  assert.equal(kb.getLeaveKeyLabel(), "ESC");

  kb.handleKeyDown("KeyQ");
  kb.setInput("Kick", 1);
  assert.equal(kb.inUse, false);
  assert.equal(kb.outputs.get("User").value, null);
  assert.deepEqual(kb.outputs.get("ActiveKeys").value, []);
  assert.equal(kb.playerAttach(), false);
  kb.setInput("Kick", 0);
  assert.equal(kb.playerAttach(), true);
});

test("layout and leave key are saved with the entity", () => {
  const kb = new WireKeyboardEntity({
    id: "kb",
    config: { layout: "Swedish", leaveKey: "", synchronous: false }
  });
  const exported = exportBlueprintNode(new CircuitNode({ id: kb.id, entity: kb }));
  assert.equal(exported.config.layout, "Swedish");
  assert.equal(exported.config.leaveKey, "");
  assert.equal(exported.config.synchronous, false);

  kb.updateConfig({ layout: "Klingon" });
  assert.equal(kb.getLayoutName(), "American");
  assert.equal(new WireKeyboardEntity({ id: "kb2" }).config.leaveKey, "AltLeft");
});

function keyEvent(type, props = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  return Object.assign(event, { code: "", repeat: false, ...props });
}

/** The keyboard input of a page without a page: `target` gets the events of the window. */
function createPlayerInput() {
  const target = new EventTarget();
  const doc = Object.assign(new EventTarget(), { activeElement: null, visibilityState: "visible" });
  return { target, doc, playerInput: new PlayerInputController(target, doc) };
}

test("using the keyboard turns on player input; keys reach both the player and the keyboard", () => {
  const { target, playerInput } = createPlayerInput();
  const playerWorld = new PlayerWorld();
  const ply = playerWorld.createPlayer({ entIndex: 1 });
  let inputs = 0;
  playerInput.configure({ playerWorld, player: ply, onInput: () => { inputs += 1; } });
  const { kb, world } = createKeyboard({}, playerInput);
  let refreshed = 0;
  const view = { refreshReadouts: () => { refreshed += 1; } };

  assert.equal(playerInput.useDevice(kb, world, view), true);
  assert.equal(playerInput.enabled, true);
  assert.equal(kb.outputs.get("User").value, ply);
  assert.equal(ply.bindsBlocked, true); // "Lock player controls"

  let stopped = false;
  const down = keyEvent("keydown", { code: "KeyW" });
  down.stopPropagation = () => { stopped = true; };
  target.dispatchEvent(down);
  assert.equal(stopped, true);
  assert.equal(down.defaultPrevented, true);
  assert.equal(ply.keystate.w, true);
  assert.equal(ply.keybinds.w, "forward");
  assert.equal(playerWorld.isBindDown(ply, "forward"), false); // blocked while typing
  assert.equal(kb.readCell(0), 1);

  target.dispatchEvent(keyEvent("keydown", { code: "KeyW", repeat: true }));
  assert.equal(kb.readCell(0), 1);
  target.dispatchEvent(keyEvent("keyup", { code: "KeyW" }));
  assert.equal(ply.keystate.w, undefined);

  const typing = keyEvent("keydown", { code: "KeyJ" });
  Object.defineProperty(typing, "target", { value: { tagName: "TEXTAREA" } });
  target.dispatchEvent(typing);
  assert.equal(kb.outputs.get("Output").value, "w");

  // Losing window focus releases held keys but keeps playing.
  target.dispatchEvent(keyEvent("keydown", { code: "KeyH" }));
  target.dispatchEvent(new Event("blur"));
  assert.equal(kb.readCell(0), 0);
  assert.equal(ply.keystate.h, undefined);
  assert.equal(playerInput.isUsing(kb), true);

  // The leave key detaches; input was only on for the keyboard, so it stops.
  target.dispatchEvent(keyEvent("keydown", { code: "AltLeft" }));
  assert.equal(kb.inUse, false);
  assert.equal(ply.bindsBlocked, false);
  assert.equal(playerInput.enabled, false);
  assert.equal(ply.keystate.lalt, undefined);
  const altUp = keyEvent("keyup", { code: "AltLeft" });
  target.dispatchEvent(altUp);
  assert.equal(altUp.defaultPrevented, true);

  target.dispatchEvent(keyEvent("keydown", { code: "KeyK" }));
  assert.equal(kb.outputs.get("Output").value, "wh");
  assert.equal(ply.keystate.k, undefined);
  assert.ok(refreshed > 0);
  assert.ok(inputs > 0);
});

test("F5, F11 and F12 go to the keyboard and not to the browser, except in a text field", () => {
  const { target, playerInput } = createPlayerInput();
  const playerWorld = new PlayerWorld();
  const ply = playerWorld.createPlayer({ entIndex: 1 });
  playerInput.configure({ playerWorld, player: ply });
  const { kb, world } = createKeyboard({}, playerInput);
  playerInput.useDevice(kb, world);

  for (const [code, value] of [["F5", 167], ["F11", 173], ["F12", 174]]) {
    for (const repeat of [false, true]) {
      const down = keyEvent("keydown", { code, repeat });
      target.dispatchEvent(down);
      assert.equal(down.defaultPrevented, true, `${code}, repeat: ${repeat}`);
    }
    assert.equal(kb.outputs.get("Memory").value, value);
    assert.equal(ply.keystate[code.toLowerCase()], true);
    target.dispatchEvent(keyEvent("keyup", { code }));
  }

  const typing = keyEvent("keydown", { code: "F5" });
  Object.defineProperty(typing, "target", { value: { tagName: "INPUT" } });
  target.dispatchEvent(typing);
  assert.equal(typing.defaultPrevented, false);
});

test("player input enabled by hand stays on after leaving the keyboard", () => {
  const { target, playerInput } = createPlayerInput();
  const playerWorld = new PlayerWorld();
  const ply = playerWorld.createPlayer({ entIndex: 1 });
  playerInput.configure({ playerWorld, player: ply });
  const { kb, world } = createKeyboard({ synchronous: false }, playerInput);

  playerInput.enable();
  playerInput.useDevice(kb, world);
  target.dispatchEvent(keyEvent("keydown", { code: "KeyW" }));
  assert.equal(playerWorld.isBindDown(ply, "forward"), true); // controls not locked
  target.dispatchEvent(keyEvent("keyup", { code: "KeyW" }));

  // Clicking the card button again leaves the keyboard only.
  playerInput.useDevice(kb, world);
  assert.equal(kb.inUse, false);
  assert.equal(playerInput.enabled, true);

  target.dispatchEvent(keyEvent("keydown", { code: "KeyA" }));
  assert.equal(ply.keystate.a, true);
  assert.equal(kb.outputs.get("Output").value, "w");

  playerInput.disable();
  assert.equal(ply.keystate.a, undefined);
});

test("a world that stands still takes no keys, only releases and the leave key", () => {
  const { target, playerInput } = createPlayerInput();
  const playerWorld = new PlayerWorld();
  const ply = playerWorld.createPlayer({ entIndex: 1 });
  let isPaused = false;
  playerInput.configure({ playerWorld, player: ply, isPaused: () => isPaused });
  const { kb, world } = createKeyboard({}, playerInput);
  playerInput.useDevice(kb, world);
  target.dispatchEvent(keyEvent("keydown", { code: "KeyW" }));

  let shown = 0;
  playerInput.subscribe(() => { shown += 1; });
  isPaused = true;
  playerInput.refresh();
  assert.equal(shown, 1);
  assert.match(describeCapture(playerInput).text, /nothing/);
  const typed = keyEvent("keydown", { code: "KeyA" });
  target.dispatchEvent(typed);
  target.dispatchEvent(keyEvent("keyup", { code: "KeyA" }));
  assert.equal(typed.defaultPrevented, true, "the page does not get it either");
  assert.deepEqual(Object.keys(ply.keystate), ["w"]);
  assert.equal(kb.outputs.get("Output").value, "w");
  target.dispatchEvent(keyEvent("keyup", { code: "KeyW" }));
  assert.deepEqual(Object.keys(ply.keystate), []);
  assert.deepEqual(kb.outputs.get("ActiveKeys").value, []);

  isPaused = false;
  target.dispatchEvent(keyEvent("keydown", { code: "KeyB" }));
  assert.equal(kb.outputs.get("Output").value, "wb");
  isPaused = true;
  target.dispatchEvent(keyEvent("keydown", { code: "AltLeft" }));
  assert.equal(kb.inUse, false);
  assert.equal(playerInput.enabled, false);
});

test("the card uses the keyboard input of the page, and gives it back when the player is kicked", async () => {
  const { playerInput } = createPlayerInput();
  const { kb, world } = createKeyboard({}, playerInput);
  await kb.performAction("toggleCapture", null, { world });
  assert.equal(playerInput.isUsing(kb), true);
  kb.setInput("Kick", 1);
  assert.equal(playerInput.device, null);
  assert.equal(playerInput.enabled, false);
  kb.setInput("Kick", 0);

  const [button] = kb.renderCardPreview().children;
  button.events.pointerdown({ button: 0, preventDefault() {}, stopPropagation() {} }, { entity: kb, world, view: null });
  assert.equal(playerInput.isUsing(kb), true);
  kb.destroy(world);
  assert.equal(playerInput.device, null);
});

test("the card shows who has the keys, how to leave and what is held", () => {
  const { playerInput } = createPlayerInput();
  const { kb, world } = createKeyboard({ leaveKey: "Escape" }, playerInput);
  assert.equal(kb.getCardState().state, "free");
  assert.match(kb.getCardState().title, /American/);
  assert.equal(kb.getCardState().leaveKeys, "", "only while somebody types");

  playerInput.useDevice(kb, world);
  assert.equal(kb.getCardState().state, "typing");
  assert.equal(kb.getCardState().label, "", "nothing covers the keys");
  assert.match(kb.getCardState().title, /ESC/);
  assert.equal(kb.getCardState().leaveKeys, drawKeys(["Escape"]));
  kb.handleKeyDown("ShiftLeft");
  kb.handleKeyDown("KeyA");
  assert.equal(kb.getCardState().heldKeys, drawKeys(["ShiftLeft", "KeyA"]));
  kb.handleKeyUp("ShiftLeft");
  assert.equal(kb.getCardState().heldKeys, drawKeys(["KeyA"]));

  // Escape has no value in Wiremod, but whoever holds it wants to see it
  kb.updateConfig({ leaveKey: "AltLeft" });
  assert.equal(kb.handleKeyDown("Escape"), false);
  assert.deepEqual(kb.outputs.get("ActiveKeys").value.slice(1), [code("a")]);
  assert.equal(kb.getCardState().heldKeys, drawKeys(["KeyA", "Escape"]));
  kb.handleKeyUp("Escape");
  assert.equal(kb.getCardState().heldKeys, drawKeys(["KeyA"]));

  kb.setInput("Kick", 1);
  assert.deepEqual([kb.getCardState().state, kb.getCardState().heldKeys], ["locked", ""]);
});

test("the picture has every key that a Wire Keyboard knows, and none lies on another one", () => {
  for (const [name, { normal }] of Object.entries(KEYBOARD_LAYOUTS)) {
    const missing = Object.keys(normal).filter((code) => !KEYBOARD_KEYS.has(code));
    assert.deepEqual(missing, [], name);
  }
  assert.equal(KEYBOARD_KEYS.size, 105);
  assert.equal(drawKeys(["KeyA", "NoSuchKey"]), drawKeys(["KeyA"]));

  const keys = [...KEYBOARD_KEYS];
  const covers = (a, b) => a.x < b.x + b.width - 1e-6 && b.x < a.x + a.width - 1e-6
    && a.y < b.y + b.height - 1e-6 && b.y < a.y + a.height - 1e-6;
  const pairs = keys.flatMap(([name, a], i) => keys.slice(i + 1).filter(([, b]) => covers(a, b)).map(([other]) => `${name} ${other}`));
  assert.deepEqual(pairs, []);
});

test("the bar tells where the keys go", () => {
  const { doc, playerInput } = createPlayerInput();
  const playerWorld = new PlayerWorld();
  playerInput.configure({ playerWorld, player: playerWorld.createPlayer({ entIndex: 1 }) });
  const { kb, world } = createKeyboard({}, playerInput);
  kb.wireName = "Main keyboard";
  assert.equal(describeCapture(playerInput), null);

  playerInput.useDevice(kb, world);
  assert.match(describeCapture(playerInput).text, /"Main keyboard"/);
  assert.match(describeCapture(playerInput, () => "Left keys").text, /"Left keys"/);
  assert.equal(describeCapture(playerInput).leaveKey, kb.getLeaveKeyLabel());

  // In a text field the keys work as usual
  doc.activeElement = { tagName: "INPUT" };
  assert.equal(describeCapture(playerInput).paused, true);
  assert.equal(describeCapture(playerInput).canStop, true);
  doc.querySelector = () => ({ tagName: "DIALOG" });
  assert.equal(describeCapture(playerInput).canStop, false);
  doc.querySelector = () => null;
  doc.activeElement = { tagName: "BODY" };
  assert.equal(describeCapture(playerInput).paused, false);
  playerInput.disable();
  assert.equal(describeCapture(playerInput), null);

  playerInput.enable();
  assert.match(describeCapture(playerInput).text, /the player/);
  assert.equal(describeCapture(playerInput).leaveKey, "");
});

test("E2 reads the keyboard through wirelink and outputs", async () => {
  const { world } = createTestCircuit();

  const chipCode = [
    "@name KbReader",
    "@inputs KB:wirelink Char:string Text:string",
    "@outputs Count Last Typed:string",
    "Count = KB[0]",
    "Last = KB[1]",
    "Typed = Text"
  ].join("\n");

  const { errors, idMap } = await importBlueprint(world, {
    entities: [
      { id: "kb", className: "gmod_wire_keyboard", config: { wirelinkOutput: true, layout: "Russian" } },
      { id: "chip", className: "gmod_wire_expression2", config: {}, code: chipCode }
    ],
    wires: [
      { fromId: "kb", fromPort: "Wirelink", toId: "chip", toPort: "KB" },
      { fromId: "kb", fromPort: "OutputChar", toId: "chip", toPort: "Char" },
      { fromId: "kb", fromPort: "Output", toId: "chip", toPort: "Text" }
    ]
  });
  assert.deepEqual(errors, []);

  const kb = world.entities.get(idMap.get("kb"));
  const chip = world.entities.get(idMap.get("chip"));
  try {
    assert.equal(kb.playerAttach(world), true);
    kb.handleKeyDown("KeyG");
    world.propagateWires();
    world.step(50);

    assert.equal(chip.outputs.get("Count").value, 1);
    assert.equal(chip.outputs.get("Last").value, code("п"));
    assert.equal(chip.outputs.get("Typed").value, "п");
  } finally {
    kb.playerDetach();
  }
});
