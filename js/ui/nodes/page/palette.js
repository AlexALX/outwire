// js/ui/nodes/page/palette.js
// The search in the middle of the work: adds a component where the cursor is, or goes to a node.

import { drawIcon } from "../../common/icons.js";
import { isTouchScreen } from "../../common/keyboard_shortcuts.js";
import { drawComponents, drawNodes, listNodes } from "./component_list.js";
import { Popup } from "../../common/popup.js";

const MAX_NODES = 6;

/**
 * @param {object} options
 * @param {object} options.view ReteWorldView
 * @param {HTMLElement} options.button the one that opens it
 * @param {() => { id: string, title: string, note?: string }[]} options.getComponents
 * @param {(id: string, place?: { x: number, y: number }) => void} options.addComponent place: on the canvas
 * @param {(id: string) => void} options.showNode
 */
export function createPalette({ view, button, getComponents, addComponent, showNode }) {
  const popup = new Popup("palette", button);
  const { el } = popup;
  el.innerHTML = `
    <label class="search-field">
      ${drawIcon("search")}
      <input type="text" placeholder="Add a component or find a node" aria-label="Add a component or find a node" spellcheck="false" autocomplete="off" />
    </label>
    <div class="side-list"></div>
    <div class="palette-keys"><span><kbd>↑</kbd><kbd>↓</kbd> choose</span><span><kbd>Enter</kbd> add</span><span><kbd>Esc</kbd> close</span></div>`;
  const input = el.querySelector("input");
  const list = el.querySelector(".side-list");
  let place = null; // on the canvas, for the new component

  const showList = () => {
    const query = input.value.trim();
    const nodes = query && drawNodes(listNodes(view), query, MAX_NODES);
    list.innerHTML = drawComponents(getComponents(), query) + (nodes && `<h3>In this circuit</h3>${nodes}`) || "<p>Nothing found</p>";
    list.querySelector(".side-item")?.classList.add("is-active");
  };

  const pick = (item) => {
    if (!item) return;
    popup.close();
    const { component, node } = item.dataset;
    if (component) addComponent(component, place ?? undefined);
    else showNode(node);
  };

  const step = (count) => {
    const items = [...list.querySelectorAll(".side-item")];
    if (!items.length) return;
    const index = items.findIndex((item) => item.classList.contains("is-active"));
    const next = items[(index + count + items.length) % items.length];
    items[index]?.classList.remove("is-active");
    next.classList.add("is-active");
    next.scrollIntoView({ block: "nearest" });
  };

  input.oninput = showList;
  list.onclick = (e) => pick(e.target.closest(".side-item"));
  el.addEventListener("keydown", (e) => {
    const run = {
      ArrowDown: () => step(1),
      ArrowUp: () => step(-1),
      Enter: () => pick(list.querySelector(".is-active"))
    }[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  });

  /** @param {{ x: number, y: number }|null} [cursor] on the screen, null: at its button, and the component gets into the middle */
  const open = (cursor = null) => {
    place = cursor && view.toCanvas(cursor.x, cursor.y);
    input.value = "";
    showList();
    if (cursor) popup.open(cursor);
    else popup.openAtButton();
    if (!isTouchScreen()) input.focus();
  };
  button.onclick = () => (popup.isOpen ? popup.close() : open());

  return { el, open };
}
