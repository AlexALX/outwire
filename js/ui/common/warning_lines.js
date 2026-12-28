// js/ui/common/warning_lines.js
// The warnings of a program as lines that lead to their places, for the console and for the E2 window of the nodes page.

/**
 * @param {ReturnType<import("../editor/expression2/compiler_messages.js").listWarnings>} warnings
 * @param {(place: { file: string, line: number, column: number }) => void} goTo
 * @returns {HTMLElement[]}
 */
export function createWarningLines(warnings, goTo) {
  return warnings.map(({ text, place }) => {
    const line = document.createElement("div");
    line.textContent = text;
    if (!place) return line;
    line.className = "warning-line";
    line.tabIndex = 0;
    line.setAttribute("role", "link");
    line.addEventListener("click", () => {
      if (document.getSelection().isCollapsed) goTo(place); // or else the user has just selected a part of the text
    });
    line.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      goTo(place);
    });
    return line;
  });
}
