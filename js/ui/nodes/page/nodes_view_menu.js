// js/ui/nodes/page/nodes_view_menu.js
// The menu "View": ready-made layouts, what the page shows and how big its text is.

import { attachE2Switch, getE2Switch } from "../../common/e2_mode.js";
import { createViewMenu } from "../../common/view_menu.js";
import { PRESETS } from "./view_settings.js";

const SWITCHES = [
  { id: "library", title: "Library and nodes", key: "L" },
  { id: "map", title: "Map", key: "M" },
  { id: "inspector", title: "Inspector", key: "I" },
  { id: "status", title: "Status line" },
  null,
  { id: "chat", title: "Chat and console", key: "`" },
  { id: "docked", title: "Chat below the canvas", note: "Or else it is a window" },
  null,
  { id: "names", title: "Names when zoomed out", note: "Below 30 %, instead of the ports" }
];

/**
 * @param {object} options
 * @param {HTMLElement} options.button
 * @param {import("./view_settings.js").ViewSettings} options.settings
 * @param {object} options.chat from createChatWindow()
 * @param {import("../../common/e2_mode.js").E2Mode} options.e2Mode
 */
export function createNodesViewMenu({ button, settings, chat, e2Mode }) {
  const { el, update } = createViewMenu({
    button,
    settings,
    switches: [...SWITCHES, getE2Switch(e2Mode)],
    texts: { uiText: "Interface text", cardText: "Node text" },
    head: `
      <div class="segments" role="group" aria-label="Layout">
        ${Object.entries(PRESETS).map(([id, { title }]) => `<button type="button" data-preset="${id}">${title}</button>`).join("")}
      </div>
      <hr />`,
    isOn: (id) => (id === "chat" ? chat.state.open : id === "docked" ? chat.state.docked : id === "originalE2" ? e2Mode.isOriginal : settings.get(id)),
    onToggle: (id) => {
      if (id === "chat") chat.toggle();
      else if (id === "docked") chat.setDocked(!chat.state.docked);
      else if (id === "originalE2") e2Mode.choose();
      else settings.toggle(id);
    }
  });

  const updatePresets = () => {
    for (const btn of el.querySelectorAll("[data-preset]")) {
      const { view, docked } = PRESETS[btn.dataset.preset];
      btn.setAttribute("aria-pressed", String(settings.matches(view) && chat.state.docked === docked));
    }
  };
  settings.watch(updatePresets);
  attachE2Switch({ el, update }, e2Mode);
  chat.watch(() => {
    update();
    updatePresets();
  });
  el.addEventListener("click", (e) => {
    const { preset } = e.target.closest("[data-preset]")?.dataset ?? {};
    if (!preset) return;
    settings.set(PRESETS[preset].view);
    chat.setLayout(PRESETS[preset].docked);
  });

  return { el };
}
