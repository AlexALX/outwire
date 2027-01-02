// js/ui/editor/page/page_frame.js
// Everything around the code: the panels, the menu "View" and the keys that show and hide them.

import { attachE2Switch, getE2Switch } from "../../common/e2_mode.js";
import { fillIcons } from "../../common/icons.js";
import { getPlainKey, getShortcutKey, isConsoleKey, isHelperKey } from "../../common/keyboard_shortcuts.js";
import { NARROW } from "../../common/side_pane.js";
import { attachToolbarOverflow } from "../../common/toolbar_overflow.js";
import { createViewMenu } from "../../common/view_menu.js";
import { createLibraryPanel } from "../files/library_panel.js";
import { attachDupeButton } from "../../common/dupe_button.js";
import { createOutputPanel } from "./output_panel.js";
import { createStatusLine } from "./status_line.js";
import { ViewSettings } from "./view_settings.js";

const SHOWN = ["library", "below", "status"]; // switches that page.css knows as data-...
const SWITCHES = [
  { id: "library", title: "Files", key: "L" },
  { id: "output", title: "Console, chat and more", key: "`" },
  { id: "below", title: "Below the code", note: "Or else it is beside it" },
  { id: "status", title: "Status line" }
];

/**
 * @param {object} options
 * @param {object} options.actions what the user can do: run(), save(), saveAs(), showHelper(), openFile(path), removeFile(path), compareFile(path),
 *   showUpdates(), exportDupe()
 * @param {import("../files/code_files.js").CodeFiles} options.files
 * @param {import("../files/kept_dupe.js").KeptDupe} options.keptDupe
 * @param {(tab: string) => void} options.onShowOutput see createOutputPanel()
 * @param {() => object} options.getStatus see drawStatus()
 * @param {(what: string) => void} options.onShowProblem see createStatusLine()
 * @param {(what: string) => string} options.getProblemText see createStatusLine()
 * @param {import("../../common/e2_mode.js").E2Mode|null} options.e2Mode only the page for E2 has it
 */
export function createPageFrame({ actions, files, keptDupe, onShowOutput, getStatus, onShowProblem, getProblemText, e2Mode }) {
  const find = (id) => document.getElementById(id);
  fillIcons(document.body);
  const settings = new ViewSettings();
  const libraryBtn = find("toggleLibraryBtn"), outputBtn = find("toggleOutputBtn"), viewBtn = find("viewMenuBtn");
  const narrow = window.matchMedia(NARROW);

  if (narrow.matches) settings.set({ library: false });
  settings.watch(() => {
    const { dataset } = document.body;
    for (const key of SHOWN) dataset[key] = String(settings.get(key));
    dataset.side = String(settings.get("output"));
    dataset.uiText = settings.get("uiText");
    dataset.codeText = settings.get("codeText");
    libraryBtn.setAttribute("aria-pressed", dataset.library);
    outputBtn.setAttribute("aria-pressed", dataset.side);
  });

  const library = createLibraryPanel({
    el: find("library"),
    settings,
    files,
    openFile: (path) => {
      if (narrow.matches) settings.set({ library: false });
      actions.openFile(path);
    },
    removeFile: actions.removeFile,
    compareFile: actions.compareFile,
    showUpdates: actions.showUpdates,
    keptDupe,
    exportDupe: actions.exportDupe
  });
  const output = createOutputPanel({ el: find("output"), button: outputBtn, settings, onShow: onShowOutput });
  const status = createStatusLine({ el: find("statusInfo"), getState: getStatus, onShow: onShowProblem, getText: getProblemText, e2Mode });
  const menu = createViewMenu({
    button: viewBtn,
    settings,
    switches: e2Mode ? [...SWITCHES, null, getE2Switch(e2Mode)] : SWITCHES,
    texts: { uiText: "Interface text", codeText: "Code text" },
    isOn: (id) => (id === "originalE2" ? e2Mode.isOriginal : settings.get(id)),
    onToggle: (id) => (id === "originalE2" ? e2Mode.choose() : settings.toggle(id))
  });
  if (e2Mode) attachE2Switch(menu, e2Mode);
  const toolbar = document.querySelector(".toolbar");
  toolbar.after(menu.el); // the next one after its button for the keyboard
  const updateToolbar = attachToolbarOverflow(toolbar);
  attachDupeButton({
    button: find("keptDupeBtn"),
    getDupe: () => keptDupe.current,
    watch: (fn) => keptDupe.subscribe(fn),
    exportDupe: actions.exportDupe,
    forgetDupe: () => keptDupe.clear(),
    onResize: updateToolbar
  });

  libraryBtn.onclick = () => settings.toggle("library");
  find("helperBtn").onclick = actions.showHelper;
  outputBtn.onclick = find("closeOutputBtn").onclick = () => settings.toggle("output");
  find("moveOutputBtn").onclick = () => settings.toggle("below");

  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
    const run = (action) => {
      e.preventDefault();
      if (!e.repeat) action();
    };
    if (isHelperKey(e)) run(actions.showHelper);
    else if (e.ctrlKey || e.metaKey) {
      if (e.key === "Enter") run(actions.run);
      else if (getShortcutKey(e) === "s" && !e.altKey) run(e.shiftKey ? actions.saveAs : actions.save);
    } else if (isConsoleKey(e, document.activeElement)) run(() => settings.toggle("output"));
    else if (getPlainKey(e, document.activeElement) === "l") run(() => settings.toggle("library"));
  });

  return { library, output, status, updateToolbar };
}
