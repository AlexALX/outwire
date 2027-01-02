import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { BeamKnob, chooseDirection, drawBeams, getBeamTexts } from "../../js/ui/nodes/canvas/beam_knob.js";
import { CircuitHistory } from "../../js/ui/nodes/circuit_history.js";
import { LinkDocks } from "../../js/ui/nodes/canvas/link_docks.js";
import { createTestCircuit, loadExample } from "./test_circuit.mjs";

const LASER = "gmod_wire_data_transferer";
const DISH = "gmod_wire_data_satellitedish";
const at = (x, y) => ({ node: { position: { x, y } } });

/** A circuit with a function that spawns a Transferer, and one that lets it think. */
function createLasers() {
  const circuit = createTestCircuit();
  const spawn = (x, y, config = {}) => circuit.world.spawnEntity(LASER, { ...at(x, y), config });
  const wait = (seconds) => { for (let i = 0; i < seconds / 0.015; i += 1) circuit.world.step(15); };
  return { ...circuit, spawn, wait };
}

const read = (entity) => [...entity.outputs.values()].map(({ value }) => value);
const isAt = (beam, target) => beam?.target === target;

test("a beam sends the inputs to the Transferer that it hits", async () => {
  const { spawn, wait } = createLasers();
  const [a, b] = [await spawn(0, 0), await spawn(800, 0)];
  assert.deepEqual([...a.inputs.keys()], ["Send", "Range", "A", "B", "C", "D", "E", "F", "G", "H"]);
  assert.deepEqual(a.color, { r: 255, g: 255, b: 255, a: 255 });
  a.setInput("B", 5);
  assert.deepEqual(read(b), [0, 0, 0, 0, 0, 0, 0, 0]);
  wait(0.2);
  assert.deepEqual(read(b), [0, 5, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(read(a), [0, 0, 0, 0, 0, 0, 0, 0], "it goes one way");
  assert.deepEqual(a.color, { r: 0, g: 255, b: 0, a: 255 });

  b.updateConfig({ direction: 180 });
  b.setInput("A", 7);
  wait(0.2);
  assert.equal(a.outputs.get("A").value, 7);
});

test("the direction is the one on the canvas", async () => {
  const { spawn } = createLasers();
  const laser = await spawn(0, 0);
  for (const [direction, x, y] of [[0, 500, 0], [90, 0, -500], [180, -500, 0], [-90, 0, 500], [45, 400, -400]]) {
    const target = await spawn(x, y, { range: 0 });
    laser.updateConfig({ direction });
    assert.ok(isAt(laser.getBeam(), target), `${direction}`);
    assert.equal(Math.round(laser.getDirectionTo(target.pos)), direction);
  }
  laser.updateConfig({ direction: 270 });
  assert.equal(laser.config.direction, -90);
});

test("the nearest target takes it, and what cannot receive it is no obstacle", async () => {
  const { world, spawn } = createLasers();
  const laser = await spawn(0, 0);
  const far = await spawn(900, 0);
  await world.spawnEntity("gmod_wire_expression2", at(300, 0));
  await world.spawnEntity("gmod_wire_button", at(400, 0));
  assert.ok(isAt(laser.getBeam(), far));
  const near = await spawn(600, 5);
  assert.ok(isAt(laser.getBeam(), near));
  world.updateNode(near.id, { position: { x: 600, y: 40 } });
  assert.ok(isAt(laser.getBeam(), far));
  world.updateNode(far.id, { position: { x: 900, y: 40 } }, { isDragging: true });
  assert.ok(isAt(laser.getBeam(), null), "also while a card is dragged");
});

test("the range comes from the settings and from the input", async () => {
  const { spawn, wait } = createLasers();
  const [laser, target] = [await spawn(0, 0, { range: 1000 }), await spawn(600, 0, { range: 0 })];
  assert.ok(isAt(laser.getBeam(), null));
  assert.deepEqual(laser.getBeam().end.map(Math.round), [982, 18, 64]);
  laser.setInput("Range", 1300);
  assert.ok(isAt(laser.getBeam(), target));
  laser.setInput("Range", 99999);
  assert.equal(laser.beamLength, 32000);
  laser.setInput("Range", 0);
  assert.equal(laser.getBeam(), null);
  laser.setInput("A", 1);
  wait(0.2);
  assert.equal(target.outputs.get("A").value, 0);
});

test("\"Default To Zero\" empties the outputs when nothing comes any more, otherwise they stay", async () => {
  for (const defaultZero of [false, true]) {
    const { spawn, wait } = createLasers();
    const [laser, target] = [await spawn(0, 0), await spawn(600, 0, { defaultZero })];
    laser.setInput("A", 3);
    wait(0.2);
    laser.triggerInput("Range", 0);
    wait(0.3);
    assert.equal(target.outputs.get("A").value, 3);
    wait(0.8);
    assert.equal(target.outputs.get("A").value, defaultZero ? 0 : 3);
  }
});

test("\"Ignore Zero\" keeps the last value that was not 0", async () => {
  const { spawn, wait } = createLasers();
  const [laser, target] = [await spawn(0, 0), await spawn(600, 0, { ignoreZero: true })];
  laser.setInput("A", 3);
  wait(0.2);
  laser.setInput("A", 0);
  wait(0.2);
  assert.equal(target.outputs.get("A").value, 3);
});

test("a Satellite Dish passes the values on to the Transferer that it is linked to", async () => {
  const { world, spawn, wait } = createLasers();
  const dish = await world.spawnEntity(DISH, at(600, 0));
  const [laser, receiver] = [await spawn(0, 0), await spawn(0, 900)];
  laser.setInput("A", 4);
  wait(0.2);
  assert.ok(isAt(laser.getBeam(), dish));
  assert.deepEqual(laser.color, { r: 255, g: 0, b: 0, a: 255 });

  assert.equal(dish.linkTo(dish), false);
  await dish.performAction("link", receiver.id, { world });
  wait(0.2);
  assert.equal(receiver.outputs.get("A").value, 4);
  assert.deepEqual(laser.color, { r: 0, g: 255, b: 0, a: 255 });

  world.removeEntity(receiver.id);
  assert.equal(dish.transmitter, null);
  assert.equal(dish.buildDupeInfo(), null);
});

test("a beam goes through the dishes of its own Transferer", async () => {
  const { world, spawn, wait } = createLasers();
  const [laser, other] = [await spawn(0, 0), await spawn(900, 0, { direction: 180 })];
  const dish = await world.spawnEntity(DISH, at(300, 0));
  dish.linkTo(laser);
  assert.ok(isAt(laser.getBeam(), other));
  assert.ok(isAt(other.getBeam(), dish), "it receives for it");
  laser.setInput("A", 1);
  other.setInput("A", 2);
  wait(0.2);
  assert.deepEqual([laser, other].map((entity) => entity.outputs.get("A").value), [2, 1]);
});

test("a dish clicks onto a Transferer, and several ones stand below each other", async () => {
  const { world, spawn } = createLasers();
  const getCardBox = (id) => ({ ...world.nodes.get(id).position, width: 300, height: 100 });
  const docks = new LinkDocks({ world, getCardBox });
  const [laser] = [await spawn(100, 50), await spawn(2000, 50)];
  const dishes = [];
  for (const y of [50, 174, 298]) {
    const dish = await world.spawnEntity(DISH, at(900, 900));
    assert.equal(docks.findHost(dish, { x: 900, y: 900 }), null);
    assert.ok(docks.findHost(dish, { x: 440, y: y + 20 }) === laser);
    const place = docks.getPlace(laser, dish);
    assert.deepEqual(place, { x: 424, y });
    dish.linkTo(laser);
    assert.equal(docks.getDocked(laser).length, dishes.length, "a link does not need the place");
    world.updateNode(dish.id, { position: place });
    dishes.push(dish);
    assert.deepEqual(docks.getDocked(laser).map(({ id }) => id), dishes.map(({ id }) => id));
  }
  assert.deepEqual(docks.getPlace(laser, dishes[1]), { x: 424, y: 174 }, "its own place is free for it");
  world.updateNode(dishes[1].id, { position: { x: 700, y: 174 } });
  assert.deepEqual(docks.getLinks().map(({ isDocked }) => isDocked), [true, false, true]);
});

test("undo links a dish again", async () => {
  const { world, spawn } = createLasers();
  const [laser, dish] = [await spawn(0, 0), await world.spawnEntity(DISH, at(500, 0))];
  const history = new CircuitHistory({ world, restore: async () => {} });
  const end = history.begin([dish.id]);
  dish.linkTo(laser);
  world.updateNode(dish.id, { position: { x: 324, y: 0 } });
  end();
  await history.track(() => dish.performAction("unlink", null, { world }));
  assert.equal(dish.transmitter, null);
  await history.undo();
  assert.ok(dish.transmitter === laser);
  await history.undo();
  assert.equal(dish.transmitter, null);
  assert.equal(world.nodes.get(dish.id).position.x, 500);
  await history.redo();
  assert.ok(dish.transmitter === laser);
});

test("a knob turns the beam to a target near the mouse, or by whole degrees", async () => {
  const { spawn } = createLasers();
  const laser = await spawn(0, 0, { range: 2000 });
  const target = await spawn(900, 130);
  const [x, y] = laser.pos;
  const exact = laser.getDirectionTo(target.pos);
  assert.equal(chooseDirection(laser, [x + 100, y - 11]), exact);
  assert.equal(chooseDirection(laser, [x + 100, y + 11]), 6);
  laser.updateConfig({ range: 500 });
  assert.equal(chooseDirection(laser, [x + 100, y - 11]), -6, "it is too far away");
});

/** The knob of an entity, on an element that only keeps what the knob does with it. */
function createKnob(entity) {
  const turns = { setAttribute: (_name, value) => { turns.transform = value; } };
  const el = { style: {}, dataset: {}, addEventListener() {}, querySelector: () => turns };
  globalThis.document = { createElement: () => el };
  const knob = new BeamKnob(entity, {});
  delete globalThis.document;
  return { knob, getLook: () => [el.dataset.beam, Number(turns.transform.match(/-?[\d.]+/)[0])] };
}

test("a laser looks along its beam, and a dish to the beam that hits it", async () => {
  const { world, spawn } = createLasers();
  const [laser, receiver] = [await spawn(0, 0), await spawn(0, 900, { range: 0 })];
  const [dish, idle] = [await world.spawnEntity(DISH, at(600, 0)), await world.spawnEntity(DISH, at(0, -500))];
  const looks = [laser, receiver, dish, idle].map(createKnob);
  const getLooks = () => {
    const svg = drawBeams(looks.map(({ knob }) => knob));
    return [svg.match(/beam--\w+/g), ...looks.map(({ getLook }) => getLook())];
  };
  assert.deepEqual(getLooks(), [["beam--refused"], ["refused", 0], ["off", 0], ["refused", -180], ["none", -135]]);
  dish.linkTo(receiver);
  assert.deepEqual(getLooks(), [["beam--hit"], ["hit", 0], ["off", 0], ["hit", -180], ["none", -135]]);
  laser.turnTo(-30);
  assert.deepEqual(getLooks(), [["beam--none"], ["none", 30], ["off", 0], ["none", -135], ["none", -135]]);
  laser.angles = [90, 90, 0]; // E2 does not change the settings
  assert.deepEqual(getLooks(), [["beam--refused"], ["refused", -90], ["off", 0], ["none", -135], ["refused", 90]]);
});

test("the hint of a laser and of a dish says what they do", async () => {
  const { world, spawn } = createLasers();
  const [laser, receiver] = [await spawn(0, 0), await spawn(0, 900)];
  const dish = await world.spawnEntity(DISH, at(600, 0));
  const [name, dishName] = [receiver, dish].map((entity) => world.getDisplayName(entity));
  assert.match(getBeamTexts(dish).status, /^Not linked/);
  dish.linkTo(receiver);
  assert.deepEqual(getBeamTexts(dish), { name: "Receiving dish", status: `Receives for ${name}`, way: "", help: "" });
  const { help, ...texts } = getBeamTexts(laser);
  assert.deepEqual(texts, { name: "Laser beam, 0°", status: `Sends to ${name}`, way: `via ${dishName}` });
  assert.match(help, /^Drag to turn/);
  laser.turnTo(45.4);
  assert.deepEqual(getBeamTexts(laser, true), { name: "Laser beam, 45°", status: "The beam hits nothing", way: "", help: "" });
});

test("the laser and the dish can stand at the right corner of their cards, and the entities with them", async () => {
  const { world, spawn } = createLasers();
  const laser = await spawn(0, 0), dish = await world.spawnEntity(DISH, { node: { position: { x: 0, y: 400 }, beamSide: "right" } });
  const [x, y] = laser.pos;
  world.updateNode(laser.id, { beamSide: "right" });
  assert.deepEqual([laser.pos[0] - x, laser.pos[1] - y], [2 * 318, 0], "a pixel is two units");
  assert.equal(dish.pos[0], laser.pos[0]);
  assert.equal(world.nodes.get(laser.id).getSavedProps().beamSide, "right");
  const { knob, getLook } = createKnob(dish);
  knob.place(world.nodes.get(dish.id));
  knob.show(null);
  assert.deepEqual(getLook(), ["none", -45], "away from the card");
  world.updateNode(laser.id, { beamSide: "left" });
  assert.deepEqual(laser.pos.slice(0, 2), [x, y]);
  const button = await world.spawnEntity("gmod_wire_button", { node: { position: { x: 0, y: 0 }, beamSide: "right" } });
  assert.deepEqual(button.pos.slice(0, 2), [0, 0], "others have only one place");
});

test("undo turns a beam back", async () => {
  const { world, spawn } = createLasers();
  const laser = await spawn(0, 0, { direction: 10 });
  const target = await spawn(300, 700);
  const history = new CircuitHistory({ world, restore: async () => {} });
  const end = history.begin([laser.id]);
  laser.turnTo(-120);
  end();
  await history.track(() => laser.performAction("aim", target.id, { world }));
  assert.ok(isAt(laser.getBeam(), target));

  const [changed] = await history.undo();
  assert.ok(changed === laser);
  assert.equal(laser.config.direction, -120);
  await history.undo();
  assert.equal(laser.config.direction, 10);
  assert.ok(isAt(laser.getBeam(), null));
  await history.redo();
  await history.redo();
  assert.ok(isAt(laser.getBeam(), target));
});

test("a blueprint keeps the beam and the link of a dish", async () => {
  const source = createLasers();
  const dish = await source.world.spawnEntity(DISH, at(300, -300));
  const laser = await source.spawn(0, 0, { range: 3000, defaultZero: true, ignoreZero: true });
  const receiver = await source.spawn(0, 900);
  dish.linkTo(receiver);
  await laser.performAction("aim", dish.id, { world: source.world });

  const { world } = createTestCircuit();
  const { errors, idMap } = await importBlueprint(world, JSON.stringify(exportBlueprint(source.world)));
  assert.deepEqual(errors ?? [], []);
  const [pastedLaser, pastedDish, pastedReceiver] = [laser, dish, receiver].map(({ id }) => world.entities.get(idMap.get(id)));
  assert.deepEqual(pastedLaser.config, { range: 3000, direction: laser.config.direction, defaultZero: true, ignoreZero: true });
  assert.ok(isAt(pastedLaser.getBeam(), pastedDish));
  assert.ok(pastedLaser.getBeam().receiver === pastedReceiver);
});

test("E2 turns the beam with the entity", async () => {
  const { world, spawn } = createLasers();
  const [laser, target] = [await spawn(0, 0), await spawn(0, -500)];
  assert.ok(isAt(laser.getBeam(), null));
  laser.angles = [90, 90, 0]; // setAng(ang(90, 90, 0))
  assert.ok(isAt(laser.getBeam(), target));
  assert.equal(world.entityWorld.getById(laser.entIndex), laser);
});

test("two network switches of ALX PC are connected by their lasers", async () => {
  const { world, spawn, step } = createLasers();
  const code = await loadExample("alx_pc/NetworkSwitch");
  /** As in the dupe "laser" of ALX PC: the laser is on while the switch is. */
  const spawnSwitch = async (x, direction) => {
    const laser = await spawn(x, 0, { direction, wirelinkOutput: true });
    const chip = await world.spawnEntity("gmod_wire_expression2", { config: { code } });
    assert.equal(chip.lastError, "");
    const gate = await world.spawnEntity("gmod_wire_gate", { config: { action: "*" } });
    const range = await world.spawnEntity("gmod_wire_value", { config: { values: [{ name: "1", type: "n", value: "500" }] } });
    world.connect(laser.id, "C", chip.id, "NetSocketC_1");
    world.connect(laser.id, "Wirelink", chip.id, "NetSocket_1");
    world.connect(chip.id, "EntID", laser.id, "C");
    world.connect(chip.id, "EntID", gate.id, "A");
    world.connect(range.id, [...range.outputs.keys()][0], gate.id, "B");
    world.connect(gate.id, "Out", laser.id, "Range");
    return { laser, chip };
  };
  const [a, b] = [await spawnSwitch(0, 0), await spawnSwitch(300, 180)];
  assert.equal(a.laser.getBeam(), null);

  const isOnline = ({ chip }) => chip.outputs.get("NetSocketIndG_1").value;
  for (const { chip } of [a, b]) {
    chip.setInput("Start", 1, world);
    for (let i = 0; i < 100; i += 1) step();
  }
  assert.ok(isAt(a.laser.getBeam(), b.laser));
  assert.equal(a.laser.outputs.get("C").value, b.chip.entIndex);
  assert.equal(b.laser.outputs.get("B").value, a.laser.entIndex);
  assert.deepEqual([a, b].map(isOnline), [1, 1]);
});
