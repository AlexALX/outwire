// js/circuit/dupe/dupe_drives.js
// CD drives of a dupe. There they are only entities that are welded together, and physics makes a drive of them. Here that is the work of the
// contraption CD Drive: what stands around a CD Lock becomes one if a disc could be read in it.

import { getPartDefaults } from "../../contraptions/cd_drive.js";
import { listEntries } from "../../libs/advdupe2.js";
import { DriveLayout, getMatrix, getPartKind, toPart } from "../../libs/cd/layout.js";
import { getPartModel } from "../../libs/cd/models.js";
import { dot, length, matrixAngles, sub } from "../../libs/transform.js";

const HOLDS = new Set(["Weld", "Axis", "Slider", "Ballsocket", "AdvBallsocket", "WireHydraulic"]);
const MAX_SIZE = 200; // how far away from its CD Lock a part can be, in units
const DISC_DISTANCE = 8;

const round = (value) => Math.round(value * 100) / 100 || 0;
const readPoint = (text) => /^\[(\S+) (\S+) (\S+)\]$/.exec(text)?.slice(1).map((value) => round(Number(value))) ?? [0, 0, 0];
const getEnds = (constraint) => listEntries(constraint.Entity).map(([, end]) => String(end?.Index));

/** @returns {Map<string, string[]>} index of an entity -> what is fixed to it */
function findNeighbours(constraints) {
  const near = new Map();
  const add = (from, to) => (near.has(from) ? near.get(from).push(to) : near.set(from, [to]));
  for (const constraint of constraints) {
    if (!HOLDS.has(constraint?.Type)) continue;
    const [a, b] = getEnds(constraint);
    add(a, b);
    add(b, a);
  }
  return near;
}

/** Everything that is fixed to an entity, also by others. */
function findBuild(index, near) {
  const build = new Set([index]);
  for (const member of build) for (const other of near.get(member) ?? []) build.add(other); // it grows meanwhile
  return build;
}

/** The ends of a hydraulic, its CD Ray first. */
function readHydraulic(index, constraints, isRay) {
  const constraint = constraints.find((item) => item?.Type === "WireHydraulic" && String(item.MyCrtl) === index);
  if (!constraint) return null;
  const ends = getEnds(constraint).map((end, i) => ({ end, point: readPoint(constraint[`LPos${i + 1}`]) }));
  const [first, second] = isRay(ends[0].end) ? ends : ends.toReversed();
  return isRay(first.end) ? { ent1: first.end, ent2: second.end, lpos1: first.point, lpos2: second.point, speed: Number(constraint.speed) || 0 } : null;
}

/** Turns all parts so that the first one stands straight, as in the ready-made drives. */
function straighten(parts, base) {
  const axes = getMatrix(base), places = parts.map((part) => ({
    pos: toPart(base, part.config.pos).map(round),
    angles: matrixAngles(getMatrix(part).map((axis) => axes.map((own) => dot(own, axis)))).map(round)
  }));
  parts.forEach((part, i) => Object.assign(part.config, places[i]));
}

function getName(part, number) {
  const kind = getPartKind(part);
  const name = { prop: "Prop", gear: "Gear", lock: "CD Lock", ray: "CD Ray", hydraulic: "Hydraulic" }[kind];
  return number > 1 ? `${name} ${number}` : name;
}

/**
 * @param {object} options
 * @param {object} options.dupe
 * @param {Map<string, { record: object, place: { pos: number[], angles: number[] }|null }>} options.items by their indices in the dupe
 * @param {import("./dupe_circuit.js").DupedWire[]} options.wires
 * @returns {{ index: string, parts: { index: string, name: string, config: object }[], disc: string|null }[]} index: of its CD Lock, config:
 *   settings that the part gets in the drive, where other parts are still indices
 */
export function findDrives({ dupe, items, wires }) {
  const isClass = (index, className) => items.get(index)?.record.className === className;
  const getDistance = (a, b) => length(sub(items.get(a).place.pos, items.get(b).place.pos));
  const constraints = listEntries(dupe.Constraints).map(([, constraint]) => constraint);
  const near = findNeighbours(constraints);
  const locks = [...items.keys()].filter((index) => isClass(index, "gmod_wire_cd_lock") && items.get(index).place);
  const isRay = (index) => isClass(index, "gmod_wire_cd_ray");

  return locks.flatMap((lock) => {
    // Several drives can be in one build, each part belongs to the nearest one
    const isOwn = (index) => items.get(index)?.place && getDistance(lock, index) < MAX_SIZE
      && locks.every((other) => getDistance(lock, index) <= getDistance(other, index));
    const build = [...findBuild(lock, near)].filter(isOwn);
    const toRecord = (index, more = {}) => {
      const { record: { className, config }, place } = items.get(index);
      const part = { id: index, className, label: "", config: { ...config, ...structuredClone(place), ...more } };
      return { ...part, config: { ...getPartDefaults(part), ...part.config } };
    };
    // Whatever else is glued to it is only there to look good, and nobody knows how big it is
    const props = build.filter((index) => isClass(index, "prop_physics") && getPartModel(items.get(index).record.config.model).collider)
      .map((index) => toRecord(index));
    const [gear] = props.filter((part) => getPartKind(part) === "gear").sort((a, b) => getDistance(lock, a.id) - getDistance(lock, b.id));
    const holder = toRecord(lock);
    const rays = build.filter(isRay).map((index) => toRecord(index)).sort((a, b) => toPart(holder, a.config.pos)[2] - toPart(holder, b.config.pos)[2]);
    const frame = props.filter((part) => getPartKind(part) === "prop");
    const has = (id) => [...rays, ...frame].some((part) => part.id === id);
    const hydraulics = build.filter((index) => isClass(index, "gmod_wire_hydraulic")).flatMap((index) => {
      const ends = readHydraulic(index, constraints, isRay);
      return ends && has(ends.ent1) && has(ends.ent2) ? [toRecord(index, ends)] : [];
    });

    const layout = new DriveLayout([...frame, ...(gear ? [gear] : []), holder, ...rays, ...hydraulics]);
    if (layout.findProblem()) return [];
    const base = layout.getBase(rays[0]);
    if (!base) return [];
    straighten([base, ...layout.parts.filter((part) => part !== base)], base);

    // What the firmware has to know about the drive
    const chips = new Set(wires.filter(({ from }) => from === lock).map(({ to }) => to));
    const values = [...findBuild(lock, near)].filter((index) => isClass(index, "gmod_wire_value")
      && wires.some(({ from }) => from === index) && wires.every(({ from, to }) => from !== index || chips.has(to)));
    const disc = [...items.keys()].find((index) => isClass(index, "gmod_wire_cd_disk") && items.get(index).place && getDistance(lock, index) < DISC_DISTANCE);

    const counts = new Map();
    const parts = layout.parts.map((part) => {
      const kind = getPartKind(part), number = (counts.get(kind) ?? 0) + 1;
      counts.set(kind, number);
      return { index: part.id, name: getName(part, number), config: part.config };
    });
    if (values.length === 1) parts.push({ index: values[0], name: "Constant Value", config: items.get(values[0]).record.config });
    return [{ index: lock, parts, disc: disc ?? null }];
  });
}
