// js/ui/nodes/beam_panel.js
// Where the laser of a Data Transferer or the picture of a Satellite Dish stands, in the inspector: beamSide of its node.

const TEXTS = {
  laser: { title: "Laser", hint: "The corner of the card where the laser stands. Its beam starts there." },
  dish: { title: "Dish", hint: "The corner of the card where the dish stands. That is what a beam has to hit." }
};

/**
 * @param {import("../../circuit/circuit_node.js").CircuitNode} node of an entity with receivesBeams
 * @param {(side: "left"|"right") => void} onChoose
 * @returns {{ el: HTMLElement, update: () => void }} update: after somebody else has changed it, e.g. undo
 */
export function createBeamPanel(node, onChoose) {
  const { title, hint } = node.entity.turnTo ? TEXTS.laser : TEXTS.dish;
  const el = document.createElement("section");
  el.className = "inspector-section inspector-extension";
  el.innerHTML = `
    <h3>${title} Place Extension</h3>
    <div class="inspector-field">
      <span>${title}</span>
      <div class="card-view-switch" role="group" aria-label="Side of the ${title.toLowerCase()}">
        <button type="button" data-beam-side="left">Left</button>
        <button type="button" data-beam-side="right">Right</button>
      </div>
    </div>
    <div class="muted">Not a part of Wiremod. ${hint}</div>`;
  const buttons = el.querySelectorAll("[data-beam-side]");
  const update = () => {
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.beamSide === (node.beamSide || "left")));
  };
  for (const button of buttons) button.onclick = () => onChoose(button.dataset.beamSide);
  update();
  return { el, update };
}
