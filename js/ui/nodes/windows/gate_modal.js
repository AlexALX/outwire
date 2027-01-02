// js/ui/nodes/windows/gate_modal.js
// Window "Choose a Gate": all gates by groups, with a search.

import { DEFAULT_GATE } from "../../../entities/gmod_wire_gate.js";
import { findGates, GATE_GROUPS, getGate } from "../../../wire/gates/index.js";
import { getTypeName } from "../../../wire/types.js";
import { createDialog, drawHeader, openDialog } from "../../common/dialog.js";
import { drawIcon } from "../../common/icons.js";
import { isTouchScreen } from "../../common/keyboard_shortcuts.js";
import { escapeHtml } from "../../common/escape_html.js";

const PAGE = 8; // gates that Page Up and Page Down skip

const SEARCH = `
  <label class="search-field gate-search">${drawIcon("search")}
    <input type="search" placeholder="Search all gates" autocomplete="off" spellcheck="false" role="combobox"
      aria-label="Search all gates" aria-expanded="true" aria-controls="gateList" aria-autocomplete="list" />
  </label>`;

const TEMPLATE = `
  ${drawHeader({ icon: "gate", title: "Choose a Gate", tone: "logic", content: SEARCH })}
  <div class="window-body gate-modal-body">
    <div class="gate-groups" role="group" aria-label="Groups"></div>
    <div class="gate-list" id="gateList" role="listbox" aria-label="Gates"></div>
  </div>
  <footer class="window-footer">
    <span class="window-message is-info" role="status"></span>
    <button type="button" data-close="">Cancel</button>
    <button type="button" class="primary" data-close="apply"></button>
  </footer>
`;

/** "A, B, Vec: vector", numbers without their type. */
const describePorts = (types) =>
  Object.entries(types).map(([name, type]) => (type === "n" ? name : `${name}: ${getTypeName(type)}`)).join(", ");

function renderGate({ id, group, name, description, limit, inputs, outputs, out = "n" }, withGroup) {
  const ports = [describePorts(inputs), describePorts(outputs ?? { Out: out })].filter(Boolean).join(" → ");
  return `
    <div class="gate-option" role="option" id="gate-${escapeHtml(id)}" data-gate="${escapeHtml(id)}">
      <strong>${escapeHtml(name)}</strong>
      ${withGroup ? `<small>${escapeHtml(group)}</small>` : ""}
      <span class="gate-ports">${escapeHtml(ports)}</span>
      ${description ? `<span class="gate-description">${escapeHtml(description)}</span>` : ""}
      ${limit ? `<span class="gate-limit">${escapeHtml(limit)}</span>` : ""}
    </div>`;
}

export function createGateModal() {
  let ui = null;
  let last = DEFAULT_GATE; // what the user has chosen the last time
  let group = ""; // the one in the list, "": all of them, as in a search
  let action = null; // the gate that is marked
  let shown = []; // ids of the gates in the list

  /** Marks a gate of the list, null: none. */
  const mark = (id) => {
    action = id;
    for (const option of ui.list.children) option.setAttribute("aria-selected", String(option.dataset.gate === id));
    const option = ui.list.querySelector("[aria-selected=true]");
    if (option) ui.search.setAttribute("aria-activedescendant", option.id);
    else ui.search.removeAttribute("aria-activedescendant");
    option?.scrollIntoView({ block: "nearest" });
    ui.apply.disabled = !option;
  };

  /** Shows the gates of the group or those that the search finds, and marks one of them. */
  const update = (marked) => {
    const text = ui.search.value.trim();
    if (text) group = "";
    const gates = findGates(text).filter((gate) => !group || gate.group === group);
    shown = gates.map(({ id }) => id);
    ui.list.innerHTML = gates.map((gate) => renderGate(gate, !group)).join("");
    ui.list.scrollTop = 0;
    for (const button of ui.groups.children) button.setAttribute("aria-pressed", String(button.dataset.group === group));
    ui.message.textContent = text ? `${gates.length || "No"} ${gates.length === 1 ? "gate" : "gates"} found` : "";
    mark(shown.includes(marked) ? marked : shown[0] ?? null);
  };

  const showGroup = (name) => {
    group = name;
    ui.search.value = "";
    update(action);
    (isTouchScreen() ? ui.apply : ui.search).focus();
  };

  const build = () => {
    const dialog = createDialog("window gate-modal", "Choose a Gate", TEMPLATE);
    const find = (selector) => dialog.querySelector(selector);
    ui = {
      dialog,
      search: find(".gate-search input"),
      groups: find(".gate-groups"),
      list: find(".gate-list"),
      message: find(".window-message"),
      apply: find("[data-close=apply]")
    };
    const all = findGates().length;
    ui.groups.innerHTML = [["", "All", all], ...Object.entries(GATE_GROUPS).map(([name, gates]) => [name, name, Object.keys(gates).length])]
      .map(([value, label, count]) =>
        `<button type="button" data-group="${escapeHtml(value)}">${escapeHtml(label)} <small>${count}</small></button>`)
      .join("");

    ui.groups.addEventListener("click", (e) => {
      const button = e.target.closest("[data-group]");
      if (button) showGroup(button.dataset.group);
    });
    ui.list.addEventListener("mousedown", (e) => e.preventDefault()); // the search keeps the focus
    ui.list.addEventListener("click", (e) => {
      const option = e.target.closest("[data-gate]");
      if (option) mark(option.dataset.gate);
    });
    ui.list.addEventListener("dblclick", (e) => {
      if (e.target.closest("[data-gate]")) dialog.close("apply");
    });
    ui.search.addEventListener("input", () => update());
    ui.search.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (action) dialog.close("apply");
        return;
      }
      const step = { ArrowDown: 1, ArrowUp: -1, PageDown: PAGE, PageUp: -PAGE }[e.key];
      if (!step || !shown.length) return;
      e.preventDefault();
      mark(shown[Math.max(0, Math.min(shown.length - 1, shown.indexOf(action) + step))]);
    });
  };

  return {
    /**
     * @param {string|null} [current] the gate of a node, null: the window is for a new node and begins with the last
     *   choice
     * @returns {Promise<string|null>} id of the gate that the user has chosen
     */
    async open(current = null) {
      if (!ui) build();
      const gate = getGate(current) ?? getGate(last);
      group = gate.group;
      ui.search.value = "";
      ui.apply.textContent = current === null ? "Spawn" : "Apply";
      const closed = openDialog(ui.dialog);
      update(gate.id); // when it is open, so that it can scroll to the gate
      (isTouchScreen() ? ui.apply : ui.search).focus();
      if ((await closed) !== "apply") return null;
      last = action;
      return action;
    }
  };
}
