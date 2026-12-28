// js/ui/common/scroll_to_end.js
// Keeps the last line of an output in view.

const waiting = new Set();

function scrollAll() {
  for (const el of waiting) el.scrollTop = el.scrollHeight;
  waiting.clear();
}

/**
 * Scrolls to the end before the page is drawn again. The browser has to lay out all lines for it, so that is
 * done once for everything that chips print until then.
 */
export function scrollToEnd(el) {
  if (!waiting.size) requestAnimationFrame(scrollAll);
  waiting.add(el);
}
