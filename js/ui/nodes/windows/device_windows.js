// js/ui/nodes/windows/device_windows.js
// Screens, buttons, keyboards and all other cards in windows of their own, several at a time: what somebody uses can be together, wherever
// it stands in the circuit. They do not stop the page. They are no <dialog> also because an open one takes the keys away from the player
// (getPageFocus() in js/platform/keyboard.js), and who looks at a screen may want to type on it.

import { escapeHtml } from "../../common/escape_html.js";
import { followPointer } from "../../common/follow_pointer.js";
import { drawIcon } from "../../common/icons.js";
import { getChosenColor, getComponentKind } from "../component_kinds.js";
import { createDeviceContent } from "./device_content.js";

const STEP = 32; // pixels between a new window and one in the same place
const EDGES = ["e", "w", "s", "se", "sw"];

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const getRatio = ({ width, height }) => height / width;

/** @typedef {import("./device_content.js").Shape} Shape */

/** @typedef {{ x: number, y: number, size: number }} DeviceBox size: width of the picture, the header is above it */
/** @typedef {{ width: number, height: number, header: number }} Room where windows can be, header: height of the one of a window */

/** The nearest place where all of the window can be seen. @param {DeviceBox} box @param {Shape} shape @param {Room} room */
export function fitDevice(box, shape, { width, height, header }) {
  const ratio = getRatio(shape);
  const size = Math.max(0, Math.min(box.size, width, (height - header) / ratio));
  return { x: clamp(box.x, 0, width - size), y: clamp(box.y, 0, height - header - size * ratio), size };
}

/**
 * A new window: as near to the middle as it can be without covering another one, or else a bit beside the one in the same place.
 * @param {{ x: number, y: number, width: number, height: number }[]} others with their headers
 * @param {Shape} shape
 * @param {Room} room
 */
export function placeDevice(others, shape, room) {
  const ratio = getRatio(shape);
  const wanted = shape.share ? (room.height - room.header) * shape.share : shape.width;
  const size = Math.round(Math.min(room.width, wanted, (room.height - room.header) / ratio));
  const height = Math.round(size * ratio) + room.header;
  const middle = { x: Math.round((room.width - size) / 2), y: Math.round((room.height - height) / 2), size };
  const isFree = ({ x, y }) => others.every((other) =>
    x >= other.x + other.width || x + size <= other.x || y >= other.y + other.height || y + height <= other.y);
  const getSteps = (start, space) => {
    const steps = [];
    for (let at = start % STEP; at <= space; at += STEP) steps.push(at);
    return steps;
  };
  const places = getSteps(middle.x, room.width - size).flatMap((x) => getSteps(middle.y, room.height - height).map((y) => ({ x, y, size })));
  const getWay = ({ x, y }) => Math.hypot(x - middle.x, y - middle.y);
  const [free] = [middle, ...places].filter(isFree).sort((a, b) => getWay(a) - getWay(b));
  if (free) return free;
  const box = { ...middle };
  while (others.some(({ x, y }) => Math.abs(x - box.x) < STEP && Math.abs(y - box.y) < STEP)) {
    box.x += STEP;
    box.y += STEP;
  }
  return fitDevice(box, shape, room);
}

/**
 * The window is pulled at an edge or a corner. It keeps its shape, and the other side and the top stay where they are.
 * @param {DeviceBox} box
 * @param {string} edge one of EDGES
 * @param {Shape} shape
 * @param {Room} room
 */
export function pullDevice({ x, y, size }, edge, dx, dy, shape, { width, height, header }) {
  const ratio = getRatio(shape);
  const isLeft = edge.includes("w");
  const wide = isLeft ? -dx : dx, high = dy / ratio;
  const change = edge === "s" ? high : edge.length === 1 || Math.abs(wide) > Math.abs(high) ? wide : high;
  const most = Math.min(isLeft ? x + size : width - x, (height - header - y) / ratio);
  const next = Math.min(most, Math.max(shape.min, size + change));
  return { x: isLeft ? x + size - next : x, y, size: next };
}

const drawWindow = ({ icon, color, name, isScreen }) => `
  <header data-kind="${color}">
    ${drawIcon(icon)}<strong>${escapeHtml(name)}</strong>
    ${isScreen ? '<button type="button" data-action="big"></button>' : ""}
    <button type="button" data-action="close" data-hint="Close" aria-label="Close">${drawIcon("close")}</button>
  </header>
  <div class="device-window-area"></div>
  ${EDGES.map((edge) => `<i class="device-window-edge" data-edge="${edge}"></i>`).join("")}`;

/** "" is the color of the group. */
const showColor = (el, node) => el.querySelector("header").style.setProperty("--kind", getChosenColor(node));

/**
 * @param {object} options
 * @param {object} options.view ReteWorldView
 * @param {(entity: object) => string} options.getDisplayName
 * @param {(id: string, isOpen: boolean) => void} options.onChange the window of this entity was opened or closed
 */
export function createDeviceWindows({ view, getDisplayName, onChange }) {
  const { world } = view;
  const layer = document.createElement("div"); // it ends above the keyboard of a touch screen
  layer.className = "device-windows";
  document.body.append(layer);
  const windows = new Map(); // id of an entity -> { el, box, isBig, ... }
  const lastBoxes = new Map(); // of closed ones, the same way
  let top = 0;

  const getRoom = () => ({
    width: layer.clientWidth,
    height: layer.clientHeight,
    header: Number.parseFloat(getComputedStyle(layer).getPropertyValue("--header"))
  });

  /** The box that the user wants is not forgotten: the page may become as large as before. */
  const show = ({ el, box, content: { shape }, isBig }) => {
    const { x, y, size } = fitDevice(box, shape, getRoom());
    el.style.setProperty("--shape", String(shape.width / shape.height));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.setProperty("--size", `${size}px`);
    el.classList.toggle("is-big", isBig);
    const btn = el.querySelector("[data-action=big]");
    if (!btn) return;
    btn.innerHTML = drawIcon(isBig ? "float" : "expand");
    btn.ariaLabel = btn.dataset.hint = isBig ? "Back to a window" : "Fill the page";
  };

  const raise = ({ el }) => {
    if (Number(el.style.zIndex) !== top || !top) el.style.zIndex = String(++top);
  };

  const close = (id) => {
    const item = windows.get(id);
    if (!item) return;
    windows.delete(id);
    lastBoxes.set(id, item.box);
    item.content.remove();
    item.el.remove();
    onChange(id, false);
  };

  /** @param {{ box: DeviceBox, isBig: boolean }|null} [saved] as it was in a blueprint. By default the user opens it */
  const open = (entity, saved = null) => {
    const { id } = entity;
    const isScreen = Boolean(entity.constructor.isScreen);
    if (windows.has(id)) {
      raise(windows.get(id));
      return;
    }
    const el = document.createElement("section");
    el.className = "device-window";
    el.classList.toggle("is-screen", isScreen);
    el.tabIndex = -1; // for Escape
    const name = getDisplayName(entity);
    el.ariaLabel = name;
    el.innerHTML = drawWindow({ ...getComponentKind(entity.className), name, isScreen });
    showColor(el, world.nodes.get(id));
    layer.append(el);
    const others = [...windows.values()].filter(({ isBig }) => !isBig).map((other) => {
      const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = other.el;
      return { x, y, width, height };
    });
    const parent = el.querySelector(".device-window-area");
    const content = createDeviceContent({ view, entity, parent, onShape: () => show(item) });
    const item = { el, content, isBig: isScreen && Boolean(saved?.isBig), box: saved?.box ?? lastBoxes.get(id) ?? placeDevice(others, content.shape, getRoom()) };
    windows.set(id, item);

    const setBig = (isBig) => {
      item.isBig = isBig;
      show(item);
    };
    const header = el.querySelector("header");
    header.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || item.isBig || e.target.closest("button")) return;
      const box = fitDevice(item.box, content.shape, getRoom());
      followPointer(e, (dx, dy) => {
        if (!dx && !dy) return;
        item.box = fitDevice({ ...box, x: box.x + dx, y: box.y + dy }, content.shape, getRoom());
        show(item);
      }, () => {});
    });
    header.addEventListener("dblclick", (e) => {
      if (isScreen && !e.target.closest("button")) setBig(!item.isBig);
    });
    for (const edgeEl of el.querySelectorAll(".device-window-edge")) {
      edgeEl.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const room = getRoom(), box = fitDevice(item.box, content.shape, room);
        followPointer(e, (dx, dy) => {
          item.box = pullDevice(box, edgeEl.dataset.edge, dx, dy, content.shape, room);
          show(item);
        }, () => {});
      });
    }
    el.querySelector("[data-action=big]")?.addEventListener("click", () => setBig(!item.isBig));
    el.querySelector("[data-action=close]").onclick = () => close(id);
    el.addEventListener("pointerdown", () => raise(item), true);
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      close(id);
    });

    raise(item);
    show(item);
    if (!saved) el.focus({ preventScroll: true });
    onChange(id, true);
  };

  new ResizeObserver(() => {
    for (const item of windows.values()) show(item);
  }).observe(layer);
  world.subscribe(({ type, entityId, node, props }) => {
    if (type === "node:changed" && "color" in props && windows.has(node.id)) showColor(windows.get(node.id).el, node);
    if (type === "entity:removed") close(entityId);
    if (type !== "entity:renamed" && type !== "node:changed") return;
    for (const [id, { el }] of windows) {
      const name = getDisplayName(world.entities.get(id));
      if (el.ariaLabel !== name) el.ariaLabel = el.querySelector("strong").textContent = name;
    }
  });

  const isOpen = ({ id }) => windows.has(id);
  const getPage = () => ({ width: window.innerWidth, height: window.innerHeight }); // the layer has no size while the scene is shown

  return {
    open: (entity) => open(entity),
    isOpen,
    toggle: (entity) => (isOpen(entity) ? close(entity.id) : open(entity)),

    /** @returns {import("../../../circuit/blueprint.js").ShownWindows} */
    save: () => ({
      ...getPage(),
      items: [...windows].sort(([, a], [, b]) => a.el.style.zIndex - b.el.style.zIndex)
        .map(([id, { box, isBig }]) => ({ id, ...box, ...(isBig ? { big: true } : {}) }))
    }),

    /**
     * Opens them where they were, and smaller on a smaller page.
     * @param {import("../../../circuit/blueprint.js").ShownWindows} saved
     * @param {(id: string) => object|undefined} getEntity by its id in the blueprint
     */
    restore({ width, height, items }, getEntity) {
      const page = getPage(), scale = Math.min(1, page.width / width, page.height / height);
      for (const { id, x, y, size, big } of items) {
        const entity = getEntity(id);
        if (entity) open(entity, { box: { x: x * scale, y: y * scale, size: size * scale }, isBig: Boolean(big) });
      }
    }
  };
}
