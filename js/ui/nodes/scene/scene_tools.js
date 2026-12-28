// js/ui/nodes/scene/scene_tools.js
// The buttons of the scene in the toolbar, and the list of what can be added to it: labels, panels and nodes.

import { escapeHtml } from "../../common/escape_html.js";
import { drawIcon } from "../../common/icons.js";
import { isTouchScreen } from "../../common/keyboard_shortcuts.js";
import { Popup } from "../../common/popup.js";
import { drawNodes, listNodes } from "../page/component_list.js";
import { getDeviceShape } from "../windows/device_content.js";

/**
 * @param {object} options
 * @param {object} options.scene from createScene()
 * @param {object} options.view ReteWorldView
 * @param {Record<"toggle"|"arrange"|"add"|"undo"|"redo", HTMLButtonElement>} options.buttons the last two are for touch screens, which have no
 *   keys for that
 * @param {{ undo: () => void, redo: () => void }} options.edits
 * @param {HTMLElement[]} options.canvasButtons what has no use while the scene is shown
 * @param {() => void} options.onChange other buttons are in the toolbar now
 * @returns {{ el: HTMLElement, toggle: () => void, openList: (place?: { x: number, y: number }) => void }} el: the list
 */
export function createSceneTools({ scene, view, buttons, edits, canvasButtons, onChange }) {
  const { toggle: toggleBtn, arrange: arrangeBtn, add: addBtn } = buttons;
  const popup = new Popup("palette scene-picker", addBtn);
  const { el } = popup;
  el.innerHTML = `
    <label class="search-field">
      ${drawIcon("search")}
      <input type="text" placeholder="Find a node" aria-label="Find a node" spellcheck="false" autocomplete="off" />
    </label>
    <button type="button" class="side-item" data-new-label>${drawIcon("text")}<span>New label...</span><small>What something is</small></button>
    <button type="button" class="side-item" data-new-panel>${drawIcon("board")}<span>New panel...</span><small>Below what belongs together</small></button>
    <div class="side-list"></div>`;
  const input = el.querySelector("input"), list = el.querySelector(".side-list");
  const countEl = toggleBtn.querySelector("[data-scene-count]");
  let shownMode = "";

  const showList = () => {
    const free = listNodes(view).map((node) => ({ ...node, entity: view.world.entities.get(node.id) }))
      .filter(({ id, entity }) => !scene.has(entity) && !view.getCardBox(id).isCableEnd);
    const draw = (title, isDevice) =>
      drawNodes(free.filter(({ entity }) => Boolean(getDeviceShape(entity)) === isDevice).map((node) => ({ ...node, board: title })), input.value.trim());
    list.innerHTML = draw("Screens and controls", true) + draw("Other nodes", false)
      || `<p>${escapeHtml(free.length ? "Nothing found" : "There are no other nodes")}</p>`;
  };
  input.oninput = showList;
  el.querySelector("[data-new-label]").onclick = () => {
    popup.close();
    scene.addLabel();
  };
  el.querySelector("[data-new-panel]").onclick = () => {
    popup.close();
    scene.addPanel();
  };
  list.onclick = ({ target }) => {
    const entity = view.world.entities.get(target.closest("[data-node]")?.dataset.node);
    if (entity) scene.set([entity], true); // the list stays open for the next one
  };
  const openList = (place = null) => {
    input.value = "";
    showList();
    if (place) popup.open(place);
    else popup.openAtButton();
    if (!isTouchScreen()) input.focus();
  };
  addBtn.onclick = () => {
    if (popup.isOpen) popup.close();
    else openList();
  };

  const toggle = () => scene.setOpen(!scene.isOpen);
  toggleBtn.onclick = toggle;
  arrangeBtn.onclick = () => scene.setArranging(!scene.isArranging);
  buttons.undo.onclick = edits.undo;
  buttons.redo.onclick = edits.redo;
  scene.watch(() => {
    const { isOpen, isArranging, count } = scene;
    toggleBtn.setAttribute("aria-pressed", String(isOpen));
    countEl.textContent = count ? String(count) : "";
    arrangeBtn.setAttribute("aria-pressed", String(isArranging));
    arrangeBtn.disabled = !count && !isArranging;
    if (popup.isOpen) showList();
    const mode = `${isOpen} ${isArranging}`;
    if (mode === shownMode) return;
    shownMode = mode;
    if (!isOpen) popup.close();
    arrangeBtn.hidden = addBtn.hidden = !isOpen;
    buttons.undo.hidden = buttons.redo.hidden = !isArranging || !isTouchScreen();
    for (const button of canvasButtons) button.hidden = isOpen;
    onChange();
  });

  return { el, toggle, openList };
}
