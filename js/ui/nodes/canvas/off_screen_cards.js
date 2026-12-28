// js/ui/nodes/canvas/off_screen_cards.js
// Cards outside of the part of the canvas that can be seen. Browsers draw every step of a moving canvas with all of them, which is slow
// on phones, so they are hidden there. They keep their sizes and places: wires, boards and docked cards need these.

const MARGIN = 100; // units of the canvas: connectors, cords and knobs of beams stand out of their cards

/** @typedef {{ x: number, y: number, width: number, height: number }} Rect on the canvas */

/** Some of the box is in the area or close to it. @param {Rect} area @param {Rect} box */
const isNear = (area, box) =>
  box.x < area.x + area.width + MARGIN && box.x + box.width > area.x - MARGIN &&
  box.y < area.y + area.height + MARGIN && box.y + box.height > area.y - MARGIN;

export class OffScreenCards {
  #cards = new WeakMap(); // element -> { width, height, isHidden }, an element that comes back is a new one
  #getCards;
  #getPosition;
  #getArea;
  #isInUse;

  /**
   * @param {object} options
   * @param {() => Iterable<[string, HTMLElement]>} options.getCards ids and elements
   * @param {(id: string) => { x: number, y: number }|null} options.getPosition null: it is inside of another card, which hides it too
   * @param {() => Rect} options.getArea what can be seen
   * @param {(el: HTMLElement) => boolean} options.isInUse it must not be hidden
   */
  constructor({ getCards, getPosition, getArea, isInUse }) {
    this.#getCards = getCards;
    this.#getPosition = getPosition;
    this.#getArea = getArea;
    this.#isInUse = isInUse;
  }

  /** @param {HTMLElement|undefined} el */
  isHidden(el) {
    return Boolean(this.#cards.get(el)?.isHidden);
  }

  /** This is too slow for every step of the canvas. @returns {boolean} whether a card has another size now */
  measure() {
    let isChanged = false;
    for (const [, el] of this.#getCards()) {
      const { offsetWidth: width, offsetHeight: height } = el;
      const card = this.#cards.get(el);
      if (card?.width === width && card.height === height) continue;
      this.#cards.set(el, { width, height, isHidden: card?.isHidden ?? false });
      isChanged = true;
    }
    return isChanged;
  }

  /** The canvas or the cards have moved. @returns {string[]} ids of the cards that can be seen again */
  update() {
    const area = this.#getArea();
    const shown = [];
    if (!area.width || !area.height) return shown; // the page is not laid out yet
    for (const [id, el] of this.#getCards()) {
      const card = this.#cards.get(el);
      if (!card) continue; // it is new
      const position = this.#getPosition(id);
      const isHidden = Boolean(position) && !isNear(area, { x: position.x, y: position.y, width: card.width, height: card.height });
      if (isHidden === card.isHidden || (isHidden && this.#isInUse(el))) continue;
      card.isHidden = isHidden;
      el.classList.toggle("is-off-screen", isHidden);
      if (!isHidden) shown.push(id);
    }
    return shown;
  }
}
