// js/ui/nodes/windows/chat_window.js
// Where the chat and the console are: in a window that is moved and resized by the mouse, or docked below the canvas, there also
// folded to a strip with its tabs. The browser remembers it.

import { followPointer } from "../../common/follow_pointer.js";

const STORAGE_KEY = "e2nodes.chatWindow";
const TABS = ["chat", "console"];
const USUAL_SIZE = { width: 460, height: 340 }; // the same as in nodes_page.css
const MIN_SIZE = { width: 300, height: 180 };
const MARGIN = 8; // pixels of the screen that are always beside the window
const DOCK_HEIGHTS = { usual: 230, min: 120, max: 0.6 }; // max: of the screen

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/**
 * Where a window can be shown: it is completely on the screen.
 * @param {{ x: number, y: number, width: number, height: number }} box wanted
 * @param {{ width: number, height: number }} screen
 */
export function fitBox(box, screen) {
  const width = Math.min(box.width, screen.width - MARGIN);
  const height = Math.min(box.height, screen.height - MARGIN);
  return { x: clamp(box.x, 0, screen.width - width), y: clamp(box.y, 0, screen.height - height), width, height };
}

/**
 * The box of a window that is pulled at an edge or a corner. The other side stays where it is.
 * @param {string} edge letters of "n", "e", "s", "w"
 */
export function resizeBox(box, edge, dx, dy) {
  const next = { ...box };
  if (edge.includes("e")) next.width = Math.max(MIN_SIZE.width, box.width + dx);
  if (edge.includes("w")) next.width = Math.max(MIN_SIZE.width, box.width - dx);
  if (edge.includes("s")) next.height = Math.max(MIN_SIZE.height, box.height + dy);
  if (edge.includes("n")) next.height = Math.max(MIN_SIZE.height, box.height - dy);
  if (edge.includes("w")) next.x = box.x + box.width - next.width;
  if (edge.includes("n")) next.y = box.y + box.height - next.height;
  return next;
}

/** What was saved, with defaults for everything that is missing or damaged. */
export function readChatState(text) {
  let saved = null;
  try {
    saved = JSON.parse(text);
  } catch {
    // The defaults will do
  }
  const { open, tab, docked, folded, dockHeight } = saved ?? {};
  const box = { ...USUAL_SIZE, ...(saved?.box ?? saved?.position) }; // older versions only had a position
  const isBox = ["x", "y", "width", "height"].every((key) => Number.isFinite(box[key]));
  return {
    open: open !== false,
    tab: TABS.includes(tab) ? tab : TABS[0],
    docked: docked !== false,
    folded: folded !== false,
    box: isBox ? { x: box.x, y: box.y, width: box.width, height: box.height } : null, // null: the corner from the styles
    dockHeight: Number.isFinite(dockHeight) ? Math.max(DOCK_HEIGHTS.min, dockHeight) : DOCK_HEIGHTS.usual
  };
}

/** What a layout of the page makes of it. Docked it is always at hand, at least as a strip, and a strip does not become a window. */
export function getLayoutState({ open, docked, folded }, shallDock) {
  if (shallDock) return { open: true, docked: true, folded: !open || (docked && folded) };
  return { open: open && !(docked && folded), docked: false, folded: false };
}

function loadState() {
  try {
    return readChatState(localStorage.getItem(STORAGE_KEY));
  } catch {
    return readChatState(null); // the browser does not allow to keep data
  }
}

/**
 * @param {object} parts
 * @param {HTMLElement} parts.el
 * @param {HTMLElement} parts.header the window is moved by it
 * @param {HTMLElement} parts.grip the upper edge while it is docked
 * @param {() => void} parts.onShow its content can be seen again
 */
export function createChatWindow({ el, header, grip, onShow }) {
  const state = loadState();
  const listeners = new Set();
  let isNarrow = false; // the page has no room for a window
  const isDocked = () => state.docked || isNarrow;
  const isShown = () => state.open && !(isDocked() && state.folded);

  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // It works without it, only the next time everything is as before
    }
  };

  const place = () => {
    const { innerWidth: width, innerHeight: height } = window;
    if (!width || !height) return; // a page in the background may have no size yet
    const { style } = el;
    const box = !isDocked() && state.box ? fitBox(state.box, { width, height }) : null;
    style.left = box ? `${box.x}px` : "";
    style.top = box ? `${box.y}px` : "";
    style.right = style.bottom = box ? "auto" : "";
    style.width = box ? `${box.width}px` : "";
    style.height = box ? `${box.height}px` : "";
    document.body.style.setProperty("--dock-height", `${Math.min(state.dockHeight, Math.round(height * DOCK_HEIGHTS.max))}px`);
  };

  const show = () => {
    el.hidden = !state.open;
    // For the styles of everything that has to make room
    document.body.dataset.chat = !state.open ? "closed" : !isDocked() ? "window" : state.folded ? "folded" : "docked";
    place();
    for (const listener of listeners) listener(state);
  };

  const change = (changes) => {
    const wasShown = isShown();
    Object.assign(state, changes);
    save();
    show();
    if (isShown() && !wasShown) onShow();
  };

  const getBox = () => {
    const { left: x, top: y, width, height } = el.getBoundingClientRect();
    return { x, y, width, height };
  };

  header.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || isDocked() || e.target.closest("button")) return;
    const box = getBox();
    followPointer(e, (dx, dy) => {
      state.box = fitBox({ ...box, x: box.x + dx, y: box.y + dy }, { width: window.innerWidth, height: window.innerHeight });
      place();
    }, save);
  });

  for (const edge of ["n", "e", "s", "w", "nw", "ne", "sw", "se"]) {
    const edgeEl = document.createElement("div");
    edgeEl.className = "chat-edge";
    edgeEl.dataset.edge = edge;
    edgeEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const box = getBox();
      followPointer(e, (dx, dy) => {
        state.box = resizeBox(box, edge, dx, dy);
        place();
      }, save);
    });
    el.append(edgeEl);
  }

  grip.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const { height } = getBox();
    followPointer(e, (dx, dy) => {
      state.dockHeight = clamp(height - dy, DOCK_HEIGHTS.min, window.innerHeight * DOCK_HEIGHTS.max);
      place();
    }, save);
  });

  // The place is not forgotten here: the page may become as large as before
  window.addEventListener("resize", place);
  show();

  return {
    /** Only to read, see readChatState(). */
    state,

    /** Can the user see this tab now? */
    isTabShown: (tab) => isShown() && state.tab === tab,

    /** Calls the listener when something has changed, and once now. */
    watch(listener) {
      listeners.add(listener);
      listener(state);
    },

    /** On a narrow page it is always docked, and later again as it was before. */
    setNarrow(value) {
      isNarrow = value;
      show();
    },

    /** The button of the toolbar and the key: a folded one unfolds. */
    toggle() {
      change(isShown() ? { open: false } : { open: true, folded: false });
    },

    close() {
      change({ open: false });
    },

    setDocked(docked) {
      change({ open: true, docked, folded: false });
    },

    setFolded(folded) {
      change({ folded });
    },

    /** Also shows it, if it was folded. */
    setTab(tab) {
      change({ tab, folded: false });
    },

    setLayout(shallDock) {
      change(getLayoutState(state, shallDock));
    }
  };
}
