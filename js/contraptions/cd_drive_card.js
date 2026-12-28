import { DriveView } from "../libs/cd/drive_view.js";

/**
 * Picture of a CD drive on its card. It is drawn on animation frames, but only while
 * something moves, the cursor is over it, or the world has reported a change.
 */
export class CdDriveCard {
  constructor(el, drive, nodeView) {
    this.drive = drive;
    this.nodeView = nodeView;
    this.canvas = el.querySelector("canvas");
    this.statusEl = el.querySelector(".cd-drive-status");
    this.statusEl.append(document.createElement("b"), document.createElement("span"));
    this.coverEl = el.querySelector(".cd-drive-cover"); // its text is in the status too
    this.coverEl.append(document.createElement("strong"), document.createElement("b"), document.createElement("span"));
    this.view = new DriveView(this.canvas);
    this.frame = 0;
    this.drawn = "";

    this.canvas.addEventListener("pointermove", (e) => {
      // offsetX is in card pixels, so the zoom of the node editor does not matter
      this.view.hover = { x: e.offsetX, y: e.offsetY };
      this.canvas.style.cursor = this.view.pickSector(e.offsetX, e.offsetY) ? "pointer" : "";
      this.request();
    });
    this.canvas.addEventListener("click", (e) => {
      const spot = this.view.pickSector(e.offsetX, e.offsetY);
      if (spot) nodeView?.onEntityAction?.(this.drive.disc, { actionId: "openSector", payload: spot });
    });
    this.canvas.addEventListener("pointerleave", () => {
      this.view.hover = null;
      this.request();
    });
    this.resizeObserver = new ResizeObserver(() => this.request());
    this.resizeObserver.observe(this.canvas);
    this.request();
  }

  /** Called on every step of the world. */
  wake() {
    if (this.drive.isMoving() || this._getSignature() !== this.drawn) this.request();
  }

  request() {
    if (!this.frame) this.frame = requestAnimationFrame(() => this._draw());
  }

  /** Everything that changes the picture while nothing turns. */
  _getSignature() {
    const { disc, layout } = this.drive;
    const rays = layout.rays.map((ray) => [
      ray.pos,
      ray.getBeamMode(),
      ray.beam?.fraction,
      ray.command[3],
      ray.command[4]
    ]);
    return JSON.stringify([disc?.id, disc?.memoryRevision, rays, this.drive.getStatus()]);
  }

  _isOnScreen() {
    const box = this.canvas.getBoundingClientRect();
    return (
      box.width > 0 &&
      box.bottom > 0 &&
      box.right > 0 &&
      box.top < window.innerHeight &&
      box.left < window.innerWidth
    );
  }

  _draw() {
    this.frame = 0;
    if (!this.canvas.isConnected || !this._isOnScreen()) {
      this.drawn = "";
      return;
    }
    this.drawn = this._getSignature();
    // Sharp when the node editor is zoomed in, but without a redraw on every step
    const zoom = this.nodeView?.getZoom?.() ?? 1;
    const dpr = window.devicePixelRatio || 1;
    const sharp = Math.min(3, dpr * 2);
    const projection = this.view.draw(this.drive.getScene(), zoom > 1.3 ? sharp : Math.min(3, dpr), sharp);
    const [title, details] = this.drive.getStatus();
    const [titleEl, detailsEl] = this.statusEl.children;
    if (titleEl.textContent !== title) titleEl.textContent = title;
    if (detailsEl.textContent !== details) detailsEl.textContent = details;
    const cover = this._showCover(details);

    const height = projection?.height ?? 0;
    if (height !== this.height) {
      this.height = height;
      this.nodeView?._scheduleRedrawWires?.(); // the ports below have moved
    }
    if (this.drive.isMoving() || this.view.pending || cover?.isDone) this.request(); // it goes away while the circuit is paused too
  }

  _showCover(details) {
    const cover = this.drive.getCover();
    this.coverEl.classList.toggle("is-shown", Boolean(cover));
    if (!cover) return null; // it fades out as it was
    this.coverEl.classList.toggle("is-done", cover.isDone);
    const texts = [cover.sign, cover.title, cover.isDone ? details : "Goes into the drive"];
    [...this.coverEl.children].forEach((el, i) => {
      if (el.textContent !== texts[i]) el.textContent = texts[i];
    });
    return cover;
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
  }
}
