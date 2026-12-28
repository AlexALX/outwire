// js/entities/gmod_wire_egp.js
// EGP screen (lua/entities/gmod_wire_egp/). E2 chips draw on it through its
// wirelink with the egp* functions; the screen keeps the objects in its
// RenderTable and draws them on a 512x512 canvas, like the Wiremod client
// draws them on the screen's render target. The same canvas can later be used
// as a texture by a 3D view.

import { BaseEntity } from "./base_entity.js";
import { createPressEvents, isTouch } from "./press_events.js";
import {
  buildRenderView,
  createHomeScreen,
  egpCursor,
  needsConstantUpdate
} from "../wire/egp/egplib.js";
import { EGP_RESOLUTION, drawEgpScreen } from "../wire/egp/draw.js";
import { WIRELINK_OUTPUT_NAME } from "../wire/wirelib.js";

const VIEWER = Object.freeze({ isPlayer: true, valid: true }); // who the picture is drawn for

function createCanvas() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = EGP_RESOLUTION;
  canvas.height = EGP_RESOLUTION;
  return canvas;
}

export class WireEgpEntity extends BaseEntity {
  static className = "gmod_wire_egp";
  static title = "EGP Screen";
  static printName = "Wire EGP";
  static category = "Wiremod";
  static isScreen = true;

  static schema = [
    { key: "translucent", label: "Translucent", type: "checkbox" }
  ];

  constructor(opts = {}) {
    super(opts);
    const config = opts.config || {};
    this.config.translucent = Boolean(config.translucent);

    // EGP screen state (the fields Wiremod keeps on the entity)
    this.IsEGP = true;
    this.RenderTable = [];
    this.xScale = [0, 512];
    this.yScale = [0, 512];
    this.Scaling = false;
    this.TopLeft = false;
    this.GPU_texture_filtering = 3;
    this.Users = null;
    this.convars = null; // of its world, with the limits of EGP

    // The home screen stays until the first update from an E2
    this.showHomeScreen = true;
    this.revision = 0;
    this._drawnRevision = -1;
    this._screenCanvas = null;
    this._previewCanvas = null;
    this._previewRevision = -1;
    this._cursor = null;
    this._isCursorRead = false; // by a chip
    this._userTicks = 0;
    this._queueFinished = null;

    this.defineOutput("User", "e", null);
    this.setSpecialOutput(WIRELINK_OUTPUT_NAME, true);
  }

  initialize(world) {
    this.convars = world?.convars ?? null;
    super.initialize(world);
  }

  updateConfig(patch = {}) {
    if ("translucent" in patch) {
      this.config.translucent = Boolean(patch.translucent);
      this.revision += 1;
    }
  }

  // -------------------------------------------------------------- E2 side

  /** Called after an E2 execution changed the screen (EGP:SendDataStream). */
  egpUpdate() {
    this.showHomeScreen = false;
    this.revision += 1;
  }

  /**
   * Remembers a chip run to do on the next world tick, like the Wiremod queue
   * calling egpRunOnQueue chips once everything was sent to the screen.
   */
  requestQueueFinished(run) {
    this._queueFinished = run;
  }

  /** Cursor of the player on the screen, 0..512 on both axes, or null. */
  getCursor(ply) {
    if (ply !== VIEWER) this._isCursorRead = true;
    return this._cursor ? [this._cursor[0], this._cursor[1]] : null;
  }

  /**
   * Is there something to click on it? Each click is one of its own, as in the game, so two fast ones on a button must not do
   * anything else.
   */
  isClickable(world) {
    return this._isCursorRead || [...world.wires.values()].some(({ fromId, fromPort }) => fromId === this.id && fromPort === "User");
  }

  /** ENT:Use: the User output holds the player for one tick. */
  use(world, ply = null) {
    const user = ply ?? world?.localPlayer ?? null;
    this.setOutput("User", user);
    this._userTicks = 1;
    world?.propagateWires?.();
  }

  think() {
    if (this._userTicks > 0) {
      this._userTicks -= 1;
      if (this._userTicks === 0) {
        this.setOutput("User", null);
      }
    }
    const run = this._queueFinished;
    if (run) {
      this._queueFinished = null;
      run();
    }
  }

  // -------------------------------------------------------------- Drawing

  _cursorForRender() {
    // Objects parented to the cursor follow egpCursor of the local player
    if (!this._cursor) return null;
    return egpCursor(this, VIEWER);
  }

  _needsRedraw() {
    if (this._drawnRevision !== this.revision) return true;
    return !this.showHomeScreen && needsConstantUpdate(this);
  }

  /** The screen as a 512x512 canvas (also used by egpMaterialFromScreen). */
  getScreenCanvas() {
    if (!this._screenCanvas) this._screenCanvas = createCanvas();
    if (!this._screenCanvas) return null;
    if (this._needsRedraw() && !this._drawing) {
      this._drawing = true;
      try {
        const view = this.showHomeScreen
          ? buildRenderView(this, { objects: createHomeScreen(this) })
          : buildRenderView(this, { cursor: this._cursorForRender() });
        drawEgpScreen(this._screenCanvas.getContext("2d"), view, {
          translucent: Boolean(this.config.translucent)
        });
      } catch (err) {
        console.error("[EGP] draw failed", err);
      } finally {
        this._drawing = false;
        this._drawnRevision = this.revision;
      }
    }
    return this._screenCanvas;
  }

  _paintPreview() {
    const target = this._previewCanvas;
    if (!target || !target.isConnected) return;
    const constant = !this.showHomeScreen && needsConstantUpdate(this);
    if (!constant && this._previewRevision === this.revision) return;
    const source = this.getScreenCanvas();
    if (!source) return;
    const ctx = target.getContext("2d");
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.imageSmoothingEnabled = this.GPU_texture_filtering >= 2;
    ctx.drawImage(source, 0, 0, target.width, target.height);
    this._previewRevision = this.revision;
  }

  _setCursorFromEvent(e) {
    const el = e.currentTarget;
    const w = el.clientWidth || EGP_RESOLUTION;
    const h = el.clientHeight || EGP_RESOLUTION;
    const x = (e.offsetX / w) * EGP_RESOLUTION;
    const y = (e.offsetY / h) * EGP_RESOLUTION;
    this._cursor = x >= 0 && y >= 0 && x <= EGP_RESOLUTION && y <= EGP_RESOLUTION ? [x, y] : null;
  }

  renderCardPreview() {
    this._paintPreview();
    return {
      tag: "canvas",
      className: `wire-egp-screen${this.config.translucent ? " is-translucent" : ""}`,
      previewKey: `egp:${this.config.translucent ? 1 : 0}`,
      attrs: { width: EGP_RESOLUTION, height: EGP_RESOLUTION },
      mount: (el, { entity }) => {
        entity._previewCanvas = el;
        entity._previewRevision = -1;
        entity._paintPreview();
      },
      events: {
        // The cursor stays where a finger has tapped, or scripts that look for it later would not find it
        pointermove: (e, { entity }) => isTouch(e) || entity._setCursorFromEvent(e),
        dblclick: (e, { entity, world }) => { if (entity.isClickable(world)) e.stopPropagation(); },
        pointerleave: (e, { entity }) => { if (!isTouch(e)) entity._cursor = null; },
        ...createPressEvents((e, { entity, world, view }) => {
          entity._setCursorFromEvent(e);
          entity.use(world);
          view.refreshReadouts();
        })
      }
    };
  }

  destroy(world) {
    this._previewCanvas = null;
    this._screenCanvas = null;
    super.destroy(world);
  }
}
