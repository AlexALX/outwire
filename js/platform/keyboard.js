// js/platform/keyboard.js
// Player keyboard input on top of the world, like playing the game: while it is
// enabled, physical key presses become the local player's key state
// (ply.keystate, keyPressed event, runOnKeys, entity:keyForward() ...).
//
// A device the player is using (a Wire Keyboard) also receives the keys, the
// way gmod_wire_keyboard reads the player's key state in GMod.
//
// Keys are identified by KeyboardEvent.code (the physical key), so input is
// independent of the language selected in the operating system.
//
// The browser does nothing with these keys, F5, F11 and F12 included. Only a few it never gives
// away: Ctrl+W, Ctrl+T, Ctrl+N, and F11 while the window is in full screen.
import { codeToKeyName } from "../world/keys.js";

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function isEditableTarget(target) {
  if (!target) return false;
  const tagName = String(target.tagName ?? "").toUpperCase();
  if (EDITABLE_TAGS.has(tagName)) return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest?.('[contenteditable="true"], [role="textbox"]'));
}

export class PlayerInputController {
  constructor(target = globalThis.window ?? null, doc = globalThis.document ?? null) {
    this.target = target;
    this.doc = doc;
    this.playerWorld = null;
    this.player = null;
    this.onInput = null;
    this.isPaused = () => false;

    this.enabled = false;
    this._autoEnabled = false; // enabled only because a device was used
    this.device = null;
    this.deviceWorld = null;
    this.deviceView = null;
    this.listeners = new Set();

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onVisibilityChange = this._onVisibilityChange.bind(this);
  }

  /**
   * Set the player whose input this is. `onInput` runs after every handled
   * event, so the page can propagate wires and refresh its views. While `isPaused`
   * tells that the world stands still, it takes no new keys; call refresh() when this changes.
   */
  configure({ playerWorld = null, player = null, onInput = null, isPaused = () => false } = {}) {
    this.playerWorld = playerWorld;
    this.player = player;
    this.onInput = onInput;
    this.isPaused = isPaused;
    return this;
  }

  /** Lets the listeners show the present state. */
  refresh() {
    this._notify();
  }

  /** Listen for enabled/device changes (for toolbar buttons). */
  subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // -------------------------------------------------------------------------
  // Player input
  // -------------------------------------------------------------------------

  enable({ auto = false } = {}) {
    if (!this.target) return false;
    if (!this.enabled) {
      this.enabled = true;
      this._autoEnabled = auto;
      this._install();
      this._blurFocusedButton();
      this._notify();
    } else if (!auto) {
      this._autoEnabled = false;
    }
    return true;
  }

  disable() {
    if (!this.enabled) return;
    // Cleared first so releaseDevice() below does not call disable() again.
    this._autoEnabled = false;
    if (this.device) {
      const { device, deviceWorld, deviceView } = this;
      device.playerDetach(deviceWorld);
      this._commitDevice(true, device, deviceWorld, deviceView);
    }
    this.enabled = false;
    this._uninstall();
    if (this.playerWorld?.releaseAllKeys(this.player)) this._afterInput();
    this._notify();
  }

  toggle() {
    if (this.enabled) this.disable();
    else this.enable();
    return this.enabled;
  }

  // -------------------------------------------------------------------------
  // Devices (Wire Keyboard)
  // -------------------------------------------------------------------------

  isUsing(entity) {
    return Boolean(entity) && this.device === entity;
  }

  /** Use a device: attach the player, or leave it if already attached. */
  useDevice(entity, world, view = null) {
    if (this.isUsing(entity)) {
      entity.playerDetach(world);
      this._commitDevice(true, entity, world, view);
      return false;
    }

    if (this.device) {
      this.device.playerDetach(this.deviceWorld);
      this._commitDevice(true);
    }

    if (!entity.playerAttach(world, this.player)) {
      this._commitDevice(true, entity, world, view);
      return false;
    }

    this.device = entity;
    this.deviceWorld = world;
    this.deviceView = view;
    this.enable({ auto: true });
    this._commitDevice(true);
    this._notify();
    return true;
  }

  /**
   * Called by the device itself when the player leaves it (kick, leave key,
   * removal). It does not call back into the device.
   */
  releaseDevice(entity = this.device) {
    if (!this.device || (entity && entity !== this.device)) return;
    this.device = null;
    this.deviceWorld = null;
    this.deviceView = null;
    if (this.enabled && this._autoEnabled) {
      this.disable();
    } else {
      this._notify();
    }
  }

  // -------------------------------------------------------------------------
  // Events
  // -------------------------------------------------------------------------

  _install() {
    this.target.addEventListener("keydown", this._onKeyDown, true);
    this.target.addEventListener("keyup", this._onKeyUp, true);
    this.target.addEventListener("blur", this._onBlur);
    this.doc?.addEventListener?.("visibilitychange", this._onVisibilityChange);
  }

  _uninstall() {
    this.target.removeEventListener("keydown", this._onKeyDown, true);
    this.target.removeEventListener("keyup", this._onKeyUp, true);
    this.target.removeEventListener("blur", this._onBlur);
    this.doc?.removeEventListener?.("visibilitychange", this._onVisibilityChange);
  }

  /** What of the page takes the keys instead of the player: an open "window", a text "field" or "". */
  getPageFocus(target = this.doc?.activeElement) {
    if (this.doc?.querySelector?.("dialog[open]")) return "window";
    return isEditableTarget(target) ? "field" : "";
  }

  _isPageKey(e) {
    return Boolean(this.getPageFocus(e.target));
  }

  _onKeyDown(e) {
    if (!this.enabled || this._isPageKey(e)) return;

    // The game has focus: keep keys away from page shortcuts and the browser.
    e.stopPropagation();
    e.preventDefault();
    if (e.repeat) return;

    this.pressKey(e.code);
    // The player has left the device. Releasing Alt on its own focuses the browser menu.
    if (!this.enabled) this._swallowNextKeyUp(e.code);
  }

  /** A key goes down, also one of the keyboard on the screen (js/ui/common/screen_keyboard.js). */
  pressKey(code) {
    const { device } = this;
    // As in the game: chips would have to work off everything that was typed in the first tick after the pause
    if (this.isPaused() && !device?.isLeaveKey(code)) return;

    const keyName = codeToKeyName(code);
    if (keyName) this.playerWorld?.pressKey(this.player, keyName);

    if (device) {
      const result = device.handleKeyDown(code);
      if (result === "leave") {
        const { deviceWorld, deviceView } = this;
        device.playerDetach(deviceWorld);
        this._commitDevice(true, device, deviceWorld, deviceView);
      } else if (result) {
        this._commitDevice(false);
      }
    }
    this._afterInput();
  }

  releaseKey(code) {
    const keyName = codeToKeyName(code);
    if (keyName) this.playerWorld?.releaseKey(this.player, keyName);
    if (this.device?.handleKeyUp(code)) this._commitDevice(false);
    this._afterInput();
  }

  _onKeyUp(e) {
    if (!this.enabled) return;
    if (!this._isPageKey(e)) {
      e.stopPropagation();
      e.preventDefault();
    }
    this.releaseKey(e.code);
  }

  _onBlur() {
    this._releaseHeldKeys();
  }

  _onVisibilityChange() {
    if (this.doc?.visibilityState === "hidden") this._releaseHeldKeys();
  }

  _releaseHeldKeys() {
    let changed = Boolean(this.playerWorld?.releaseAllKeys(this.player));
    if (this.device?.releaseAllKeys()) {
      changed = true;
      this._commitDevice(false);
    }
    if (changed) this._afterInput();
  }

  _swallowNextKeyUp(code) {
    const target = this.target;
    const handler = (e) => {
      if (e.code !== code) return;
      target.removeEventListener("keyup", handler, true);
      e.preventDefault();
      e.stopPropagation();
    };
    target.addEventListener("keyup", handler, true);
  }

  // A focused button would be clicked by Space/Enter while playing.
  _blurFocusedButton() {
    const active = this.doc?.activeElement;
    if (active && String(active.tagName ?? "").toUpperCase() === "BUTTON") {
      active.blur?.();
    }
  }

  _afterInput() {
    this.onInput?.();
  }

  _commitDevice(stateChanged, entity = this.device, world = this.deviceWorld, view = this.deviceView) {
    world?.propagateWires?.();
    view?.refreshReadouts?.();
    if (stateChanged && view && entity && view.selectedId === entity.id && typeof view.onSelect === "function") {
      view.onSelect(entity);
    }
  }

  _notify() {
    for (const listener of Array.from(this.listeners)) listener(this);
  }
}
