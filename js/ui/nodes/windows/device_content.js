// js/ui/nodes/windows/device_content.js
// What a window and the scene show of an entity: only the picture of a screen and of what the player presses, of everything else the
// whole card with its values.

const MOST_HEIGHT = 1.6; // of a card for its width: the rest of a longer one is scrolled, or its text would get too small

/**
 * Sizes in pixels.
 * @typedef {{ width: number, height: number, min: number, share?: number }} Shape width, height: of something new, they also say how
 *   high it is for its width, min: the smallest width, share: of the height that is there
 */

/** @type {Shape} All screens are square, as on their cards */
const SCREEN = Object.freeze({ width: 512, height: 512, min: 140, share: 0.7 });
const SHAPES = Object.freeze({
  gmod_wire_button: { width: 200, height: 80, min: 110 },
  gmod_wire_keyboard: { width: 540, height: 150, min: 220 },
  gmod_wire_indicator: { width: 120, height: 120, min: 90 }
});

/** @returns {Shape|null} of its picture, null: all of its card is shown */
export const getDeviceShape = (entity) => (entity.constructor.isScreen ? SCREEN : SHAPES[entity.className] ?? null);

/** @param {{ width: number, height: number, picture?: number }} card in pixels, picture: where its picture ends, all of that is shown @returns {Shape} */
export const getCardShape = ({ width, height, picture = 0 }) => (
  { width, height: Math.min(height, Math.max(Math.round(width * MOST_HEIGHT), Math.ceil(picture))), min: 150 }
);

/** Where the picture of a card ends, in pixels without zoom. */
function getPictureEnd(card) {
  const picture = card.querySelector(".card-preview-slot > *"); // the slot itself has no box
  const { top, width } = card.getBoundingClientRect();
  return picture && width ? (picture.getBoundingClientRect().bottom - top) * card.offsetWidth / width : 0;
}

const MIRROR_WIDTH = 310; // of most cards, see .is-mirror in nodes.css

/** About the same before the mirror is there: a card on the canvas can be less wide. */
export const getMirrorShape = (view, { id }) => {
  const { width, height } = view.getCardBox(id);
  const card = view.cardEls.get(id);
  return getCardShape({ width: Math.max(MIRROR_WIDTH, width), height, picture: card ? getPictureEnd(card) : 0 });
};

/** The picture has another size there than on a card, see .device-picture in nodes_page.css. */
function createPicture({ view, entity, parent }) {
  const el = document.createElement("div");
  el.className = "device-picture";
  parent.append(el);
  const putBack = view.showPictureIn(entity.id, el);
  return {
    shape: getDeviceShape(entity),
    remove() {
      // The browser does not tell an element that is removed that the mouse has left it or lets it go: a button would stay down
      const picture = el.firstElementChild;
      picture?.querySelector("button")?.dispatchEvent(new PointerEvent("pointercancel"));
      if (picture?.matches(":hover")) picture.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
      el.remove();
      putBack();
    }
  };
}

/** The card is as big as on the canvas without zoom and then scaled, so its height follows from its rows. */
function createMirror({ view, entity, parent, onShape, isInScene = false }) {
  const el = document.createElement("div");
  el.className = "card-mirror";
  parent.append(el);
  const removeCard = view.mirrorCard(entity, el, isInScene);
  const card = el.firstElementChild;
  const content = {
    shape: null,
    remove() {
      observer.disconnect();
      removeCard();
      el.remove();
    }
  };
  const measure = () => {
    const width = card.offsetWidth, height = card.offsetHeight;
    if (!width) return; // it is not on the page now
    const shape = getCardShape({ width, height, picture: getPictureEnd(card) });
    const isOther = shape.width !== content.shape?.width || shape.height !== content.shape.height;
    if (isOther) {
      content.shape = shape;
      el.classList.toggle("is-long", height > shape.height);
    }
    card.style.setProperty("--mirror-scale", String(el.clientWidth / width));
    return isOther;
  };
  measure();
  content.shape ??= getMirrorShape(view, entity);
  const observer = new ResizeObserver(() => {
    if (measure()) onShape();
  });
  observer.observe(card);
  observer.observe(el);
  return content;
}

/**
 * @param {object} options
 * @param {object} options.view ReteWorldView
 * @param {object} options.entity
 * @param {HTMLElement} options.parent what it fills, a container with a size
 * @param {() => void} options.onShape its shape has changed: a card has other rows now
 * @param {boolean} [options.isInScene] a card has only the buttons for who uses it
 * @returns {{ shape: Shape, remove: () => void }}
 */
export const createDeviceContent = (options) => (getDeviceShape(options.entity) ? createPicture : createMirror)(options);
