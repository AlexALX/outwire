// js/ui/editor/page/starfall_page.js
// editor.html is written for E2. This makes the page for Starfall of it, before anything else looks at it.

import { getEditorPage } from "../../common/passed_code.js";

const E2_OUTPUTS = ["vars", "tokens", "ast"];

export function showStarfallPage() {
  const find = (id) => document.getElementById(id);
  const describe = (el, hint, label) => {
    el.dataset.hint = hint;
    el.setAttribute("aria-label", label);
  };
  document.body.dataset.language = "starfall"; // colors, see page.css
  document.title = "Starfall Editor - Outwire";
  const brand = document.querySelector(".toolbar-brand button");
  brand.setAttribute("aria-label", "Starfall Editor: about this page");
  brand.querySelector("b").textContent = "Starfall Editor";
  describe(find("helperBtn"), "All functions of Starfall, with descriptions", "Starfall Helper");
  const link = find("languageLink");
  link.href = getEditorPage("expression2");
  describe(link, "E2 code editor", "E2 code editor");
  link.querySelector(".toolbar-label").textContent = "E2";
  for (const name of E2_OUTPUTS) document.querySelectorAll(`[data-output-tab=${name}], [data-output-view=${name}]`).forEach((el) => el.remove());
}
