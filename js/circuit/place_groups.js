// js/circuit/place_groups.js
// Places in the game for the layout of cards: what stands together there makes a group, and the groups stand to each other as in the game.

const NEAR = 40; // units, what is not further away is always near: about as wide as a player
const NEAR_BY_USUAL = 3; // or this many times the usual distance to the next one
const MAX_SPAN = 100; // units, how big a group may be
const MAX_SPAN_OF_ALL = 0.3; // or this part of the whole build
const MAX_GAP = 4; // times the usual one: whatever is further away does not have to be that far away on the canvas
const SHAPE = 1.7; // width of everything by its height
const MIN_BODY = 3; // cards that lie on the same thing: so many are a group of their own, however near others are
const MAX_PUSHES = 400;
const MAX_PULLS = 12;

const getMedian = (values) => values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;
const getMiddle = (spots) => [0, 1, 2].map((axis) => spots.reduce((sum, spot) => sum + spot[axis], 0) / spots.length);

/** Everything around these spots, as lowest and highest corner. */
const getBounds = (spots) => ({
  min: [0, 1, 2].map((axis) => spots.reduce((low, spot) => Math.min(low, spot[axis]), Infinity)),
  max: [0, 1, 2].map((axis) => spots.reduce((high, spot) => Math.max(high, spot[axis]), -Infinity))
});
const getSpan = ({ min, max }) => Math.hypot(...min.map((low, axis) => max[axis] - low));

/** The shortest way that connects all spots. @returns {{ a: number, b: number, distance: number }[]} the shortest ones first */
function connectAll(spots) {
  const distance = new Float64Array(spots.length).fill(Infinity), nearest = new Int32Array(spots.length), rest = new Set(spots.keys());
  const steps = [];
  rest.delete(0);
  for (let last = 0; rest.size;) {
    let best = -1;
    for (const i of rest) {
      const way = Math.hypot(spots[i][0] - spots[last][0], spots[i][1] - spots[last][1], spots[i][2] - spots[last][2]);
      if (way < distance[i]) {
        distance[i] = way;
        nearest[i] = last;
      }
      if (best < 0 || distance[i] < distance[best]) best = i;
    }
    rest.delete(best);
    steps.push({ a: nearest[best], b: best, distance: distance[best] });
    last = best;
  }
  return steps.sort((a, b) => a.distance - b.distance);
}

/**
 * @param {number[][]} spots places in the game: [x, y, z] in units
 * @param {(string|undefined)[]} [bodies] of each spot, what it lies on: this is more important than what is near
 * @returns {number[][]} groups of indices of the spots
 */
export function findNearGroups(spots, bodies = []) {
  if (!spots.length) return [];
  const steps = connectAll(spots);
  const maxWay = Math.max(NEAR, NEAR_BY_USUAL * getMedian(steps.map(({ distance }) => distance).filter(Boolean)));
  const maxSpan = Math.max(MAX_SPAN, MAX_SPAN_OF_ALL * getSpan(getBounds(spots)));
  const groupOf = spots.map((spot, i) => ({ members: [i], bounds: { min: spot, max: spot } }));
  for (const [body, members] of Map.groupBy(spots.keys(), (i) => bodies[i])) {
    if (body === undefined || members.length < 2) continue;
    const bounds = getBounds(members.map((i) => spots[i]));
    // A thing as big as a room says little: there it is only a floor
    const parts = getSpan(bounds) <= maxSpan ? [members] : findNearGroups(members.map((i) => spots[i])).map((part) => part.map((i) => members[i]));
    for (const part of parts) {
      const group = { members: part, bounds: getBounds(part.map((i) => spots[i])), isBody: part.length >= MIN_BODY };
      for (const i of part) groupOf[i] = group;
    }
  }
  for (const { a, b, distance } of steps) {
    const [first, second] = [groupOf[a], groupOf[b]];
    if (distance > maxWay) break;
    if (first === second || (first.isBody && second.isBody)) continue;
    const bounds = getBounds([first.bounds.min, first.bounds.max, second.bounds.min, second.bounds.max]);
    if (getSpan(bounds) > maxSpan) continue;
    const group = { members: [...first.members, ...second.members], bounds, isBody: Boolean(first.isBody || second.isBody) };
    for (const i of group.members) groupOf[i] = group;
  }
  return [...new Set(groupOf)].map(({ members }) => members);
}

/** Big gaps get smaller: otherwise something far away would leave no room for the differences of all others. */
function shrinkGaps(values) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  const gaps = sorted.slice(1).map((value, i) => value - sorted[i]);
  const limit = MAX_GAP * getMedian(gaps);
  const shrunk = new Map([[sorted[0], 0]]);
  gaps.forEach((gap, i) => shrunk.set(sorted[i + 1], shrunk.get(sorted[i]) + Math.min(gap, limit)));
  return values.map((value) => shrunk.get(value));
}

/** The build as seen from the side where it is the biggest: from above, or from the side with what is higher up on top. */
function project(spots) {
  const { min, max } = getBounds(spots);
  const [width, depth, height] = min.map((low, axis) => max[axis] - low);
  if (height <= Math.min(width, depth)) return spots.map(([x, y]) => [x, -y]);
  return spots.map(([x, y, z]) => [width >= depth ? x : y, -z]);
}

/**
 * Moves every group to the middle of all, as far as nothing is in its way: pushes leave a lot of room between them that says nothing.
 * @param {{ width: number, height: number }[]} groups
 * @param {number[][]} middles of the groups, they are changed
 */
function pullTogether(groups, middles, gap) {
  const areas = groups.map(({ width, height }) => width * height), area = areas.reduce((sum, value) => sum + value, 0);
  const center = [0, 1].map((axis) => middles.reduce((sum, middle, i) => sum + middle[axis] * areas[i], 0) / area);
  const getWay = (i, k, axis) => (axis ? groups[i].height + groups[k].height : groups[i].width + groups[k].width) / 2 + gap;
  for (let pull = 0, isMoving = true; isMoving && pull < MAX_PULLS; pull += 1) {
    isMoving = false;
    for (const axis of [0, 1]) {
      const other = 1 - axis, getAway = (i) => Math.abs(middles[i][axis] - center[axis]);
      for (const i of [...groups.keys()].sort((a, b) => getAway(a) - getAway(b))) {
        const from = middles[i][axis], side = Math.sign(center[axis] - from);
        let way = getAway(i);
        for (let k = 0; k < groups.length; k += 1) {
          const between = (middles[k][axis] - from) * side;
          if (k === i || between <= 0 || Math.abs(middles[k][other] - middles[i][other]) >= getWay(i, k, other) - 0.5) continue;
          way = Math.min(way, Math.max(0, between - getWay(i, k, axis)));
        }
        if (way < 1) continue;
        middles[i][axis] += way * side;
        isMoving = true;
      }
    }
  }
}

/**
 * Places for groups of cards.
 * @param {{ width: number, height: number, spots: number[][] }[]} groups spots: places of its cards in the game
 * @param {number} gap between two of them
 * @returns {{ x: number, y: number }[]} left top corners, nothing is above or at the left of 0
 */
export function placeGroups(groups, gap) {
  const flat = project(groups.map(({ spots }) => getMiddle(spots)));
  const [across, down] = [0, 1].map((axis) => shrinkGaps(flat.map((spot) => spot[axis])));
  const area = groups.reduce((sum, { width, height }) => sum + (width + gap) * (height + gap), 0);
  const room = [Math.sqrt(area * SHAPE), Math.sqrt(area / SHAPE)];
  const scale = [across, down].map((values, axis) => room[axis] / (Math.max(...values) || 1));
  const middles = groups.map((_group, i) => [across[i] * scale[0], down[i] * scale[1]]);

  // Those that stand on each other push each other away, to the side where the way is shorter
  for (let push = 0, isMoving = true; isMoving && push < MAX_PUSHES; push += 1) {
    isMoving = false;
    for (let i = 0; i < groups.length; i += 1) {
      for (let k = i + 1; k < groups.length; k += 1) {
        const sizes = [(groups[i].width + groups[k].width) / 2 + gap, (groups[i].height + groups[k].height) / 2 + gap];
        const ways = sizes.map((size, axis) => size - Math.abs(middles[k][axis] - middles[i][axis]));
        if (Math.min(...ways) <= 0.5) continue;
        const axis = ways[0] <= ways[1] ? 0 : 1;
        const step = ((middles[k][axis] >= middles[i][axis] ? 1 : -1) * ways[axis]) / 2;
        middles[i][axis] -= step;
        middles[k][axis] += step;
        isMoving = true;
      }
    }
  }
  pullTogether(groups, middles, gap);
  const corners = groups.map(({ width, height }, i) => ({ x: middles[i][0] - width / 2, y: middles[i][1] - height / 2 }));
  const [left, top] = ["x", "y"].map((key) => Math.min(...corners.map((corner) => corner[key])));
  return corners.map(({ x, y }) => ({ x: x - left, y: y - top }));
}
