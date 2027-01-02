// The canvas without a page, for tests of what the mouse does there.

import { importBlueprint } from "../../js/circuit/blueprint.js";
import { Board } from "../../js/circuit/boards.js";
import { BoardDocks } from "../../js/ui/nodes/boards/board_docks.js";
import { getCableEndWidth } from "../../js/ui/nodes/cables/cable_shapes.js";
import { PlugDocks } from "../../js/ui/nodes/canvas/plug_docks.js";
import { CircuitHistory } from "../../js/ui/nodes/circuit_history.js";
import { ReteWorldView } from "../../js/ui/nodes/rete_adapter.js";

/** Cards are 230 pixels wide, plugs in the minimal view are only the ends of their cables. */
export function createView(world) {
  const view = Object.assign(Object.create(ReteWorldView.prototype), {
    world,
    selectedIds: new Set(),
    history: new CircuitHistory({
      world, restore: (nodes) => importBlueprint(world, nodes, { clearExisting: false, keepNumbers: true })
    }),
    cardEls: { get: () => null, values: () => [] },
    refreshReadouts() {},
    redrawWires() {},
    addEntityNode() {},
    onSelect() {},
    _findDropHost: () => null,
    _clientToArea: (x, y) => ({ x, y }),
    _snapGuide: { setAttribute() {} },
    _blockedGuide: { setAttribute() {} },
    select(entities) {
      view.selectedIds = new Set(entities.map(({ id }) => id));
    },
    getCardBox: (id) => {
      const { position, cardView, entity } = world.nodes.get(id);
      const isCableEnd = cardView === "minimal" && entity.className === "gmod_wire_plug" && Boolean(world.cables.get(id));
      const size = isCableEnd ? { width: getCableEndWidth(entity.config.connector), height: 34, connectorY: 17 }
        : { width: 230, height: 100, connectorY: 40 };
      return { ...position, ...size, isCableEnd, isMinimal: false };
    }
  });
  view._plugDocks = new PlugDocks({ world, getCardBox: (id) => view.getCardBox(id) });
  view._linkDocks = { getHost: () => null, getDocked: () => [], isDockable: () => false };
  view._boardDocks = new BoardDocks({
    world, plugDocks: view._plugDocks, linkDocks: view._linkDocks,
    getCardBox: (id) => view.getCardBox(id), getEntities: () => view.getCanvasEntities()
  });
  return view;
}

export const spawn = (world, kind, x, y, config = {}, side = "") => (
  world.spawnEntity(`gmod_wire_${kind}`, { config, node: { position: { x, y }, side } })
);

/**
 * Presses the mouse on the card of an entity, on a rope or on the strip of a board, and returns what moves and releases it.
 * @param {{ ctrlKey?: boolean, isGrip?: boolean }} [options] isGrip: it takes the corner of a board
 */
export function press(view, target, { ctrlKey = false, isGrip = false } = {}) {
  const event = {
    button: 0, pointerId: 1, target: { closest: () => null }, stopPropagation() {}, clientX: 0, clientY: 0, ctrlKey
  };
  let send;
  if (target.ents || target instanceof Board) {
    globalThis.window = new EventTarget();
    send = (type, place) => window.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, ...place }));
    if (isGrip) view._resizeBoard(target, event);
    else view._takeItems(target.ents?.filter(({ className }) => className === "gmod_wire_plug") ?? [target], event);
  } else {
    const handlers = new Map();
    const header = { addEventListener: (type, handler) => handlers.set(type, handler) };
    view._enableCardDrag({ querySelector: () => header, classList: { contains: () => false } }, target);
    send = (type, place) => handlers.get(type)({ ...event, type, ...place });
    send("pointerdown", {});
  }
  let place = {};
  return {
    move(clientX, clientY) {
      place = { clientX, clientY };
      send("pointermove", place);
    },
    release: () => send("pointerup", place)
  };
}
