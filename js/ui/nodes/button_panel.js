// js/ui/nodes/button_panel.js
// The look of a Wire Button in the inspector, see js/entities/button_look.js.

import { MAX_BUTTON_TEXT } from "../../entities/button_look.js";
import { USUAL_BUTTON_COLOR } from "../../entities/gmod_wire_button.js";
import { bindSteps, createColorField } from "./color_field.js";

const COLORS = ["#e08a3c", "#e6c34a", "#46b96a", "#3fb8b8", "#4a86e8", "#9a6ee0", "#d8d8d8"];

/**
 * @param {object} button from extendButton()
 * @param {() => void} onChange
 * @returns {HTMLElement}
 */
export function createButtonPanel(button, onChange) {
  const el = document.createElement("section");
  el.className = "inspector-section inspector-extension";
  el.innerHTML = `
    <h3>Button Look Extension</h3>
    <label class="inspector-field">
      <span>Text</span>
      <input data-button-text type="text" maxlength="${MAX_BUTTON_TEXT}" placeholder="PRESS" autocomplete="off" spellcheck="false" />
    </label>
    <div class="muted">Not a part of Wiremod. Only for the card, it does not change what the button does.</div>`;
  const onStart = () => () => {}; // settings of entities are no steps of the history
  const change = (look) => {
    button.setLook(look);
    onChange();
  };

  const colorField = createColorField({
    label: "Color of the button",
    colors: COLORS,
    usual: { title: "Usual color", getColor: () => USUAL_BUTTON_COLOR },
    onStart,
    onChange: (color) => {
      change({ color });
      colorField.update(button.config.color);
    }
  });
  colorField.update(button.config.color);
  el.querySelector("h3").after(colorField.el);

  const input = el.querySelector("[data-button-text]");
  input.value = button.config.text;
  bindSteps(input, { onStart, onInput: () => change({ text: input.value }) });
  return el;
}
