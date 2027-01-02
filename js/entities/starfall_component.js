// js/entities/starfall_component.js
import { LuaEntity } from "./lua_entity.js";
import { createPressEvents, isTouch } from "./press_events.js";

const CHIP = "starfall_processor";
const USE_KEY = "e";
const TAP_MS = 100; // how long a finger holds the key

/**
 * What a player can link to a Starfall chip: the chip hears of it, and of everybody who uses it. SF.LinkEnt() of the original keeps the link,
 * here it is only to be seen and to be saved.
 */
export class StarfallComponentEntity extends LuaEntity {
  static connectorSide = "left";
  static hasOptionalConnector = true;
  #link = null;

  /** The chip, null: none. */
  get link() {
    return this.#link?.valid ? this.#link : null;
  }

  get luaEvents() {
    return { onLink: (chip) => this.#setLink(chip) };
  }

  #setLink(chip) {
    this.#link = chip;
    this._world?.emit({ type: "entity:linked", entity: this });
  }

  /** @param {import("./starfall_processor.js").StarfallProcessorEntity|null} chip null: takes the link away */
  linkTo(chip) {
    if (chip === this.link || (chip && chip.className !== CHIP)) return;
    if (this.starfall) this.starfall.link(this, chip);
    else this.#setLink(chip);
  }

  /** Without Starfall it is only a card, that is no mistake in the circuit. */
  async compile(world) {
    await this.startLua(world).catch(() => {});
  }

  #getChips() {
    return [...(this._world?.entities.values() ?? [])].filter(({ className }) => className === CHIP);
  }

  getInspectorActions() {
    const options = this.#getChips().map((chip) => ({ value: chip.id, label: this._world.getDisplayName(chip) }));
    return [
      ...super.getInspectorActions(),
      ...(this.link ? [{ id: "unlink", label: "Clear the Link", kind: "button" }] : []),
      ...(!this.link && options.length ? [{ id: "link", label: "Link", primary: true, kind: "select", options }] : [])
    ];
  }

  async performAction(actionId, payload, ctx = {}) {
    if (actionId === "link") this.linkTo(ctx.world.entities.get(payload));
    else if (actionId === "unlink") this.linkTo(null);
    else return super.performAction(actionId, payload, ctx);
    ctx.world.propagateWires();
    ctx.view?.refreshReadouts?.();
    ctx.renderInspector?.(this);
  }

  /** Where the page shows its picture, null: nowhere. js/ui/nodes/starfall_view.js draws it. @type {HTMLCanvasElement|null} */
  starfallCanvas = null;

  /** Whether there is a picture to be seen. */
  get hasPicture() {
    return false;
  }

  renderCardPreview() {
    if (!this.hasPicture) {
      this.starfallCanvas = null;
      return this.#renderLink();
    }
    return {
      previewKey: `${this.className} picture`,
      tag: "canvas",
      className: "starfall-screen",
      attrs: { width: 512, height: 512 },
      mount: (el) => { this.starfallCanvas = el; },
      events: this.pictureEvents
    };
  }

  /** What a click on the card of a linked one without a picture does, null: nothing. @type {{ text: string, events: object }|null} */
  get linkedPress() {
    return null;
  }

  #renderLink() {
    const { link } = this, name = link ? this._world.getDisplayName(link) : "", press = link ? this.linkedPress : null;
    return {
      previewKey: `${this.className}:${name}:${Boolean(press)}`,
      tag: "div",
      className: `wire-puzzle-badge${name ? " is-linked" : ""}${press ? " hud-switch" : ""}`,
      children: [
        { tag: "span", className: "wire-puzzle-status", text: name ? `Linked to ${name}` : "Not linked to a chip" },
        ...(press ? [{ tag: "span", className: "wire-puzzle-meta", text: press.text }] : [])
      ],
      ...(press ? { events: press.events } : {})
    };
  }

  // Dupes: its EntityMods.SFLink, and the original ENT:PostEntityPaste() for it

  static dupeSpawnOptions(record) {
    return { ...super.dupeSpawnOptions(record), deferCompile: true };
  }

  buildDupeInfo() {
    return this.link ? { SFLink: { link: this.link.id } } : null;
  }

  applyDupeInfo(info, { getEntByID }) {
    const chip = getEntByID(info?.SFLink?.link);
    if (chip?.className === CHIP) this.#setLink(chip);
  }

  async finishDupePaste({ world }) {
    const { link } = this;
    await this.compile(world);
    if (this.starfall && link) this.starfall.pasteEntity(this, { SFLink: { link: link.entIndex } }, [link]);
    return null;
  }
}

/** What a chip draws in its hook "render" is on it. */
export class StarfallScreenEntity extends StarfallComponentEntity {
  static className = "starfall_screen";
  static title = "Starfall Screen";
  static printName = "Starfall Screen";
  static usualModel = "models/hunter/plates/plate2x2.mdl";
  static isScreen = true;

  get hasPicture() {
    return Boolean(this.starfall && this.link);
  }

  /** The player looks at the place under the pointer, and a click uses the screen with the key for it, as in the game. */
  get pictureEvents() {
    return {
      pointermove: (e) => isTouch(e) || this.#lookAt(e),
      dblclick: (e) => e.stopPropagation(),
      pointerleave: (e) => { if (!isTouch(e)) this.starfall?.pointAt(null); },
      ...createPressEvents((e) => {
        this.#lookAt(e);
        this.#press(isTouch(e));
      })
    };
  }

  /** Scripts get places between 0 and 512, in a wide screen also more. */
  #lookAt({ currentTarget, offsetX, offsetY }) {
    const unit = currentTarget.clientHeight / 512;
    this.starfall?.pointAt(this, offsetX / unit, offsetY / unit);
  }

  #press(isTap) {
    const { playerWorld, localPlayer } = this._world;
    const release = () => playerWorld.releaseKey(localPlayer, USE_KEY);
    if (playerWorld.pressKey(localPlayer, USE_KEY)) {
      if (isTap) playerWorld.clock.createTimer(TAP_MS, release);
      else for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, release, { once: true });
    }
    playerWorld.useEntity(localPlayer, this);
    this._world.propagateWires();
  }
}

/** Whoever uses it gets what the chip draws in its hook "drawhud", or does not have it any more. */
export class StarfallHudEntity extends StarfallComponentEntity {
  static className = "starfall_hud";
  static title = "Starfall HUD";
  static printName = "Starfall HUD";
  static usualModel = "models/bull/dynamicbuttonsf.mdl";
  static isHud = true; // what it shows is the same for all HUDs
  #isOn = false; // the player has used it

  get hasPicture() {
    return this.#isOn;
  }

  get hasBarePicture() {
    return this.#isOn;
  }

  /** As a click on the card of an EGP HUD. Without Starfall nothing would come of it. */
  get linkedPress() {
    return this.starfall && {
      text: "Click to put it on your HUD",
      events: createPressEvents((_e, { world, view }) => this.performAction("use", null, { world, view }))
    };
  }

  /** Looks whether its chip draws on the HUD of the player. @returns {boolean} that has changed */
  updateHud() {
    const before = this.#isOn;
    this.#isOn = Boolean(this.starfall && this.link && this.starfall.hasHud(this.link));
    return before !== this.#isOn;
  }
}
