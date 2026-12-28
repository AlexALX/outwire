// js/ui/nodes/scene/scene_arranger.js
// The user arranges the scene: covers lie on what stands in it and take the mouse, and what is selected is moved and removed by keys too,
// with the same ones as on the canvas.

import { escapeHtml } from "../../common/escape_html.js";
import { followPointer } from "../../common/follow_pointer.js";
import { drawIcon } from "../../common/icons.js";
import { isNearPress } from "../../common/pointers.js";
import { getShortcutKey, shouldHandleNodeShortcuts } from "../../common/keyboard_shortcuts.js";
import { KeyMove } from "../canvas/key_move.js";
import { attachSelectionFrame, isAddingToSelection } from "../canvas/selection_frame.js";
import { getComponentKind } from "../component_kinds.js";
import { pullDevice } from "../windows/device_windows.js";
import { pressThrough } from "./press_through.js";
import { GRID, limitMove, pullPanel, toPixels, toUnits, withPanelContent } from "./scene_layout.js";

const EDGES = ["e", "w", "s", "se", "sw"];
const MIN_WIDTH = 5 * GRID; // units, so it is the same with every zoom
const FAR = 100000; // pixels, see pullFreely()
const KEY_STEPS = Object.freeze({ usual: GRID, fast: 5 * GRID, fine: 1 }); // units

const DOUBLE_CLICK_TIME = 450; // ms

/** Not "dblclick", which not every browser sends for a finger. What was moved was not clicked. */
function listenToDoubleClick(el, onDoubleClick) {
  let press = null, lastTime = -Infinity;
  el.addEventListener("pointerdown", (e) => { press = e; }, true);
  el.addEventListener("click", (e) => {
    const isClick = !e.target.closest("button") && press && isNearPress(press, e);
    const isSecond = isClick && e.timeStamp - lastTime < DOUBLE_CLICK_TIME;
    lastTime = isClick && !isSecond ? e.timeStamp : -Infinity;
    if (isSecond) onDoubleClick(e);
  });
}

const drawCover = ({ icon, color, name, isMark }) => `
  <div class="scene-cover" data-kind="${color ?? ""}">
    ${isMark ? `<button type="button" class="scene-cover-edit" data-hint="Change the text and the color" data-hint-key="Double click" aria-label="Change the text and the color">${drawIcon("edit")}</button>`
    : `<span>${drawIcon(icon)}<strong>${escapeHtml(name)}</strong></span>`}
    <button type="button" class="scene-cover-remove" data-hint="Remove from the scene" data-hint-key="Delete" aria-label="Remove from the scene">${drawIcon("close")}</button>
    ${EDGES.map((edge) => `<i class="device-window-edge" data-edge="${edge}"></i>`).join("")}
  </div>`;

/** The same as pullDevice() without the edges of the page: the scene goes on there if it is zoomed. */
function pullFreely(box, edge, dx, dy, shape) {
  const pulled = pullDevice({ ...box, x: box.x + FAR, y: box.y + FAR }, edge, dx, dy, shape, { width: 2 * FAR, height: 2 * FAR, header: 0 });
  return { ...pulled, x: pulled.x - FAR, y: pulled.y - FAR };
}

/**
 * @param {object} options
 * @param {HTMLElement} options.el the scene
 * @param {() => boolean} options.isArranging
 * @param {object} options.world
 * @param {import("../circuit_history.js").CircuitHistory} options.history
 * @param {Map<string, { el: HTMLElement, content: object }>} options.items what the scene shows, by the ids of the entities, labels and panels
 * @param {() => import("./scene_layout.js").Fit} options.getFit of what can be seen now
 * @param {() => { width: number, height: number, header: number }} options.getRoom
 * @param {() => boolean} options.isZoomed there is more beyond the edges of the page
 * @param {() => import("./scene_layout.js").Box[]} options.getBoxes of all that is there, in units
 * @param {(id: string) => object|null} options.getPlace null: it is not in the scene
 * @param {(id: string, place: { x: number, y: number, width: number, height?: number }) => void} options.setPlace
 * @param {(id: string, place: object) => import("./scene_layout.js").Box} options.toBox
 * @param {(item: object, box: import("./scene_layout.js").Box) => void} options.placeItem in pixels
 * @param {(ids: string[]) => void} options.onRemove
 * @param {(id: string) => void} options.onEdit the text and the color of a label or a panel
 * @param {() => void} options.onSelect something else is selected, or the mode for it has changed
 */
export function createSceneArranger({
  el: sceneEl, isArranging, world, history, items, getFit, getRoom, isZoomed, getBoxes, getPlace, setPlace, toBox, placeItem, onRemove, onEdit, onSelect
}) {
  let selected = new Set(); // ids
  let isSelecting = false; // the mode for fingers: taps and frames add to the selection

  const getBox = (id, place = getPlace(id)) => toPixels(toBox(id, place), getFit());
  const isThere = (id) => items.has(id) && Boolean(getPlace(id));

  const select = (ids) => {
    selected = new Set(ids);
    for (const [id, { el }] of items) el.classList.toggle("is-selected", selected.has(id));
    onSelect();
  };
  /** Adds it to the selection or takes it out. */
  const toggle = (id) => select(selected.has(id) ? [...selected].filter((other) => other !== id) : [...selected, id]);

  const setSelecting = (isOn) => {
    isSelecting = isOn;
    sceneEl.classList.toggle("is-selecting", isOn);
    onSelect();
  };
  /** Does this press only select, also what stands there? */
  const isPicking = (e) => isArranging() && (isSelecting || isAddingToSelection(e));

  /** @param {[string, object][]} places by ids. All of them are one step of the history */
  const save = (places) => history.track(() => {
    for (const [id, place] of places) if (isThere(id)) setPlace(id, place);
  });

  /** All that is selected goes the same way, and what lies on panels goes along. */
  const startMove = () => {
    const from = withPanelContent(getBoxes(), [...selected]).filter(isThere).map((id) => [id, getPlace(id)]);
    if (!from.length) return null;
    const boxes = from.map(([id]) => getBox(id));
    const setHeld = (isHeld) => from.forEach(([id]) => items.get(id)?.el.classList.toggle("is-held", isHeld));
    let places = null;
    setHeld(true);
    return {
      /** @param {number} dx pixels from where it was @returns {{ dx: number, dy: number }} as far as the page allows */
      limit: (dx, dy) => (isZoomed() ? { dx, dy } : limitMove(boxes, dx, dy, getRoom())),
      /** @param {number} dx units from where it was */
      moveTo(dx, dy) {
        places = dx || dy || places ? from.map(([id, place]) => [id, { ...place, x: place.x + dx, y: place.y + dy }]) : null;
        for (const [id, place] of places ?? []) if (isThere(id)) placeItem(items.get(id), getBox(id, place));
      },
      /** @returns {boolean} whether it was moved */
      end() {
        setHeld(false);
        if (places) save(places);
        return Boolean(places);
      }
    };
  };

  /** What the mouse has goes to the grid, and the others keep their places beside it. */
  const drag = (e, id) => {
    if (!selected.has(id)) select([id]);
    const move = startMove(), place = getPlace(id), box = getBox(id), fit = getFit();
    followPointer(e, (x, y) => {
      const { dx, dy } = move.limit(x, y);
      const next = toUnits({ x: box.x + dx, y: box.y + dy, size: box.width }, fit);
      move.moveTo(dx ? next.x - place.x : 0, dy ? next.y - place.y : 0);
    }, (isLetGo) => {
      if (move.end() || !isLetGo || !isThere(id)) return;
      if (isSelecting) toggle(id); // a click
      else select([id]);
    });
  };

  const pull = (e, id, edge) => {
    const item = items.get(id), { x, y, width: size } = getBox(id);
    const shape = { ...item.content.shape, min: MIN_WIDTH * getFit().scale };
    let place = null;
    select([id]);
    item.el.classList.add("is-held");
    followPointer(e, (dx, dy) => {
      if (!isThere(id) || !(dx || dy || place)) return;
      const box = { x, y, size }, { scale } = getFit();
      if (world.panels.get(id)) place = pullPanel(getPlace(id), edge, dx / scale, dy / scale, MIN_WIDTH);
      else place = toUnits(isZoomed() ? pullFreely(box, edge, dx, dy, shape) : pullDevice(box, edge, dx, dy, shape, getRoom()), getFit());
      placeItem(item, getBox(id, place));
    }, () => {
      item.el.classList.remove("is-held");
      if (place) save([[id, place]]);
    });
  };

  const addCover = (id) => {
    const { el } = items.get(id), entity = world.entities.get(id); // none: it is a label or a panel
    el.insertAdjacentHTML("beforeend", drawCover(entity
      ? { ...getComponentKind(entity.className), name: world.nodes.get(id).numberedName } : { isMark: true }));
    el.classList.toggle("is-selected", selected.has(id));
    const cover = el.lastElementChild;
    const onPress = (target, start) => target.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      e.stopPropagation();
      start(e);
    });
    onPress(cover, (e) => drag(e, id));
    for (const edgeEl of cover.querySelectorAll(".device-window-edge")) onPress(edgeEl, (e) => pull(e, id, edgeEl.dataset.edge));
    cover.querySelector(".scene-cover-remove").onclick = () => onRemove([id]);
    if (!entity) cover.querySelector(".scene-cover-edit").onclick = () => onEdit(id);
    listenToDoubleClick(cover, (e) => {
      if (entity) pressThrough(e, el, cover);
      else onEdit(id);
    });
  };

  const findItem = (target) => {
    const itemEl = target.closest(".scene-item");
    return [...items].find(([, { el }]) => el === itemEl)?.[0];
  };
  /** From the page to the scene, in which the frame is drawn. */
  const toScene = (x, y) => {
    const { left, top } = sceneEl.getBoundingClientRect();
    return { x: x - left, y: y - top };
  };
  attachSelectionFrame({
    container: sceneEl,
    layer: sceneEl,
    toCanvas: toScene,
    getZoom: () => 1,
    getBoxes: () => [...items].map(([id, { el }]) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { id, ...toScene(x, y), width, height, isBig: Boolean(world.panels.get(id)) };
    }),
    getSelected: () => [...selected],
    onSelect: (ids) => select(ids.filter(isThere)),
    itemSelector: ".scene-item",
    isOff: (target) => !isArranging() || Boolean(target.closest(".scene-zoom, .scene-selection")),
    isSelecting: isPicking,
    isHandle: (target, e) => !isAddingToSelection(e) && selected.has(findItem(target)),
    onPick: (target) => {
      const id = findItem(target);
      if (id) toggle(id);
    }
  });

  /** From the first arrow that is pressed until the last one is let go: what the page does not allow is not caught up. */
  const keyMove = new KeyMove(() => {
    const move = startMove();
    let x = 0, y = 0; // units
    return move && {
      move(dx, dy) {
        const { scale } = getFit(), wanted = { x: x + dx, y: y + dy };
        const allowed = move.limit(wanted.x * scale, wanted.y * scale);
        x = Math.trunc(allowed.dx / scale + Math.sign(allowed.dx) * 1e-6); // 24 must not become 23.999
        y = Math.trunc(allowed.dy / scale + Math.sign(allowed.dy) * 1e-6);
        move.moveTo(x, y);
      },
      end: move.end
    };
  }, KEY_STEPS);
  document.addEventListener("keyup", (e) => keyMove.release(e));
  window.addEventListener("blur", () => keyMove.end());
  document.addEventListener("pointerdown", () => keyMove.end(), true);

  return {
    addCover,
    select,
    isPicking,

    get isSelecting() {
      return isSelecting;
    },
    set isSelecting(isOn) {
      setSelecting(isOn);
    },

    /** @returns {string[]} ids */
    get selected() {
      return [...selected];
    },

    /** The covers are gone. */
    stop() {
      keyMove.end();
      setSelecting(false);
      select([]);
    },

    /** @param {string[]} [ids] what goes out of the scene @param {boolean} [isWithContent] and what lies on panels */
    remove: (ids = [...selected], isWithContent = false) => onRemove(isWithContent ? withPanelContent(getBoxes(), ids) : ids),
    selectAll: () => select(items.keys()),
    selectWithContent: (ids) => select(withPanelContent(getBoxes(), ids)),
    findItem,

    /** Something else is in the scene now. */
    update: () => select([...selected].filter((id) => getPlace(id))),

    /** @param {KeyboardEvent} e "keydown" @returns {boolean} whether it was a key for this */
    press(e) {
      const { activeElement } = document;
      if (!shouldHandleNodeShortcuts(e, { canvasFocused: true, activeElement })) return false;
      if (keyMove.press(e, activeElement)) return true;
      if ((e.ctrlKey || e.metaKey) && getShortcutKey(e) === "a") {
        select(items.keys());
        return true;
      }
      if (e.key !== "Delete" || !selected.size) return false;
      this.remove([...selected], e.shiftKey);
      return true;
    }
  };
}
