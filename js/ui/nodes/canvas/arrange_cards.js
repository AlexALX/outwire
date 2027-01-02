// js/ui/nodes/canvas/arrange_cards.js
// Puts cards of a circuit from a dupe where they belong. Their first places are only a guess: now it is known how big they are.

import { layoutGraph } from "../../../circuit/graph_layout.js";
import { CONNECTOR_GAP } from "../cables/connector_shapes.js";
import { getCommonBox } from "../node_clipboard.js";

/**
 * @param {import("../../../circuit/circuit_world.js").CircuitWorld} world
 * @param {object[]} entities with cards that are on the canvas already
 * @param {(id: string) => { x: number, y: number, width: number, height: number }} getCardBox
 * @param {(size: { width: number, height: number }) => { x: number, y: number }} getPlace where all of them together should be
 * @returns {{ x: number, y: number, width: number, height: number }} around them
 */
export function arrangeCards(world, entities, getCardBox, getPlace = () => ({ x: 0, y: 0 })) {
  const ids = new Set(entities.map(({ id }) => id));
  const getCardId = (id) => world.entities.get(id)?.hostNodeId ?? id; // parts of a CD Drive have no cards of their own
  const links = [...world.wires.values()].map(({ fromId, toId }) => [getCardId(fromId), getCardId(toId)]), docks = [];
  for (const { id, linkedPlugId, transmitter, other, link } of entities) {
    if (linkedPlugId) docks.push([id, linkedPlugId]);
    for (const partner of [transmitter, other, link]) if (partner) links.push([partner.id, id]);
  }
  const areHere = (pair) => pair.every((id) => ids.has(id));
  const boxes = entities.map(({ id }) => ({ id, width: getCardBox(id).width, height: getCardBox(id).height }));
  const inGame = entities.map(({ id }) => ({ id, place: world.nodes.get(id).gamePlace })).filter(({ place }) => place);
  const spots = new Map(inGame.map(({ id, place }) => [id, place.pos]));
  const cardOf = new Map(inGame.map(({ id, place }) => [place.id, id])); // the names of the dupe are not those of this circuit
  const bases = new Map(inGame.filter(({ place }) => place.base).map(({ id, place: { base } }) => [id, cardOf.get(base) ?? base]));
  const places = layoutGraph(boxes, links.filter(areHere), { docks: docks.filter(areHere), dockGap: CONNECTOR_GAP, bases, spots });
  const box = getCommonBox(boxes.map((card) => ({ ...card, ...places.get(card.id) })));
  const { x, y } = getPlace(box);
  for (const [id, place] of places) world.updateNode(id, { position: { x: Math.round(place.x + x - box.x), y: Math.round(place.y + y - box.y) } });
  world.turnLinks(entities);
  return { ...box, x, y };
}
