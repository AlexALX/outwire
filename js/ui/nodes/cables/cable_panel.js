// js/ui/nodes/cables/cable_panel.js
// The part "Rope" of the inspector of a plug, or "Cord" of a socket. A plug with a rope is a cable, a socket can have a cord,
// and both have a color and a length.

import { ROPE_LENGTH } from "../../../libs/alx_pc/cables.js";
import { canHaveCable } from "../../../libs/alx_pc/connector_types.js";
import { bindSteps, createColorField } from "../color_field.js";
import { CABLE_COLORS } from "./cable_shapes.js";
import { getConnectorColor } from "../../../wire/wire_colors.js";

const SLIDER_MAX = 10000; // units, a longer rope has to be typed

/** What is different between the ropes of cables and cords. */
const CABLE = {
  title: "Rope",
  addText: `Not a part of Wiremod. Makes a cable of this plug, with another plug like it at the other end of the rope. Select two plugs
    to tie them together.`,
  removeTitle: "Both plugs stay",
  text: `In the game a rope only holds two plugs together, and they need wires as well. Here everything that comes out of one plug goes
    into the other one. In the view "Minimal" a plug without wires is only the connector at the end of its rope.`
};
const CORD = {
  title: "Cord",
  addText: `Not a part of Wiremod. Gives this socket a cord with a plug that cannot be taken off, for a keyboard or a speaker.`,
  removeTitle: "The socket is a usual one again, and the plug goes away",
  text: `The socket has everything that the plug at the end of its cord has, and nothing else can be plugged in here. In the game such a
    plug hangs on the keyboard itself and is wired to its chip.`
};

const getAddHtml = ({ title, addText }) => `
  <button type="button" data-add-rope>Add ${title}</button>
  <div class="muted">${addText}</div>`;

const getRopeHtml = ({ title, removeTitle, text }) => `
  <div class="inspector-field" data-hint="A rope that is longer than the way hangs down, a stretched one is a smooth line. It cannot get shorter than the way.">
    <span>Length</span>
    <div class="cable-length">
      <input type="range" data-rope-length min="${ROPE_LENGTH.min}" max="${SLIDER_MAX}" step="20" aria-label="Length of the rope" />
      <input type="number" data-own-length min="${ROPE_LENGTH.min}" max="${ROPE_LENGTH.max}" data-hint="Any length up to ${ROPE_LENGTH.max}" aria-label="Any other length" />
    </div>
  </div>
  <button type="button" data-remove-rope data-hint="${removeTitle}">Remove ${title}</button>
  <div class="muted">${text}</div>
  <div class="muted">As in the game the ends cannot be farther apart than the rope is long, and a socket that is moved too far away
    loses its plug.</div>`;

/**
 * @param {object} options
 * @param {boolean} options.isCord is it about a cord, or about the rope of a cable?
 * @param {() => import("../../../libs/alx_pc/cables.js").Rope|null} options.getRope null: there is none
 * @param {() => string} options.getType type of its connector
 * @param {() => boolean} options.canAdd
 * @param {() => void} options.onAdd
 * @param {(look: { color?: string, length?: number }) => void} options.onChange
 * @param {() => (() => void)} options.onStart a value starts to change, returns what to call when that is over
 * @param {() => void} options.onRemove
 * @returns {{ el: HTMLElement, update: () => void }} it is for a plug or a socket that keeps its rope, or that still has none
 */
export function createCablePanel({ isCord, getRope, getType, canAdd, onAdd, onChange, onStart, onRemove }) {
  const el = document.createElement("section");
  el.className = "inspector-section inspector-extension";
  const kind = isCord ? CORD : CABLE;
  el.innerHTML = `<h3>${kind.title}</h3>${getRope() ? getRopeHtml(kind) : getAddHtml(kind)}`;

  const addBtn = el.querySelector("[data-add-rope]");
  if (addBtn) {
    addBtn.onclick = onAdd;
    const update = () => {
      addBtn.disabled = !canAdd();
      addBtn.dataset.hint = !addBtn.disabled ? "" : canHaveCable(getType()) ? "Something is plugged in here"
        : "Boards go into their slots by themselves, they have no ropes";
    };
    update();
    return { el, update };
  }

  const colorField = createColorField({
    label: "Color of the rope",
    colors: CABLE_COLORS,
    usual: { title: "Color of the connector", getColor: () => getConnectorColor(getType()) },
    onStart,
    onChange: (color) => {
      onChange({ color });
      update();
    }
  });
  el.querySelector("h3").after(colorField.el);
  const lengthInput = el.querySelector("[data-rope-length]");
  const ownLengthInput = el.querySelector("[data-own-length]");
  const update = () => {
    const rope = getRope();
    if (!rope) return; // it was removed, and the inspector shows something else soon
    const { color, length } = rope;
    colorField.update(color);
    lengthInput.value = String(length);
    ownLengthInput.value = String(length);
  };

  bindSteps(lengthInput, {
    onStart,
    onInput: () => {
      onChange({ length: Number(lengthInput.value) });
      update(); // not every length is possible
    }
  });
  // A number is only complete at the end
  ownLengthInput.onchange = () => {
    const end = onStart();
    if (ownLengthInput.value) onChange({ length: Number(ownLengthInput.value) });
    end();
    update();
  };
  el.querySelector("[data-remove-rope]").onclick = onRemove;
  update();
  return { el, update };
}
