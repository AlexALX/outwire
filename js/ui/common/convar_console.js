// js/ui/common/convar_console.js
// The console of a page: runs the commands that are typed there and shows what they answer.

import { ConsoleSuggestions } from "./console_suggestions.js";
import { InputHistory } from "./input_history.js";

/** @param {{ log: import("./console_log.js").ConsoleLog }} options and the elements of the page */
export function attachConVarConsole({ form, input, log, convars }) {
  convars.registerCommand("clear", () => log.clear(), { isForUser: true });
  // The world begins anew with the page. What is saved in the browser stays, as the files in the game do
  convars.registerCommand("restart", () => window.location.reload(), { isForUser: true });
  const suggestions = new ConsoleSuggestions({ input, convars });
  const history = new InputHistory(input, () => suggestions.close());

  input.addEventListener("keydown", (event) => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (suggestions.handleKey(event) || history.handleKey(event)) event.preventDefault();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    suggestions.close();
    const command = input.value.trim();
    if (!command) return;

    history.add(command);

    log.add({ className: "convar-console-command", text: `> ${command}` });
    try {
      const text = convars.executeCommand(command);
      if (text) log.add({ className: "convar-console-result", text });
    } catch (error) {
      log.add({ className: "convar-console-result convar-console-error", text: error?.message || String(error) });
    }
    input.value = "";
    input.focus();
  });
}
