// js/ui/common/input_history.js
// What was sent from a text field, as in the console of the game: the arrow keys bring it back, and two buttons do it on touch
// screens, whose keyboards have no arrows.

import { drawIcon } from "./icons.js";

const MAX_ENTRIES = 300;

export class InputHistory {
  #input;
  #onStep;
  #entries = [];
  #index = 0; // the number of entries: what the user is typing
  #draft = "";
  #olderBtn;
  #newerBtn;

  /**
   * @param {HTMLInputElement} input the buttons come right after it
   * @param {() => void} [onStep] a button is about to change the text
   */
  constructor(input, onStep = () => {}) {
    this.#input = input;
    this.#onStep = onStep;
    this.#olderBtn = this.#createButton("up", "Previous one", -1);
    this.#newerBtn = this.#createButton("down", "Next one", 1);
    input.after(this.#olderBtn, this.#newerBtn);
    this.#updateButtons();
  }

  /** @param {string} text what was sent */
  add(text) {
    this.#entries.push(text);
    if (this.#entries.length > MAX_ENTRIES) this.#entries.shift();
    this.#index = this.#entries.length;
    this.#draft = "";
    this.#updateButtons();
  }

  /** @returns {boolean} was this key for the history? */
  handleKey({ key }) {
    if (key === "ArrowDown") return this.#step(1);
    if (key !== "ArrowUp") return false;
    this.#step(-1);
    return this.#entries.length > 0; // at the oldest one the cursor stays where it is
  }

  /** @returns {boolean} is there something in this direction? */
  #step(direction) {
    const index = this.#index + direction, count = this.#entries.length;
    if (index < 0 || index > count) return false;
    if (this.#index === count) this.#draft = this.#input.value;
    this.#index = index;
    this.#input.value = index === count ? this.#draft : this.#entries[index];
    this.#updateButtons();
    return true;
  }

  #createButton(icon, label, direction) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "touch-only history-btn";
    btn.innerHTML = drawIcon(icon);
    btn.setAttribute("aria-label", label);
    // The field keeps the focus, or the keyboard of the phone would close. Without the focus it stays closed
    btn.addEventListener("mousedown", (e) => e.preventDefault());
    btn.addEventListener("click", () => {
      this.#onStep();
      this.#step(direction);
    });
    return btn;
  }

  #updateButtons() {
    this.#olderBtn.disabled = this.#index === 0;
    this.#newerBtn.disabled = this.#index === this.#entries.length;
  }
}
