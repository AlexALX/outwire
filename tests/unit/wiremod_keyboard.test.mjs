// A Wire Keyboard while the original code of Wiremod runs, js/wiremod/lua_part.js. It needs `npm run fetch-wire`, without its files only the code of this
// project is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { PlayerInputController } from "../../js/platform/keyboard.js";
import { KEYBOARD_LAYOUTS } from "../../js/wire/keyboard_remap.js";
import { createLuaCircuit, NO_WIREMOD } from "./test_wiremod.mjs";

const out = (ent, name) => ent.outputs.get(name).value;
const getCode = (char) => char.codePointAt(0);
const activeKeys = (ent) => [...out(ent, "ActiveKeys")].slice(1).sort((a, b) => a - b);

/** A circuit with a keyboard and the keys of its player, who does not use it yet. */
async function createKeyboard(t, { isLua, config = {} }) {
  const circuit = createLuaCircuit(t, { isLua }), { world, registry, step } = circuit;
  await circuit.chip("@outputs Out\nOut = 1"); // Lua has started after it
  const player = registry.world.localPlayer;
  const input = new PlayerInputController(new EventTarget()).configure({ playerWorld: registry.world.players, player });
  world.playerInput = input;
  const kb = await world.spawnEntity("gmod_wire_keyboard", { config });
  const down = (...codes) => codes.forEach((code) => { input.pressKey(code); step(2); });
  const up = (...codes) => codes.forEach((code) => { input.releaseKey(code); step(2); });
  const type = (...codes) => codes.forEach((code) => { down(code); up(code); });
  const use = () => { const isUsed = input.useDevice(kb, world); step(25); return isUsed; }; // without a user it thinks every 0.3 s
  return { ...circuit, player, input, kb, down, up, type, use };
}

/** The same test for the code of this project and for that of Wiremod. */
function testBoth(name, config, run) {
  for (const isLua of [false, true]) {
    test(`${name}, ${isLua ? "the original code" : "this project"}`, { skip: isLua && NO_WIREMOD }, async (t) => {
      const circuit = await createKeyboard(t, { isLua, config });
      assert.equal(Boolean(circuit.kb.original), isLua);
      await run({ ...circuit, isLua });
      assert.deepEqual(circuit.problems, []);
    });
  }
}

testBoth("a keyboard types what its player types", {}, ({ kb, player, down, up, type, use, step, world }) => {
  assert.deepEqual([[...kb.inputs.keys()], [...kb.outputs.keys()]],
    [["Kick", "Reset Output String"], ["Memory", "Output", "OutputChar", "ActiveKeys", "User", "InUse"]]);
  type("KeyX"); // nobody uses it
  assert.equal(use(), true);
  assert.deepEqual([out(kb, "InUse"), out(kb, "User")?.entIndex, player.bindsBlocked, out(kb, "Output")], [1, player.entIndex, true, ""]);

  type("KeyH");
  down("ShiftLeft", "KeyI");
  assert.deepEqual([out(kb, "Memory"), out(kb, "OutputChar"), activeKeys(kb)], [getCode("I"), "I", [getCode("I"), 154]]);
  assert.equal(kb.getKeyLabel("KeyA"), "A");
  up("KeyI", "ShiftLeft");
  type("Enter", "Numpad5", "KeyB", "Backspace");
  assert.deepEqual([out(kb, "Output"), out(kb, "Memory"), activeKeys(kb)], ["hI\n5", 0, []]);

  kb.setInput("Reset Output String", 1, world);
  step(2);
  assert.equal(out(kb, "Output"), "");
});

testBoth("the buffer of a keyboard is its memory", { autoBuffer: false }, async ({ kb, world, chip, type, down, up, use, step }) => {
  use();
  type("KeyA", "KeyB");
  down("KeyC");
  const read = (...cells) => cells.map((cell) => kb.readCell(cell));
  assert.deepEqual(read(0, 1, 2, 3, 32 + getCode("c"), 32 + getCode("a")), [3, 97, 98, 99, 1, 0]);
  kb.writeCell(0, 0);
  kb.writeCell(1, getCode("c"));
  assert.deepEqual(read(0, 1), [1, 98]);
  kb.updateConfig({ autoBuffer: true });
  up("KeyC");
  down("KeyD");
  assert.deepEqual(read(0, 2), [2, 100]);
  up("KeyD");
  assert.deepEqual(read(0, 1), [1, 98]);

  // A chip with a wirelink
  kb.setSpecialOutput?.("Wirelink", true);
  const reader = await chip("@inputs Wl:wirelink\n@outputs Count\n@trigger none\ninterval(15)\nCount = Wl[0]\nif (Count > 0) { Wl[0] = 0 }");
  world.connect(kb.id, "Wirelink", reader.id, "Wl");
  step(10);
  assert.deepEqual([out(reader, "Count"), kb.readCell(0)], [0, 0]);
});

testBoth("the leave key and Kick end the use of a keyboard", { leaveKey: "Escape" }, ({ kb, input, player, world, type, down, use, step }) => {
  use();
  type("AltLeft", "KeyA");
  assert.equal(kb.inUse, true);
  down("Escape");
  assert.deepEqual([kb.inUse, out(kb, "InUse"), input.device, player.bindsBlocked], [false, 0, null, false]);
  input.releaseKey("Escape");

  use();
  kb.setInput("Kick", 1, world);
  step(20);
  assert.deepEqual([kb.inUse, out(kb, "InUse"), input.device, use()], [false, 0, null, false]);
  kb.setInput("Kick", 0, world);
  step(20);
  assert.deepEqual([use(), out(kb, "InUse")], [true, 1]);
});

testBoth("without the lock the keys of the player keep their binds", { synchronous: false, leaveKey: "" }, ({ kb, player, type, use, input }) => {
  use();
  type("AltLeft", "Escape");
  assert.deepEqual([kb.inUse, Boolean(player.bindsBlocked)], [true, false]);
  input.useDevice(kb, kb._world); // the second click
  assert.deepEqual([kb.inUse, out(kb, "InUse")], [false, 0]);
});

testBoth("a removed keyboard lets its player go", {}, ({ kb, player, world, input, use, step }) => {
  use();
  world.removeEntity(kb.id);
  step(5);
  assert.deepEqual([input.device, player.bindsBlocked], [null, false]);
});

// Every key of every layout has to type the same in both modes, alone and with Shift or AltGr. Ours are those of real keyboards, remap.lua has a few gaps and
// mistakes: nothing for the key beside the left Shift, as the game does not know it, and some characters at another key. What is typed here and there:
const DIFFERENCES = {
  American: ["ShiftLeft Backquote: ~ `"],
  British: [" IntlBackslash: \\ ", "ShiftLeft IntlBackslash: | ", "ControlLeft IntlBackslash: \\ "],
  Russian: [],
  Swedish: [" IntlBackslash: < ", "ShiftLeft IntlBackslash: > ", "ControlLeft BracketRight: ~ ¨", "ControlLeft Semicolon: ö ~", "ControlLeft IntlBackslash: | "],
  Norwegian: [" BracketRight: ¨ ", " IntlBackslash: < ", "ShiftLeft BracketRight: ^ ", "ShiftLeft IntlBackslash: > ", "ControlLeft BracketRight: ~ ",
    "ControlLeft IntlBackslash: | "],
  German: [" IntlBackslash: < ", "ShiftLeft IntlBackslash: > ", "ControlLeft IntlBackslash: | ", "ControlLeft Comma: , <", "ControlLeft Period: . >",
    "ControlLeft Slash: - |"]
};
for (const layout of Object.keys(KEYBOARD_LAYOUTS)) {
  test(`keys of the layout ${layout} type the same in the original code`, { skip: NO_WIREMOD }, async (t) => {
    const config = { layout, leaveKey: "" };
    const both = [await createKeyboard(t, { isLua: false, config }), await createKeyboard(t, { isLua: true, config })];
    const codes = Object.keys(KEYBOARD_LAYOUTS[layout].normal).filter((code) => KEYBOARD_LAYOUTS[layout].normal[code] !== "");
    const typed = both.map(({ use, down, up, kb }) => {
      use();
      const result = {};
      for (const held of ["", "ShiftLeft", "ControlLeft"]) {
        if (held) down(held);
        for (const code of codes.filter((name) => name !== held)) {
          down(code);
          result[`${held} ${code}`] = out(kb, "Memory");
          up(code);
        }
        if (held) up(held);
      }
      return result;
    });
    const show = (value) => (value ? String.fromCodePoint(value) : "");
    const differences = Object.keys(typed[0]).filter((key) => typed[0][key] !== typed[1][key]).map((key) => `${key}: ${show(typed[0][key])} ${show(typed[1][key])}`);
    assert.deepEqual(differences, DIFFERENCES[layout]);
    assert.deepEqual(both[1].problems, []);
  });
}

test("who uses a keyboard keeps it when the mode changes", { skip: NO_WIREMOD }, async (t) => {
  const { kb, wiremod, use, type, input, problems, step, chip, world } = await createKeyboard(t, { isLua: true });
  use();
  type("KeyA");
  await world.setWiremod(null);
  assert.equal(kb.original, null);
  type("KeyB");
  assert.deepEqual([out(kb, "Output"), kb.inUse, input.device], ["ab", true, kb]);
  await world.setWiremod(wiremod);
  await chip("@outputs Out\nOut = 1");
  step(25);
  type("KeyC");
  assert.deepEqual([Boolean(kb.original), out(kb, "Output"), out(kb, "InUse"), input.device], [true, "abc", 1, kb]);
  assert.deepEqual(problems, []);
});
