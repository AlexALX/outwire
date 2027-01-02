// The connector that links Starfall screens and HUDs to their chip on the canvas. Starfall itself does not run here.

import test from "node:test";
import assert from "node:assert/strict";
import { exportBlueprint, importBlueprint } from "../../js/circuit/blueprint.js";
import { CircuitWorld } from "../../js/circuit/circuit_world.js";
import { ENTITY_CLASSES } from "../../js/entities/index.js";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { drawConnector } from "../../js/ui/nodes/cables/connector_shapes.js";
import { arrangeCards } from "../../js/ui/nodes/canvas/arrange_cards.js";
import { LinkDocks } from "../../js/ui/nodes/canvas/link_docks.js";
import { createView, press } from "./test_view.mjs";

const WIDTH = 230, GAP = 24, HEIGHT = 100; // of the cards of createView()

function createCircuit() {
  const world = new CircuitWorld(ENTITY_CLASSES, { e2: { registry: createCoreRegistry() } });
  const view = createView(world);
  view._linkDocks = new LinkDocks({ world, getCardBox: (id) => view.getCardBox(id) });
  const spawn = (className, x, y, linkConnector = true) => (
    world.spawnEntity(className, { deferCompile: true, node: { position: { x, y }, linkConnector } })
  );
  const drag = (entity, dx, dy) => {
    view.select([entity]);
    const mouse = press(view, entity);
    mouse.move(dx, dy);
    mouse.release();
  };
  const getPlace = ({ id }) => Object.values(world.nodes.get(id).position);
  return { world, view, spawn, drag, getPlace };
}

test("only Starfall cards have this connector, and only after somebody has added it", async () => {
  const { world, spawn } = createCircuit();
  const getSide = ({ id }) => world.nodes.get(id).connectorSide;
  const cards = [await spawn("starfall_processor", 0, 0, false), await spawn("starfall_screen", 500, 0, false), await spawn("starfall_hud", 900, 0, false)];
  assert.deepEqual(cards.map(getSide), [null, null, null]);
  assert.deepEqual(world.nodes.get(cards[0].id).getSavedProps(), { position: { x: 0, y: 0 } });
  for (const { id } of cards) world.updateNode(id, { linkConnector: true });
  assert.deepEqual(cards.map(getSide), ["right", "left", "left"]);
  assert.equal(getSide(await spawn("gmod_wire_button", 0, 500)), null);
  const pictures = ["", "dish", "starfall"].flatMap((type) => [drawConnector(type, true), drawConnector(type, false)]);
  assert.equal(new Set(pictures).size, 6);
});

test("many screens and HUDs click onto one chip, and each of them has only one chip", async () => {
  const { world, view, spawn, drag, getPlace } = createCircuit();
  const chip = await spawn("starfall_processor", 0, 0), other = await spawn("starfall_processor", 0, 2000);
  const cards = [await spawn("starfall_screen", 1000, 0), await spawn("starfall_screen", 1000, 300), await spawn("starfall_hud", 1000, 600)];
  cards.forEach((card, i) => {
    const [x, y] = getPlace(card);
    drag(card, WIDTH + GAP + 10 - x, i * (HEIGHT + GAP) + 10 - y);
  });
  assert.deepEqual(cards.map((card) => card.link === chip), [true, true, true]);
  assert.deepEqual(cards.map(getPlace), [0, 1, 2].map((i) => [WIDTH + GAP, i * (HEIGHT + GAP)]));

  drag(chip, 100, 50);
  assert.deepEqual(cards.map(getPlace), [0, 1, 2].map((i) => [WIDTH + GAP + 100, i * (HEIGHT + GAP) + 50]), "they go along");
  drag(cards[1], 700, 0);
  assert.equal(cards[1].link, chip, "it can stand anywhere");
  const [x, y] = getPlace(cards[1]);
  drag(cards[1], WIDTH + GAP - x, 2000 - y);
  assert.deepEqual(cards.map(({ link }) => link === chip), [true, false, true]);
  assert.equal(cards[1].link, other);

  await view.history.undo();
  assert.deepEqual([cards[1].link === chip, getPlace(cards[1])], [true, [x, y]]);
  view._change = (change) => view.history.track(change);
  const wire = { linkedId: cards[0].id };
  assert.equal(view.describeWire(wire), [cards[0], chip].map((entity) => world.getDisplayName(entity)).join(" → "));
  view.removeWire(wire);
  assert.equal(cards[0].link, null);
  await view.history.undo();
  assert.equal(cards[0].link, chip);
});

test("the connectors of Starfall, of dishes and of plugs do not take each other, nor cards without one", async () => {
  const { spawn, drag } = createCircuit();
  await spawn("starfall_processor", 0, 0, false);
  await spawn("gmod_wire_data_transferer", 0, 1000);
  await spawn("gmod_wire_socket", 0, 2000);
  const screen = await spawn("starfall_screen", 1000, 0), dish = await spawn("gmod_wire_data_satellitedish", 1000, 3000);
  drag(screen, WIDTH + GAP - 1000, 0);
  assert.equal(screen.link, null, "the chip has no connector");
  for (let i = 1; i <= 2; i++) drag(screen, 0, 1000);
  assert.equal(screen.link, null);
  drag(dish, WIDTH + GAP - 1000, -3000);
  assert.equal(dish.transmitter, null);
});

test("a link brings the connectors along, wherever it comes from, and they look at each other", async () => {
  const { world, view, spawn } = createCircuit();
  const getSides = (...entities) => entities.map(({ id }) => world.nodes.get(id).connectorSide);
  const chip = await spawn("starfall_processor", 1000, 0, false), screen = await spawn("starfall_screen", 0, 0, false);
  view.history.track(() => screen.linkTo(chip));
  assert.deepEqual(getSides(chip, screen), ["left", "right"]);
  await view.history.undo();
  assert.deepEqual([screen.link, ...getSides(chip, screen)], [null, null, null]);
  await view.history.redo();
  assert.deepEqual([screen.link, ...getSides(chip, screen)], [chip, "left", "right"]);
  const hud = await spawn("starfall_hud", 2000, 0, false);
  hud.linkTo(chip);
  assert.deepEqual(getSides(chip, hud), ["left", "left"], "the chip has its connector already");

  for (const { id } of [screen, chip]) { // without a connector there is no link
    view.history.track(() => world.setLinkConnector(id, false));
    assert.deepEqual([screen.link, hud.link], [null, id === chip.id ? null : chip]);
    await view.history.undo();
    assert.deepEqual([screen.link, hud.link, ...getSides(chip, screen)], [chip, chip, "left", "right"]);
  }
  world.removeEntity(hud.id);

  const [above, below] = [await spawn("starfall_screen", 5000, 0, false), await spawn("starfall_processor", 5000, 600, false)];
  above.linkTo(below);
  assert.deepEqual(getSides(above, below), ["left", "left"]);
  for (const { id } of [above, below]) world.removeEntity(id);

  // As a dupe does it: the links are there before the places of the cards are known
  const cards = [await spawn("starfall_screen", 0, 0, false), await spawn("starfall_screen", 0, 0, false), await spawn("starfall_processor", 0, 0, false)];
  for (const card of cards.slice(0, 2)) card.linkTo(cards[2]);
  arrangeCards(world, cards, (id) => view.getCardBox(id));
  const [x, , chipX] = cards.map(({ id }) => world.nodes.get(id).position.x);
  assert.ok(chipX + WIDTH < x, "the screens are beside their chip");
  assert.deepEqual(getSides(...cards), ["left", "left", "right"]);
  for (const { id } of cards) world.removeEntity(id);

  const record = JSON.parse(JSON.stringify(exportBlueprint(world)));
  for (const { node } of record.entities) for (const key of ["linkConnector", "side"]) delete node[key]; // as from before there were connectors
  const { world: second, view: secondView } = createCircuit();
  await importBlueprint(second, record);
  const [link] = secondView._linkDocks.getLinks();
  assert.deepEqual([link.type, link.host.className], ["starfall", "starfall_processor"]);
  assert.deepEqual([link.host, link.linked].map(({ id }) => second.nodes.get(id).connectorSide), ["left", "right"]);

  view.history.track(() => world.removeEntity(chip.id), [chip]);
  assert.equal(screen.link, null);
  await view.history.undo();
  assert.equal(screen.link, world.entities.get(chip.id), "the chip that is back has its screen");
});
