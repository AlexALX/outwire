// js/ui/nodes/canvas/beam_shapes.js
// Pictures for the knobs of beams, as SVG: the laser of a Data Transferer and a Satellite Dish. The entity stands at (0, 0), and
// what is in [data-turns] is drawn as if it looked to the right. The card is below and to the right of it.

const EDGE = "#5b616e";
const ORANGE = "#f0a060"; // of the connectors of both, see ../cables/connector_shapes.js
const ARROWS = Object.freeze({ radius: 20, from: 24, to: 58 }); // pixels, and degrees to both sides of the beam

const getPoint = (radius, degrees) => {
  const angle = degrees * Math.PI / 180;
  return [radius * Math.cos(angle), radius * Math.sin(angle)].map((value) => value.toFixed(1)).join();
};

/** An arrow around the laser, beside its beam. side: 1 or -1 */
function drawArrow(side) {
  const { radius, from, to } = ARROWS;
  const [start, end, tip, inner, outer] = [
    [radius, from], [radius, to], [radius + 0.6, to + 15], [radius - 3.6, to - 1], [radius + 3.6, to - 1]
  ].map(([distance, degrees]) => getPoint(distance, side * degrees));
  return `<path class="beam-arrow" d="M${start}A${radius},${radius} 0 0 ${side > 0 ? 1 : 0} ${end}"/>
    <path class="beam-arrow-tip" d="M${inner}L${tip}L${outer}z"/>`;
}

/** What holds both at the corner of the card. nodes.css turns it for the right one. */
const MOUNT = `<g class="beam-mount"><path d="M0,0L10,10" stroke="${EDGE}" stroke-width="5"/><circle cx="10" cy="10" r="4" fill="#3a3f4a" stroke="${EDGE}"/></g>`;

const draw = (size, fixed, turning) => `
  <svg viewBox="${-size / 2} ${-size / 2} ${size} ${size}" aria-hidden="true">${fixed}<g data-turns>${turning}</g></svg>`;

export const LASER = draw(48, `${MOUNT}<circle r="9" fill="#23262d" stroke="${EDGE}" stroke-width="1.5"/>`, `
  <circle class="beam-ring" r="${ARROWS.radius}"/>${drawArrow(1)}${drawArrow(-1)}
  <path d="M8,-4H13V4H8z" fill="#8b92a3" stroke="${EDGE}"/>
  <rect x="-11" y="-6.5" width="20" height="13" rx="3" fill="#4a505d" stroke="#8b92a3"/>
  <path d="M-7.5,-3v6M-4.5,-3v6M-1.5,-3v6" stroke="#20232a" stroke-width="1.5"/><rect x="2" y="-6" width="3.5" height="12" fill="${ORANGE}"/>
  <path d="M-8,-4.7H7" stroke="#fff" opacity="0.3"/><ellipse class="beam-light" cx="13.5" rx="2" ry="3.6"/>
  <circle class="beam-grip" cx="${ARROWS.radius}" r="3.8"/>`);

// Its waves are bent towards it: they come from the other end of the beam
export const DISH = draw(48, MOUNT, `
  <path d="M2,-13C-11,-10 -11,10 2,13z" fill="#8a91a1" stroke="${EDGE}"/>
  <ellipse cx="2" rx="4.6" ry="13" fill="#e3e6ed" stroke="${EDGE}"/><ellipse cx="1" rx="2.6" ry="9.5" fill="#aeb5c3"/>
  <path d="M2.5,-9.5L11,0L2.5,9.5" fill="none" stroke="#6b7180" stroke-width="1.4"/>
  <circle class="beam-light" cx="11.5" r="3" stroke="${EDGE}"/>
  <path class="beam-waves" d="M19.5,-6.6a10,10 0 0 0 0,13.2M22.5,-4a6,6 0 0 0 0,8"/>`);
