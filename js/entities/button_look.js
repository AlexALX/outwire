// js/entities/button_look.js
// An addition to Wiremod: a button with a color and a text of its own. The button of Wiremod (gmod_wire_button.js) knows nothing
// about them, it only asks for its look.

export const MAX_BUTTON_TEXT = 40;

const toColor = (value) => (/^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : "");
const toText = (value) => String(value ?? "").slice(0, MAX_BUTTON_TEXT);

/** Adds `config.color` ("#rrggbb") and `config.text` to the class of the button, "": the usual ones. */
export const extendButton = (Base) => class extends Base {
  constructor(opts = {}) {
    super(opts);
    this.setLook({ color: opts.config?.color, text: opts.config?.text });
  }

  getLook() {
    const { color, text } = this.config;
    return { color, text };
  }

  /** Only for the card: nothing goes out through the wires. */
  setLook({ color = this.config.color, text = this.config.text }) {
    this.config.color = toColor(color);
    this.config.text = toText(text);
  }
};
