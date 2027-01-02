// js/ui/common/rate_names.js
// How good names go with what somebody types, for suggestions and searches.

const MIN_LETTERS_INSIDE = 3; // so many are needed to find names that only have them somewhere inside

/** Less is better, -1: not at all. */
export function rateName(name, word) {
  if (name.startsWith(word)) return 0;
  const lower = name.toLowerCase(), typed = word.toLowerCase();
  if (lower.startsWith(typed)) return 1;
  if (word.length < MIN_LETTERS_INSIDE) return -1;
  const at = lower.indexOf(typed);
  if (at < 0) return -1;
  return /[A-Z0-9_]/.test(name[at]) || name[at - 1] === "_" ? 2 : 3; // a word inside of the name begins here
}

/** @param {{ name: string, isLate?: boolean }[]} items isLate: after all others, but not if it is typed already */
export function sortItems(items, word) {
  return items.map((item) => ({ item, rate: rateName(item.name, word) }))
    .filter(({ rate }) => rate >= 0)
    .map(({ item, rate }) => ({ item, rate: item.name === word ? -1 : rate + (item.isLate ? 10 : 0) }))
    .sort((a, b) => a.rate - b.rate || (word ? a.item.name.length - b.item.name.length : 0) || a.item.name.localeCompare(b.item.name))
    .map(({ item }) => item);
}

/** The same for a path, where every part of it is found. "alx_pc/BIOS": 0: the path begins so, 1: its file, 2: a folder or a word in it, 3: inside */
export function ratePath(path, word) {
  const lower = path.toLowerCase(), typed = word.toLowerCase(), at = lower.indexOf(typed);
  if (at <= 0) return at;
  if (lower.startsWith(typed, lower.lastIndexOf("/") + 1)) return 1;
  return /[/_ -]/.test(lower[at - 1]) || lower.includes(`/${typed}`) ? 2 : 3;
}

/** How good an entry goes with several words, less is better, -1: not at all. All of them have to be in its name or its text. @param {string[]} words */
export function rateEntry({ name, text }, words) {
  let sum = 0;
  for (const word of words) {
    const rate = rateName(name, word);
    if (rate >= 0) sum += name.toLowerCase() === word.toLowerCase() ? 0 : rate + 1;
    else if (name.toLowerCase().includes(word.toLowerCase())) sum += 5;
    else if (text.toLowerCase().includes(word.toLowerCase())) sum += 10;
    else return -1;
  }
  return sum;
}
