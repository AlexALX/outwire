// js/ui/common/view_menu.js
// What the menus "View" of the pages have in common: switches and sizes of the text.

import { Popup } from "./popup.js";
import { TEXT_SIZES } from "./saved_settings.js";

/** @typedef {{ id: string, title: string, key?: string, note?: string }} MenuSwitch id: see isOn() and onToggle() */

const drawSwitch = ({ id, title, key, note }) => `
  <button type="button" role="menuitemcheckbox" data-switch="${id}">
    <span>${title}${note ? `<small>${note}</small>` : ""}</span>${key ? `<kbd>${key}</kbd>` : ""}<i></i>
  </button>`;

const drawTextSizes = (setting, title) => `
  <div class="view-menu-row">
    <span>${title}</span>
    <div class="segments" role="group" aria-label="${title}">
      ${Object.entries(TEXT_SIZES).map(([size, name]) => `<button type="button" data-text="${setting}" data-size="${size}">${name}</button>`).join("")}
    </div>
  </div>`;

/**
 * @param {object} options
 * @param {HTMLElement} options.button opens it
 * @param {(MenuSwitch|null)[]} options.switches null: a line between them
 * @param {Record<string, string>} options.texts titles of the settings that are a size of the text
 * @param {import("./saved_settings.js").SavedSettings} options.settings
 * @param {string} [options.head] HTML above the switches
 * @param {(id: string) => boolean} [options.isOn] a setting by default
 * @param {(id: string) => void} [options.onToggle]
 * @returns {{ el: HTMLElement, update: () => void }} update: something that is no setting has changed
 */
export function createViewMenu({
  button, switches, texts, settings, head = "", isOn = (id) => settings.get(id), onToggle = (id) => settings.toggle(id)
}) {
  const popup = new Popup("view-menu", button);
  const { el } = popup;
  el.innerHTML = `${head}
    ${switches.map((item) => (item ? drawSwitch(item) : "<hr />")).join("")}
    <hr />
    ${Object.entries(texts).map(([setting, title]) => drawTextSizes(setting, title)).join("")}`;

  const update = () => {
    for (const btn of el.querySelectorAll("[data-switch]")) btn.setAttribute("aria-checked", String(isOn(btn.dataset.switch)));
    for (const btn of el.querySelectorAll("[data-text]")) {
      btn.setAttribute("aria-pressed", String(settings.get(btn.dataset.text) === btn.dataset.size));
    }
  };
  settings.watch(update);

  el.addEventListener("click", (e) => {
    const { switch: id, text, size } = e.target.closest("button")?.dataset ?? {};
    if (id) onToggle(id);
    if (text) settings.set({ [text]: size });
  });
  button.onclick = () => (popup.isOpen ? popup.close() : popup.openAtButton());

  return { el, update };
}
