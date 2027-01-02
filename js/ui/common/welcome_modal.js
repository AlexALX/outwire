// js/ui/common/welcome_modal.js
// The window that greets visitors: that this is a beta version, what the project is and is not, and where to report problems.
// After it those who were here before see what is new, see news_modal.js.

import { drawLink, PROJECT } from "./about_modal.js";
import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "./dialog.js";
import { getUnseenNews, loadNews, showNews } from "./news_modal.js";
import { SavedSettings } from "./saved_settings.js";

const KIND = Object.freeze({
  storageKey: "e2js.welcome", // the same for all pages
  defaults: {
    hidden: false, // the visitor does not want to see it any more
    news: "" // the newest version in CHANGELOG.md that the visitor knows, "": not here before
  }
});

const POINTS = [
  "Use an editor for E2 and Starfall with suggestions, descriptions of all functions, a console and a chat",
  "Wire chips, gates, screens, keyboards, drives and more into circuits",
  "Take AdvDupe2 files from the game, change them here and export them again"
];

const TEMPLATE = `
  ${drawHeader({ icon: "message", title: `Welcome to ${PROJECT.name}`, note: "Beta test" })}
  <div class="window-form">
    <p class="leave-warning">This is a beta version: something may be broken, missing or change later. Save important work as files too.</p>
    <p class="window-text">The main goal is to run <a href="${PROJECT.purpose.href}" target="_blank" rel="noopener noreferrer">ALX PC</a>
      and its system <strong>ALX OS</strong>, a computer made of Expression 2 chips, right in the browser. To try it, open "Full PC" from
      "Blueprints" in Outwire Nodes.</p>
    <p class="window-text">You can also write, edit and run your own <strong>E2 and Starfall scripts</strong> right in the browser, without the game.</p>
    <p class="window-text">This is <strong>not</strong> an emulator of Garry's Mod and will not become one. Only parts of Wiremod and StarfallEx work here.
      ${PROJECT.limits}</p>
    <section class="about-project">
      <h3>What you can do</h3>
      <ul class="about-points">${POINTS.map((point) => `<li>${point}</li>`).join("")}</ul>
      <div class="about-links">
        ${PROJECT.links.map(drawLink).join("")}
      </div>
    </section>
  </div>
  <footer class="window-footer welcome-footer">
    <label class="window-switch"><input type="checkbox" name="hide" /><span>Do not show again</span></label>
    <button type="button" class="primary" data-close="">Got It</button>
  </footer>`;

async function showWelcome(settings) {
  const dialog = createDialog("window about-modal", `Welcome to ${PROJECT.name}`, TEMPLATE);
  closeOnBackdrop(dialog);
  const closed = openDialog(dialog);
  dialog.querySelector(".window-footer button").focus({ preventScroll: true });
  await closed;
  settings.set({ hidden: dialog.querySelector("[name=hide]").checked });
  dialog.remove();
}

/** When a page opens: the welcome until it is switched off, and after it the news for those who were here before. */
export async function greetVisitor() {
  const settings = new SavedSettings(KIND);
  const loading = loadNews(), lastNews = settings.get("news");
  if (!settings.get("hidden")) await showWelcome(settings);
  const entries = await loading;
  const unseen = lastNews ? getUnseenNews(entries, lastNews) : []; // all of it is new for a new visitor, so nothing is
  if (unseen.length) await showNews(unseen);
  if (entries.length) settings.set({ news: entries[0].version });
}
