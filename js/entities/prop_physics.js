import { BaseWireEntity } from "./base_wire_entity.js";
import { getColliderBounds, getPartModel } from "../libs/cd/models.js";
import { SOLID_TYPES } from "../world/entities.js";

/**
 * A prop. On its own it has no size and only gives E2 an entity to work with.
 * As a part of a contraption it is solid: config.solid is set, and the shape comes
 * from the model or, for a prop of a custom size, from config.collider.
 */
export class PropPhysicsEntity extends BaseWireEntity {
  static className = "prop_physics";
  static title = "Prop (No Physics)";
  static category = "Entities";
  static defaultEntityOutput = true;
  static mainPorts = ["Entity"];
  static schema = [
    { key: "model", label: "Model", type: "text" }
  ];

  constructor(opts = {}) {
    super(opts);
    this.setModel(opts.config?.model);
    if (this.config.solid) this.mass = getPartModel(this.model).mass;
    this.frozen = true;
  }

  setModel(model) {
    this.model = String(model ?? "").trim();
    this.config.model = this.model;
    this.applyShape();
  }

  getCollider() {
    if (!this.config.solid) return null;
    return this.config.collider ?? getPartModel(this.config.model).collider;
  }

  applySettings({ model = this.config.model, collider }) {
    if (collider) this.config.collider = structuredClone(collider);
    else delete this.config.collider;
    this.setModel(model);
  }

  applyShape() {
    this.collider = this.getCollider();
    const bounds = getColliderBounds(this.collider);
    this.solid = bounds ? SOLID_TYPES.SOLID_VPHYSICS : SOLID_TYPES.SOLID_NONE;
    if (!bounds) return;
    this.boundsMin = bounds.min;
    this.boundsMax = bounds.max;
  }

  updateConfig(patch = {}) {
    if ("model" in patch) this.setModel(patch.model);
  }
}
