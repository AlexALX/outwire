// js/ui/nodes/page/page_frame.js
// Everything around the canvas: puts the library, the palette, the menus, the map and the status line together.

import { getPlainKey } from "../../common/keyboard_shortcuts.js";
import { drawIcon } from "../../common/icons.js";
import { attachToolbarOverflow } from "../../common/toolbar_overflow.js";
import { attachDupeButton } from "../../common/dupe_button.js";
import { attachContextMenu } from "../../common/context_menu.js";
import { createCanvasMap } from "./canvas_map.js";
import { createCanvasTools } from "./canvas_tools.js";
import { attachInspectorGrip } from "./inspector_grip.js";
import { createLibraryPanel } from "./library_panel.js";
import { createSceneMenu } from "../scene/scene_menu.js";
import { createSceneTools } from "../scene/scene_tools.js";
import { createNodeMenu } from "./node_menu.js";
import { createNodesViewMenu } from "./nodes_view_menu.js";
import { createPalette } from "./palette.js";
import { createSelectionButton } from "./selection_button.js";
import { createStatusLine } from "./status_line.js";
import { NARROW, ViewSettings } from "./view_settings.js";

const PANELS = ["library", "map", "inspector", "status", "names"]; // switches that nodes_page.css knows as data-...

/**
 * @param {object} options
 * @param {import("../../common/e2_mode.js").E2Mode} options.e2Mode
 * @param {object} options.view ReteWorldView
 * @param {import("../canvas/viewport.js").Viewport} options.viewport
 * @param {object} options.clock of the world
 * @param {object} options.chat from createChatWindow()
 * @param {() => { id: string, title: string, note?: string }[]} options.getComponents what can be added now
 * @param {object} options.edits what the user can do with the circuit, see nodes_page.js
 * @param {import("../circuit_history.js").CircuitHistory} options.history
 * @param {object} options.scene from createScene()
 * @param {() => boolean} options.isWindowOpen a window is above the page and gets the keys
 * @param {{ exportDupe: () => void, forgetDupe: () => void }} options.blueprints from createBlueprintWindows()
 */
export function createPageFrame({ e2Mode, view, viewport, clock, chat, getComponents, edits, history, scene, isWindowOpen, blueprints }) {
  const find = (id) => document.getElementById(id);
  const app = document.querySelector(".nodes-app");
  const canvas = view.container;
  const libraryEl = find("library"), libraryBtn = find("toggleLibraryBtn"), mapBtn = find("toggleMapBtn");
  const viewBtn = find("viewMenuBtn"), addBtn = find("addComponentBtn"), dockBtn = find("dockChatBtn");
  const settings = new ViewSettings();
  const narrow = window.matchMedia(NARROW);
  const mouse = { x: 0, y: 0, isOnCanvas: false };

  const updateWidth = () => {
    settings.setNarrow(narrow.matches);
    chat.setNarrow(narrow.matches);
  };
  updateWidth();
  narrow.addEventListener("change", updateWidth);
  settings.watch((changes) => {
    const { dataset } = document.body;
    const hadInspector = dataset.inspector === "true";
    dataset.narrow = String(settings.isNarrow);
    for (const key of PANELS) dataset[key] = String(settings.get(key));
    dataset.uiText = settings.get("uiText");
    dataset.cardText = settings.get("cardText");
    libraryBtn.setAttribute("aria-pressed", dataset.library);
    mapBtn.setAttribute("aria-pressed", dataset.map);
    view.coveredWidth = settings.get("library") ? libraryEl.offsetWidth : 0;
    view.updatePortPopups();
    if ("cardText" in changes) view.redrawWires(); // the cards may have another width now
    // It takes a part of the canvas, maybe the one with the card that was tapped
    if (settings.isNarrow && settings.get("inspector") && !hadInspector) viewport.showSelected();
  });

  /** On a narrow page the library lies on what it was opened for. */
  const leaveLibrary = () => {
    if (settings.isNarrow) settings.set({ library: false });
  };

  const showNode = async (id) => {
    const entity = view.world.entities.get(id);
    if (!entity) return;
    leaveLibrary();
    await viewport.showCard(id);
    view.select([entity]);
  };
  const showAll = () => viewport.showAll();

  const addComponent = (id, place) => {
    leaveLibrary();
    edits.add(id, place);
  };

  const lists = { view, getComponents, addComponent, showNode };
  const library = createLibraryPanel({ el: libraryEl, settings, ...lists });
  const palette = createPalette({ button: addBtn, ...lists });
  const tools = createCanvasTools({ el: find("canvasTools"), view, viewport, edits, history });
  const nodeMenu = createNodeMenu({
    view, edits, openPalette: palette.open, showAll, selectSeveral: () => tools.setSelecting(true)
  });
  const viewMenu = createNodesViewMenu({ button: viewBtn, settings, chat, e2Mode });
  const map = createCanvasMap({ el: find("canvasMap"), view, viewport, settings });
  const status = createStatusLine({ el: find("statusLine"), view, clock, settings, showNode, e2Mode });
  const selectionBtn = createSelectionButton({
    el: find("selectionBar"), view, settings, openMenu: (place) => nodeMenu.open({ items: view.getSelected() }, place)
  });
  attachInspectorGrip({ el: find("inspector"), grip: find("inspectorGrip"), settings });
  const toolbar = document.querySelector(".toolbar");
  toolbar.after(viewMenu.el); // the next ones after its button for the keyboard
  const updateToolbar = attachToolbarOverflow(toolbar);
  attachDupeButton({
    button: find("keptDupeBtn"),
    getDupe: () => view.world.dupeFile,
    watch: (fn) => view.world.subscribe(({ type }) => { if (type === "dupe:changed") fn(); }),
    exportDupe: blueprints.exportDupe,
    forgetDupe: blueprints.forgetDupe,
    onResize: updateToolbar
  });
  const sceneTools = createSceneTools({
    scene,
    view,
    buttons: { toggle: find("sceneBtn"), arrange: find("arrangeSceneBtn"), add: find("addToSceneBtn"), undo: find("undoSceneBtn"), redo: find("redoSceneBtn") },
    edits,
    canvasButtons: [libraryBtn, addBtn],
    onChange: updateToolbar
  });
  const sceneMenuEl = createSceneMenu({
    el: find("scene"),
    scene,
    openList: sceneTools.openList,
    showNode: (id) => {
      scene.setOpen(false);
      showNode(id);
    }
  });
  app.append(palette.el, nodeMenu.el, sceneTools.el, sceneMenuEl);

  libraryBtn.onclick = () => settings.toggle("library");
  mapBtn.onclick = () => settings.toggle("map");
  find("closeInspectorBtn").onclick = () => settings.set({ inspector: false });
  dockBtn.onclick = () => chat.setDocked(!chat.state.docked);
  chat.watch(({ docked }) => {
    dockBtn.innerHTML = drawIcon(docked ? "float" : "dock");
    dockBtn.dataset.hint = docked ? "Make it a window" : "Dock it below the canvas";
  });

  new ResizeObserver(() => view.updatePortPopups()).observe(canvas); // the inspector or the docked chat takes some of it
  canvas.addEventListener("pointermove", (e) => Object.assign(mouse, { x: e.clientX, y: e.clientY, isOnCanvas: true }), { passive: true });
  canvas.addEventListener("pointerleave", () => { mouse.isOnCanvas = false; });
  canvas.addEventListener("dblclick", (e) => {
    if (e.target.closest(".entity-card, .board-header, path")) return;
    palette.open({ x: e.clientX, y: e.clientY });
  });
  attachContextMenu(canvas, (el, place, isFinger) => {
    const target = isFinger ? view.findNear(el, place) : view.findAt(el);
    const items = target?.items ?? [];
    if (items.some(({ id }) => !view.selectedIds.has(id))) view.select(items);
    nodeMenu.open(target, place);
    return true;
  });

  const keys = {
    l: () => settings.toggle("library"),
    m: () => settings.toggle("map"),
    i: () => settings.toggle("inspector"),
    f: showAll,
    tab: () => palette.open(mouse.isOnCanvas ? mouse : null)
  };
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.repeat || isWindowOpen()) return;
    const key = getPlainKey(e, document.activeElement);
    if (key === "s") {
      e.preventDefault();
      sceneTools.toggle();
    }
    if (scene.isOpen) {
      if (key === "f") scene.showAll();
      return; // the rest is for the canvas
    }
    // Who goes through the page by the keyboard needs Tab for that
    if (!keys[key] || (key === "tab" && document.activeElement.matches(":focus-visible"))) return;
    e.preventDefault();
    keys[key]();
  });

  return {
    /** Something else is selected. */
    updateSelection: selectionBtn.update,

    /** Other components can be added. */
    updateComponents: library.update,

    /** After many changes at once, such as an import. */
    update() {
      library.update();
      map.update();
      status.update();
    }
  };
}
