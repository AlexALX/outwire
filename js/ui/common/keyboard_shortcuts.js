/** Is the shortcut of a node meant by who has clicked here: on the canvas, or on what adds, shows and changes nodes? */
export function isNodeCanvasTarget(target) {
  return Boolean(target?.closest?.("#rete, #inspector, #inspectorGrip, .inspector-bar, #selectionBar, #library, #canvasTools, #scene, .palette, .node-menu"));
}

// Returns the lowercase shortcut letter for an event, independent of keyboard layout.
// On non-Latin layouts (e.g. Cyrillic) event.key is a non-Latin character, so fall back
// to the physical key from event.code ("KeyC" -> "c").
export function getShortcutKey(event) {
  const key = String(event?.key ?? "").toLowerCase();
  if (/^[a-z]$/.test(key)) return key;
  const match = /^Key([A-Z])$/.exec(String(event?.code ?? ""));
  return match ? match[1].toLowerCase() : key;
}

/** Is this a key that opens the E2 Helper? Ctrl+Q is the one of the game, but some browsers close with it. */
export const isHelperKey = (event) => event.key === "F1" || (event.ctrlKey && !event.shiftKey && !event.altKey && getShortcutKey(event) === "q");

/** How far an arrow key moves something: Shift makes it faster, Ctrl is for small steps. The same everywhere. */
export const getArrowStep = ({ ctrlKey, shiftKey }, { usual, fast, fine }) => (ctrlKey ? fine : shiftKey ? fast : usual);

const INPUTS_WITHOUT_TEXT = new Set(["button", "checkbox", "color", "file", "radio", "range", "reset", "submit"]);

function isTextField(el) {
  const tagName = String(el?.tagName ?? "").toUpperCase();
  if (tagName === "INPUT") return !INPUTS_WITHOUT_TEXT.has(el.type);
  return tagName === "TEXTAREA" || Boolean(el?.isContentEditable);
}

/**
 * Is this the key that opens and closes the console in the game? It is the one left of "1", with every layout.
 * In a text field, those of the chat and the console too, it types what is on it.
 */
export function isConsoleKey(event, activeElement) {
  if (event.code !== "Backquote" || event.ctrlKey || event.altKey || event.metaKey) return false;
  return !isTextField(activeElement);
}

/** The lowercase name of a key that does something by itself, "": it types something, or another key is held with it. */
export function getPlainKey(event, activeElement) {
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return "";
  if (isTextField(activeElement) || String(activeElement?.tagName ?? "").toUpperCase() === "SELECT") return "";
  return getShortcutKey(event);
}

export function shouldHandleNodeShortcuts(
  event,
  { canvasFocused, activeElement, hasTextSelection = false } = {}
) {
  if (!canvasFocused || event.defaultPrevented) return false;

  const target = activeElement ?? event.target;
  const tagName = String(target?.tagName ?? "").toUpperCase();
  if (
    isTextField(target) ||
    tagName === "SELECT" ||
    target?.closest?.('[contenteditable="true"], [role="textbox"]')
  ) {
    return false;
  }

  return !(
    (event.ctrlKey || event.metaKey) &&
    getShortcutKey(event) === "c" &&
    hasTextSelection
  );
}

/** A phone or a tablet: there are no keys beside it, and those on its screen cover the lower half of the page. */
export const isTouchScreen = () => window.matchMedia("(pointer: coarse)").matches;
