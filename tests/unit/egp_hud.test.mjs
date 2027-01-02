// The EGP HUD with the E2 of this project, js/entities/gmod_wire_egp_hud.js.
import test from "node:test";
import assert from "node:assert/strict";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { buildRenderView } from "../../js/wire/egp/egplib.js";
import { WIRELINK_OUTPUT_NAME } from "../../js/wire/wirelib.js";

async function createHudCircuit(code) {
  const registry = createCoreRegistry({ getScreenSize: () => [1024, 2048] }), chat = [];
  registry.world.chat.subscribeOutput(({ text }) => chat.push(text));
  const world = new CircuitWorld(new Map(ENTITY_CLASSES), { e2: { registry, loadInclude: () => "" } });
  const hud = await world.spawnEntity("gmod_wire_egp_hud", { config: {} });
  const chip = await world.spawnEntity("gmod_wire_expression2", { config: { code } });
  world.connect(hud.id, WIRELINK_OUTPUT_NAME, chip.id, "Egp");
  return { world, hud, chip, chat, step: (ticks) => { for (let i = 0; i < ticks; i += 1) registry.world.clock.step(15); } };
}

test("whoever uses it gets it, and chips hear of that", async () => {
  const { world, hud, chip, chat, step } = await createHudCircuit(`@inputs Egp:wirelink
@outputs Connected Users
    event egpHudConnect(Screen:wirelink, Player:entity, On:number) { Connected = On, Users = Egp:egpConnectedUsers():count() }`);
  const read = () => [hud.isOn && hud.hasBarePicture, chip.outputs.get("Connected").value, chip.outputs.get("Users").value];
  hud.use(world);
  step(2);
  assert.deepEqual(read(), [true, 1, 1]);
  hud.use(world);
  step(2);
  assert.deepEqual(read(), [false, 0, 0]);
  assert.deepEqual(chat, ["[EGP] EGP HUD Connected.", "[EGP] EGP HUD Disconnected."]);
});

test("a chip puts it there, and its places are pixels or stretched", async () => {
  const { world, hud, step } = await createHudCircuit(`@inputs Egp:wirelink
    if (~Egp) { Egp:egpHudEnable(1), Egp:egpBox(1, vec2(256, 128), vec2(512, 64)) }`);
  step(5);
  assert.equal(hud.isOn, true);
  assert.equal(hud.isStretched, false);
  hud.setInput("0 to 512", 1);
  assert.equal(hud.isStretched, true);
  const place = (options) => buildRenderView(hud, options).RenderTable.map(({ x, y, w, h }) => [x, y, w, h])[0];
  assert.deepEqual(place({}), [256, 128, 512, 64]);
  assert.deepEqual(place({ stretch: world.getScreenSize() }), [512, 512, 1024, 256]);
});
