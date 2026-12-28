// js/ui/nodes/canvas/card_readouts.js
// What the card of an entity shows apart from its picture: title, ports with their values, error.
// All cards are refreshed many times per second, so each one knows its elements and what is in
// them: looking that up in the page took longer than the simulation itself.

import { normalizeTypeId } from "../../../wire/types.js";

const NOT_SHOWN = Symbol("not shown");

export function toPortTypeId(type, fallback = "n") {
  const raw = String(type ?? "").trim().toLowerCase();
  if (!raw) return fallback;
  if (raw === "any") return "any";
  const normalized = normalizeTypeId(raw);
  return normalized || raw;
}

function createElement(tag, className, ...children) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...children);
  return el;
}

/** Lists, tables and entities can change without becoming another value. */
const isSameValue = (a, b) => Object.is(a, b) && (typeof a !== "object" || a === null);

/**
 * A port on a card.
 * @typedef {{ name: string, type: string, value: any, wired: boolean }} ShownPort
 */

export class CardReadouts {
  #customPorts;
  #format;
  #shown = new Map(); // name of a property of the card -> its value, see #change()
  #rows = { in: new Map(), out: new Map() }; // name of a port -> its row, in the order on the card
  #titleEl;
  #bodyEl;
  #portsSlot;
  #errorEl = null;

  /**
   * @param {HTMLElement} el empty element of the card
   * @param {object} options
   * @param {string} options.className class of the entity in the game
   * @param {string} [options.label] what the entity is, beside its name. The class is its hint then
   * @param {string[]} [options.customPorts] names of ports that Wiremod does not have
   * @param {boolean} [options.hasParts] the cards of other entities go into this one
   * @param {(value: any) => string} options.format text of a value
   */
  constructor(el, { className, label = className, customPorts = [], hasParts = false, format }) {
    this.el = el;
    this.#customPorts = customPorts;
    this.#format = format;
    this.#titleEl = createElement("span", "entity-title");
    const labelEl = createElement("small", "entity-class", label);
    labelEl.dataset.hint = className;
    this.whatEl = createElement("div", "entity-what", labelEl); // has place for a small button that does not make the card wider
    this.headerRightEl = createElement("div", "entity-header-right", this.whatEl);
    this.headerEl = createElement("div", "entity-card-header", this.#titleEl, this.headerRightEl);
    this.previewSlot = createElement("div", "card-preview-slot");
    this.#portsSlot = createElement("div", "card-ports-slot");
    this.#bodyEl = createElement("div", "entity-card-body", this.previewSlot, this.#portsSlot);
    this.partsSlot = hasParts ? createElement("div", "card-parts-slot") : null;
    if (hasParts) this.#bodyEl.append(this.partsSlot);
    el.append(this.headerEl, this.#bodyEl);
  }

  /**
   * @param {object} state
   * @param {string} state.title
   * @param {string} state.error "": there is none
   * @param {string} [state.color] instead of that of its group
   * @param {string} state.view id of one of CARD_VIEWS
   * @param {Record<string, boolean>} state.classes classes of the card, always the same ones
   * @param {boolean} state.isHidden
   * @param {ShownPort[]} state.inputs
   * @param {ShownPort[]} state.outputs
   * @param {number} [state.portRows] how many ports are one below the other
   * @returns {boolean} whether the card has other rows now
   */
  show({ title, error, color = "", view, classes, isHidden, inputs, outputs, portRows = Math.max(inputs.length, outputs.length) }) {
    const { el } = this;
    this.#change("title", title, () => { this.#titleEl.textContent = title; });
    this.#change("color", color, () => el.style.setProperty("--kind", color)); // "" removes it
    for (const [name, isOn] of Object.entries(classes)) {
      this.#change(`.${name}`, isOn, () => el.classList.toggle(name, isOn));
    }
    this.#change("rows", portRows, () => {
      el.style.setProperty("--port-rows", String(portRows));
    });
    this.#change("hidden", isHidden, () => { el.hidden = isHidden; });

    const isOtherView = this.#change("view", view);
    const hasOtherRows = isOtherView || !this.#hasRows("in", inputs) || !this.#hasRows("out", outputs);
    if (hasOtherRows) this.#createRows(inputs, outputs, view === "full");
    this.#showValues("in", inputs);
    this.#showValues("out", outputs);
    this.#change("error", error, () => this.#showError(error));
    return hasOtherRows;
  }

  /** The text of the value of a port, undefined: the card does not show this port. */
  getText(side, name) {
    return this.#rows[side].get(name)?.text;
  }

  /** The dot where wires end, undefined: the card does not show this port. */
  getDot(side, name) {
    return this.#rows[side].get(name)?.dotEl;
  }

  /** Calls `apply` if the card shows another value until now. Returns whether it did. */
  #change(key, value, apply = () => {}) {
    if (this.#shown.has(key) && this.#shown.get(key) === value) return false;
    this.#shown.set(key, value);
    apply(value);
    return true;
  }

  #hasRows(side, ports) {
    const rows = [...this.#rows[side].values()];
    return rows.length === ports.length && rows.every(({ name, type }, i) => name === ports[i].name && type === ports[i].type);
  }

  #createRows(inputs, outputs, isFullView) {
    const createGroup = (side, ports) => {
      this.#rows[side] = new Map(ports.map((port) => [port.name, this.#createRow(side, port)]));
      return createElement("div", `ports-group ports-group--${side}`, ...[...this.#rows[side].values()].map(({ el }) => el));
    };
    const groups = [createGroup("in", inputs), createGroup("out", outputs)].filter((group) => group.hasChildNodes());
    if (!outputs.length && isFullView) groups.push(createElement("div", "muted", "no outputs"));
    this.#portsSlot.replaceChildren(...groups);
  }

  #createRow(side, { name, type }) {
    const typeId = toPortTypeId(type);
    const dotEl = createElement("span", `port-dot port-type--${typeId}`);
    const nameEl = createElement("span", "port-name", `${name} `, createElement("small", "", `(${typeId})`));
    if (this.#customPorts.includes(name)) nameEl.append(" ", createElement("small", "port-custom", "e2_js"));
    const valueEl = createElement(side === "in" ? "code" : "span", "port-value");
    const el = createElement("div", `port-row port-row--${side}`, ...(side === "in" ? [dotEl, nameEl, valueEl] : [nameEl, valueEl, dotEl]));
    el.dataset[side === "in" ? "portIn" : "portOut"] = name;
    return { el, dotEl, valueEl, name, type, wired: false, value: NOT_SHOWN, text: "" };
  }

  /** @param {ShownPort[]} ports the same ones as in the rows */
  #showValues(side, ports) {
    for (const { name, value, wired } of ports) {
      const row = this.#rows[side].get(name);
      if (row.wired !== wired) {
        row.wired = wired;
        row.el.classList.toggle("is-wired", wired);
      }
      if (isSameValue(row.value, value)) continue;
      row.value = value;
      const text = this.#format(value);
      if (row.text === text) continue;
      row.text = text;
      row.valueEl.textContent = text;
    }
  }

  #showError(error) {
    if (!error) {
      this.#errorEl?.remove();
      this.#errorEl = null;
      return;
    }
    if (!this.#errorEl) {
      this.#errorEl = createElement("div", "log-err entity-card-error");
      this.#bodyEl.append(this.#errorEl);
    }
    this.#errorEl.textContent = error;
  }
}
