// js/ui/common/console_suggestions.js
// The list above the input of the console: commands and convars that go with what is typed, as in the game.

/**
 * Those that begin with the typed text, and after them those that have it somewhere else in their name.
 * @param {string} typed
 * @param {import("../../world/convars.js").ConVarStore} convars
 * @returns {{ name: string, value: string, description: string }[]} the value of a convar, "" for a command
 */
export function findSuggestions(typed, convars) {
  const query = typed.trimStart().toLowerCase();
  if (!query || /\s/.test(query)) return []; // the name is there already

  const all = [
    ...Array.from(convars.commands.keys(), (name) => ({ name, value: "", description: "" })),
    ...Array.from(convars.values.values(), ({ name, description }) => (
      { name, value: convars.getString(name), description }
    ))
  ].sort((a, b) => a.name.localeCompare(b.name));
  const found = [
    ...all.filter(({ name }) => name.startsWith(query)),
    ...all.filter(({ name }) => !name.startsWith(query) && name.includes(query))
  ];
  const isComplete = found.length === 1 && found[0].name === query && !found[0].value;
  return isComplete ? [] : found;
}

export class ConsoleSuggestions {
  #convars;
  #input;
  #found = [];
  #selected = -1; // -1: what the user has typed
  #typed = "";

  /** @param {{ input: HTMLInputElement, convars: import("../../world/convars.js").ConVarStore }} options */
  constructor({ input, convars }) {
    this.#input = input;
    this.#convars = convars;
    this.el = document.createElement("div");
    this.el.className = "console-suggestions";
    this.el.id = `${input.id}Suggestions`;
    this.el.setAttribute("role", "listbox");
    this.el.hidden = true;
    input.parentElement.appendChild(this.el);
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", this.el.id);
    input.setAttribute("aria-expanded", "false");

    input.addEventListener("input", () => this.update());
    input.addEventListener("blur", () => this.close());
    this.el.addEventListener("mousedown", (e) => e.preventDefault()); // the input keeps the focus
    this.el.addEventListener("click", (e) => {
      const index = [...this.el.children].indexOf(e.target.closest("[role=option]"));
      if (index >= 0) this.#accept(index);
    });
  }

  get isOpen() {
    return !this.el.hidden;
  }

  /** Shows what goes with the text in the input. */
  update() {
    this.#typed = this.#input.value;
    this.#found = findSuggestions(this.#typed, this.#convars);
    this.el.replaceChildren(...this.#found.map((item, i) => this.#createOption(item, i)));
    this.el.hidden = this.#found.length === 0;
    this.el.scrollTop = 0;
    this.#input.setAttribute("aria-expanded", String(this.isOpen));
    this.#mark(-1);
  }

  close() {
    if (!this.isOpen) return;
    this.el.hidden = true;
    this.#input.setAttribute("aria-expanded", "false");
    this.#mark(-1);
  }

  /** @returns {boolean} was this key for the list? */
  handleKey({ key, shiftKey }) {
    if (!this.isOpen) return false;
    if (key === "ArrowDown") this.#select(this.#selected + 1);
    else if (key === "ArrowUp") this.#select(this.#selected - 1);
    else if (key === "Tab" && !shiftKey) this.#accept(Math.max(0, this.#selected));
    else if (key === "Escape") {
      this.#input.value = this.#typed;
      this.close();
    } else return false;
    return true;
  }

  #createOption({ name, value, description }, index) {
    const option = document.createElement("div");
    option.className = "console-suggestion";
    option.id = `${this.el.id}-${index}`;
    option.dataset.hint = description;
    option.setAttribute("role", "option");
    for (const [className, text] of [["console-suggestion-name", name], ["console-suggestion-value", value]]) {
      const el = document.createElement("span");
      el.className = className;
      el.textContent = text;
      option.appendChild(el);
    }
    return option;
  }

  /** Puts a name into the input. Before the first and after the last one is what the user has typed. */
  #select(index) {
    const count = this.#found.length;
    const selected = index < -1 ? count - 1 : index >= count ? -1 : index;
    this.#input.value = this.#found[selected]?.name ?? this.#typed;
    this.#mark(selected);
  }

  #mark(selected) {
    this.#selected = selected;
    for (const [i, option] of [...this.el.children].entries()) {
      option.classList.toggle("is-active", i === selected);
      option.setAttribute("aria-selected", String(i === selected));
    }
    const option = this.el.children[selected];
    if (option) this.#input.setAttribute("aria-activedescendant", option.id);
    else this.#input.removeAttribute("aria-activedescendant");
    option?.scrollIntoView({ block: "nearest" });
  }

  /** The name is ready, a value or the arguments can follow. */
  #accept(index) {
    this.#input.value = `${this.#found[index].name} `;
    this.close();
  }
}
