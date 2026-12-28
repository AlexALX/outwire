// js/ui/nodes/canvas/wire_hint.js
// Says for the wire or the cable under the cursor from where to where it goes, and what is on it. It comes when the cursor has
// been there for a moment, and then it goes along with it. The texts for cables are in ../cables/cable_hint.js, and those for lasers
// and dishes in beam_knob.js.

const DELAY_MS = 500;
const OFFSET = Object.freeze({ x: 14, y: 18 }); // pixels from the cursor

/**
 * Place of a hint below the cursor, or on the other sides of it where there is no room. All in pixels of the screen.
 * @param {{ x: number, y: number }} mouse
 * @param {{ width: number, height: number }} size of the hint
 * @param {{ left: number, right: number, top: number, bottom: number }} area what the hint has to stay in
 * @returns {{ left: number, top: number }}
 */
export function placeAtCursor(mouse, { width, height }, area) {
  const place = (at, offset, size, start, end) => (
    at + offset + size <= end ? at + offset : Math.max(start, Math.min(end, at) - offset - size)
  );
  return {
    left: place(mouse.x, OFFSET.x, width, area.left, area.right),
    top: place(mouse.y, OFFSET.y, height, area.top, area.bottom)
  };
}

/** What the hint of a wire has in it, see createHintView(). */
export const WIRE_HINT = `
  <div class="wire-hint-ends">
    <small>From</small><div><span data-text="from"></span> <small data-text="fromType"></small></div>
    <small>To</small><div><span data-text="to"></span> <small data-text="toType"></small></div>
  </div>
  <code data-text="value"></code>`;

export class WireHint {
  #options;
  #id = null; // of the wire under the cursor
  #mouse = null;
  #timer = 0;
  #isShown = false;

  /**
   * @param {EventTarget} el has all wires in it, they can be other elements at any time
   * @param {object} options
   * @param {string} options.attribute of a wire, with its id
   * @param {(id: string) => object|null} options.getTexts what there is to say about a wire, null: it is not there any more
   * @param {(texts: object|null, mouse: { x: number, y: number }) => void} options.show null: hides the hint
   * @param {(x: number, y: number) => Element|null} [options.findElement] what is at this place of the screen
   */
  constructor(el, { findElement = (x, y) => document.elementFromPoint(x, y), ...options }) {
    this.#options = { ...options, findElement };
    // With a button down the mouse moves something
    el.addEventListener("pointerover", (e) => this.#enter(e.buttons ? null : this.#find(e.target), e));
    el.addEventListener("pointerout", (e) => this.#enter(e.buttons ? null : this.#find(e.relatedTarget), e));
    el.addEventListener("pointerdown", (e) => this.#enter(null, e));
    el.addEventListener("pointermove", (e) => {
      if (this.#id === null) return;
      this.#mouse = { x: e.clientX, y: e.clientY };
      if (this.#isShown) this.#show();
    });
  }

  #enter(id, { clientX, clientY }) {
    this.#mouse = { x: clientX, y: clientY };
    if (id === this.#id) return;
    clearTimeout(this.#timer);
    this.#id = id;
    if (this.#isShown) this.#options.show(null, this.#mouse);
    this.#isShown = false;
    if (id !== null) this.#timer = setTimeout(() => this.#show(), DELAY_MS);
  }

  #show() {
    const texts = this.#options.getTexts(this.#id);
    this.#isShown = Boolean(texts);
    if (!texts) this.#id = null;
    this.#options.show(texts, this.#mouse);
  }

  /** The id of the wire that an element is a part of, or null. */
  #find(el) {
    const { attribute } = this.#options;
    return el?.closest?.(`[${attribute}]`)?.getAttribute(attribute) ?? null;
  }

  /** The value may be another one now, or the wire has gone away from the cursor. */
  update() {
    if (!this.#isShown) return;
    const { x, y } = this.#mouse;
    if (this.#find(this.#options.findElement(x, y)) === this.#id) this.#show();
    else this.#enter(null, { clientX: x, clientY: y });
  }
}

/**
 * The hint itself, an element of the page.
 * @param {string} html data-text of an element says which of the texts it shows
 * @param {() => { left: number, right: number, top: number, bottom: number }} getArea see placeAtCursor()
 * @returns {(texts: object|null, mouse: { x: number, y: number }) => void} see `show` of WireHint
 */
export function createHintView(html, getArea) {
  let el = null;
  const create = () => {
    el = document.createElement("div");
    el.className = "hint port-hint wire-hint";
    el.innerHTML = html;
    document.body.append(el);
  };

  return (texts, mouse) => {
    if (!texts) {
      if (el) el.hidden = true;
      return;
    }
    if (!el) create();
    for (const part of el.querySelectorAll("[data-text]")) {
      const text = texts[part.dataset.text];
      if (part.textContent !== text) part.textContent = text;
    }
    el.hidden = false;
    const { left, top } = placeAtCursor(mouse, { width: el.offsetWidth, height: el.offsetHeight }, getArea());
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  };
}
