import { BaseWireEntity } from "./base_wire_entity.js";
import { PART_MODELS } from "../libs/cd/models.js";
import { add, angleMatrix, length, localToWorld, sub, toTriple } from "../libs/transform.js";

const DEFAULT_SPEED = 16;
const MIN_LENGTH = 1;

/**
 * Wire Hydraulic (lua/entities/gmod_wire_hydraulic.lua): the controller of a spring
 * between a point on one entity and a point on another one. config.ent1 and
 * config.ent2 are node ids, config.lpos1 and config.lpos2 are the points in local axes.
 *
 * Our own additions: the "Negate" setting flips the sign of the Length input, and
 * the optional HomeLength output is the value of Length that keeps both entities
 * where they were built.
 */
export class WireHydraulicEntity extends BaseWireEntity {
  static className = "gmod_wire_hydraulic";
  static title = "Hydraulic";
  static printName = "Wire Hydraulic Controller";
  static category = "Physics";
  static spawnable = false; // makes sense only as a part of a contraption
  static mainPorts = ["Length", "HomeLength"];
  static customPorts = ["HomeLength"];

  constructor(opts = {}) {
    super(opts);
    const { config = {} } = opts;
    this.model = String(config.model || PART_MODELS.hydraulic);
    this.config.model = this.model;
    this.mass = 10;
    this.config.homeLengthOutput = Boolean(config.homeLengthOutput);
    this.applySettings(config);

    this.linked = [null, null]; // entities at both ends
    this.targetLength = 0;
    this.constant = 0;
    this.damping = 0;
    this.direction = 0;

    for (const name of ["Length", "In", "Out", "Constant", "Damping"]) this.defineInput(name, "n");
    for (const name of ["Length", "Target Length", "Constant", "Damping"]) {
      this.defineOutput(name, "n");
    }
    if (this.config.homeLengthOutput) this.defineOutput("HomeLength", "n");
  }

  applySettings(config) {
    const { ent1, ent2, lpos1, lpos2, speed, fixed, negate } = { ...this.config, ...config };
    Object.assign(this.config, {
      ent1: ent1 ?? null,
      ent2: ent2 ?? null,
      lpos1: toTriple(lpos1),
      lpos2: toTriple(lpos2),
      speed: Math.max(0, Number(speed ?? DEFAULT_SPEED) || 0),
      fixed: fixed !== false,
      negate: Boolean(negate)
    });
  }

  /** ENT:SetConstraint(): the spring starts with the length it has now. */
  setConstraint(entity1, entity2) {
    this.linked = [entity1 ?? null, entity2 ?? null];
    this.config.ent1 = entity1?.id ?? null;
    this.config.ent2 = entity2?.id ?? null;
    if (!this.isLinked()) return;
    [this.constant, this.damping] = this.getDefaultElasticity();
    const input = this.inputs.get("Length").value;
    if (input) this.setLength(input);
    else this.targetLength = this.getDistance();
    this.updateOutputs();
  }

  isLinked() {
    return this.linked.every((entity) => entity?.valid);
  }

  /** Both ends in world axes. */
  getEnds() {
    if (!this.isLinked()) return null;
    const { lpos1, lpos2 } = this.config;
    return this.linked.map(({ angles, pos }, i) => localToWorld(pos, angleMatrix(angles), i ? lpos2 : lpos1));
  }

  getDistance() {
    const ends = this.getEnds();
    return ends ? length(sub(ends[1], ends[0])) : 0;
  }

  /** Value for the Length input that keeps the entities where they were built. */
  getHomeLength() {
    if (!this.isLinked()) return 0;
    const { lpos1, lpos2, negate } = this.config;
    const [a, b] = this.linked.map(({ config, worldOrigin }, i) =>
      localToWorld(add(worldOrigin, config.pos), angleMatrix(config.angles), i ? lpos2 : lpos1)
    );
    return (negate ? -1 : 1) * length(sub(b, a));
  }

  /** WireLib.CalcElasticConsts(): depends on the lighter entity. */
  getDefaultElasticity() {
    const mass = Math.min(...this.linked.map((entity) => entity?.mass ?? 1));
    return [mass * 100, mass * 20];
  }

  setLength(value) {
    this.targetLength = Math.max(this.config.negate ? -value : value, MIN_LENGTH);
  }

  onInputChange(name, value) {
    const number = Number(value) || 0;
    if (name === "Length") this.setLength(number);
    else if (name === "In") this.direction = -number;
    else if (name === "Out") this.direction = number;
    else if (name === "Constant") this.constant = number || this.getDefaultElasticity()[0];
    else if (name === "Damping") this.damping = number || this.getDefaultElasticity()[1];
  }

  think(dt) {
    if (!this.isLinked()) return;
    if (this.direction !== 0) {
      const step = this.config.speed * this.direction * (dt / 1000);
      this.targetLength = Math.max(this.targetLength + step, MIN_LENGTH);
    }
    this.updateOutputs();
  }

  updateOutputs() {
    this.setOutput("Length", this.getDistance());
    this.setOutput("Target Length", this.targetLength);
    this.setOutput("Constant", this.constant);
    this.setOutput("Damping", this.damping);
    this.setOutput("HomeLength", Math.round(this.getHomeLength() * 100) / 100);
  }

  /** Lengths of the spring are stored by the wires; the ends get their new ids. */
  applyDupeInfo(_info, ctx) {
    if (this.isLinked()) return; // the contraption has done it already
    const find = (id) => (id ? ctx?.getEntByID?.(id) ?? null : null);
    this.setConstraint(find(this.config.ent1), find(this.config.ent2));
  }
}
