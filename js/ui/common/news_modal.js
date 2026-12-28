// js/ui/common/news_modal.js
// The window "What's New" with the versions of CHANGELOG.md. Those who were here before see once what is new since then, see
// welcome_modal.js, and the window "About" has a button for all of them.

import { closeOnBackdrop, createDialog, drawHeader, openDialog } from "./dialog.js";
import { showMarkup } from "./markup_view.js";

/** @typedef {{ version: string, title: string, text: string }} NewsEntry title: the whole heading, text: see js/libs/text_markup.js */

const TITLE = "What's New";
const TEMPLATE = `
  ${drawHeader({ icon: "message", title: TITLE })}
  <div class="window-form news-list" tabindex="0"></div>
  <footer class="window-footer"><button type="button" class="primary" data-close="">Close</button></footer>`;

/** Each "## 1.2.0 - some words" starts a version, what is above the first one is left out. @returns {NewsEntry[]} in the order of the file */
export function parseNews(source) {
  return source.replaceAll("\r\n", "\n").split(/^##[ \t]+(?=\S)/m).slice(1).map((part) => {
    const [heading, ...lines] = part.split("\n");
    const title = heading.trim();
    return { version: title.split(/\s/)[0].replace(/^v(?=\d)/, ""), title, text: lines.join("\n").trim() };
  });
}

/** What stands above the version that somebody has seen; only the newest if that one is not in the list any more. @param {NewsEntry[]} entries */
export function getUnseenNews(entries, seen) {
  const index = entries.findIndex(({ version }) => version === seen);
  return entries.slice(0, index < 0 ? 1 : index);
}

/** It never fails. @returns {Promise<NewsEntry[]>} the newest first, empty: there are none or no connection */
export async function loadNews() {
  try {
    const res = await fetch("./CHANGELOG.md", { cache: "no-cache" });
    return res.ok ? parseNews(await res.text()) : [];
  } catch {
    return [];
  }
}

/** Resolves when it is closed. @param {NewsEntry[]} entries */
export async function showNews(entries) {
  const dialog = createDialog("window about-modal", TITLE, TEMPLATE);
  closeOnBackdrop(dialog);
  const listEl = dialog.querySelector(".news-list");
  for (const { title, text } of entries) {
    const headingEl = document.createElement("h3"), textEl = document.createElement("div");
    headingEl.textContent = title;
    textEl.className = "markup is-own"; // is-own: links of the project itself, see guardLinks()
    showMarkup(textEl, text);
    listEl.append(headingEl, textEl);
  }
  if (!entries.length) listEl.textContent = "The list of changes could not be loaded.";
  const closed = openDialog(dialog);
  dialog.querySelector(".window-footer button").focus({ preventScroll: true });
  await closed;
  dialog.remove();
}
