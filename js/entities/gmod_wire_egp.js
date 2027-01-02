// js/entities/gmod_wire_egp.js
// EGP screen (lua/entities/gmod_wire_egp/). E2 chips draw on it through its
// wirelink with the egp* functions; the screen draws the objects of its
// RenderTable on a 512x512 canvas, like the Wiremod client
// draws them on the screen's render target. The same canvas can later be used
// as a texture by a 3D view.
// While the original code of Wiremod runs the chips, luaScreen has the objects and draws them.

import { EgpEntity } from "./egp_entity.js";
import { createPressEvents, isTouch } from "./press_events.js";
import {
  buildRenderView,
  createHomeScreen,
  egpCursor,
  needsConstantUpdate
} from "../wire/egp/egplib.js";
import { EGP_RESOLUTION, drawEgpScreen } from "../wire/egp/draw.js";

const VIEWER = Object.freeze({ isPlayer: true, valid: true }); // who the picture is drawn for

function createCanvas() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = EGP_RESOLUTION;
  canvas.height = EGP_RESOLUTION;
  return canvas;
}

export class WireEgpEntity extends EgpEntity {
  static className = "gmod_wire_egp";
  static title = "EGP Screen";
  static printName = "Wire EGP";
  static category = "Wiremod";
  static isScreen = true;

  static schema = [
    { key: "translucent", label: "Translucent", type: "checkbox" }
  ];

  constructor(opts = {}) {
    super(opts, [["User", "e"]]);
    const config = opts.config || {};
    this.config.translucent = Boolean(config.translucent);

    this.GPU_texture_filtering = 3;

    // The home screen stays until the first update from an E2
    this.showHomeScreen = true;
    this._drawnRevision = -1;
    this._screenCanvas = null;
    this._previewCanvas = null;
    this._previewRevision = -1;
    this._cursor = null;
    this._isCursorRead = false; // by a chip
    this._userTicks = 0;
  }

  updateConfig(patch = {}) {
    if ("translucent" in patch) {
      this.config.translucent = Boolean(patch.translucent);
      this.luaScreen?.setTranslucent(this.config.translucent);
      this.revision += 1;
    }
  }

  onLuaScreen(screen) {
    this._screenCanvas = null; // each of them leaves another state on it
    this.revision += 1;
    screen?.setTranslucent(this.config.translucent);
  }

  // -------------------------------------------------------------- E2 side

  egpUpdate() {
    this.showHomeScreen = false;
    super.egpUpdate();
  }

  /** Cursor of the player on the screen, 0..512 on both axes, or null. */
  getCursor(ply) {
    if (ply !== VIEWER) this._isCursorRead = true;
    return this.cursor;
  }

  /** The same for the picture, which changes nothing. */
  get cursor() {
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
    if (this.luaScreen) {
      world.playerWorld.useEntity(user, this);
    } else {
      this.setOutput("User", user);
      this._userTicks = 1;
    }
    world?.propagateWires?.();
  }

  think() {
    if (this._userTicks > 0) {
      this._userTicks -= 1;
      if (this._userTicks === 0) {
        this.setOutput("User", null);
      }
    }
    super.think();
  }

  // -------------------------------------------------------------- Drawing

  _cursorForRender() {
    // Objects parented to the cursor follow egpCursor of the local player
    if (!this._cursor) return null;
    return egpCursor(this, VIEWER);
  }

  _needsRedraw() {
    if (this.luaScreen?.isChanged) this.revision += 1;
    if (this._drawnRevision !== this.revision) return true;
    if (this.luaScreen) return false;
    return !this.showHomeScreen && needsConstantUpdate(this);
  }

  /** The screen as a 512x512 canvas (also used by egpMaterialFromScreen). */
  getScreenCanvas() {
    if (!this._screenCanvas) this._screenCanvas = createCanvas();
    if (!this._screenCanvas) return null;
    if (this.luaScreen) {
      if (this._needsRedraw()) this.luaScreen.draw(this._screenCanvas);
      this._drawnRevision = this.revision;
    } else if (this._needsRedraw() && !this._drawing) {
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
    const constant = this.luaScreen ? this._needsRedraw() : !this.showHomeScreen && needsConstantUpdate(this);
    if (!constant && this._previewRevision === this.revision) return;
    const source = this.getScreenCanvas();
    if (!source) return;
    const ctx = target.getContext("2d");
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.imageSmoothingEnabled = this.luaScreen !== null || this.GPU_texture_filtering >= 2;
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
