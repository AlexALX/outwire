// Constant Values, Buttons, Indicators and Two-way Radios while the original code of Wiremod runs, js/wiremod/lua_part.js. It needs `npm run fetch-wire`,
// without its files only the code of this project is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { WIRELINK_OUTPUT_NAME } from "../../js/wire/wirelib.js";
import { createLuaCircuit, NO_WIREMOD } from "./test_wiremod.mjs";

const out = (ent, name) => ent.outputs.get(name).value;
const getPorts = (ent) => ["inputs", "outputs"].map((kind) => [...ent[kind]].map(([name, { type }]) => `${name}:${type}`));

/** The same test for the code of this project and for that of Wiremod. */
function testBoth(name, run) {
  for (const isLua of [false, true]) {
    test(`${name}, ${isLua ? "the original code" : "this project"}`, { skip: isLua && NO_WIREMOD }, async (t) => {
      const circuit = createLuaCircuit(t, { isLua });
      await circuit.chip("@outputs Out\nOut = 1"); // Lua has started after it
      await run({ ...circuit, isLua });
      assert.deepEqual(circuit.problems, []);
    });
  }
}

const VALUES = [
  { name: "Speed", type: "n", value: "12.5" }, { name: "Text", type: "s", value: "a\\nb" }, { name: "Place", type: "v", value: "1, 2, 3" },
  { name: "Turn", type: "a", value: "10, 20, 30" }, { name: "Two", type: "xv2", value: "4, 5" }, { name: "Four", type: "xv4", value: "1, 2, 3, 4" }
];

testBoth("outputs of a Constant Value have their names on the card and numbers in scripts", async ({ world, chip, step, isLua }) => {
  const value = await world.spawnEntity("gmod_wire_value", { config: { values: VALUES } });
  assert.equal(Boolean(value.original), isLua);
  assert.deepEqual(getPorts(value), [[], ["Speed:n", "Text:s", "Place:v", "Turn:a", "Two:xv2", "Four:xv4"]]);
  assert.deepEqual([out(value, "Speed"), out(value, "Text"), out(value, "Place").z, out(value, "Four").w], [12.5, "a\nb", 3, 4]);

  const e2 = await chip(`@inputs In Wl:wirelink
@outputs N S:string V:vector Old Names:string Cell
N = Wl["1", number], S = Wl["2", string], V = Wl["3", vector], Old = Wl["Speed", number]
Names = Wl:outputs():concat(" ")
Cell = Wl[0]`);
  value.setSpecialOutput(WIRELINK_OUTPUT_NAME, true);
  world.connect(value.id, "Speed", e2.id, "In");
  world.connect(value.id, WIRELINK_OUTPUT_NAME, e2.id, "Wl");
  step(4);
  // The names of the card are an addition of this project, scripts can use them only there
  assert.deepEqual([out(e2, "N"), out(e2, "S"), out(e2, "V").y, out(e2, "Old"), out(e2, "Cell")], [12.5, "a\nb", 2, isLua ? 0 : 12.5, 12.5]);
  assert.equal(out(e2, "Names").replace(" wirelink", ""), "1 2 3 4 5 6");

  // The wire stays while the value changes, and goes with its output
  value.updateEntry(0, { value: "7" }, world);
  step(2);
  assert.deepEqual([e2.inputs.get("In").value, out(e2, "N")], [7, 7]);
  value.updateEntry(1, { name: "Title" }, world);
  value.addEntry(world);
  await null;
  assert.deepEqual([...value.outputs.keys()].slice(0, 3), ["Speed", "Title", "Place"]);
  assert.deepEqual([value.outputs.get("Value7").value, out(value, "Title"), value.readCell(0), value.readCell(1)], [0, "a\nb", 7, 0]);
  assert.ok(world.getInputWire(e2.id, "In"));
  value.removeEntry(0, world);
  await null;
  assert.equal(value.outputs.has("Speed"), false);
});

testBoth("a button is on as long as the mouse holds it", async ({ world, step }) => {
  const button = await world.spawnEntity("gmod_wire_button", { config: { offValue: 2, onValue: 5, entityout: true } });
  assert.deepEqual(getPorts(button), [[], ["Out:n", "EntID:n", "Entity:e"]]);
  assert.equal(out(button, "Out"), 2);
  const ply = world.localPlayer;
  button.pressDown(world);
  assert.deepEqual([out(button, "Out"), out(button, "EntID"), out(button, "Entity")], [5, ply.entIndex, ply]);
  step(40);
  assert.equal(out(button, "Out"), 5);
  button.pressUp(world);
  step(5);
  assert.deepEqual([out(button, "Out"), out(button, "EntID")], [2, 0]);
  button.trigger(world);
  assert.equal(out(button, "Out"), 5);
  step(15); // Think() of a button that is off comes five times in a second
  assert.equal(out(button, "Out"), 2);
});

testBoth("a button that toggles has an input", async ({ world, step }) => {
  const button = await world.spawnEntity("gmod_wire_button", { config: { toggle: true } });
  assert.deepEqual(getPorts(button), [["Set:n"], ["Out:n"]]);
  const click = () => {
    button.pressDown(world);
    button.pressUp(world);
    step(6);
    return [out(button, "Out"), button.config.toggledOn];
  };
  assert.deepEqual([click(), click(), click()], [[1, true], [0, false], [1, true]]);
  button.setInput("Set", 1, world);
  button.setInput("Set", 0, world);
  step(6);
  assert.deepEqual([out(button, "Out"), button.config.toggledOn], [0, false]);
  button.updateConfig({ toggle: false, onValue: 9 }, world);
  assert.deepEqual(getPorts(button), [[], ["Out:n"]]);
  button.pressDown(world);
  assert.equal(out(button, "Out"), 9);
});

testBoth("an indicator shows its value as a color", async ({ world, step }) => {
  const lamp = await world.spawnEntity("gmod_wire_indicator", { config: { a: 0, aColor: "#000000", b: 10, bColor: "#ff8001", bAlpha: 100 } });
  const value = await world.spawnEntity("gmod_wire_value", { config: { values: [{ name: "Out", type: "n", value: "5" }] } });
  assert.deepEqual(getPorts(lamp), [["A:n"], []]);
  assert.deepEqual(lamp.color, { r: 0, g: 0, b: 0, a: 255 });
  world.connect(value.id, "Out", lamp.id, "A");
  step();
  assert.deepEqual(lamp.color, { r: 127, g: 64, b: 0, a: 177 });
  lamp.updateConfig({ b: 5 });
  assert.deepEqual(lamp.color, { r: 255, g: 128, b: 1, a: 100 });
});

testBoth("two radios send to each other", async ({ world, step, isLua }) => {
  const [a, b, c] = [await world.spawnEntity("gmod_wire_twoway_radio"), await world.spawnEntity("gmod_wire_twoway_radio"),
    await world.spawnEntity("gmod_wire_twoway_radio")];
  a.setInput("A", 3, world);
  assert.equal(a.linkTo(b), true);
  assert.deepEqual([a.linkTo(b), a.linkTo(a), a.other, b.other, a.pairId === b.pairId], [false, false, b, a, true]);
  // In the original the second one does not know its partner yet when the first one sends
  assert.equal(out(b, "A"), isLua ? 0 : 3);
  a.setInput("A", 2, world);
  b.setInput("D", 4, world);
  assert.deepEqual([out(b, "A"), out(a, "D")], [2, 4]);
  a.unlink();
  a.setInput("A", 8, world);
  assert.deepEqual([a.other, b.other, a.pairId, out(b, "A")], [null, null, null, 2]);
  b.linkTo(c);
  world.removeEntity(c.id);
  step(2);
  assert.deepEqual([b.other, b.pairId], [null, null]);
  b.setInput("A", 1, world);
});

test("everything stays as it is when the mode changes", { skip: NO_WIREMOD }, async (t) => {
  const circuit = createLuaCircuit(t, { isLua: false }), { world, wiremod, step, problems } = circuit;
  const value = await world.spawnEntity("gmod_wire_value", { config: { values: VALUES } });
  const button = await world.spawnEntity("gmod_wire_button", { config: { toggle: true, toggledOn: true, onValue: 6 } });
  const lamp = await world.spawnEntity("gmod_wire_indicator", { config: { b: 12.5 } });
  const [a, b, c] = [await world.spawnEntity("gmod_wire_twoway_radio"), await world.spawnEntity("gmod_wire_twoway_radio"),
    await world.spawnEntity("gmod_wire_twoway_radio")];
  const ents = [value, button, lamp, a, b];
  world.connect(value.id, "Speed", lamp.id, "A");
  world.connect(button.id, "Out", a.id, "B");
  a.linkTo(b);
  step(2);
  const look = () => [ents.map(getPorts), ents.map((ent) => [...ent.outputs.values()].map((port) => port.value)), lamp.color, a.other === b && b.other === a,
    a.pairId, button.config, [...world.wires.values()].length];
  const before = structuredClone(JSON.stringify(look()));
  for (const isLua of [true, false, true]) {
    await world.setWiremod(isLua ? wiremod : null);
    step(5);
    assert.deepEqual(ents.map((ent) => Boolean(ent.original)), ents.map(() => isLua));
    assert.equal(JSON.stringify(look()), before, `isLua: ${isLua}`);
  }
  // A radio with a new partner has another number than the pairs before
  const old = a.pairId;
  a.linkTo(c);
  assert.ok(c.pairId > old);
  // As in the game: the old partner does not hear of it
  assert.deepEqual([a.other, c.other, b.other], [c, a, a]);
  await world.setWiremod(null);
  assert.deepEqual([a.other, c.other, b.other], [c, a, null]);
  assert.deepEqual(problems, []);
});
