// js/ui/nodes/scene/scene.js
// The scene: only the screens, buttons, keyboards and cards that somebody has put there, without the circuit around them, and labels and
// panels that say what they are and what belongs together. It lies on the canvas and is as big as it can be. Nodes know their places in
// it (`scene` in circuit_node.js), so blueprints have them too, and those marks are in scene_marks.js.

import { PANEL_SIZE } from "../../../circuit/scene_marks.js";
import { drawIcon } from "../../common/icons.js";
import { createDeviceContent, getDeviceShape, getMirrorShape } from "../windows/device_content.js";
import { askMark, createLabelContent, createPanelContent, getLabelSize, getTextSize } from "./mark_content.js";
import { createSceneArranger } from "./scene_arranger.js";
import { changeZoom, findLabelPlace, findScenePlace, fitScene, getPanelBox, isInRoom, keepZoom, toPixels, toUnits, zoomFit } from "./scene_layout.js";
import { attachSceneZoom } from "./scene_zoom.js";

const ARRANGE_SHARE = 0.8; // of the page, so that there is room around it
const ARRANGE_MARGIN = 0.03; // of the page: what comes so near to its edges makes the scene smaller
const ZOOM_STEP = 1.25; // of the buttons

/** What the player presses, and lamps: they stand below the screens. */
const isControl = (entity) => Boolean(getDeviceShape(entity)) && !entity.constructor.isScreen;

/**
 * @param {object} options
 * @param {HTMLElement} options.el an empty element that covers the canvas
 * @param {object} options.view ReteWorldView
 * @param {import("../circuit_history.js").CircuitHistory} options.history
 */
export function createScene({ el, view, history }) {
  const { world } = view;
  el.innerHTML = `
    <div class="scene-room"></div>
    <div class="scene-empty" hidden>
      <h3>The scene is empty</h3>
      <p>It shows only the screens, buttons and other nodes that you put here, without the circuit around them.</p>
      <p>Add them with the button above, or with "Add to the scene" in the menu of a node. Labels say what they are, and panels show what belongs together.</p>
    </div>
    <div class="scene-empty" role="status" hidden><h3>Opening the circuit...</h3></div>
    <div class="canvas-zoom scene-zoom" hidden>
      <button type="button" class="touch-only" data-tool="select" aria-label="Select several things">${drawIcon("select")}</button>
      <button type="button" data-zoom="out" data-hint="Zoom out" aria-label="Zoom out">${drawIcon("minus")}</button>
      <button type="button" data-zoom="reset"></button>
      <button type="button" data-zoom="in" data-hint="Zoom in" aria-label="Zoom in">${drawIcon("plus")}</button>
      <button type="button" data-zoom="fit" data-hint="Show the whole scene" data-hint-key="F" aria-label="Show the whole scene">${drawIcon("fit")}</button>
    </div>
    <div class="scene-selection touch-only" hidden><button type="button">${drawIcon("trash")}<span></span></button></div>`;
  const [roomEl, emptyEl, loadingEl, zoomEl, selectionEl] = el.children;
  const selectBtn = zoomEl.querySelector("[data-tool=select]"), removeBtn = selectionEl.firstElementChild;
  const items = new Map(); // id of an entity or of a mark -> { el, content }
  const watchers = [];
  let isOpen = false, isArranging = false;
  let isLoading = false; // a circuit is being opened, see startLoading()
  let fit = null; // of the whole scene, see fitScene(), null: it has to be looked for
  let zoom = null; // see changeZoom(), null: the whole scene is shown
  let shownFit = null; // both together

  const getMark = (id) => world.labels.get(id) ?? world.panels.get(id);

  /** Where a node or a mark is, null: not in the scene. Only panels have a height of their own. */
  const getPlace = (id) => {
    const label = world.labels.get(id), panel = world.panels.get(id);
    if (label) return { x: label.x, y: label.y, width: getLabelSize(label).width };
    return panel ? { x: panel.x, y: panel.y, width: panel.width, height: panel.height } : world.nodes.get(id)?.scene ?? null;
  };
  /** @param {{ x: number, y: number, width: number, height?: number }} place */
  const setPlace = (id, place) => {
    const label = world.labels.get(id);
    if (world.panels.get(id)) world.panels.change(id, place);
    else if (label) world.labels.change(id, { x: place.x, y: place.y, size: getTextSize(label, place.width) });
    else world.updateNode(id, { scene: place });
  };
  /** Ids of all that is shown. A disc in a drive is shown there, its place is kept until it comes out. */
  const getIds = () => [
    ...[...world.nodes.values()].filter(({ scene, entity }) => scene && entity && !entity.hostNodeId).map(({ id }) => id),
    ...world.labels.getAll().map(({ id }) => id),
    ...world.panels.getAll().map(({ id }) => id)
  ];
  const getRoom = () => ({ width: roomEl.clientWidth, height: roomEl.clientHeight, header: 0 });
  const getName = (id) => (getMark(id) ? getMark(id).text.replaceAll("\n", " ") || "Panel" : world.nodes.get(id).numberedName);
  const notify = () => watchers.forEach((watcher) => watcher());

  /** How big an entity is there, also while the scene is not shown. */
  const getShape = (entity) => items.get(entity.id)?.content.shape ?? getDeviceShape(entity) ?? getMirrorShape(view, entity);
  const toBox = (id, { x, y, width, height }) => {
    const label = world.labels.get(id), entity = world.entities.get(id);
    if (!label && !entity) return { id, x, y, width, height, isControl: true, isPanel: true };
    const shape = label ? getLabelSize(label) : getShape(entity);
    return { id, x, y, width, height: width * shape.height / shape.width, isControl: Boolean(label) || isControl(entity) };
  };
  const getBoxes = () => getIds().map((id) => toBox(id, getPlace(id)));

  const placeItem = ({ el: itemEl }, { x, y, width, height }) => {
    itemEl.style.left = `${x}px`;
    itemEl.style.top = `${y}px`;
    itemEl.style.setProperty("--size", `${width}px`);
    itemEl.style.setProperty("--shape", String(width / height));
  };

  /** For fingers, which have no keys to select several things and to remove them. */
  const showSelection = () => {
    const { length } = arranger.selected;
    selectBtn.setAttribute("aria-pressed", String(arranger.isSelecting));
    selectionEl.hidden = !length;
    removeBtn.lastElementChild.textContent = `Remove ${length}`;
    removeBtn.ariaLabel = `Remove ${length} from the scene`;
  };

  // Before the arranger: a second finger, which zooms, must not begin a frame
  attachSceneZoom(el, {
    onZoom: (factor, { x, y }) => {
      const { left, top } = roomEl.getBoundingClientRect();
      zoomBy({ factor, place: { x: x - left, y: y - top } });
    },
    onMove: (dx, dy) => zoomBy({ dx, dy }),
    isSelecting: (e) => arranger.isPicking(e)
  });

  const arranger = createSceneArranger({
    el,
    isArranging: () => isArranging,
    world,
    history,
    items,
    getFit: () => shownFit,
    getRoom,
    isZoomed: () => Boolean(zoom),
    getBoxes,
    getPlace,
    setPlace,
    toBox,
    placeItem,
    onRemove: (ids) => history.track(() => {
      for (const id of ids) {
        world.labels.remove(id);
        world.panels.remove(id);
        if (world.nodes.has(id)) world.updateNode(id, { scene: null });
      }
    }),
    onEdit: (id) => editMark(id),
    onSelect: showSelection
  });
  selectBtn.onclick = () => { arranger.isSelecting = !arranger.isSelecting; };
  removeBtn.onclick = () => arranger.remove();
  showSelection();

  /** @param {boolean} [isNew] the scale is looked for again, and not only if something has no room any more */
  const show = (isNew = false) => {
    if (!isOpen || isLoading) return;
    const ids = getIds(), room = getRoom(), boxes = getBoxes();
    emptyEl.hidden = ids.length > 0;
    if (!ids.length) {
      zoomEl.hidden = true;
      zoom = null;
    }
    if (!ids.length || !room.width || !room.height) return;
    const margin = isArranging ? ARRANGE_MARGIN * Math.min(room.width, room.height) : 0;
    if (isNew || !fit || !isInRoom(boxes, fit, room, margin)) {
      const next = fitScene(boxes, room, isArranging ? ARRANGE_SHARE : 1);
      zoom = keepZoom(zoom, fit ?? next, next, room);
      fit = next;
    }
    shownFit = zoomFit(fit, zoom, room);
    zoomEl.hidden = !zoom && !isArranging;
    zoomEl.querySelector("[data-zoom=reset]").textContent = `${Math.round((zoom?.k ?? 1) * 100)}%`;
    roomEl.style.setProperty("--unit", `${shownFit.scale}px`);
    ids.forEach((id, i) => placeItem(items.get(id), toPixels(boxes[i], shownFit)));
    // What is smaller can stand on what is bigger, such as a button on a screen, and panels are below all of it
    const getArea = (i) => (boxes[i].isPanel ? 1e12 : 0) + boxes[i].width * boxes[i].height;
    [...boxes.keys()].sort((a, b) => getArea(b) - getArea(a)).forEach((i, order) => {
      items.get(ids[i]).el.style.zIndex = String(order + 1);
    });
  };

  const removeItem = (id) => {
    const item = items.get(id);
    items.delete(id);
    item.content.remove();
    item.el.remove();
  };

  const addItem = (id) => {
    const label = world.labels.get(id), panel = world.panels.get(id), entity = world.entities.get(id);
    const itemEl = document.createElement("section");
    itemEl.className = "scene-item";
    itemEl.classList.toggle("is-card", Boolean(entity) && !getDeviceShape(entity));
    itemEl.classList.toggle("is-mark", !entity);
    itemEl.classList.toggle("is-label", Boolean(label));
    itemEl.ariaLabel = getName(id);
    roomEl.append(itemEl);
    const content = label ? createLabelContent(label, itemEl) : panel ? createPanelContent(panel, itemEl)
      : createDeviceContent({ view, entity, parent: itemEl, onShape: () => show(), isInScene: true });
    items.set(id, { el: itemEl, content });
    if (isArranging) arranger.addCover(id);
  };

  /** Shows what is in the scene now. */
  const update = (isNew) => {
    if (isOpen && !isLoading) {
      const ids = new Set(getIds());
      const isMore = [...ids].some((id) => !items.has(id));
      const isOther = isMore || [...items.keys()].some((id) => !ids.has(id));
      if (isMore) zoom = null; // the user wants to see what is new
      for (const id of [...items.keys()]) if (!ids.has(id)) removeItem(id);
      for (const id of ids) if (!items.has(id)) addItem(id);
      for (const [id, item] of items) {
        if (!getMark(id)) continue;
        item.content.update();
        item.el.ariaLabel = getName(id);
      }
      if (isOther) arranger.update();
      show(isNew || isOther);
    }
    notify();
  };

  let isPlanned = false;
  /** Many nodes can come at once. */
  const planUpdate = () => {
    if (isPlanned) return;
    isPlanned = true;
    queueMicrotask(() => {
      isPlanned = false;
      update();
    });
  };

  const setArranging = (isOn) => {
    if (isArranging === isOn) return;
    isArranging = isOn;
    el.classList.toggle("is-arranging", isOn);
    if (!isOn) arranger.stop();
    for (const [id, item] of items) {
      if (isOn) arranger.addCover(id);
      else item.el.querySelector(":scope > .scene-cover").remove();
    }
    update(true);
  };

  const setOpen = (isOn) => {
    if (isOpen === isOn) return;
    if (!isOn) {
      setArranging(false);
      for (const id of [...items.keys()]) removeItem(id);
      zoom = null;
    }
    isOpen = isOn;
    document.body.dataset.scene = String(isOn);
    el.hidden = !isOn;
    view.isSceneShown = isOn && !isLoading; // new cards have to be measured
    update(true);
  };

  /**
   * Shows the scene of a circuit before that is there, so that nobody sees how it gets onto the canvas. What is in it comes all at once:
   * the scale would change with each thing.
   */
  const startLoading = () => {
    setOpen(false);
    isLoading = true;
    emptyEl.hidden = zoomEl.hidden = true;
    loadingEl.hidden = false;
    setOpen(true);
  };

  const finishLoading = () => {
    if (!isLoading) return;
    isLoading = false;
    loadingEl.hidden = true;
    if (isOpen) view.isSceneShown = true;
    update(true);
  };

  /** Puts entities into the scene or takes them out of it. This is one step of the history. */
  const set = (entities, isIn) => history.track(() => {
    if (!isIn) {
      for (const { id } of entities) world.updateNode(id, { scene: null });
      return;
    }
    const added = entities.filter(({ id }) => !world.nodes.get(id).scene);
    for (const entity of added.sort((a, b) => isControl(a) - isControl(b))) {
      const { width, height } = getShape(entity);
      world.updateNode(entity.id, { scene: { ...findScenePlace(getBoxes(), { width, height }, isControl(entity)), width } });
    }
    if (isArranging) arranger.select(added.map(({ id }) => id)); // the user sees which ones have come
  });

  /** What stands there, also a label or a panel through which the mouse goes. @returns {string|null} id */
  const findAt = (target, { x, y }) => {
    const id = arranger.findItem(target);
    if (id) return id;
    const isThere = ({ left, top, right, bottom }) => x >= left && x <= right && y >= top && y <= bottom;
    const marks = [...items].filter(([other, item]) => getMark(other) && isThere(item.el.getBoundingClientRect()));
    return marks.sort(([, a], [, b]) => b.el.style.zIndex - a.el.style.zIndex)[0]?.[0] ?? null;
  };

  /** Left top corner in units of what is added at the cursor. */
  const toPlace = ({ x, y }) => {
    const { left, top } = roomEl.getBoundingClientRect(), place = toUnits({ x: x - left, y: y - top, size: 0 }, shownFit);
    return { x: place.x, y: place.y };
  };
  /** Things that something is added for: these ones or those that are selected. */
  const getTargets = (ids) => ids ?? (isArranging ? arranger.selected : []);

  /**
   * Asks for a text and puts it above one thing, or else where there is room. The user can move it at once.
   * @param {{ ids?: string[], cursor?: { x: number, y: number } }} [options] ids: what it is for, by default what is selected, cursor: on
   *   the page, it goes there if it is for nothing
   */
  const addLabel = async ({ ids, cursor } = {}) => {
    const [target = null, ...others] = getTargets(ids);
    const isFor = world.nodes.has(target) && !others.length;
    const chosen = await askMark({ title: "New Label", apply: "Add", isPanel: false, text: isFor ? world.nodes.get(target).nameParts.name : "" });
    if (!chosen) return;
    const label = history.track(() => {
      const boxes = getBoxes(), added = world.labels.add(chosen), size = getLabelSize(added), place = isFor && getPlace(target);
      world.labels.change(added.id, place ? findLabelPlace(boxes.filter(({ isPanel }) => !isPanel), toBox(target, place), size)
        : cursor && boxes.length ? toPlace(cursor) : findScenePlace(boxes, size, true));
      return added;
    });
    setArranging(true);
    arranger.select([label.id]);
  };

  /** The same for a panel, which goes below all of them. */
  const addPanel = async ({ ids, cursor } = {}) => {
    const selected = getTargets(ids);
    const chosen = await askMark({ title: "New Panel", apply: "Add", isPanel: true });
    if (!chosen) return;
    const boxes = getBoxes(), below = boxes.filter(({ id }) => selected.includes(id)), { width, height } = PANEL_SIZE;
    const box = below.length ? getPanelBox(below, Boolean(chosen.text))
      : { ...(cursor && boxes.length ? toPlace(cursor) : findScenePlace(boxes, { width, height }, true)), width, height };
    const panel = history.track(() => world.panels.add({ ...chosen, ...box }));
    setArranging(true);
    arranger.select([panel.id]);
  };

  const editMark = async (id) => {
    const { text, color, align } = getMark(id), isPanel = Boolean(world.panels.get(id));
    const chosen = await askMark({ title: isPanel ? "Change the Panel" : "Change the Label", apply: "Apply", isPanel, text, color, align });
    if (chosen) history.track(() => world[isPanel ? "panels" : "labels"].change(id, chosen));
  };

  /** @param {object} change see changeZoom() */
  const zoomBy = (change) => {
    if (!isOpen || !getIds().length || !fit) return;
    zoom = changeZoom(zoom, fit, getRoom(), change);
    show();
  };
  const showAll = () => {
    zoom = null;
    show(true);
  };
  const buttons = { in: () => zoomBy({ factor: ZOOM_STEP }), out: () => zoomBy({ factor: 1 / ZOOM_STEP }), reset: showAll, fit: showAll };
  for (const btn of zoomEl.querySelectorAll("[data-zoom]")) btn.onclick = buttons[btn.dataset.zoom];

  new ResizeObserver(() => show(true)).observe(roomEl);
  world.subscribe(({ type, props, node, entity }) => {
    if (type.startsWith("mark:")) planUpdate();
    if (type === "node:changed" ? "scene" in props : type === "entity:removed" || (type === "entity:host-changed" && world.nodes.get(entity.id)?.scene) || (type === "entity:added" && world.nodes.get(entity?.id)?.scene)) planUpdate();
    if (!isOpen || (type !== "entity:renamed" && type !== "node:changed")) return;
    const item = items.get(node.id), name = item && getName(node.id);
    if (!item || item.el.ariaLabel === name) return;
    item.el.ariaLabel = name;
    const nameEl = item.el.querySelector(":scope > .scene-cover strong");
    if (nameEl) nameEl.textContent = name;
  });
  document.addEventListener("keydown", (e) => {
    if (!isArranging || e.defaultPrevented || document.querySelector("dialog[open]")) return;
    if (e.key === "Escape") setArranging(false);
    else if (!arranger.press(e)) return;
    e.preventDefault();
  });
  el.addEventListener("dragstart", (e) => e.preventDefault()); // the browser would take a text that is selected instead of a thing

  return {
    get isOpen() {
      return isOpen;
    },
    get isArranging() {
      return isArranging;
    },
    get count() {
      return getIds().length;
    },
    setOpen,
    startLoading,
    finishLoading,
    setArranging,
    showAll,
    has: ({ id }) => Boolean(world.nodes.get(id)?.scene),
    /** Where a node of the scene is, in units, also while the scene is not shown. */
    getBox: (id) => toBox(id, getPlace(id)),
    set,
    addLabel,
    addPanel,
    edit: editMark,
    findAt,
    /** @returns {{ name: string, kind: "node"|"label"|"panel" }} */
    describe: (id) => ({ name: getName(id), kind: world.labels.get(id) ? "label" : world.panels.get(id) ? "panel" : "node" }),
    // What is selected while the scene is arranged, by ids
    get selected() {
      return arranger.selected;
    },
    select: arranger.select,
    selectAll: arranger.selectAll,
    selectWithContent(ids) {
      setArranging(true);
      arranger.selectWithContent(ids);
    },
    /** Taps and frames add to the selection. */
    get isSelecting() {
      return arranger.isSelecting;
    },
    selectSeveral() {
      arranger.isSelecting = true;
    },
    remove: arranger.remove,
    /** @param {() => void} watcher is called now and after each change */
    watch(watcher) {
      watchers.push(watcher);
      watcher();
    }
  };
}
