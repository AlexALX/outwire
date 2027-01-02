// js/entities/egp_entity.js
import { ScreenEntity } from "./screen_entity.js";
import { WIRELINK_OUTPUT_NAME } from "../wire/wirelib.js";

/** What E2 chips draw on with the egp* functions, through its wirelink: it keeps the objects in its RenderTable. */
export class EgpEntity extends ScreenEntity {
  #queueFinished = null;

  /** @param {object} opts @param {[name: string, type: string][]} outputs beside the wirelink, which is the last one */
  constructor(opts = {}, outputs = []) {
    super(opts);
    for (const [name, type] of outputs) this.defineOutput(name, type);
    // EGP screen state (the fields Wiremod keeps on the entity)
    this.IsEGP = true;
    this.RenderTable = [];
    this.xScale = [0, 512];
    this.yScale = [0, 512];
    this.Scaling = false;
    this.TopLeft = false;
    this.Users = null; // players who have it on their HUD
    this.convars = null; // of its world, with the limits of EGP
    this.revision = 0;
    this.setSpecialOutput(WIRELINK_OUTPUT_NAME, true);
  }

  initialize(world) {
    this.convars = world?.convars ?? null;
    super.initialize(world);
  }

  /** The chips that have drawn on it start again in another way, see CircuitWorld.setWiremod(). */
  clearScreen() {
    this.RenderTable = [];
    this.egpUpdate();
  }

  /** Called after an E2 execution changed the screen (EGP:SendDataStream). */
  egpUpdate() {
    this.revision += 1;
  }

  /**
   * Remembers a chip run to do on the next world tick, like the Wiremod queue
   * calling egpRunOnQueue chips once everything was sent to the screen.
   */
  requestQueueFinished(run) {
    this.#queueFinished = run;
  }

  think() {
    const run = this.#queueFinished;
    this.#queueFinished = null;
    run?.();
  }
}
