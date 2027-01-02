// js/ui/common/about_modal.js
// The window behind the name of a page in its toolbar: what the page is for, and what the project is.

import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "./dialog.js";
import { drawIcon } from "./icons.js";
import { loadNews, showNews } from "./news_modal.js";

/** What each page is for. tone: see drawHeader(), points: what can be done there */
export const PAGES = {
  editor: {
    title: "E2 Editor",
    icon: "chip",
    tone: "e2",
    note: "Write and run Expression 2 code",
    text: "An editor for Expression 2, the language of Wiremod chips in Garry's Mod. The code runs right here in the browser, without the game.",
    points: [
      "Run one chip and see its console, chat, variables and errors",
      "Look up functions in the E2 Helper, with suggestions while you type",
      "Take codes out of AdvDupe2 files, and put changed ones back"
    ]
  },
  starfall: { // the page of the editor too, for another language
    title: "Starfall Editor",
    icon: "chip",
    tone: "starfall",
    note: "Write and run Starfall code",
    text: "An editor for Starfall, the Lua of the StarfallEx addon for Garry's Mod. The original code of StarfallEx runs the chips right here in the browser, without the game.",
    points: [
      "Run one chip and see its console, chat and errors",
      "Look up functions in the Starfall Helper, with suggestions while you type",
      "Link chips to screens and HUDs on the page \"Outwire Nodes\", which shows what they draw"
    ]
  },
  nodes: {
    title: "Outwire Nodes",
    icon: "logo",
    tone: "logic",
    note: "Build circuits of chips and components",
    text: "A canvas for circuits of Wiremod and StarfallEx: put E2 and Starfall chips, gates, screens, buttons, drives and other components on it, wire them together and see them work.",
    points: [
      "Watch the values on ports and wires while the circuit runs",
      "Save circuits and parts of them as blueprints",
      "Open AdvDupe2 files of the game as circuits, and export them again"
    ]
  },
  tests: {
    title: "E2 Tests",
    icon: "flask",
    tone: "screen",
    note: "Check that E2 works as in the game",
    text: "A page for the development of this project. It runs scripts that compare the language and its functions with what Wiremod does.",
    points: [
      "Run all tests, one folder or a single one",
      "Read the source of a test beside its result, or open it in the editor",
      "Run the unit tests too, if the page comes from the local server"
    ]
  }
};

/** What the project says about itself. A link without href is not there yet and cannot be clicked. */
export const PROJECT = {
  name: "Outwire",
  text: "Expression 2 (E2JS) and other parts of Wiremod, rewritten in JavaScript for the browser. Starfall chips run the original Lua code of StarfallEx.",
  limits: "Not all functions of E2 and Starfall are available: only the chips and their components are here, not the game around them. There is no physics or damage, and there are no vehicles, NPCs, bots or other players.",
  links: [
    { icon: "code", title: "Project", note: "Source code", href: "https://github.com/AlexALX/outwire" },
    { icon: "chat", title: "Report an Issue", note: "Bugs and proposals", href: "https://github.com/AlexALX/outwire/issues" }
  ],
  author: { icon: "user", title: "Made by AlexALX", note: "© 2026", href: "https://github.com/AlexALX" },
  purpose: { icon: "board", title: "ALX PC and ALX OS", note: "A computer made of E2 chips, and its system", href: "https://github.com/AlexALX/wiremod_e2_os" },
  originals: [
    { icon: "chip", title: "Wiremod", note: "Expression 2 and parts", href: "https://github.com/wiremod/wire" },
    { icon: "code", title: "StarfallEx", note: "Starfall chips", href: "https://github.com/thegrb93/StarfallEx" }
  ],
  duplicator: { icon: "package", title: "AdvDupe2", note: "Advanced Duplicator 2", href: "https://github.com/wiremod/advdupe2" },
  disclaimer: "This is an unofficial fan project. It is not affiliated with or endorsed by Facepunch Studios or Garry's Mod."
};

/** @returns {string} HTML of a link of PROJECT, for .about-links */
export function drawLink({ icon, title, note, href }) {
  const content = `${drawIcon(icon)}<span><strong>${title}</strong><small>${href ? note : `${note}, link coming soon`}</small></span>`;
  return href
    ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${content}${drawIcon("external")}</a>`
    : `<div class="is-missing">${content}</div>`;
}

/** @param {keyof typeof PAGES} id @returns {string} HTML of the window */
export function drawAbout(id) {
  const { title, icon, tone, note, text, points } = PAGES[id];
  return `
    ${drawHeader({ icon, title, note, tone })}
    <div class="window-form">
      <p class="window-text">${text}</p>
      <ul class="about-points">${points.map((point) => `<li>${point}</li>`).join("")}</ul>
      <section class="about-project">
        <h3>About ${PROJECT.name} <small data-version></small></h3>
        <p class="window-text">${PROJECT.text}</p>
        <p class="window-text">${PROJECT.limits}</p>
        <div class="about-links">${PROJECT.links.map(drawLink).join("")}</div>
        <div class="about-links">${drawLink(PROJECT.author)}</div>
        <h4>Made to run</h4>
        <div class="about-links">${drawLink(PROJECT.purpose)}</div>
        <h4>Based on</h4>
        <div class="about-links">${PROJECT.originals.map(drawLink).join("")}</div>
        <div class="about-links">${drawLink(PROJECT.duplicator)}</div>
        <p class="window-note">${PROJECT.disclaimer}</p>
      </section>
    </div>
    <footer class="window-footer"><button type="button" data-news>What's New</button><button type="button" class="primary" data-close="">Close</button></footer>`;
}

/** @param {string} text what is in ver.txt @returns {string} its first line as the page shows it, "" if there is none */
export function formatVersion(text) {
  const version = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/)[0].trim();
  return /^\d/.test(version) ? `v${version}` : version;
}

/** The version is only in ver.txt beside the pages. Without the file the window just does not have it. */
async function showVersion(el) {
  try {
    const res = await fetch("./ver.txt", { cache: "no-cache" });
    if (res.ok) el.textContent = formatVersion(await res.text());
  } catch {
    // no connection: what is shown stays
  }
}

/** Every element with data-about opens the window: the name of the page, and a line of the menu "View". @param {keyof typeof PAGES} id */
export function attachAbout(id) {
  let dialog = null;
  document.addEventListener("click", (e) => {
    if (!e.target.closest?.("[data-about]")) return;
    if (!dialog) {
      dialog = createDialog("window about-modal", `About ${PAGES[id].title}`, drawAbout(id));
      closeOnBackdrop(dialog);
      dialog.querySelector("[data-news]").onclick = async () => showNews(await loadNews());
    }
    if (dialog.open) return;
    openDialog(dialog);
    showVersion(dialog.querySelector("[data-version]"));
    dialog.querySelector(".window-footer .primary").focus({ preventScroll: true });
    dialog.querySelector(".window-form").scrollTop = 0;
  });
}
