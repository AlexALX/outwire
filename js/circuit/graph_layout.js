// js/circuit/graph_layout.js
// Places for the cards of a circuit that nobody has arranged, such as one from a dupe: what sends something is at the left of what gets it,
// and what has no wire to the rest is apart. If it is known where the cards stand in the game, what is near there is near here too.

import { findNearGroups, placeGroups } from "./place_groups.js";

const COLUMN_GAP = 130; // between two columns, wires go there
const ROW_GAP = 28;
const GROUP_GAP = 160; // between parts of the circuit without a wire to each other
const SINGLE_GAP = 40;
const STACK_GAP = 12; // between a card and what lies on it
const MAX_STACK = 4; // a card with more on it is a board: they make a group of their own
const MAX_COLUMN = 2600; // a higher column becomes several ones
const SHAPE = 1.7; // width of everything by its height
const SWEEPS = 12;

const sum = (values) => values.reduce((total, value) => total + value, 0);
const average = (values) => sum(values) / values.length;

/** What cards lie on if nobody knows that, but which circuit they belong to: this and anything. Each one is a group, wherever its cards are. */
export const CIRCUIT_BASE = "circuit_";

/** @typedef {{ id: string, width: number, height: number }} Box */

/** Groups of ids that are connected in any way. */
export function findGroups(ids, links) {
  const near = new Map(ids.map((id) => [id, []]));
  for (const [from, to] of links) {
    near.get(from).push(to);
    near.get(to).push(from);
  }
  const seen = new Set();
  return ids.flatMap((first) => {
    if (seen.has(first)) return [];
    const group = [first];
    seen.add(first);
    for (const id of group) { // it grows meanwhile
      for (const next of near.get(id)) {
        if (seen.has(next)) continue;
        seen.add(next);
        group.push(next);
      }
    }
    return [group];
  });
}

/**
 * Circuits have circles, and there it cannot be that everything comes from the left. An order in which only few links go back: ends go to
 * the end, beginnings to the beginning, and in a circle what sends the most is the next one. If several send as much as they get,
 * it is the one with the most links: all that it talks to is on the same side of it then.
 */
function sortByFlow(ids, links) {
  const targets = new Map(ids.map((id) => [id, []])), sources = new Map(ids.map((id) => [id, []]));
  for (const [from, to] of links) {
    targets.get(from).push(to);
    sources.get(to).push(from);
  }
  const rest = new Set(ids), first = [], last = [];
  const outs = new Map(ids.map((id) => [id, targets.get(id).length])), ins = new Map(ids.map((id) => [id, sources.get(id).length]));
  const take = (id, list) => {
    rest.delete(id);
    list.push(id);
    for (const other of targets.get(id)) ins.set(other, ins.get(other) - 1);
    for (const other of sources.get(id)) outs.set(other, outs.get(other) - 1);
  };
  while (rest.size) {
    let best = null;
    for (const id of rest) {
      if (!outs.get(id)) {
        take(id, last);
        best = null;
        break;
      }
      if (!ins.get(id)) {
        take(id, first);
        best = null;
        break;
      }
      const score = outs.get(id) - ins.get(id), all = outs.get(id) + ins.get(id);
      if (!best || score > best.score || (score === best.score && all > best.all)) best = { id, score, all };
    }
    if (best) take(best.id, first);
  }
  return [...first, ...last.reverse()];
}

/** The columns from the left to the right: each block is behind everything that sends something to it. */
function findColumns(ids, links) {
  const order = new Map(sortByFlow(ids, links).map((id, i) => [id, i]));
  const forward = links.map(([from, to]) => (order.get(from) < order.get(to) ? [from, to] : [to, from]));
  const targets = Map.groupBy(forward, ([from]) => from), withSource = new Set(forward.map(([, to]) => to));
  const columnOf = new Map(ids.map((id) => [id, 0]));
  const sorted = [...order.keys()];
  for (const id of sorted) for (const [, to] of targets.get(id) ?? []) columnOf.set(to, Math.max(columnOf.get(to), columnOf.get(id) + 1));
  // What begins the circuit stands beside the first one that needs it, not at the far left
  for (const id of sorted) {
    if (!withSource.has(id) && targets.has(id)) columnOf.set(id, Math.min(...targets.get(id).map(([, to]) => columnOf.get(to))) - 1);
  }
  const columns = Map.groupBy(sorted, (id) => columnOf.get(id));
  return [...columns.keys()].sort((a, b) => a - b).map((column) => columns.get(column));
}

/** Heights of the middles of a column: as near to the wanted ones as its order lets them be. */
function placeColumn(boxes, wanted) {
  const starts = []; // of each box if the first one is at 0
  let at = 0;
  for (const { height } of boxes) {
    starts.push(at + height / 2);
    at += height + ROW_GAP;
  }
  // Those that push each other move together
  const groups = [];
  boxes.forEach((_box, i) => {
    let group = { shift: wanted[i] - starts[i], count: 1 };
    while (groups.length && groups.at(-1).shift > group.shift) {
      const { shift, count } = groups.pop();
      group = { shift: (shift * count + group.shift * group.count) / (count + group.count), count: count + group.count };
    }
    groups.push(group);
  });
  const shifts = groups.flatMap(({ shift, count }) => new Array(count).fill(shift));
  return starts.map((start, i) => start + shifts[i]);
}

/** @returns {{ width: number, height: number, places: [string, { x: number, y: number }][] }} */
function layoutGroup(ids, links, boxOf) {
  const near = new Map(ids.map((id) => [id, []]));
  for (const [from, to] of links) {
    near.get(from).push(to);
    near.get(to).push(from);
  }
  let columns = findColumns(ids, links);
  const middles = new Map();
  const getWanted = (column) => column.map((id) => (near.get(id).length ? average(near.get(id).map((other) => middles.get(other))) : 0));
  const place = (column, wanted) => placeColumn(column.map((id) => boxOf.get(id)), wanted).forEach((y, i) => middles.set(column[i], y));
  const arrange = (canSort) => {
    for (const column of columns) place(column, column.map(() => 0));
    for (let i = 0; i < SWEEPS; i += 1) {
      for (const column of i % 2 ? columns.toReversed() : columns) {
        const wanted = new Map(getWanted(column).map((y, n) => [column[n], y]));
        if (canSort) column.sort((a, b) => wanted.get(a) - wanted.get(b));
        place(column, column.map((id) => wanted.get(id)));
      }
    }
  };
  arrange(true);
  const isHigh = (column) => sum(column.map((id) => boxOf.get(id).height + ROW_GAP)) > MAX_COLUMN;
  if (columns.some((column) => column.length > 1 && isHigh(column))) {
    columns = columns.flatMap((column) => {
      const parts = [[]];
      for (const id of column) {
        if (parts.at(-1).length && isHigh([...parts.at(-1), id])) parts.push([]);
        parts.at(-1).push(id);
      }
      return parts;
    });
    arrange(false);
  }

  const places = [];
  let x = 0;
  for (const column of columns) {
    const width = Math.max(...column.map((id) => boxOf.get(id).width));
    for (const id of column) places.push([id, { x: x + (width - boxOf.get(id).width) / 2, y: middles.get(id) - boxOf.get(id).height / 2 }]);
    x += width + COLUMN_GAP;
  }
  const top = Math.min(...places.map(([, { y }]) => y));
  for (const [, spot] of places) spot.y -= top;
  return { width: x - COLUMN_GAP, height: Math.max(...places.map(([id, { y }]) => y + boxOf.get(id).height)), places };
}

/** Puts groups into rows, as words into lines. @param {number} [minWidth] of the rows @returns {{ width: number, height: number, places: [string, { x: number, y: number }][] }} */
function packGroups(groups, gap, minWidth = 0) {
  const area = sum(groups.map(({ width, height }) => (width + gap) * (height + gap)));
  const limit = Math.max(Math.sqrt(area * SHAPE), minWidth, ...groups.map(({ width }) => width));
  const places = [];
  let x = 0, y = 0, rowHeight = 0, fullWidth = 0;
  for (const group of groups) {
    if (x && x + group.width > limit) {
      x = 0;
      y += rowHeight + gap;
      rowHeight = 0;
    }
    for (const [id, spot] of group.places) places.push([id, { x: x + spot.x, y: y + spot.y }]);
    x += group.width + gap;
    fullWidth = Math.max(fullWidth, x - gap);
    rowHeight = Math.max(rowHeight, group.height);
  }
  return { width: fullWidth, height: y + rowHeight, places };
}

/** Cards that are placed only by their wires. @returns {{ width: number, height: number, places: [string, { x: number, y: number }][] }} */
function layoutByWires(ids, links, boxOf) {
  const singles = [], groups = [];
  const linksOf = Map.groupBy(links, ([from]) => from);
  for (const group of findGroups(ids, links)) {
    if (group.length > 1) groups.push(layoutGroup(group, group.flatMap((id) => linksOf.get(id) ?? []), boxOf));
    else singles.push({ width: boxOf.get(group[0]).width, height: boxOf.get(group[0]).height, places: [[group[0], { x: 0, y: 0 }]] });
  }
  const places = [];
  let height = 0, width = 0;
  for (const [list, gap] of [[groups, GROUP_GAP], [singles, SINGLE_GAP]]) {
    if (!list.length) continue;
    const top = height ? height + GROUP_GAP : 0;
    const part = packGroups(list.sort((a, b) => b.height - a.height), gap, width);
    width = Math.max(width, part.width);
    for (const [id, { x, y }] of part.places) places.push([id, { x, y: top + y }]);
    height = top + part.height;
  }
  return { width, height, places };
}

/** What nobody knows a place of stands where something stands that it has a wire to. @returns {Map<string, number[]>} with all ids */
function findSpots(ids, links, spots) {
  const all = new Map(ids.filter((id) => spots.has(id)).map((id) => [id, spots.get(id)]));
  for (let isNew = true; isNew && all.size < ids.length;) {
    isNew = false;
    for (const [from, to] of links) {
      for (const [id, other] of [[from, to], [to, from]]) {
        if (all.has(id) || !all.has(other)) continue;
        all.set(id, all.get(other));
        isNew = true;
      }
    }
  }
  const [first] = all.values();
  for (const id of ids) if (!all.has(id)) all.set(id, first);
  return all;
}

/**
 * What lies on another card and only gets something, such as the indicators of a socket, stands below that one.
 * @param {string[]} ids @param {[string, string][]} links @param {Map<string, string>} bases
 * @returns {Map<string, string[]>} a card -> those below it
 */
function findStacks(ids, links, bases) {
  const own = new Set(ids), senders = new Set(links.map(([from]) => from)), hosts = new Set(bases.values());
  const onCards = Map.groupBy(ids.filter((id) => own.has(bases.get(id))), (id) => bases.get(id));
  return new Map([...onCards].flatMap(([host, list]) => {
    const below = list.length <= MAX_STACK ? list.filter((id) => !senders.has(id) && !hosts.has(id)) : [];
    return below.length ? [[host, below]] : [];
  }));
}

/** Cards that are placed together, by what they lie on and by what is near. @param {Map<string, number[]>} spotOf @param {(id: string) => string|undefined} findBody */
function findPlaceGroups(ids, spotOf, findBody) {
  const isInCircuit = (id) => Boolean(findBody(id)?.startsWith(CIRCUIT_BASE)), others = ids.filter((id) => !isInCircuit(id));
  return [
    ...Map.groupBy(ids.filter(isInCircuit), findBody).values(),
    ...findNearGroups(others.map((id) => spotOf.get(id)), others.map(findBody)).map((group) => group.map((i) => others[i]))
  ];
}

/** The box of a card with others below it, in rows. @returns {Box & { places: [string, { x: number, y: number }][] }} places of the others in it */
function stackCards(host, others) {
  const limit = Math.max(host.width, ...others.map(({ width }) => width)), places = [];
  let x = 0, y = host.height + STACK_GAP, rowHeight = 0;
  for (const { id, width, height } of others) {
    if (x && x + width > limit) {
      x = 0;
      y += rowHeight + STACK_GAP;
      rowHeight = 0;
    }
    places.push([id, { x, y }]);
    x += width + STACK_GAP;
    rowHeight = Math.max(rowHeight, height);
  }
  return { id: host.id, width: limit, height: y + rowHeight, places };
}

/** What lies on the same thing, by cards. @param {Map<string, string>} bases @returns {(id: string) => string|undefined} */
function createBodyFinder(ids, bases) {
  const own = new Set(ids), counts = new Map();
  for (const id of ids) counts.set(bases.get(id), (counts.get(bases.get(id)) ?? 0) + 1);
  const isBoard = (id) => counts.get(id) > MAX_STACK;
  return (id) => {
    let body = isBoard(id) ? id : bases.get(id) ?? (counts.has(id) ? id : undefined);
    for (const seen = new Set([id]); own.has(body) && !isBoard(body) && !seen.has(body);) {
      seen.add(body);
      body = bases.get(body) ?? body;
    }
    return body;
  };
}

/**
 * @param {Box[]} boxes the cards
 * @param {[string, string][]} links ids of cards: from an output to an input
 * @param {{ docks?: [string, string][], dockGap?: number, spots?: Map<string, number[]>, bases?: Map<string, string> }} [options] docks: cards that stand together, the second one at the right of the
 *   first one, as a plug in its socket. Each card is only in one of them. spots: places in the game, [x, y, z] in units.
 *   bases: what a card lies on there, another card or anything else
 * @returns {Map<string, { x: number, y: number }>} left top corners, the first one is at 0, 0
 */
export function layoutGraph(boxes, links, { docks = [], dockGap = 0, spots = new Map(), bases = new Map() } = {}) {
  const ownBox = new Map(boxes.map((box) => [box.id, box]));
  const dockOf = new Map(docks.map(([host, docked]) => [docked, host]));
  const getOwner = (id) => dockOf.get(id) ?? id;
  const boxOf = new Map(boxes.filter(({ id }) => !dockOf.has(id)).map((box) => [box.id, { ...box }]));
  for (const [docked, host] of dockOf) {
    const box = boxOf.get(host), { width, height } = ownBox.get(docked);
    box.width += dockGap + width;
    box.height = Math.max(box.height, height);
  }
  // Not below a card that is docked: that is a board, and it stands somewhere else than what is on it
  const stackOf = new Map(), getHost = (id) => stackOf.get(getOwner(id)) ?? getOwner(id);
  const stacks = [...findStacks([...boxOf.keys()], links.map(([from, to]) => [getOwner(from), getOwner(to)]), bases)].map(([host, others]) => {
    const stack = stackCards(boxOf.get(host), others.map((id) => boxOf.get(id)));
    boxOf.set(host, { id: host, width: stack.width, height: stack.height });
    for (const id of others) {
      stackOf.set(id, host);
      boxOf.delete(id);
    }
    return stack;
  });
  const seen = new Set();
  const ownLinks = links.map(([from, to]) => [getHost(from), getHost(to)]).filter(([from, to]) => {
    const key = JSON.stringify([from, to]);
    return from !== to && !seen.has(key) && seen.add(key);
  });

  const ids = [...boxOf.keys()];
  const spotOf = spots.size ? findSpots(ids, ownLinks, spots) : null;
  const findBody = createBodyFinder(ids, bases);
  // On the plate of an export the canvas goes to the left and ahead, see dupe_plate.js
  const isOnPlate = ids.every((id) => findBody(id)?.startsWith(CIRCUIT_BASE));
  const getSpot = (id) => { const spot = spotOf?.get(id); return spot && isOnPlate ? [spot[1], -spot[0], 0] : spot; };
  const groups = (spotOf ? findPlaceGroups(ids, spotOf, findBody) : [ids]).map((group) => {
    const own = new Set(group);
    return { ...layoutByWires(group, ownLinks.filter((link) => link.every((id) => own.has(id))), boxOf), spots: group.map(getSpot) };
  });
  const corners = groups.length > 1 ? placeGroups(groups, GROUP_GAP) : [{ x: 0, y: 0 }];
  const places = new Map(groups.flatMap((group, i) => (
    group.places.map(([id, { x, y }]) => [id, { x: Math.round(corners[i].x + x), y: Math.round(corners[i].y + y) }])
  )));
  for (const { id: host, places: others } of stacks) {
    const { x, y } = places.get(host);
    for (const [id, spot] of others) places.set(id, { x: Math.round(x + spot.x), y: Math.round(y + spot.y) });
  }
  for (const [docked, host] of dockOf) {
    const { x, y } = places.get(host);
    places.set(docked, { x: x + ownBox.get(host).width + dockGap, y });
  }
  return places;
}
