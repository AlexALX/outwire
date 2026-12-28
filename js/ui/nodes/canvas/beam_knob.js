// js/ui/nodes/canvas/beam_knob.js
// Beams on the canvas: the laser at the corner of a card that turns the beam of its entity, and the beam itself.
// Entities that can only be hit have a dish there, which looks to where a beam comes from.

import { toCanvasPoint, toWorldPlace } from "../../../circuit/circuit_node.js";
import { length, normalizeAngle, sub } from "../../../libs/transform.js";
import { DISH, LASER } from "./beam_shapes.js";

const SNAP_ANGLE = 3; // degrees
const MIN_REACH = 6; // pixels: closer to the center of the knob the mouse does not point anywhere
const DISH_DIRECTIONS = { left: 135, right: 45 }; // of a dish that no beam hits: away from its card

/** What the hint of a knob has in it, see createHintView() in wire_hint.js. */
export const BEAM_HINT = `
  <small data-text="name"></small><div data-text="status"></div><div data-text="way"></div><small data-text="help"></small>`;

/** In degrees, 0 is right and 90 is up on the canvas. */
const getDirection = (from, to) => Math.round(Math.atan2(to[1] - from[1], to[0] - from[0]) * 18000 / Math.PI) / 100;

/** Where the laser of an entity looks. E2 can turn it too, so it is not always the one in the settings. */
const getLaserDirection = ({ config }, beam) => (beam ? getDirection(beam.start, beam.end) : config.direction);

/** What the hint of a knob says. isTurning: the mouse is at it already. */
export function getBeamTexts(entity, isTurning = false) {
  const [status, way = ""] = entity.describeBeam();
  if (!entity.turnTo) return { name: "Receiving dish", status, way, help: "" };
  const help = isTurning ? "" : "Drag to turn it, or onto the laser or the dish that it has to hit";
  return { name: `Laser beam, ${Math.round(getLaserDirection(entity, entity.getBeam()))}°`, status, way, help };
}

/**
 * Shows the state of all beams at the knobs. Returns the beams themselves as SVG, "": there are none.
 * @param {BeamKnob[]} knobs
 */
export function drawBeams(knobs) {
  const beams = knobs.map(({ entity }) => entity.getBeam?.() ?? null);
  const incoming = new Map(); // entity that is hit -> the first beam that does it
  for (const beam of beams) {
    if (beam?.target && !incoming.has(beam.target)) incoming.set(beam.target, beam);
  }
  knobs.forEach((knob, i) => knob.show(beams[i], incoming.get(knob.entity)));
  return beams.filter(Boolean).map(drawBeam).join("");
}

const getState = ({ receiver, target }) => (receiver ? "hit" : target ? "refused" : "none");

function drawBeam(beam) {
  const [start, end] = [beam.start, beam.end].map(toCanvasPoint);
  const line = `x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}"`;
  return `<g class="beam beam--${getState(beam)}"><line class="beam-glow" ${line} /><line ${line} /></g>`;
}

/**
 * Where a beam goes while the mouse is at a place of the world: exactly to a target that is near this direction
 * and in the range of the beam, otherwise by whole degrees.
 * @param {object} entity see gmod_wire_data_transferer.js
 */
export function chooseDirection(entity, place) {
  const wanted = entity.getDirectionTo(place);
  const near = entity.getTargets()
    .filter(({ pos }) => length(sub(pos, entity.pos)) <= entity.beamLength)
    .map(({ pos }) => entity.getDirectionTo(pos))
    .map((direction) => ({ direction, miss: Math.abs(normalizeAngle(direction - wanted)) }))
    .filter(({ miss }) => miss <= SNAP_ANGLE)
    .sort((a, b) => a.miss - b.miss);
  return near[0]?.direction ?? Math.round(wanted);
}

export class BeamKnob {
  #side = "left"; // of its card
  #shown = ""; // the state and the direction that the element shows

  /**
   * @param {object} entity one with receivesBeams, and with getBeam() and turnTo() if it has a beam
   * @param {object} [options]
   * @param {(clientX: number, clientY: number) => { x: number, y: number }} options.toCanvas
   * @param {(clientX: number, clientY: number) => object|null} options.findTarget entity to aim at, under the mouse
   * @param {() => (() => void)} options.onStart the user begins to turn it, the result is called at the end
   * @param {(mouse: { x: number, y: number }) => void} options.onTurn
   */
  constructor(entity, options) {
    this.entity = entity;
    this.el = document.createElement("div");
    this.el.className = `beam-knob${entity.turnTo ? " beam-knob--turns" : ""}`;
    this.el.dataset.beamKnob = entity.id;
    this.el.innerHTML = entity.turnTo ? LASER : DISH;
    this.place({ anchor: entity.constructor.cardAnchor });
    if (entity.turnTo) this.#enableTurning(options);
  }

  /** Puts it where the entity stands. @param {import("../../../circuit/circuit_node.js").CircuitNode} node */
  place({ anchor: { x, y }, beamSide }) {
    this.#side = beamSide || "left";
    this.el.dataset.side = this.#side;
    this.el.style.left = `${x}px`;
    this.el.style.top = `${y}px`;
  }

  #enableTurning({ toCanvas, findTarget, onStart, onTurn }) {
    let pointerId = null;
    let onEnd = null;

    this.el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || pointerId !== null) return;
      e.preventDefault();
      pointerId = e.pointerId;
      onEnd = null;
      this.el.setPointerCapture(pointerId);
    });

    this.el.addEventListener("pointermove", (e) => {
      if (e.pointerId !== pointerId) return;
      const { entity } = this;
      const target = findTarget(e.clientX, e.clientY);
      const point = toCanvas(e.clientX, e.clientY);
      const center = toCanvasPoint(entity.pos);
      if (!target && Math.hypot(point.x - center.x, point.y - center.y) < MIN_REACH) return;
      onEnd ??= onStart();
      entity.turnTo(target ? entity.getDirectionTo(target.pos) : chooseDirection(entity, toWorldPlace(point)));
      onTurn({ x: e.clientX, y: e.clientY });
    });

    const stop = (e) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      onEnd?.();
    };
    this.el.addEventListener("pointerup", stop);
    this.el.addEventListener("pointercancel", stop);
  }

  /**
   * @param {object|null} beam its own one, null: it is off
   * @param {object} [incoming] a beam that hits it
   */
  show(beam, incoming) {
    const { entity } = this;
    const isLaser = Boolean(entity.turnTo);
    const seen = isLaser ? beam : incoming;
    const state = seen ? getState(seen) : isLaser ? "off" : "none";
    const dishDirection = incoming ? getDirection(entity.pos, incoming.start) : DISH_DIRECTIONS[this.#side];
    const direction = isLaser ? getLaserDirection(entity, beam) : dishDirection;
    const shown = `${state} ${direction}`;
    if (shown === this.#shown) return;
    this.#shown = shown;
    this.el.dataset.beam = state;
    this.el.querySelector("[data-turns]").setAttribute("transform", `rotate(${-direction})`); // SVG turns the other way round
  }
}
