// js/ui/nodes/page/library_panel.js
// The panel at the left: all components, which are clicked or dragged onto the canvas, and all nodes of the circuit.

import { watchFolders } from "../../common/folder_tree.js";
import { drawComponents, drawNodes, listNodes } from "./component_list.js";

const UPDATE_DELAY = 200; // ms, an import adds many nodes at once
const DRAG_START = 5; // pixels

/** Lets the mouse take a component out of the list. onDrop gets the place where it is let go, null: it was only a click. */
function dragOut(e, item, onDrop) {
  let ghost = null;
  const move = ({ clientX, clientY }) => {
    if (!ghost && Math.hypot(clientX - e.clientX, clientY - e.clientY) < DRAG_START) return;
    if (!ghost) {
      ghost = item.cloneNode(true);
      ghost.classList.add("component-ghost");
      document.body.append(ghost);
    }
    ghost.style.transform = `translate(${clientX + 6}px, ${clientY + 6}px)`;
  };
  const stop = (event) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
    ghost?.remove();
    if (event.type === "pointerup") onDrop(ghost && { x: event.clientX, y: event.clientY });
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
}

/**
 * @param {object} options
 * @param {HTMLElement} options.el
 * @param {object} options.view ReteWorldView
 * @param {import("./view_settings.js").ViewSettings} options.settings
 * @param {() => { id: string, title: string, note?: string, path?: string }[]} options.getComponents
 * @param {(id: string, place?: { x: number, y: number }) => void} options.addComponent place: on the canvas
 * @param {(id: string) => void} options.showNode
 */
export function createLibraryPanel({ el, view, settings, getComponents, addComponent, showNode }) {
  const input = el.querySelector("input");
  const list = el.querySelector(".side-list");
  const tabs = el.querySelectorAll("[data-library-tab]");
  const count = el.querySelector("[data-node-count]");
  let shownHtml = null;
  let timer = 0;

  const getOpenFolders = () => settings.get("openFolders").split("\n").filter(Boolean);
  const isOpen = (folder) => getOpenFolders().includes(folder);

  const update = () => {
    timer = 0;
    if (!settings.get("library")) return;
    const tab = settings.get("tab"), query = input.value.trim();
    for (const btn of tabs) btn.setAttribute("aria-pressed", String(btn.dataset.libraryTab === tab));
    count.textContent = view.getCanvasEntities().length;
    const html = tab === "components" ? drawComponents(getComponents(), query, isOpen) : drawNodes(listNodes(view), query);
    if (html !== shownHtml) list.innerHTML = html || `<p>${query ? "Nothing found" : "No nodes yet"}</p>`;
    shownHtml = html;
  };

  for (const btn of tabs) btn.onclick = () => settings.set({ tab: btn.dataset.libraryTab });
  input.oninput = update;
  settings.watch((changes) => {
    if (Object.keys(changes).join() !== "openFolders") update(); // the list shows that already
  });
  watchFolders(list, isOpen, (folder, isNowOpen) => {
    const others = getOpenFolders().filter((other) => other !== folder);
    settings.set({ openFolders: (isNowOpen ? [...others, folder] : others).join("\n") });
  });

  list.addEventListener("pointerdown", (e) => {
    const item = e.target.closest("[data-component]");
    if (!item || e.button !== 0) return;
    e.preventDefault(); // or the browser would select text
    dragOut(e, item, (place) => {
      const { component } = item.dataset;
      if (!place) addComponent(component);
      else if (document.elementFromPoint(place.x, place.y)?.closest(".rete-canvas")) addComponent(component, view.toCanvas(place.x, place.y));
    });
  });
  list.addEventListener("click", (e) => {
    const { node, component } = e.target.closest(".side-item")?.dataset ?? {};
    if (node) showNode(node);
    if (component && e.detail === 0) addComponent(component); // by the keyboard
  });

  view.world.subscribe(({ type, props }) => {
    if (["entity:added", "entity:removed", "entity:renamed"].includes(type) || (type === "node:changed" && "color" in props)) timer ||= setTimeout(update, UPDATE_DELAY);
  });

  return { update };
}
