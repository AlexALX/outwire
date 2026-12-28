// js/ui/nodes/cables/connector_panel.js
// The part "ALX PC Extension" of the inspector: the type of the connector of a plug or a socket, and what stands for it
// in the game. See js/libs/alx_pc/connector_types.js.

import { CONNECTOR_TYPES } from "../../../libs/alx_pc/connector_types.js";
import { getConnectorColor } from "../../../wire/wire_colors.js";

const drawType = ([type, { name }]) => `
  <button type="button" data-connector-type="${type}" ${type && `style="--type-color: ${getConnectorColor(type)}"`}>${name}</button>`;

const drawColor = ({ rgb, note }) => `
  <div class="original-color">
    <i style="background: rgb(${rgb.join(", ")})"></i>
    <input type="text" readonly aria-label="Color${note ? `, ${note}` : ""}" value="${rgb.join(", ")}" />
    ${note ? `<span>${note}</span>` : ""}
  </div>`;

/** Model and color of the entity in the game, to look up and to copy. */
const drawOriginal = ({ model, colors }) => `
  <label class="inspector-field" data-hint="The model that ALX PC uses for it in the game">
    <span>Model in Wiremod</span>
    <input type="text" readonly value="${model}" />
  </label>
  <div class="inspector-field" data-hint="The color that ALX PC uses for it in the game">
    <span>Color in Wiremod</span>
    ${colors.map(drawColor).join("")}
  </div>`;

/**
 * @param {object} entity a plug or a socket
 * @param {object} options
 * @param {(type: string) => void} options.onChoose gives the entity another type, "": none
 * @param {(type: string) => boolean} options.canChoose
 * @param {"plug"|"socket"} options.original what it is in the game
 * @returns {HTMLElement}
 */
export function createConnectorPanel(entity, { onChoose, canChoose, original }) {
  const section = document.createElement("section");
  section.className = "inspector-section inspector-extension";
  section.innerHTML = `
    <h3>ALX PC Extension</h3>
    <div class="inspector-field">
      <span>Connector</span>
      <div class="connector-types" role="group" aria-label="Type of the connector">
        ${[["", { name: "None" }], ...Object.entries(CONNECTOR_TYPES)].map(drawType).join("")}
      </div>
    </div>
    <div class="connector-original" data-original></div>
    <div class="muted">Not a part of Wiremod. A connector with a type only fits into one of the same type.</div>`;

  const buttons = section.querySelectorAll("[data-connector-type]");
  const originalEl = section.querySelector("[data-original]");
  const show = () => {
    const type = entity.config.connector;
    for (const btn of buttons) {
      btn.setAttribute("aria-pressed", String(btn.dataset.connectorType === type));
      btn.disabled = !canChoose(btn.dataset.connectorType);
      btn.dataset.hint = btn.disabled ? "Only for boards, there are no cables with it" : "";
    }
    originalEl.hidden = !type;
    originalEl.innerHTML = type ? drawOriginal(CONNECTOR_TYPES[type][original]) : "";
  };
  for (const btn of buttons) {
    btn.onclick = () => {
      onChoose(btn.dataset.connectorType);
      show();
    };
  }
  originalEl.addEventListener("click", ({ target }) => target.select?.()); // to copy it
  show();
  return section;
}
