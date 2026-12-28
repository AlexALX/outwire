// js/ui/common/search.js

/** Is every word of the search somewhere in the text? */
export function matchesSearch(text, query) {
  const lower = text.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => lower.includes(word));
}
