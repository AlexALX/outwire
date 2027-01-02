// Ports of screens come from their class in Lua while the original code of Wiremod runs, js/entities/screen_entity.js. A newer version of Wiremod is
// made here by changes in its files. It needs `npm run fetch-wire`, without its files nothing is checked here.
import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { createLuaCircuit, NO_WIREMOD as skip } from "./test_wiremod.mjs";

const TEXT_SCREEN = "gmod_wire_textscreen", DIGITAL_SCREEN = "gmod_wire_digitalscreen";
const TEXT_INPUTS = `{ "String", "Font", "FGColor", "BGColor" }, { "STRING", "STRING", "VECTOR", "VECTOR" })`;

const describe = (ports) => [...ports].map(([name, { type }]) => `${name}:${type}`);
const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });

/** Changes the file of a class, each text has to be there once. */
function rewrite(scripts, className, changes) {
  const path = [`entities/${className}.lua`, `entities/${className}/init.lua`].find((name) => scripts.has(name));
  let code = scripts.get(path).replaceAll("\r\n", "\n");
  for (const [text, other] of changes) {
    assert.equal(code.split(text).length, 2, `${path}: ${text}`);
    code = code.replace(text, () => other);
  }
  scripts.set(path, code);
}

/** A Text Screen with the input "Scale", which counts what it gets, and the output "Lines". */
const addScale = (scripts) => rewrite(scripts, TEXT_SCREEN, [
  [TEXT_INPUTS, `{ "String", "Font", "FGColor", "BGColor", "Scale (Size of the text) [NORMAL]" }, { "STRING", "STRING", "VECTOR", "VECTOR" })
	self.Outputs = WireLib.CreateOutputs(self, { "Lines (How many there are)", "wirelink [WIRELINK]" })
	self.scales = ""`],
  ["function ENT:TriggerInput(iname, value)\n", `function ENT:TriggerInput(iname, value)
	if iname == "Scale" then
		self.scales = self.scales .. value .. " "
		WireLib.TriggerOutput(self, "Lines", value * 2)
	end
`]
]);

function createPortCircuit(t, options) {
  const circuit = createLuaCircuit(t, options), { world, wiremod } = circuit, rebuilt = [];
  world.subscribe(({ type, entity }) => type === "entity:ports-changed" && rebuilt.push(entity.className));
  return {
    ...circuit, rebuilt,
    add: (className, config = {}) => world.spawnEntity(className, { config }),
    ask: (entity, expression) => wiremod.realm.run(`local E = Entity(...) return ${expression}`, "=test", entity.entIndex)[0]
  };
}

test("the ports of Wiremod as it is now are those of our screens", { skip }, async (t) => {
  const { add, chip, world, wiremod, rebuilt, problems } = createPortCircuit(t, { isLua: false });
  const names = ["gmod_wire_egp", "gmod_wire_egp_hud", "gmod_wire_screen", TEXT_SCREEN, DIGITAL_SCREEN, "gmod_wire_consolescreen"], screens = [];
  for (const name of names) screens.push(await add(name));
  const single = await add("gmod_wire_screen", { singleValue: true });
  screens.push(single);
  const look = () => screens.map(({ inputs, outputs }) => [describe(inputs), describe(outputs)]);
  const own = look();
  await chip("@outputs Out\nOut = 1");
  rebuilt.length = 0;
  await world.setWiremod(wiremod);
  await settle();
  assert.ok(screens.every(({ luaScreen }) => luaScreen));
  assert.deepEqual(look(), own);
  assert.ok(!rebuilt.some((name) => name !== "gmod_wire_expression2"), "no card is made anew for the same ports");
  single.updateConfig({ singleValue: false }, world);
  assert.deepEqual(describe(single.inputs), ["A:n", "B:n"]);
  await world.setWiremod(null);
  assert.deepEqual(describe(single.inputs), ["A:n", "B:n"]);
  assert.deepEqual(problems, []);
});

test("a screen gets the ports that a newer version of its class has", { skip }, async (t) => {
  const { add, ask, chip, world, rebuilt, problems } = createPortCircuit(t, { changeScripts: addScale });
  const source = await chip("@outputs Out\nOut = 21");
  const screen = await add(TEXT_SCREEN, { text: "Hello" });
  await settle();
  assert.deepEqual(describe(screen.inputs), ["String:s", "Font:s", "FGColor:v", "BGColor:v", "Scale:n"]);
  assert.deepEqual(describe(screen.outputs), ["Lines:n", "Wirelink:xwl"]);
  assert.equal(rebuilt.filter((name) => name === TEXT_SCREEN).length, 1);
  assert.equal(screen.inputs.get("String").value, "Hello", "ports that were there keep their value");
  world.connect(source.id, "Out", screen.id, "Scale");
  assert.equal(ask(screen, "E.scales"), "21 ");
  assert.equal(screen.outputs.get("Lines").value, 42);
  assert.deepEqual(problems, []);
});

test("a wire to a new port waits while the code of this project runs", { skip }, async (t) => {
  const { add, ask, chip, world, wiremod, problems } = createPortCircuit(t, { changeScripts: addScale });
  const source = await chip("@outputs Out\nOut = 21"), screen = await add(TEXT_SCREEN), shown = await add("gmod_wire_screen");
  world.connect(source.id, "Out", screen.id, "Scale");
  world.connect(screen.id, "Lines", shown.id, "A");
  assert.equal(shown.inputs.get("A").value, 42);
  await world.setWiremod(null);
  await settle();
  assert.deepEqual(describe(screen.inputs), ["String:s", "Font:s", "FGColor:v", "BGColor:v"]);
  assert.deepEqual(describe(screen.outputs), ["Wirelink:xwl"]);
  assert.equal(world.wires.size, 2);
  assert.equal(shown.inputs.get("A").value, 0);
  const blueprint = JSON.parse(JSON.stringify(exportBlueprint(world)));
  await world.setWiremod(wiremod);
  await settle();
  assert.equal(ask(screen, "E.scales"), "21 ");
  assert.equal(shown.inputs.get("A").value, 42);
  assert.equal(world.wires.size, 2);

  // The same out of a blueprint, for a circuit that begins with this mode
  const other = createPortCircuit(t, { changeScripts: addScale });
  await importBlueprint(other.world, blueprint);
  await settle();
  const pasted = [...other.world.entities.values()].find(({ className }) => className === TEXT_SCREEN);
  assert.equal(pasted.inputs.get("Scale").value, 21);
  assert.equal(other.ask(pasted, "E.scales").trim().split(" ").at(-1), "21");
  assert.equal(other.world.wires.size, 2);
  assert.deepEqual([problems, other.problems], [[], []]);
});

test("ports that a newer version does not have are gone with their wires, others can have another type", { skip }, async (t) => {
  const { add, chip, world, wiremod, step, problems } = createPortCircuit(t, {
    isLua: false,
    changeScripts: (scripts) => {
      rewrite(scripts, DIGITAL_SCREEN, [[`"PixelX", "PixelY", "PixelG", "Clk",`, `"PixelY", "PixelG", "Clk [STRING]",`], [`self:WriteCell(1048575, value)`, `self:WriteCell(1048575, tonumber(value) or 1)`]]);
      rewrite(scripts, "gmod_wire_consolescreen", [[`"CharX", "CharY",`, `"CharY",`]]);
      rewrite(scripts, "gmod_wire_egp_hud", [[`WireLib.CreateOutputs(self, { "wirelink [WIRELINK]" })`, `WireLib.CreateOutputs(self, { "wirelink [WIRELINK]", "entity [ENTITY]" })`]]);
    }
  });
  const source = await chip("@outputs Out\nOut = 1");
  const digital = await add(DIGITAL_SCREEN), consoleScreen = await add("gmod_wire_consolescreen"), hud = await add("gmod_wire_egp_hud");
  for (const name of ["PixelX", "PixelY", "Clk"]) world.connect(source.id, "Out", digital.id, name);
  await world.setWiremod(wiremod);
  await settle();
  assert.deepEqual(describe(digital.inputs).slice(0, 3), ["PixelY:n", "PixelG:n", "Clk:s"]);
  assert.deepEqual([...world.wires.values()].map(({ toPort }) => toPort), ["PixelY"]);
  assert.equal(digital.inputs.get("Clk").value, "");
  assert.deepEqual(describe(consoleScreen.inputs).slice(0, 2), ["CharY:n", "Char:n"]);
  assert.ok(hud.hasSpecialOutput("Entity"));
  assert.equal(hud.outputs.get("Entity").value, hud);
  step(5);
  await world.setWiremod(null);
  assert.ok(!hud.hasSpecialOutput("Entity"));
  assert.ok(digital.inputs.has("PixelX"));
  step(5);
  assert.deepEqual(problems, []);
});
