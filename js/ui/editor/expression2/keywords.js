// js/ui/editor/expression2/keywords.js
// The words of the language itself, for the highlighter and for the suggestions.

export const KEYWORDS = new Set([
  "if", "elseif", "else", "while", "for", "foreach", "switch", "case", "default",
  "break", "continue", "return", "local", "let", "const", "try", "catch", "do",
  "function", "event"
]);

export const DIRECTIVES = {
  "@name": "FULL",
  "@model": "FULL",
  "@inputs": "VARS",
  "@outputs": "VARS",
  "@persist": "VARS",
  "@trigger": "PARTIAL",
  "@autoupdate": "PARTIAL",
  "@strict": "PARTIAL"
};

// Preprocessor commands handled by PreProcessor.PP_* (js/expression2/base/preprocessor.js)
export const PP_COMMANDS = new Set(["ifdef", "ifndef", "else", "endif", "error", "warning"]);
