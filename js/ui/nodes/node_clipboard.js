// js/ui/nodes/node_clipboard.js
// Copies of nodes for Ctrl+C, Ctrl+V and Ctrl+D. Each one is a blueprint of a part of the circuit, so
// a pasted entity keeps what its class saves (E2 code and includes, DHDD memory, ...).

import { exportBlueprintNode, exportBoards, exportConstraints, getHostedIds } from "../../circuit/blueprint.js";
import { Board } from "../../circuit/boards.js";
import { normalizePosition } from "../../circuit/circuit_node.js";

const USUAL_CARD = Object.freeze({ width: 240, height: 160 }); // pixels of the canvas, most cards are about as big

export function cloneData(value) {
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value));
  }
}

/** The smallest box around all of them. */
export function getCommonBox(boxes) {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y
  };
}

/**
 * Copies entities with their nodes and with the wires and ropes between them. Those to other entities are left out.
 * @param {import("../../circuit/circuit_world.js").CircuitWorld} world
 * @param {object[]} entities at least one if there is no board; a contraption is copied with everything in it
 * @param {(id: string) => { x: number, y: number, width: number, height: number }} getCardBox
 * @param {import("../../circuit/boards.js").Board[]} [boards] they are copied too, but not what stands on them
 * @param {object} [dupeOptions] see exportBlueprintNode()
 * @returns {{ ids: string[], box: object, entities: object[], wires: object[], constraints: object[], boards: object[] }}
 *   ids: of the given entities and boards, box: around all of them, the rest is for importBlueprint()
 */
export function copyNodes(world, entities, getCardBox, boards = [], dupeOptions = {}) {
  const ids = entities.map(({ id }) => id);
  const allIds = new Set(entities.flatMap((entity) => [entity, ...(entity.getHostedEntities?.() ?? [])]).map(({ id }) => id));
  return cloneData({
    ids: [...ids, ...boards.map(({ id }) => id)],
    box: getCommonBox([...ids.map(getCardBox), ...boards.map(({ box }) => box)]),
    // In the order of the circuit, as in a blueprint: chips start in it
    entities: [...world.nodes.values()].filter(({ id }) => allIds.has(id)).map((node) => exportBlueprintNode(node, dupeOptions)),
    wires: [...world.wires.values()].filter(({ fromId, toId }) => allIds.has(fromId) && allIds.has(toId)),
    constraints: exportConstraints(world, allIds),
    boards: exportBoards(boards)
  });
}

/**
 * A blueprint as such a copy, to paste it into the circuit. Blueprints do not know how big cards are, so its box is not exact.
 * @param {object} blueprint from readBlueprint()
 * @returns {object} see copyNodes(), without ids
 */
export function toCopy({ camera: _camera, ...blueprint }) {
  const hostedIds = getHostedIds(blueprint.entities);
  const entities = blueprint.entities.map((record) => ({ ...record, node: { ...record.node, position: normalizePosition(record.node?.position) } }));
  const boards = blueprint.boards.map((record) => ({ ...record, position: normalizePosition(record.position) }));
  const cards = entities.filter(({ id }) => !hostedIds.has(id)).map(({ node }) => ({ ...node.position, ...USUAL_CARD }));
  const boxes = [...cards, ...boards.map((record) => new Board(0, record).box)];
  return { ...blueprint, entities, boards, box: boxes.length ? getCommonBox(boxes) : { x: 0, y: 0, width: 0, height: 0 } }; // only marks
}

/** The same copy with the left top corner of its box in another place. */
export function moveCopy(copy, { x, y }) {
  const moved = cloneData(copy);
  for (const item of [...moved.entities.map(({ node }) => node), ...moved.boards]) {
    item.position = { x: item.position.x + x - copy.box.x, y: item.position.y + y - copy.box.y };
  }
  Object.assign(moved.box, { x, y });
  return moved;
}
