// js/circuit/scene_marks.js
// What the user draws into the scene: labels, which say what the things there are, and panels, which lie below things that belong
// together. They are only there for the user: a mark is no entity and has no node, and the canvas does not show it.

export const MAX_MARK_TEXT = 80; // of the title of a panel
export const MAX_LABEL_TEXT = 500;

const LIMIT = 100000; // units, as for the places of nodes in the scene

const createNumber = (usual, min) => (value) => {
  const number = Number(value ?? usual);
  return Number.isFinite(number) ? Math.max(min, Math.min(LIMIT, Math.round(number * 100) / 100)) : usual;
};
const toText = (value) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_MARK_TEXT) : "");
/** A label can have several lines. */
const toLines = (value) => (typeof value === "string"
  ? value.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").trim().slice(0, MAX_LABEL_TEXT).trim() : "");
/** "": the usual one */
const toColor = (value) => (/^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : "");

/** Where the title of a panel or the lines of a label are. */
export const MARK_ALIGNS = Object.freeze(["left", "center", "right"]);
const createAlign = (usual) => (value) => (MARK_ALIGNS.includes(value) ? value : usual);

/** Left top corner, in units of the scene */
const PLACE_PROPS = { x: createNumber(0, -LIMIT), y: createNumber(0, -LIMIT) };

/** Properties: name -> function that makes a valid value of anything, and the default one of undefined. */
const LABEL_PROPS = Object.freeze({
  text: (value) => toLines(value) || "Label",
  align: createAlign("center"),
  ...PLACE_PROPS,
  /** Of the letters, in units. How big the label is follows from it. */
  size: createNumber(28, 4),
  color: toColor
});

export const PANEL_SIZE = Object.freeze({ width: 400, height: 240, min: 40 });

const PANEL_PROPS = Object.freeze({
  /** "": it has no title */
  text: toText,
  align: createAlign("left"),
  ...PLACE_PROPS,
  width: createNumber(PANEL_SIZE.width, PANEL_SIZE.min),
  height: createNumber(PANEL_SIZE.height, PANEL_SIZE.min),
  color: toColor
});

/** All marks of one kind in a circuit. Tells it when one is added, changed or removed. */
class SceneMarks {
  #kind;
  #props;
  #emit;
  #marks = new Map(); // id -> mark
  #nextIndex = 1;

  /**
   * @param {string} kind for the ids. Entities have the name of their class there, so they never have the same one
   * @param {Record<string, (value: any) => any>} props
   * @param {(event: { type: string, mark: object }) => void} emit
   */
  constructor(kind, props, emit) {
    this.#kind = kind;
    this.#props = Object.entries(props);
    this.#emit = emit;
  }

  get(id) {
    return this.#marks.get(id) ?? null;
  }

  getAll() {
    return [...this.#marks.values()];
  }

  /**
   * @param {object} props
   * @param {string|null} [oldId] the id that it had before it was removed, to get it back
   */
  add(props, oldId = null) {
    const [kind, oldIndex] = String(oldId).split("_");
    const isFree = kind === this.#kind && Number(oldIndex) > 0 && !this.#marks.has(oldId);
    const index = isFree ? Number(oldIndex) : this.#nextIndex;
    this.#nextIndex = Math.max(this.#nextIndex, index + 1);
    const mark = { id: `${this.#kind}_${index}`, ...Object.fromEntries(this.#props.map(([key, normalize]) => [key, normalize(props?.[key])])) };
    this.#marks.set(mark.id, mark);
    this.#emit({ type: "mark:added", mark });
    return mark;
  }

  /** Changes the given properties, the other ones stay. */
  change(id, props) {
    const mark = this.get(id);
    if (!mark) return;
    for (const [key, normalize] of this.#props) if (Object.hasOwn(props, key)) mark[key] = normalize(props[key]);
    this.#emit({ type: "mark:changed", mark });
  }

  remove(id) {
    const mark = this.get(id);
    if (!mark) return;
    this.#marks.delete(id);
    this.#emit({ type: "mark:removed", mark });
  }
}

export const createLabels = (emit) => new SceneMarks("label", LABEL_PROPS, emit);
export const createPanels = (emit) => new SceneMarks("panel", PANEL_PROPS, emit);

/** Where a circuit and its blueprint have them. */
export const MARK_LISTS = Object.freeze(["labels", "panels"]);

/** Records for blueprints, without the kinds that the circuit has none of. */
export const exportMarks = (world) => Object.fromEntries(MARK_LISTS
  .map((list) => [list, (world?.[list]?.getAll() ?? []).map((mark) => ({ ...mark }))])
  .filter(([, marks]) => marks.length));
