// js/ui/nodes/page/canvas_tools.js
// The zoom buttons, and what is different on a canvas that is far away: names instead of ports, bigger labels. A touch screen, which has
// no keys and zooms with two fingers, has other buttons there: undo, redo and one to select several nodes.

const STEP = 1.25;
const FAR_ZOOM = 0.3; // nobody can read the ports below it
const DISTANT_ZOOM = 0.405; // labels that have to be seen get bigger below it, so also when the page says 40%
const NAME_SIZE = 10; // pixels on the screen
const NAME_STEP = 1.15;

/**
 * @param {object} options
 * @param {HTMLElement} options.el with the buttons
 * @param {object} options.view ReteWorldView
 * @param {import("../canvas/viewport.js").Viewport} options.viewport
 * @param {object} options.edits what the page can do with the circuit, see nodes_page.js
 * @param {import("../circuit_history.js").CircuitHistory} options.history
 * @returns {{ setSelecting: (isSelecting: boolean) => void }} see isSelecting of the view
 */
export function createCanvasTools({ el, view, viewport, edits, history }) {
  const percent = el.querySelector('[data-zoom="reset"]');
  const canvas = view.container;
  let nameSize = 0;

  const runs = {
    in: () => viewport.zoomTo(view.getZoom() * STEP),
    out: () => viewport.zoomTo(view.getZoom() / STEP),
    reset: () => viewport.zoomTo(1),
    fit: () => viewport.showAll()
  };
  for (const btn of el.querySelectorAll("[data-zoom]")) btn.onclick = runs[btn.dataset.zoom];

  const update = () => {
    const zoom = view.getZoom();
    percent.textContent = `${Math.round(zoom * 100)}%`;
    canvas.classList.toggle("is-far", zoom < FAR_ZOOM);
    canvas.classList.toggle("is-distant", zoom < DISTANT_ZOOM);
    if (zoom >= FAR_ZOOM) return;
    // In steps, or every turn of the wheel would make a new layout of all names
    const size = Math.round(NAME_SIZE / NAME_STEP ** Math.round(Math.log(zoom) / Math.log(NAME_STEP)));
    if (size !== nameSize) canvas.style.setProperty("--far-name-size", `${nameSize = size}px`);
  };
  view.area.addPipe((context) => {
    if (context?.type === "zoomed") update();
    return context;
  });
  update();

  const [undoBtn, redoBtn, selectBtn] = ["undo", "redo", "select"].map((id) => el.querySelector(`[data-tool="${id}"]`));
  undoBtn.onclick = edits.undo;
  redoBtn.onclick = edits.redo;
  history.onChange = () => {
    undoBtn.disabled = !history.canUndo;
    redoBtn.disabled = !history.canRedo;
  };
  history.onChange();

  const setSelecting = (isSelecting) => {
    view.isSelecting = isSelecting;
    selectBtn.setAttribute("aria-pressed", String(isSelecting));
  };
  selectBtn.onclick = () => setSelecting(!view.isSelecting);
  setSelecting(false);
  return { setSelecting };
}
