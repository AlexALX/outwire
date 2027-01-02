// js/ui/nodes/canvas/card_mirrors.js
// Where a card or its picture is shown once more: in windows and in the scene. The canvas keeps its card, whose ports are the ends of
// wires, so a mirror is a second card with the same values.

/** What a mirror shows of a card in the minimal view: that one has only a title, unless it is only a picture. */
const getMirrorView = (entity, cardView) => (cardView === "minimal" && !entity.hasBarePicture ? "compact" : cardView);

/** @typedef {{ el: HTMLElement, isMirror: boolean }} PictureSlot */

export class CardMirrors {
  #slots = new Map(); // id of an entity -> PictureSlot[], the newest one is the last
  #mirrors = new Map(); // id of an entity -> Set of { readouts, parts, isInScene }, parts: id of an entity in it -> { el, remove }
  #createReadouts;
  #getParts;
  #onParts;
  #onRefresh;
  #onChange;

  /**
   * @param {object} options
   * @param {(entity: object, el: HTMLElement, isInScene: boolean) => import("./card_readouts.js").CardReadouts} options.createReadouts
   * @param {(entity: object) => object[]} options.getParts whose cards are inside of its card
   * @param {(entity: object, readouts: import("./card_readouts.js").CardReadouts, isInScene: boolean) => void} options.onParts a mirror
   *   has other parts now, such as a disc
   * @param {(entity: object, readouts: import("./card_readouts.js").CardReadouts, isInScene: boolean) => void} options.onRefresh a mirror
   *   shows new values
   * @param {(id: string) => void} options.onChange a card has another picture to paint, or there is a new mirror
   */
  constructor({ createReadouts, getParts, onParts, onRefresh, onChange }) {
    this.#createReadouts = createReadouts;
    this.#getParts = getParts;
    this.#onParts = onParts;
    this.#onRefresh = onRefresh;
    this.#onChange = onChange;
  }

  /** Somebody can see its values, wherever its card is. */
  has(id) {
    return this.#slots.has(id);
  }

  /**
   * Its picture goes there instead of onto its card.
   * @param {HTMLElement} el
   * @returns {() => void} takes it back
   */
  addPicture(id, el) {
    const remove = this.#addSlot(id, el, false);
    this.#onChange(id);
    return () => {
      remove();
      this.#onChange(id);
    };
  }

  /**
   * @param {HTMLElement} parent that gets the mirror of the card
   * @param {boolean} [isInScene] it has other buttons there
   * @returns {() => void} removes it
   */
  add(entity, parent, isInScene = false) {
    const { el, remove } = this.#createMirror(entity, isInScene);
    parent.append(el);
    this.#onChange(entity.id);
    return () => {
      remove();
      el.remove();
      this.#onChange(entity.id);
    };
  }

  /**
   * Shows the values on all mirrors of a card.
   * @param {(view: string) => object} getState of the card in this view, see CardReadouts.show()
   */
  refresh(entity, cardView, getState) {
    const mirrors = this.#mirrors.get(entity.id);
    if (!mirrors) return;
    const view = getMirrorView(entity, cardView), state = getState(view);
    for (const mirror of mirrors) {
      this.#arrangeParts(entity, mirror);
      mirror.readouts.show({ ...state, view });
      this.#onRefresh(entity, mirror.readouts, mirror.isInScene);
    }
  }

  /**
   * Where its picture has to be painted now. An entity that paints by itself knows only one place, the newest one.
   * @param {HTMLElement} cardSlot
   * @param {boolean} isPainted
   * @returns {HTMLElement[]}
   */
  getPictureSlots(id, cardSlot, isPainted) {
    const slots = this.#slots.get(id);
    if (!slots) return [cardSlot];
    const last = slots.at(-1);
    return isPainted || !last.isMirror ? [last.el] : [cardSlot, ...slots.map(({ el }) => el)];
  }

  /** The port of a row that was clicked. */
  static findPort(row) {
    const { portIn, portOut } = row.dataset;
    return { id: row.closest("[data-mirror-id]").dataset.mirrorId, isOutput: portOut !== undefined, name: portOut ?? portIn };
  }

  #addSlot(id, el, isMirror) {
    const slot = { el, isMirror };
    this.#slots.set(id, [...(this.#slots.get(id) ?? []), slot]);
    return () => {
      const others = this.#slots.get(id).filter((other) => other !== slot);
      if (others.length) this.#slots.set(id, others);
      else this.#slots.delete(id);
      for (const other of others) delete other.el.dataset.previewKey; // one of them may have to show it again
    };
  }

  #createMirror(entity, isInScene) {
    const { id } = entity;
    const el = document.createElement("div");
    el.dataset.mirrorId = id;
    const readouts = this.#createReadouts(entity, el, isInScene);
    el.classList.add("is-mirror");
    const mirror = { readouts, parts: new Map(), isInScene };
    this.#mirrors.set(id, (this.#mirrors.get(id) ?? new Set()).add(mirror));
    const removePicture = this.#addSlot(id, readouts.previewSlot, true);
    this.#arrangeParts(entity, mirror);
    return {
      el,
      remove: () => {
        for (const part of mirror.parts.values()) part.remove();
        removePicture();
        const mirrors = this.#mirrors.get(id);
        mirrors.delete(mirror);
        if (!mirrors.size) this.#mirrors.delete(id);
      }
    };
  }

  /** A disc comes and goes, and a contraption can get other parts. */
  #arrangeParts(entity, { readouts, parts, isInScene }) {
    const { partsSlot } = readouts;
    if (!partsSlot) return;
    const entities = this.#getParts(entity);
    const ids = new Set(entities.map(({ id }) => id));
    for (const [id, { remove }] of parts) {
      if (ids.has(id)) continue;
      remove();
      parts.delete(id);
    }
    for (const part of entities) {
      if (parts.has(part.id)) continue;
      parts.set(part.id, this.#createMirror(part, isInScene));
      parts.get(part.id).el.classList.add("entity-card--part");
    }
    const els = entities.map(({ id }) => parts.get(id).el);
    if (els.length === partsSlot.children.length && els.every((el, i) => partsSlot.children[i] === el)) return;
    partsSlot.replaceChildren(...els);
    this.#onParts(entity, readouts, isInScene);
  }
}
