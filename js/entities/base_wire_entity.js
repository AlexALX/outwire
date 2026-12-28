import { BaseEntity } from "./base_entity.js";
import { add, toTriple } from "../libs/transform.js";
import { ENTITY_OUTPUT_NAME } from "../wire/wirelib.js";
import { SOLID_TYPES } from "../world/entities.js";

/** hostNodeId of a pasted part until its contraption takes it. */
export const PENDING_HOST = "pending";

/**
 * Base of entities that take up space in the world (props, CD Disk, CD Ray, ...):
 * they have a shape and may move.
 *
 * config.pos and config.angles are the place where the entity was built, relative
 * to `worldOrigin` (its own spot, or the one of the contraption it belongs to). It is
 * the one that is saved: E2 and the contraption only change `pos` and `angles`.
 */
export class BaseWireEntity extends BaseEntity {
  static className = "base_wire_entity";
  /** Ports that a card inside of a contraption shows even without a wire, null: all. */
  static mainPorts = [];
  /** Our own ports, which do not exist in Wiremod. */
  static customPorts = [];

  constructor(opts = {}) {
    super(opts);
    this.config = {
      ...this.config,
      pos: toTriple(opts.config?.pos),
      angles: toTriple(opts.config?.angles)
    };
    this.solid = SOLID_TYPES.SOLID_VPHYSICS;
    this.frozen = false;
    // Node that shows this entity as one of its parts (see js/contraptions/)
    this.hostNodeId = opts.hostNodeId ?? null;
  }

  /** Solid shape for traces, see js/libs/trace.js. Null: nothing hits the entity. */
  getCollider() {
    return null;
  }

  initialize(world) {
    this.collider = this.getCollider();
    this.resetPlacement();
    super.initialize(world);
  }

  /** Puts the entity back to the place where it was built. */
  resetPlacement(origin = this.worldOrigin) {
    this.worldOrigin = [...origin];
    this.pos = add(this.worldOrigin, this.config.pos);
    this.angles = [...this.config.angles];
    this.vel = [0, 0, 0];
    this.angVel = [0, 0, 0];
  }

  /**
   * New settings for an entity that is already in the world, so that it keeps its
   * wires and its state. Used by the editor of a contraption.
   */
  reconfigure(config, world) {
    const { wirelinkOutput, entityOutput, ...rest } = config;
    this.applySettings(rest);
    if (entityOutput !== undefined) this.setSpecialOutput(ENTITY_OUTPUT_NAME, entityOutput);
    this.setPlacement(rest);
    this.collider = this.getCollider();
    world?.dropDanglingWires?.(this.id);
    world?.emit({ type: "entity:ports-changed", entityId: this.id, entity: this });
  }

  /** Class specific part of reconfigure(). */
  applySettings(_config) {}

  /** Moves the card into a contraption (its node id) or back to the canvas (null). */
  setHost(hostNodeId, world) {
    if (this.hostNodeId === hostNodeId) return;
    this.hostNodeId = hostNodeId;
    world?.emit({ type: "entity:host-changed", entity: this });
  }

  getDupeSpawnData(options) {
    const data = super.getDupeSpawnData(options);
    return this.hostNodeId ? { ...data, hosted: true } : data;
  }

  static dupeSpawnOptions(record) {
    return {
      ...super.dupeSpawnOptions(record),
      hostNodeId: record?.hosted ? PENDING_HOST : null
    };
  }

  onDupeFinished({ world } = {}) {
    // The contraption of this part was not in the dupe
    if (this.hostNodeId === PENDING_HOST) this.setHost(null, world);
    return null;
  }

  setPlacement({ pos = this.config.pos, angles = this.config.angles } = {}) {
    this.config.pos = toTriple(pos);
    this.config.angles = toTriple(angles);
    this.resetPlacement();
  }
}
