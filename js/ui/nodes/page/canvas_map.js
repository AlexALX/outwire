// js/ui/nodes/page/canvas_map.js
// The map of the canvas: boards and cards in the colors of their groups, and a frame around what is on the screen.

import { getChosenColor, getComponentKind } from "../component_kinds.js";

const DRAW_DELAY = 250; // ms, a card that is dragged changes all the time
const PADDING = 6; // pixels around everything
const CHANGES = new Set([
  "entity:added", "entity:removed", "node:changed", "board:added", "board:changed", "board:removed"
]);

/**
 * @param {object} options
 * @param {HTMLElement} options.el
 * @param {object} options.view ReteWorldView
 * @param {import("../canvas/viewport.js").Viewport} options.viewport
 * @param {import("./view_settings.js").ViewSettings} options.settings
 */
export function createCanvasMap({ el, view, viewport, settings }) {
  const canvas = el.querySelector("canvas");
  const frame = el.querySelector("i");
  let shown = null; // { x, y, zoom } of the canvas on the map
  let timer = 0;

  const showFrame = () => {
    if (!shown || !settings.get("map")) return;
    const { x, y, width, height } = view.getViewportWorldRect();
    frame.style.transform = `translate(${x * shown.zoom + shown.x}px, ${y * shown.zoom + shown.y}px)`;
    frame.style.width = `${width * shown.zoom}px`;
    frame.style.height = `${height * shown.zoom}px`;
  };

  const draw = () => {
    timer = 0;
    if (!settings.get("map")) return;
    const { clientWidth: width, clientHeight: height } = canvas;
    const scale = window.devicePixelRatio;
    canvas.width = width * scale; // also clears it
    canvas.height = height * scale;
    const box = viewport.getContentBox();
    shown = null;
    frame.hidden = !box;
    if (!box) return;

    const zoom = Math.min((width - 2 * PADDING) / box.width, (height - 2 * PADDING) / box.height);
    shown = { zoom, x: (width - box.width * zoom) / 2 - box.x * zoom, y: (height - box.height * zoom) / 2 - box.y * zoom };
    const context = canvas.getContext("2d");
    context.setTransform(scale * zoom, 0, 0, scale * zoom, shown.x * scale, shown.y * scale);
    context.globalAlpha = 0.75;
    for (const board of view.world.boards.getAll()) {
      context.fillStyle = board.color;
      context.fillRect(board.position.x, board.position.y, board.width, board.height);
    }
    context.globalAlpha = 1;
    const styles = getComputedStyle(el);
    for (const { id, ...card } of view.getBoxes()) {
      const entity = view.world.entities.get(id);
      if (!entity) continue;
      context.fillStyle = getChosenColor(view.world.nodes.get(id)) || styles.getPropertyValue(`--kind-${getComponentKind(entity.className).color}`);
      context.fillRect(card.x, card.y, card.width, card.height);
    }
    showFrame();
  };
  const update = () => {
    timer ||= setTimeout(draw, DRAW_DELAY);
  };

  const goTo = (e) => {
    if (!shown || !(e.buttons & 1)) return;
    const { left, top } = canvas.getBoundingClientRect();
    viewport.centerAt({ x: (e.clientX - left - shown.x) / shown.zoom, y: (e.clientY - top - shown.y) / shown.zoom });
  };
  el.addEventListener("pointerdown", (e) => {
    el.setPointerCapture(e.pointerId);
    goTo(e);
  });
  el.addEventListener("pointermove", goTo);

  view.world.subscribe(({ type }) => {
    if (CHANGES.has(type)) update();
  });
  view.area.addPipe((context) => {
    if (context?.type === "zoomed" || context?.type === "translated") showFrame();
    return context;
  });
  settings.watch(update);

  return { update };
}
