// js/ui/nodes/scene/mark_content.js
// How labels and panels look in the scene, and the window with their texts and colors.

import { MARK_ALIGNS, MAX_LABEL_TEXT, MAX_MARK_TEXT } from "../../../circuit/scene_marks.js";
import { createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { BOARD_COLORS } from "../boards/board_shapes.js";
import { createColorField } from "../color_field.js";

const LABEL_COLOR = "#ffffff";
const LABEL_COLORS = ["#a0a0f5", "#6fb1ff", "#5fd38a", "#f2cc60", "#f0a050", "#f07070"];
const PANEL_COLOR = "#4a4d57";
const PANEL_COLORS = BOARD_COLORS.filter((color) => color !== PANEL_COLOR);
const FONT = 100; // pixels, the text is measured with it
const LINE = 125; // from one line to the next one, the same as in .scene-label
const ROOM = 20; // pixels around it then
const ALIGN_TITLES = { left: "Left", center: "Center", right: "Right" };

let context = null;

/** How wide a text is for its height, as all texts of labels have the same shape in every size. @returns {{ width: number, height: number }} */
function getLabelShape({ text }) {
  if (!context) {
    context = document.createElement("canvas").getContext("2d");
    context.font = `600 ${FONT}px ${getComputedStyle(document.body).getPropertyValue("--font-ui")}`;
  }
  const lines = text.split("\n");
  return { width: Math.ceil(Math.max(...lines.map((line) => context.measureText(line).width))) + 2 * ROOM, height: FONT + (lines.length - 1) * LINE + 2 * ROOM };
}

/** @param {{ text: string, size: number }} label @returns {{ width: number, height: number }} units */
export function getLabelSize(label) {
  const { width, height } = getLabelShape(label);
  return { width: width * label.size / FONT, height: height * label.size / FONT };
}

/** The size of the text in a label that is that wide. */
export const getTextSize = (label, width) => width * FONT / getLabelShape(label).width;

/**
 * The same as createDeviceContent() for a label.
 * @param {object} label
 * @param {HTMLElement} parent
 * @returns {{ shape: { width: number, height: number }, update: () => void, remove: () => void }}
 */
export function createLabelContent(label, parent) {
  const el = document.createElement("div");
  el.className = "scene-label";
  parent.append(el);
  const content = {
    shape: null,
    update() {
      content.shape = getLabelShape(label);
      el.textContent = label.text;
      el.style.textAlign = label.align;
      el.style.color = label.color || LABEL_COLOR;
      el.style.setProperty("--text-share", String(FONT / content.shape.width));
    },
    remove: () => el.remove()
  };
  content.update();
  return content;
}

/** The same for a panel, which has no shape. */
export function createPanelContent(panel, parent) {
  const el = document.createElement("div");
  el.className = "scene-panel";
  parent.append(el);
  const update = () => {
    el.innerHTML = panel.text ? "<strong></strong>" : "";
    if (panel.text) el.firstElementChild.textContent = panel.text;
    el.style.setProperty("--panel-color", panel.color || PANEL_COLOR);
    el.style.textAlign = panel.align;
  };
  update();
  return { update, remove: () => el.remove() };
}

/**
 * Asks for the text and the color of a label or a panel, and on which side the text is.
 * @param {{ title: string, apply: string, isPanel: boolean, text?: string, color?: string, align?: string }} options
 * @returns {Promise<{ text: string, color: string, align: string }|null>} null: cancelled
 */
export async function askMark({ title, apply, isPanel, text = "", color = "", align = isPanel ? "left" : "center" }) {
  const field = isPanel ? `<input name="text" type="text" maxlength="${MAX_MARK_TEXT}" autocomplete="off" placeholder="None" />`
    : `<textarea name="text" rows="3" maxlength="${MAX_LABEL_TEXT}" data-hint="Ctrl+Enter applies it"></textarea>`;
  const dialog = createDialog("window window--narrow", title, `
    ${drawHeader({ icon: isPanel ? "board" : "text", title })}
    <form class="window-form" novalidate>
      <label class="window-field">${isPanel ? "Title" : "Text"}${field}</label>
      <div class="segments" role="group" aria-label="${isPanel ? "Where the title is" : "Where the lines are"}">
        ${MARK_ALIGNS.map((side) => `<button type="button" data-align="${side}">${ALIGN_TITLES[side]}</button>`).join("")}
      </div>
    </form>
    <footer class="window-footer">
      <button type="button" data-close="">Cancel</button>
      <button type="button" class="primary" data-close="apply">${apply}</button>
    </footer>`);
  const form = dialog.querySelector("form"), input = form.elements.text, applyBtn = dialog.querySelector("[data-close=apply]");
  let chosen = color;
  const colorField = createColorField({
    label: isPanel ? "Color of the panel" : "Color of the label",
    colors: isPanel ? PANEL_COLORS : LABEL_COLORS,
    usual: { title: "Usual color", getColor: () => (isPanel ? PANEL_COLOR : LABEL_COLOR) },
    onStart: () => () => {}, // it only changes when the window is closed
    onChange: (next) => {
      chosen = next;
      colorField.update(next);
    }
  });
  colorField.update(color);
  form.append(colorField.el);
  let chosenAlign = align;
  const alignBtns = form.querySelectorAll("[data-align]");
  const showAlign = () => alignBtns.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.align === chosenAlign)));
  for (const btn of alignBtns) {
    btn.onclick = () => {
      chosenAlign = btn.dataset.align;
      showAlign();
    };
  }
  showAlign();
  const check = () => { applyBtn.disabled = !isPanel && !input.value.trim(); };
  input.value = text;
  input.oninput = check;
  check();
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!applyBtn.disabled) dialog.close("apply");
  });
  // Enter begins a new line of a label
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    form.requestSubmit();
  });
  const closed = openDialog(dialog);
  input.focus();
  input.select();
  const isApplied = (await closed) === "apply";
  dialog.remove();
  return isApplied ? { text: input.value, color: chosen, align: chosenAlign } : null;
}
