// js/circuit/dupe/dupe_drive_builder.js
// The other way round of dupe_drives.js: the contraption CD Drive as what it is in the game, a build that only physics makes a drive of. It gets
// what the drives of ALX PC have there: the gear turns on an axis, the holder is welded to it, a hydraulic pulls each CD Ray, everything else is
// one piece. What a drive tells its firmware here by itself comes from a Constant Value there.

import { DISC_SURFACE_Z } from "../../libs/cd/disc.js";
import { DriveLayout, getBox, getCylinderBounds, getMatrix, getNearest, getPartKind, isInside, toDrive, toPart } from "../../libs/cd/layout.js";
import { getPartModel } from "../../libs/cd/models.js";
import { angleMatrix, length, localToWorld, matrixAngles, sub } from "../../libs/transform.js";
import { toGameType } from "../../wire/types.js";
import { ENTITY_OUTPUT_NAME } from "../../wire/wirelib.js";
import { createLook, getNewLook } from "./dupe_models.js";
import { openTable } from "./dupe_writers.js";

const VALUE = "gmod_wire_value", GATE = "gmod_wire_gate";
/** The middle of the gear is beside the origin of its model: a gear that turns around that one pulls the disc to and fro. */
const GEAR_MIDDLE = 0.157; // units along its X axis
/** Two points on the gear, one unit from each other: it turns around the line between them. */
const AXIS = Object.freeze([[GEAR_MIDDLE, 0, 0.82], [GEAR_MIDDLE, 0, -0.18]]);
const MAX_OFFSET = 1; // units from the gear to the middle of the holder, more than that is meant to be there
const DEBRIS = 20; // COLLISION_GROUP_WORLD: it touches nothing of the build
/**
 * How far above the holder a disc begins. The game lets everything go at once after a paste, and only a moment later the CD Lock takes the disc: if
 * the disc was in its place already, the two would throw each other out of the drive. The CD Lock looks 16 units far.
 */
const DISC_LIFT = 7;
const FRAME_LOOK = Object.freeze({ material: "models/props_canal/canal_bridge_railing_01c", color: [150, 150, 150] });
/** Small parts without a place of their own hang in a row on a side of the frame, sides: along its X axis and how they are turned there. */
const ROW = Object.freeze({ margin: 6, gap: 9, height: 5.93, depth: 0.25, room: 4, sides: [{ edge: "min", angles: [90, 0, 180] }, { edge: "max", angles: [90, 180, 180] }] });

const formatPoint = (values) => `[${values.map((value) => Math.round(value * 1000) / 1000 || 0).join(" ")}]`;
/** As a Constant Value has it: a number, or numbers with commas between them. */
const formatValue = (value) => {
  const parts = typeof value === "number" ? [value] : Array.isArray(value) ? value : [value.x, value.y, value.z];
  return parts.map((part) => Math.round(part * 1000) / 1000 || 0).join(",");
};

export class DriveBuilder {
  /** What only the outputs here say. @type {Map<string, { type: string, value: any, number: number }>} number: of the output of the Constant Value */
  #constants = new Map();
  /** Id of a hydraulic whose length is negated here -> index of the gate that does it there. @type {Map<string, string>} */
  #gates = new Map();
  /** Index of the Constant Value of a drive that has none here. */
  #ownValue = null;

  /**
   * @param {object} drive CdDriveNode
   * @param {(id: string) => string|undefined} getIndex of a part in the dupe, undefined: it does not get there
   * @param {() => string} takeIndex a free one
   */
  constructor(drive, getIndex, takeIndex) {
    Object.assign(this, { drive, getIndex, takeIndex });
    this.layout = new DriveLayout(drive.layout.parts.filter(({ id }) => getIndex(id)));
    const { props, rays, hydraulics } = this.layout;
    /** Those with both of their ends. */
    this.springs = hydraulics.filter(({ config }) => this.layout.getById(config.ent1) && this.layout.getById(config.ent2));
    /** The prop that everything hangs on, null: the drive has no frame. */
    this.base = props.find((prop) => prop.hasSpecialOutput(ENTITY_OUTPUT_NAME)) ?? (rays.length ? this.layout.getBase(rays[0]) : props[0]) ?? null;
  }

  /** The gear as it stands in the game: its middle is exactly below that of the holder, as in the drives of ALX PC. */
  #getGear() {
    const { gear, lock } = this.layout, [x, y] = lock ? toPart(gear, lock.config.pos) : [0, 0], isBelow = Math.hypot(x, y) < MAX_OFFSET;
    return { ...gear, config: { ...gear.config, pos: toDrive(gear, [(isBelow ? x : 0) - GEAR_MIDDLE, isBelow ? y : 0, 0]) } };
  }

  /** Index of what holds the whole drive. */
  get baseIndex() {
    return this.base && this.getIndex(this.base.id);
  }

  /**
   * An output that the game does not have: there a Constant Value says the same.
   * @param {object} source the drive or one of its parts @param {string} port
   * @returns {{ index: string, output: string }}
   */
  getConstant(source, port) {
    const key = `${source.id} ${port}`, { value: part } = this.drive;
    if (!this.#constants.has(key)) {
      const { type, value } = source.outputs.get(port);
      this.#constants.set(key, { type, value, number: (part?.config.values.length ?? 0) + this.#constants.size + 1 });
    }
    if (!part) this.#ownValue ??= this.takeIndex();
    return { index: part ? this.getIndex(part.id) : this.#ownValue, output: String(this.#constants.get(key).number) };
  }

  /** Where a wire to a part goes. @returns {{ index: string, input: string }|null} null: to the part itself */
  getInput({ id, config }, port) {
    if (port !== "Length" || !config.negate || !this.layout.getById(id)) return null;
    if (!this.#gates.has(id)) this.#gates.set(id, this.takeIndex());
    return { index: this.#gates.get(id), input: "A" };
  }

  /** What the drive needs besides its parts, and how these look. @param {Record<string, object>} entities of the dupe, with the parts */
  addEntities(entities) {
    const create = (className, fields) => ({
      CollisionGroup: DEBRIS, Class: className, Model: getNewLook({ className, config: {} }).model, ...fields,
      BuildDupeInfo: { IsNPC: false, IsVehicle: false }, EntityMods: { WireDupeInfo: { Wires: {} } }
    });
    if (this.#ownValue) entities[this.#ownValue] = create(VALUE, { value: [] });
    if (this.#constants.size) {
      const holder = entities[this.#ownValue ?? this.getIndex(this.drive.value.id)];
      holder.value = [...holder.value, ...[...this.#constants.values()].map(({ type, value }) => ({ DataType: toGameType(type), Value: formatValue(value) }))];
    }
    for (const [id, index] of this.#gates) {
      entities[index] = create(GATE, { action: "negate", noclip: true });
      openTable(entities[this.getIndex(id)], "EntityMods.WireDupeInfo.Wires").Length = {
        StartPos: "[0 0 0]", Material: "cable/cable2", Width: 0, Color: { r: 255, g: 255, b: 255, a: 255 }, Src: Number(index), SrcId: "Out", SrcPos: "[0 0 0]", Path: []
      };
    }
    for (const part of this.layout.parts) {
      const entity = entities[this.getIndex(part.id)], kind = getPartKind(part);
      if (kind === "prop") {
        const mods = openTable(entity, "EntityMods");
        if (!mods.material) Object.assign(mods, createLook(FRAME_LOOK)); // a copy keeps its own look
      } else if (kind === "gear" || kind === "lock") openTable(entity, "EntityMods").mass = { Mass: getPartModel(entity.Model).mass };
      else entity.CollisionGroup = DEBRIS;
    }
    const value = this.drive.value && entities[this.getIndex(this.drive.value.id)];
    if (value) value.CollisionGroup = DEBRIS;
  }

  /** How much room it needs, also with the disc that fits into it. @returns {number[]} from x, y, z to x, y, z */
  getBounds() {
    const { layout, springs } = this, { lock, hydraulics } = layout;
    const boxes = layout.parts.filter((part) => !hydraulics.includes(part) || springs.includes(part)).map((part) => layout.getBounds(part));
    if (lock) boxes.push(getCylinderBounds(lock, layout.getDiscRoom(), ...DISC_SURFACE_Z));
    const find = (pick, edge) => [0, 1, 2].map((axis) => pick(...boxes.map((box) => box[edge][axis])));
    const [min, max] = [find(Math.min, "min"), find(Math.max, "max")];
    return [min[0] - ROW.room, min[1] - ROW.room, min[2], max[0] + ROW.room, max[1] + ROW.room, max[2]];
  }

  /** @returns {Map<string, { pos: number[], angles: number[], isLoose?: boolean }>} by indices in the dupe, isLoose: it has to turn */
  getPlaces() {
    const places = new Map(), { layout: { parts, lock }, drive: { disc } } = this;
    for (const part of parts) {
      const kind = getPartKind(part), { pos, angles } = (kind === "gear" ? this.#getGear() : part).config;
      if (kind !== "hydraulic") places.set(this.getIndex(part.id), { pos, angles, isLoose: kind === "gear" || kind === "lock" });
    }
    if (disc && lock) places.set(this.getIndex(disc.id), { pos: toDrive(lock, [0, 0, DISC_LIFT]), angles: lock.config.angles, isLoose: true });
    this.#listRow().forEach((index, i, { length: count }) => places.set(index, this.#getRowPlace(i, count)));
    return places;
  }

  /** Whatever has no place in the drive here. */
  #listRow() {
    const { drive: { value }, layout } = this;
    return [...layout.hydraulics.map(({ id }) => this.getIndex(id)), ...this.#gates.values(), value ? this.getIndex(value.id) : this.#ownValue].filter(Boolean);
  }

  #getRowPlace(i, count) {
    const { base, layout: { props } } = this;
    if (!base) return { pos: [0, i * ROW.gap, 0], angles: [0, 0, 0] };
    const { centre, size } = getBox(base), matrix = getMatrix(base);
    const start = centre[1] - size[1] / 2 + ROW.margin, gap = Math.min(ROW.gap, Math.max(0, size[1] - 2 * ROW.margin) / Math.max(1, count - 1));
    const getPos = (edge, row, depth) => toDrive(base, [centre[0] + (edge === "min" ? -1 : 1) * (size[0] / 2 + depth), start + row * gap, centre[2] - size[2] / 2 + ROW.height]);
    // The other side only if props stand on the first one
    const isFree = ({ edge }) => Array.from({ length: count }, (_, row) => getPos(edge, row, ROW.room / 2)).every((pos) => !props.some((prop) => isInside(prop, pos)));
    const { edge, angles } = ROW.sides.find(isFree) ?? ROW.sides[0];
    return { pos: getPos(edge, i, ROW.depth), angles: matrixAngles(angleMatrix(angles).map((axis) => localToWorld([0, 0, 0], matrix, axis))) };
  }

  /** @returns {object[]} constraints of the dupe that hold the drive together and let it move */
  getConstraints() {
    const { base, springs, layout } = this, { props, gear, lock, rays } = layout, constraints = [];
    const at = (part) => this.getIndex(part.id);
    const link = (Type, ends, fields = {}, points = []) => constraints.push({
      Type,
      Entity: ends.map((index, i) => ({ Index: Number(index), Bone: 0, ...(points[i] ? { LPos: formatPoint(points[i]) } : {}) })),
      ...Object.fromEntries(points.map((point, i) => [`LPos${i + 1}`, formatPoint(point)])), ...fields
    });
    const weld = (...ends) => link("Weld", ends, { forcelimit: 0, nocollide: true, deleteonbreak: false });
    if (base) {
      for (const index of [...props.filter((prop) => prop !== base).map(at), ...this.#listRow()]) weld(index, at(base));
    }
    if (gear && lock) weld(at(lock), at(gear));
    if (gear && base) {
      // On the prop that it stands on, as if somebody had used the tool there
      const getGap = (prop) => {
        const local = toPart(prop, gear.config.pos);
        return length(sub(local, getNearest(prop, local)));
      };
      const stand = props.reduce((best, prop) => (getGap(prop) < getGap(best) ? prop : best)), [top, bottom] = AXIS;
      link("Axis", [at(gear), at(stand)], { LocalAxis: formatPoint(bottom), forcelimit: 0, torquelimit: 0, friction: 1, nocollide: 1 },
        [top, toPart(stand, toDrive(this.#getGear(), bottom))]);
    }
    for (const ray of rays) {
      const own = springs.filter(({ config }) => config.ent1 === ray.id);
      for (const { id, config } of own) {
        link("WireHydraulic", [at(ray), this.getIndex(config.ent2)], {
          width: 0, material: "cable/cable2", speed: config.speed, fixed: config.fixed ? 1 : 0, stretchonly: false, MyCrtl: Number(this.getIndex(id))
        }, [config.lpos1, config.lpos2]);
      }
      if (!own.length && base) weld(at(ray), at(base));
      for (const prop of props) link("NoCollide", [at(ray), at(prop)]);
    }
    return constraints;
  }
}
