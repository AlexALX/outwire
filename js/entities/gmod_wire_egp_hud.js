// js/entities/gmod_wire_egp_hud.js
// EGP HUD (lua/entities/gmod_wire_egp_hud/): E2 chips draw on it as on an EGP screen, but in pixels of the screen of the player, and whoever has used
// it sees that over the view. There is no view here, so its card shows what the player has there: all HUDs, and screens that chips have put there
// with egpHudToggle().

import { EgpEntity } from "./egp_entity.js";
import { createPressEvents } from "./press_events.js";
import { drawObjects } from "../wire/egp/draw.js";
import { buildRenderView } from "../wire/egp/egplib.js";

const SIZE_INPUT = "0 to 512";

/** ENT:Draw() of all that the player has on the HUD. */
function drawHud(canvas, screens, size) {
  [canvas.width, canvas.height] = size;
  const ctx = canvas.getContext("2d");
  for (const screen of screens) {
    drawObjects(ctx, buildRenderView(screen, { cursor: [-1, -1], stretch: screen.isStretched ? size : null }));
  }
}

export class WireEgpHudEntity extends EgpEntity {
  static className = "gmod_wire_egp_hud";
  static title = "EGP HUD";
  static printName = "Wire EGP HUD";
  static isHud = true;
  static category = "Wiremod";

  #canvas = null;
  #shown = ""; // what the canvas has

  constructor(opts = {}) {
    super(opts);
    this.IsEGPHUD = true;
    this.Users = new Set();
    this.defineInput(SIZE_INPUT, "n");
    this.defineInput("Vehicles", "r"); // there are none here
  }

  /** Its objects have places between 0 and 512, and not those of pixels. */
  get isStretched() {
    return Boolean(this.inputs.get(SIZE_INPUT)?.value);
  }

  /** Whether the player has it. */
  get isOn() {
    return this.luaScreen ? this.luaScreen.isOnHud : this.Users.has(this._world?.localPlayer);
  }

  get hasBarePicture() {
    return this.isOn;
  }

  onLuaScreen(screen) {
    this.#shown = "";
    if (!screen) return;
    screen.triggerInput(SIZE_INPUT);
    // Who has it keeps it
    if (this.Users.has(this._world.localPlayer)) this.use(this._world);
  }

  onInputChange(name) {
    this.revision += 1;
    this.luaScreen?.triggerInput(name);
  }

  /** ENT:Use(): the player gets it, or does not have it any more. */
  use(world) {
    world.playerWorld.useEntity(world.localPlayer, this);
    world.propagateWires();
  }

  getInspectorActions() {
    return [{ id: "use", label: "Use (E)", kind: "button" }];
  }

  async performAction(actionId, _payload, { world, view } = {}) {
    if (actionId !== "use") return;
    this.use(world);
    view?.refreshReadouts?.();
  }

  #paint() {
    if (!this.#canvas?.isConnected) return;
    const size = this._world.getScreenSize(), { luaScreen } = this;
    const screens = luaScreen ? [] : [...this._world.entities.values()].filter((ent) => ent.IsEGP && ent.Users?.has(this._world.localPlayer));
    const now = JSON.stringify([size, luaScreen?.hudRevision, screens.map(({ id, revision }) => [id, revision])]);
    if (now === this.#shown) return;
    this.#shown = now;
    if (luaScreen) luaScreen.drawHud(this.#canvas);
    else drawHud(this.#canvas, screens, size);
  }

  renderCardPreview() {
    if (!this.isOn) {
      return {
        tag: "div",
        className: "wire-puzzle-badge hud-switch",
        previewKey: "egp hud off",
        children: [{ tag: "span", className: "wire-puzzle-status", text: "Click to put it on your HUD" }],
        events: createPressEvents((e, { entity, world, view }) => {
          entity.use(world);
          view.refreshReadouts();
        })
      };
    }
    this.#paint();
    const [width, height] = this._world.getScreenSize();
    return {
      tag: "canvas",
      className: "egp-hud",
      previewKey: `egp hud ${width}x${height}`, // the card has another height then
      attrs: { width, height },
      mount: (el) => {
        this.#canvas = el;
        this.#shown = "";
        this.#paint();
      }
    };
  }

  destroy(world) {
    this.#canvas = null;
    super.destroy(world);
  }
}
