// js/ui/common/markup_view.js
// Shows texts of js/libs/text_markup.js. All of a text gets into the page as text, never as HTML. The styles are .markup in css/dialogs.css.

import { parseMarkup } from "../../libs/text_markup.js";
import { askLeave } from "./ask_modal.js";

function createElement({ tag, text, children = [], attrs = {} }) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.append(...(text === undefined ? [] : [text]), ...children.map(createElement));
  return el;
}

/** @param {HTMLElement} el gets the text instead of what is in it @param {string} source */
export function showMarkup(el, source) {
  el.replaceChildren(...parseMarkup(source).map(createElement));
}

/**
 * Asks before a link of such a text is opened, wherever on the page it is: somebody else may have written it.
 * @param {Document} doc
 */
export function guardLinks(doc) {
  let isAsking = false;
  const onClick = async (e) => {
    const link = e.button === 2 ? null : e.target.closest?.(".markup:not(.is-own) a[href]");
    if (!link) return;
    e.preventDefault();
    e.stopPropagation();
    if (isAsking) return;
    isAsking = true;
    try {
      const { href } = link;
      if (await askLeave(href)) window.open(href, "_blank", "noopener,noreferrer");
    } finally {
      isAsking = false;
    }
  };
  doc.addEventListener("click", onClick, true);
  doc.addEventListener("auxclick", onClick, true); // the middle button
}
