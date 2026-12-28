// js/ui/nodes/boards/board_panel.js
// The inspector of a board.

import { BOARD_SIZE } from "../../../circuit/boards.js";
import { bindSteps, createColorField } from "../color_field.js";
import { drawKeyHelp } from "../key_help.js";
import { BOARD_COLORS } from "./board_shapes.js";

const LOOK_NAMES = { pcb: "PCB", metal: "Metal", plain: "Plain" };
const WIRES_NAMES = { curves: "Curves", traces: "Traces" };

/** Buttons for a property, one of them is pressed. */
const drawSwitch = (key, names, label) => `
  <div class="card-view-switch" role="group" aria-label="${label}">
    ${Object.entries(names).map(([value, name]) => `<button type="button" data-board-switch="${key}" value="${value}">${name}</button>`).join("")}
  </div>`;

const drawSizeInput = (key, min, title) => `
  <input type="number" data-board-size="${key}" min="${min}" max="${BOARD_SIZE.max}" data-hint="${title}" aria-label="${title}" />`;

/**
 * @param {import("../../../circuit/boards.js").Board} board
 * @param {object} options
 * @param {(props: object) => void} options.onChange
 * @param {() => (() => void)} options.onStart a value starts to change, returns what to call when that is over
 * @param {() => void} options.onDelete only the board
 * @param {() => void} options.onDeleteAll also what lies on it
 * @returns {{ els: HTMLElement[], update: () => void }}
 */
export function createBoardPanel(board, { onChange, onStart, onDelete, onDeleteAll }) {
  const titleEl = document.createElement("strong");
  const hintEl = document.createElement("div");
  hintEl.className = "muted";
  hintEl.innerHTML = "Cards that stand on it move along with it. Drag it by the strip with its name, and change its size at the"
    + " lower right corner. Everywhere else the mouse moves the canvas. Plugs, sockets and boards stick to its left and right edges, and a"
    + " board with a plug at its edge goes into a socket as a whole. "
    + drawKeyHelp("Ctrl+C copies it with everything on it, Ctrl+Z undoes.");

  const el = document.createElement("section");
  el.className = "inspector-section";
  el.innerHTML = `
    <h3>Board</h3>
    <label class="inspector-field">
      <span>Name</span>
      <input type="text" data-board-name autocomplete="off" spellcheck="false" placeholder="Board" />
    </label>
    <div class="inspector-field">
      <span>Look</span>
      ${drawSwitch("look", LOOK_NAMES, "Look of the board")}
    </div>
    <div class="inspector-field" data-hint="Between cards that both stand directly on this board. Traces go around the cards">
      <span>Wires</span>
      ${drawSwitch("wires", WIRES_NAMES, "Look of the wires on the board")}
    </div>
    <div class="inspector-field">
      <span>Size</span>
      <div class="board-size">
        ${drawSizeInput("width", BOARD_SIZE.minWidth, "Width")} × ${drawSizeInput("height", BOARD_SIZE.minHeight, "Height")}
      </div>
    </div>
    <button type="button" class="key-btn" data-delete-board data-hint="What stands on it stays">Delete Only the Board<kbd>Delete</kbd></button>
    <button type="button" class="key-btn" data-delete-all data-hint="With all boards and nodes that stand on it">Delete with All on It<kbd>Shift+Delete</kbd></button>`;

  const nameInput = el.querySelector("[data-board-name]");
  const switchBtns = el.querySelectorAll("[data-board-switch]");
  const sizeInputs = el.querySelectorAll("[data-board-size]");
  const change = (props) => {
    const end = onStart();
    onChange(props);
    end();
  };

  const colorField = createColorField({
    label: "Color of the board", colors: BOARD_COLORS, onStart, onChange: (color) => onChange({ color })
  });
  switchBtns[0].closest(".inspector-field").after(colorField.el);
  bindSteps(nameInput, { onStart, onInput: () => onChange({ name: nameInput.value }) });
  for (const btn of switchBtns) btn.onclick = () => change({ [btn.dataset.boardSwitch]: btn.value });
  for (const input of sizeInputs) {
    // A number is only complete at the end, and not every size is possible
    input.onchange = () => change({ [input.dataset.boardSize]: input.value || board[input.dataset.boardSize] });
  }
  el.querySelector("[data-delete-board]").onclick = onDelete;
  el.querySelector("[data-delete-all]").onclick = onDeleteAll;

  const update = () => {
    titleEl.textContent = board.displayName;
    if (nameInput !== document.activeElement) nameInput.value = board.name;
    for (const btn of switchBtns) btn.setAttribute("aria-pressed", String(btn.value === board[btn.dataset.boardSwitch]));
    for (const input of sizeInputs) input.value = String(board[input.dataset.boardSize]);
    colorField.update(board.color);
  };
  update();
  return { els: [titleEl, hintEl, el], update };
}
