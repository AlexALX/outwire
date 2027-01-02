// js/entities/screen_entity.js
import { BaseEntity } from "./base_entity.js";
import { withOriginalClass } from "./original_class.js";

/** A screen that the original code of Wiremod can take over, see js/wiremod/lua_screen.js: then its class in Lua draws the picture on its card. */
export class ScreenEntity extends withOriginalClass(BaseEntity) {
  #canvas = null; // on the card, while Lua draws
  #isPainted = false;

  /** The same as `original`. @type {import("../wiremod/lua_screen.js").LuaScreen|null} */
  get luaScreen() {
    return this.original;
  }

  onOriginal(screen) {
    this.#isPainted = false;
    this.onLuaScreen(screen);
  }

  /** For subclasses, see onOriginal(). */
  onLuaScreen(_screen) {}

  /** Where Lua draws now, the page calls paintLuaPicture() in each frame that somebody sees it. */
  get luaCanvas() {
    return this.luaScreen && this.#canvas;
  }

  /** What renderCardPreview() gives while Lua draws. */
  renderLuaPicture(className) {
    return {
      tag: "canvas",
      className,
      previewKey: "lua",
      mount: (el) => {
        this.#canvas = el;
        this.#isPainted = false;
        this.paintLuaPicture();
      }
    };
  }

  paintLuaPicture() {
    if (!this.luaScreen || !this.#canvas?.isConnected) return;
    if (this.#isPainted && !this.luaScreen.isChanged) return;
    this.luaScreen.draw(this.#canvas);
    this.#isPainted = true;
  }

  destroy(world) {
    this.#canvas = null;
    super.destroy(world);
  }
}
