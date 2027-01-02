// js/ui/editor/page/output_panel.js
// The panel beside or below the code: its tabs.

import { NewsMarks } from "../../common/news_marks.js";
import { attachSidePane } from "../../common/side_pane.js";

/**
 * @param {object} options
 * @param {HTMLElement} options.el
 * @param {HTMLElement} options.button of the toolbar, shows and hides the panel
 * @param {import("./view_settings.js").ViewSettings} options.settings
 * @param {(tab: string) => void} options.onShow its content can be seen again
 */
export function createOutputPanel({ el, button, settings, onShow }) {
  const tabs = [...el.querySelectorAll("[data-output-tab]")];
  const views = new Map([...el.querySelectorAll("[data-output-view]")].map((view) => [view.dataset.outputView, view]));
  /** The pages for both languages have the same settings, but not the same tabs. */
  const getTab = () => (views.has(settings.get("outputTab")) ? settings.get("outputTab") : "console");
  const isShown = (tab) => settings.get("output") && getTab() === tab;
  const news = new NewsMarks({ tabs, button, isShown, isOpen: () => settings.get("output") });

  attachSidePane({ el, settings, width: "outputWidth", height: "outputHeight" });
  settings.watch((changes) => {
    if (!("outputTab" in changes || "output" in changes)) return;
    const tab = getTab();
    for (const btn of tabs) btn.setAttribute("aria-selected", String(btn.dataset.outputTab === tab));
    for (const [id, view] of views) view.hidden = id !== tab;
    el.dataset.tab = tab;
    news.update();
    if (isShown(tab)) onShow(tab);
  });
  for (const btn of tabs) btn.onclick = () => settings.set({ outputTab: btn.dataset.outputTab });

  return {
    isShown,

    show(tab) {
      settings.set({ output: true, outputTab: tab });
    },

    /** Something new is in this tab, see news_marks.js. */
    mark: (tab) => news.mark(tab)
  };
}
