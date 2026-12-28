// js/libs/text_diff.js
// What makes the difference between two texts: their lines, and the words inside of a line that has changed.

/**
 * @typedef {object} Change what stands between two parts that are the same
 * @property {number} before where it starts in the first list
 * @property {number} removed how many of the first list are gone
 * @property {number} after where it starts in the second list
 * @property {number} added how many of the second list are new
 */

const MAX_TABLE = 4e6; // cells, about 20 ms: bigger parts with nothing that is there only once count as completely different
const MIN_SIMILAR = 0.5; // of the characters of two lines, or they are two different lines
const MAX_PAIRS = 2500; // comparisons of lines in one change
const TOKEN = /[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu;

/** Items that are there exactly once in both parts, those that stand in the same order. @returns {[number, number][]} */
function findAnchors(before, after, b0, b1, a0, a1) {
  const places = new Map(); // item -> [place in before, place in after], -1: not there, NaN: several times
  for (let i = b0; i < b1; i++) places.set(before[i], places.has(before[i]) ? [NaN, NaN] : [i, -1]);
  for (let i = a0; i < a1; i++) {
    const place = places.get(after[i]);
    if (place) place[1] = place[1] === -1 ? i : NaN;
  }
  // The longest row of them whose places in "after" go up as well
  const ends = [], previous = new Map();
  for (const pair of places.values()) {
    if (!(pair[0] >= 0 && pair[1] >= 0)) continue;
    let low = 0, high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (ends[middle][1] < pair[1]) low = middle + 1;
      else high = middle;
    }
    previous.set(pair, ends[low - 1]);
    ends[low] = pair;
  }
  const row = [];
  for (let pair = ends.at(-1); pair; pair = previous.get(pair)) row.push(pair);
  return row.reverse();
}

/**
 * The differences between two lists, lines of a text or something else that can be compared with ===. Lines that are there only
 * once are found first, so that a new function does not get the brackets of the next one.
 * @param {string[]} before
 * @param {string[]} after
 * @returns {Change[]} from the start to the end
 */
export function findChanges(before, after) {
  const changes = [];
  const add = (b0, b1, a0, a1) => {
    if (b0 === b1 && a0 === a1) return;
    const last = changes.at(-1);
    if (last && last.before + last.removed === b0 && last.after + last.added === a0) {
      last.removed += b1 - b0;
      last.added += a1 - a0;
    } else changes.push({ before: b0, removed: b1 - b0, after: a0, added: a1 - a0 });
  };

  /** The most items that can stay, for small parts. */
  const compareAll = (b0, b1, a0, a1) => {
    const width = a1 - a0 + 1;
    const kept = new Uint32Array((b1 - b0 + 1) * width); // how many can stay from there on
    for (let b = b1 - 1; b >= b0; b--) {
      for (let a = a1 - 1; a >= a0; a--) {
        const cell = (b - b0) * width + a - a0;
        kept[cell] = before[b] === after[a] ? kept[cell + width + 1] + 1 : Math.max(kept[cell + width], kept[cell + 1]);
      }
    }
    let b = b0, a = a0;
    while (b < b1 && a < a1) {
      const cell = (b - b0) * width + a - a0;
      if (before[b] === after[a]) {
        b += 1;
        a += 1;
      } else if (kept[cell + width] >= kept[cell + 1]) add(b, ++b, a, a);
      else add(b, b, a, ++a);
    }
    add(b, b1, a, a1);
  };

  const compare = (b0, b1, a0, a1) => {
    while (b0 < b1 && a0 < a1 && before[b0] === after[a0]) {
      b0 += 1;
      a0 += 1;
    }
    while (b0 < b1 && a0 < a1 && before[b1 - 1] === after[a1 - 1]) {
      b1 -= 1;
      a1 -= 1;
    }
    if (b0 === b1 || a0 === a1) return add(b0, b1, a0, a1);
    const anchors = findAnchors(before, after, b0, b1, a0, a1);
    if (!anchors.length) return (b1 - b0) * (a1 - a0) <= MAX_TABLE ? compareAll(b0, b1, a0, a1) : add(b0, b1, a0, a1);
    for (const [b, a] of anchors) {
      compare(b0, b, a0, a);
      b0 = b + 1;
      a0 = a + 1;
    }
    compare(b0, b1, a0, a1);
  };
  compare(0, before.length, 0, after.length);
  return changes;
}

/**
 * Whose changes make the difference between two texts that come from the same older one.
 * @param {string[]} older
 * @param {string[]} first
 * @param {string[]} second
 * @param {Change[]} changes findChanges(first, second)
 * @returns {("first"|"second"|"both")[]} for each change
 */
export function findAuthors(older, first, second, changes) {
  const findNew = (list) => {
    const isNew = new Uint8Array(list.length);
    for (const { after, added } of findChanges(older, list)) isNew.fill(1, after, after + added);
    return isNew;
  };
  const isNewInFirst = findNew(first), isNewInSecond = findNew(second);
  return changes.map(({ before, removed, after, added }) => {
    // A line that only one of them has is new there, or it is an old one that the other text has lost
    const lines = [...isNewInFirst.subarray(before, before + removed), ...isNewInSecond.subarray(after, after + added).map((isNew) => 1 - isNew)];
    if (lines.every((isOfFirst) => isOfFirst)) return "first";
    return lines.some((isOfFirst) => isOfFirst) ? "both" : "second";
  });
}

/** Where the words from index "from" on are in the text, with one part for words that only have spaces between them. */
function getRanges(words, changes, from, count) {
  const starts = [0];
  for (const word of words) starts.push(starts.at(-1) + word.length);
  const ranges = [];
  for (const change of changes) {
    if (!change[count]) continue;
    const start = change[from], end = start + change[count], last = ranges.at(-1);
    if (last && !words.slice(last.end, start).join("").trim()) last.end = end;
    else ranges.push({ start, end });
  }
  return ranges.map(({ start, end }) => [starts[start], starts[end]]);
}

/**
 * What has changed inside of a line.
 * @param {string} before
 * @param {string} after
 * @returns {{ removed: [number, number][], added: [number, number][] }|null} starts and ends in both lines, null: they are too
 *   different to be the same line
 */
export function findWordChanges(before, after) {
  const words = before.match(TOKEN) ?? [], newWords = after.match(TOKEN) ?? [];
  const changes = findChanges(words, newWords);
  const getLength = (list) => list.reduce((sum, word) => sum + word.trim().length, 0);
  const gone = changes.reduce((sum, { before: start, removed }) => sum + getLength(words.slice(start, start + removed)), 0);
  const all = getLength(words), longest = Math.max(all, getLength(newWords));
  if (!longest || (all - gone) / longest < MIN_SIMILAR) return null;
  return { removed: getRanges(words, changes, "before", "removed"), added: getRanges(newWords, changes, "after", "added") };
}

/**
 * Finds the lines of a change that are still the same line, only with other words.
 * @param {string[]} removed
 * @param {string[]} added
 * @returns {{ removed: Map<number, [number, number][]>, added: Map<number, [number, number][]> }} index of a line -> what is different
 */
export function pairLines(removed, added) {
  const pairs = { removed: new Map(), added: new Map() };
  let next = 0, left = MAX_PAIRS;
  for (let i = 0; i < removed.length; i++) {
    for (let j = next; j < added.length && left > 0; j++) {
      left -= 1;
      const changes = findWordChanges(removed[i], added[j]);
      if (!changes) continue;
      pairs.removed.set(i, changes.removed);
      pairs.added.set(j, changes.added);
      next = j + 1;
      break;
    }
  }
  return pairs;
}
