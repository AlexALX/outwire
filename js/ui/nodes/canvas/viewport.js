// js/ui/nodes/canvas/viewport.js
// Moves and zooms the canvas so that something is in the middle of what can be seen of it: the library lies on its left part.

const MARGIN = 20; // pixels around everything
const TOOLS_HEIGHT = 40; // of the zoom buttons
const MAX_FIT_ZOOM = 1.2;
const MIN_CARD_ZOOM = 0.8; // a card can be read then
const SAME_SIZE = 0.75; // a page that has so much of the width and height of another one can show the same as that one

function getOuterBox(boxes) {
  const x = Math.min(...boxes.map((box) => box.x)), y = Math.min(...boxes.map((box) => box.y));
  return {
    x, y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y
  };
}

/** What is in both boxes, null: nothing. */
function getSharedBox(a, b) {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x, height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

export class Viewport {
  #view;

  /** @param {object} view ReteWorldView, its `coveredWidth` says how much of the canvas is below the library */
  constructor(view) {
    this.#view = view;
  }

  get #area() {
    return this.#view.area.area;
  }

  /** The visible part in pixels of the canvas element. */
  getBox() {
    const { clientWidth, clientHeight } = this.#view.area.container;
    const x = this.#view.coveredWidth;
    return { x, y: 0, width: clientWidth - x, height: clientHeight };
  }

  getMiddle() {
    const { x, y, width, height } = this.getBox();
    return { x: x + width / 2, y: y + height / 2 };
  }

  /** Around all cards and boards, null: there are none. */
  getContentBox() {
    const boxes = this.#view.getBoxes();
    return boxes.length ? getOuterBox(boxes) : null;
  }

  /** What is in the middle stays there. */
  async zoomTo(zoom) {
    const { k, x, y } = this.#area.transform;
    const middle = this.getMiddle();
    await this.#area.zoom(zoom, (middle.x - x) * (1 - zoom / k), (middle.y - y) * (1 - zoom / k));
  }

  /** Moves the canvas until this place of it is in the middle. */
  async centerAt({ x, y }) {
    const middle = this.getMiddle(), zoom = this.#view.getZoom();
    await this.#area.translate(middle.x - x * zoom, middle.y - y * zoom);
  }

  /** Moves the canvas until all of what is selected can be seen, or its middle if there is no room for all of it. */
  async showSelected() {
    const boxes = this.#view.getBoxes().filter(({ id }) => this.#view.selectedIds.has(id));
    if (!boxes.length) return;
    const { x, y, width, height } = getOuterBox(boxes);
    const seen = this.#view.getViewportWorldRect();
    const isSeen = x >= seen.x && y >= seen.y && x + width <= seen.x + seen.width && y + height <= seen.y + seen.height;
    if (!isSeen) await this.centerAt({ x: x + width / 2, y: y + height / 2 });
  }

  /** Shows a new part of the circuit. The canvas gets smaller if there is no room for all of it. */
  async showNew(box) {
    const { width, height } = this.getBox(), zoom = this.#view.getZoom();
    if (box.width * zoom > width || box.height * zoom > height) await this.#fit(box, zoom);
    else await this.#view.showBox(box);
  }

  async showAll() {
    const content = this.getContentBox();
    if (content) await this.#fit(content, MAX_FIT_ZOOM);
  }

  /**
   * Shows what could be seen when the circuit was saved. On a smaller page, such as a phone, all cards of it still can be seen, only smaller.
   * @param {{ k: number, seen?: object }|null} camera of the blueprint, the canvas is there already. null or without "seen": nobody knows it, and everything is shown
   * @param {{ x: number, y: number, width: number, height: number }|null} [content] around everything, for a circuit whose cards are not there yet
   */
  async showSaved(camera, content = this.getContentBox()) {
    const box = this.getBox();
    if (!content) return;
    const { k, seen } = camera ?? {};
    const shared = seen && getSharedBox(content, seen);
    if (!shared) {
      await this.#fit(content, MAX_FIT_ZOOM);
    } else if (box.width >= seen.width * k * SAME_SIZE && box.height >= seen.height * k * SAME_SIZE) {
      await this.centerAt({ x: seen.x + seen.width / 2, y: seen.y + seen.height / 2 });
    } else {
      await this.#fit(shared, k);
    }
  }

  /** Puts a part of the canvas into the middle, with a zoom that shows all of it. */
  async #fit(content, maxZoom) {
    const box = this.getBox();
    const width = box.width - 2 * MARGIN, height = box.height - 2 * MARGIN - TOOLS_HEIGHT;
    await this.#area.zoom(Math.min(maxZoom, width / content.width, height / content.height), 0, 0);
    const zoom = this.#view.getZoom(); // it has limits
    const left = box.x + MARGIN + (width - content.width * zoom) / 2;
    const top = box.y + MARGIN + (height - content.height * zoom) / 2;
    await this.#area.translate(left - content.x * zoom, top - content.y * zoom);
  }

  /** Shows a card, and so big that it can be read. */
  async showCard(id) {
    const { x, y, width, height } = this.#view.getCardBox(id);
    await this.#area.zoom(Math.max(MIN_CARD_ZOOM, Math.min(MAX_FIT_ZOOM, this.#view.getZoom())), 0, 0);
    await this.centerAt({ x: x + width / 2, y: y + height / 2 });
  }
}
