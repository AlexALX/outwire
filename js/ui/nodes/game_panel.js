// js/ui/nodes/game_panel.js
// What the inspector shows of an entity that comes from an AdvDupe2 file: its outputs if it is not known here, and what the file says of it.

import { getTypeName } from "../../wire/types.js";
import { formatSize } from "../common/dialog.js";
import { escapeHtml } from "../common/escape_html.js";

const MAX_LETTERS = 160; // of a value in the inspector, longer ones and those with several lines have a window

const formatPlace = (numbers) => numbers.map((number) => Math.round(number * 10) / 10 || 0).join(", ");

const isLong = (text) => text.length > MAX_LETTERS || text.trimEnd().includes("\n");
const describeSize = (text) => {
  const lines = text.trimEnd().split("\n").length;
  return `${lines > 1 ? `${lines} lines, ` : ""}${formatSize(new Blob([text]).size)}`;
};

const drawValue = (value, i) => (isLong(value)
  ? `<button type="button" class="game-text" data-field="${i}" data-hint="Show all of it"><span>${escapeHtml(value.trimStart().slice(0, MAX_LETTERS))}</span><small>${describeSize(value)}</small></button>`
  : escapeHtml(value));

const drawFields = (fields) => `<dl class="game-fields">${fields.map(([name, value], i) => `<div><dt>${escapeHtml(name)}</dt><dd>${drawValue(value, i)}</dd></div>`).join("")}</dl>`;

function createSection(title, html, note = "") {
  const el = document.createElement("section");
  el.className = "inspector-section";
  el.innerHTML = `<h3>${title}</h3>${html}${note && `<div class="muted">${note}</div>`}`;
  return el;
}

/** @param {import("../../entities/foreign_entity.js").ForeignEntity} entity @param {() => void} onChange */
function createOutputs(entity, onChange) {
  const outputs = entity.getOutputTexts();
  if (!outputs.length) return null;
  const el = createSection("Outputs", outputs.map(({ name, type, value, example }) => `
    <label class="inspector-field">
      <span>${escapeHtml(name)} <small class="muted">${escapeHtml(getTypeName(type).toLowerCase())}</small></span>
      <input type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(value)}" placeholder="${escapeHtml(example)}" />
    </label>`).join(""), "Nothing here does the work of this entity, so its outputs have what you write.");
  el.querySelectorAll("input").forEach((input, i) => {
    const { name, value } = outputs[i];
    const apply = (text) => input.setAttribute("aria-invalid", String(!entity.setOutputText(name, text)));
    apply(value);
    input.oninput = () => {
      apply(input.value);
      onChange();
    };
  });
  return el;
}

/** @param {[string, string][]} lines names and values @param {(text: { name: string, note: string, value: string }) => void} onOpen */
function createFields(lines, onOpen) {
  const el = createSection("From the game", drawFields(lines));
  for (const button of el.querySelectorAll("[data-field]")) {
    const [name, value] = lines[button.dataset.field];
    button.onclick = () => onOpen({ name, note: describeSize(value), value });
  }
  return el;
}

/**
 * @param {import("../../circuit/circuit_node.js").CircuitNode} node
 * @param {object} on
 * @param {() => void} on.change an output has another value
 * @param {(text: { name: string, note: string, value: string }) => void} on.open show a text that is too long for the inspector
 * @returns {HTMLElement[]} for the inspector, none if the entity does not come from the game
 */
export function createGamePanels({ entity, gamePlace }, { change, open }) {
  const isForeign = Boolean(entity.getOutputTexts), { model = "", note = "", fields = [] } = isForeign ? entity.config : {};
  const place = gamePlace ? [["Position", formatPlace(gamePlace.pos)], ["Angles", formatPlace(gamePlace.angles)]] : [];
  const lines = isForeign ? [["Class", entity.className], ["Model", model], ["Note", note], ...place, ...fields].filter(([, value]) => value) : place;
  return [
    isForeign ? createOutputs(entity, change) : null,
    lines.length ? createFields(lines, open) : null
  ].filter(Boolean);
}
