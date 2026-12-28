// js/libs/cd/drive_physics.js
// The little physics a CD drive needs: a gear that turns the holder, and springs that
// pull the rays. Everything is done in steps of one server tick.

import { dot, length, sub } from "../transform.js";

/** Length of a physics step in seconds (a 66 tick server). */
export const PHYSICS_STEP = 0.015;

// Share of the speed that is left after a step
const DRIVEN_DRAG = 0.9991;
const COASTING_DRAG = 0.985;
// How much of the speed difference the friction between gear and holder removes in a step
const GRIP = 0.3;

/**
 * Turns the gear and the holder for one step.
 * @param {{ gearSpeed, lockSpeed, gearAngle, lockAngle }} spin degrees and degrees per second
 * @param {{ joined: boolean, driven: boolean, gearFrozen?: boolean, lockFrozen?: boolean }} state
 *   driven: something is pushing the gear right now
 */
export function stepSpin(
  spin,
  { joined, driven, gearFrozen = false, lockFrozen = false },
  seconds = PHYSICS_STEP
) {
  spin.gearSpeed = gearFrozen ? 0 : spin.gearSpeed * (driven ? DRIVEN_DRAG : COASTING_DRAG);
  if (lockFrozen) spin.lockSpeed = 0;
  else if (joined) spin.lockSpeed += (spin.gearSpeed - spin.lockSpeed) * GRIP;
  else spin.lockSpeed *= COASTING_DRAG;
  if (Math.abs(spin.gearSpeed) < 0.05 && !driven) spin.gearSpeed = 0;
  if (Math.abs(spin.lockSpeed) < 0.05 && spin.gearSpeed === 0) spin.lockSpeed = 0;
  spin.gearAngle = (spin.gearAngle + spin.gearSpeed * seconds) % 360;
  spin.lockAngle = (spin.lockAngle + spin.lockSpeed * seconds) % 360;
}

/**
 * Moves a ray along its rail for one step under the pull of a spring.
 * @param {{ offset: number, velocity: number }} slide
 * @param {object} spring
 *   ends [ray end, other end] at the current offset, axis of the rail, target length,
 *   constant and damping of the spring, mass of the ray, reach of the rail
 */
export function stepSlide(
  slide,
  { ends, axis, target, constant, damping, mass, reach },
  seconds = PHYSICS_STEP
) {
  const span = sub(ends[1], ends[0]);
  const current = length(span);
  if (current > 0.001) {
    const along = dot(span, axis) / current;
    const force = constant * (current - target) - damping * slide.velocity * along;
    slide.velocity += ((force * along) / mass) * seconds;
  }
  const next = slide.offset + slide.velocity * seconds;
  slide.offset = Math.max(0, Math.min(reach, next));
  if (slide.offset !== next) slide.velocity = 0; // hit the end of the rail
}

/** Splits a step of the world into equal steps close to PHYSICS_STEP: step(seconds). */
export function forEachStep(dtMs, step) {
  const count = Math.max(1, Math.round(dtMs / 1000 / PHYSICS_STEP));
  for (let i = 0; i < count; i += 1) step(dtMs / 1000 / count);
}
