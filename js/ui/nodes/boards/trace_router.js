// js/ui/nodes/boards/trace_router.js
// Finds the ways of wires that look like traces of a circuit board: they go straight or turn by 90 degrees, keep a distance to
// each other and go around cards. Where two of them cross, the later one goes through the lower side of the board, from one via
// to another. It only knows boxes and points, trace_layer.js draws what comes out.
//
// The board is a grid. Each wire takes the cheapest way through it (A*), the short ones first. Nothing is forbidden, it only costs
// more: a wire that has no other way goes under a card.

/** Pixels between two traces */
export const PITCH = 12;
/** Pixels from the edge of a card to the first column where a trace can turn */
export const STUB = 18;
const MIN_GAP = 8; // the same if ports do not leave more
const BESIDE = 10; // from a card to the first trace above and below it
const EDGE = 12; // from the edges of the board
const HEADER = 35; // the strip with the name of the board is above

// What a way costs beside its length, all of it in pixels
const TURN = 30;
const CROSSING = 60;
const OVERLAP = 30; // for each pixel on another trace
const UNDER_CARD = 12; // for each pixel
const NEAR_CARD = 1.5; // for each pixel right above and below a card
const NEAR_PORTS = 8; // for each pixel right beside a card, where its ports are
const BRANCH = 0.2; // for each pixel between the start of a wire and the place where a new one branches off

const FREE = 0;
const NEAR = 1;
const PORTS = 2;
const COVERED = 3;
/** Kind of ground -> what each pixel on it costs more */
const GROUND_COSTS = Object.freeze({ [FREE]: 0, [NEAR]: NEAR_CARD, [PORTS]: NEAR_PORTS, [COVERED]: UNDER_CARD });

/**
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ x: number, y: number, width: number, height: number }} Box
 * @typedef {Point & { direction: 1|-1 }} Port the place at the edge of a card where a wire leaves it: 1 to the right, -1 to the left
 * @typedef {{ id: string, net: string, start: Port, end: Port }} TraceWire wires with the same net start at the same port
 */

/** Places first come first served, and lines between them with about the usual distance. */
function createLines(wanted, from, to) {
  const lines = [];
  for (const place of [...wanted, from, to]) {
    if (place >= from && place <= to && lines.every((other) => Math.abs(other - place) >= MIN_GAP)) lines.push(place);
  }
  lines.sort((a, b) => a - b);
  return Float64Array.from(lines.flatMap((start, i) => {
    if (i === lines.length - 1) return [start];
    const count = Math.max(1, Math.round((lines[i + 1] - start) / PITCH));
    return Array.from({ length: count }, (_, k) => start + ((lines[i + 1] - start) * k) / count);
  }));
}

/** The index of the line that is nearest to this place. */
function findLine(lines, place) {
  let [low, high] = [0, lines.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (lines[middle] <= place) low = middle;
    else high = middle;
  }
  return Math.abs(lines[high] - place) < Math.abs(lines[low] - place) ? high : low;
}

/** Numbers sorted by what they cost, the cheapest one comes out first. */
class Queue {
  #costs = [];
  #values = [];

  get size() {
    return this.#values.length;
  }

  clear() {
    this.#costs.length = 0;
    this.#values.length = 0;
  }

  push(value, cost) {
    const [costs, values] = [this.#costs, this.#values];
    let i = values.length;
    while (i) {
      const parent = (i - 1) >> 1;
      if (costs[parent] <= cost) break;
      costs[i] = costs[parent];
      values[i] = values[parent];
      i = parent;
    }
    costs[i] = cost;
    values[i] = value;
  }

  pop() {
    const [costs, values] = [this.#costs, this.#values];
    const first = values[0];
    const cost = costs.pop();
    const value = values.pop();
    const size = values.length;
    if (!size) return first;
    let i = 0;
    for (let child = 1; child < size; child = 2 * i + 1) {
      if (child + 1 < size && costs[child + 1] < costs[child]) child++;
      if (costs[child] >= cost) break;
      costs[i] = costs[child];
      values[i] = values[child];
      i = child;
    }
    costs[i] = cost;
    values[i] = value;
    return first;
  }
}

/**
 * The grid of a board. A state is a crossing of its lines together with how a trace goes there: 2 * cell for left and right,
 * 2 * cell + 1 for up and down.
 */
class Grid {
  #xs;
  #ys;
  #columns;
  #surface; // cell -> FREE, NEAR, PORTS or COVERED
  #nets; // state -> number of the net that goes there, 0: none
  #costs;
  #previous; // state -> the one before it on the way, -1: it starts there
  #seen; // state -> number of the last search that came there
  #done;
  #search = 0;
  #queue = new Queue();

  constructor({ width, height, walls, ports }) {
    const getStub = ({ x, direction }) => x + STUB * direction;
    this.#xs = createLines(ports.map(getStub), EDGE, width - EDGE);
    this.#ys = createLines(
      [...ports.map(({ y }) => y), ...walls.flatMap((box) => [box.y - BESIDE, box.y + box.height + BESIDE])], HEADER, height - EDGE
    );
    this.#columns = this.#xs.length;
    const cells = this.#columns * this.#ys.length;
    this.#surface = new Uint8Array(cells);
    for (const box of walls) this.#cover(box, STUB - 1, BESIDE - 1, NEAR);
    for (const box of walls) this.#cover(box, STUB - 1, 0, PORTS);
    for (const box of walls) this.#cover(box, 0, 0, COVERED);
    this.#nets = new Int32Array(cells * 2);
    this.#costs = new Float64Array(cells * 2);
    this.#previous = new Int32Array(cells * 2);
    this.#seen = new Uint32Array(cells * 2);
    this.#done = new Uint32Array(cells * 2);
  }

  #cover({ x, y, width, height }, besideX, besideY, value) {
    const isInside = (place, start, size, beside) => place >= start - beside && place <= start + size + beside;
    this.#ys.forEach((lineY, row) => {
      if (!isInside(lineY, y, height, besideY)) return;
      this.#xs.forEach((lineX, column) => {
        if (isInside(lineX, x, width, besideX)) this.#surface[row * this.#columns + column] = value;
      });
    });
  }

  /** The state where a wire comes from a port. */
  getPortState({ x, y, direction }) {
    return 2 * (findLine(this.#ys, y) * this.#columns + findLine(this.#xs, x + STUB * direction));
  }

  /** @returns {Point} */
  getPoint(state) {
    const cell = state >> 1;
    return { x: this.#xs[cell % this.#columns], y: this.#ys[Math.floor(cell / this.#columns)] };
  }

  /** A net takes this place. Under a card nobody sees what else is there. */
  take(state, net) {
    if (this.#surface[state >> 1] !== COVERED) this.#nets[state] = net;
  }

  /** The net does not go there any more. */
  release(state, net) {
    if (this.#nets[state] === net) this.#nets[state] = 0;
  }

  /** No net is there. */
  clear() {
    this.#nets.fill(0);
  }

  /** Does another net cross this one here? */
  isCrossed(state, net) {
    const other = this.#nets[state ^ 1];
    return other !== 0 && other !== net;
  }

  /**
   * The cheapest way from one of the starts to the end.
   * @param {Map<number, number>} starts state -> what it costs to start there
   * @param {number} end
   * @param {number} net
   * @returns {number[]} states, the first one is one of the starts
   */
  findWay(starts, end, net) {
    const [xs, ys, columns, nets, surface] = [this.#xs, this.#ys, this.#columns, this.#nets, this.#surface];
    const [costs, previous, seen, done, queue] = [this.#costs, this.#previous, this.#seen, this.#done, this.#queue];
    const search = ++this.#search;
    const rows = ys.length;
    const goal = this.getPoint(end);
    queue.clear();
    const reach = (state, cost, from) => {
      if (seen[state] === search && costs[state] <= cost) return;
      seen[state] = search;
      costs[state] = cost;
      previous[state] = from;
      const cell = state >> 1;
      const wayX = Math.abs(xs[cell % columns] - goal.x);
      const wayY = Math.abs(ys[(cell / columns) | 0] - goal.y);
      const isTurned = state & 1 || wayY > 0; // it has to turn at least once more, because it ends to the left or to the right
      queue.push(state, cost + wayX + wayY + (isTurned ? TURN : 0));
    };
    for (const [state, cost] of starts) reach(state, cost, -1);

    while (queue.size) {
      const state = queue.pop();
      if (state === end) break;
      if (done[state] === search) continue;
      done[state] = search;
      const cost = costs[state];
      const cell = state >> 1;
      const isUpright = state & 1;
      const column = cell % columns;
      const row = (cell / columns) | 0;
      if (cell === end >> 1) reach(end, cost + TURN, state);
      for (let way = 0; way < 4; way++) {
        const goesUpright = way >> 1;
        const step = way & 1 ? 1 : -1;
        const [nextColumn, nextRow] = goesUpright ? [column, row + step] : [column + step, row];
        if (nextColumn < 0 || nextRow < 0 || nextColumn >= columns || nextRow >= rows) continue;
        const next = 2 * (nextRow * columns + nextColumn) + goesUpright;
        if (done[next] === search) continue;
        const length = goesUpright ? Math.abs(ys[nextRow] - ys[row]) : Math.abs(xs[nextColumn] - xs[column]);
        const ground = surface[next >> 1];
        let price = length * (1 + GROUND_COSTS[ground]) + (goesUpright === isUpright ? 0 : TURN);
        if (ground !== COVERED) {
          const [along, across] = [nets[next], nets[next ^ 1]];
          if (along && along !== net) price += length * OVERLAP;
          else if (across && across !== net) price += CROSSING;
        }
        reach(next, cost + price, state);
      }
    }
    const states = [];
    for (let state = end; state !== -1; state = previous[state]) states.push(state);
    return states.reverse();
  }
}

/** Leaves out points that a straight line goes through anyway, and those that are there twice. */
function straighten(points) {
  const line = [];
  for (const point of points) {
    const [before, last] = line.slice(-2);
    const isSame = (a, b) => a && a.x === b.x && a.y === b.y;
    if (isSame(line.at(-1), point)) continue;
    const goesOn = last && ((before.x === last.x && last.x === point.x) || (before.y === last.y && last.y === point.y));
    if (goesOn) line.pop();
    line.push(point);
  }
  return line;
}

/** All wires that start at one port. They are one trace that divides on its way. */
class Net {
  #ways = new Map(); // state -> { previous, length }: how the trace comes there from the port
  #branches = []; // { id, end, states } for each wire: its way from the place where it leaves the others

  /**
   * @param {number} number the grid knows it by this
   * @param {TraceWire[]} wires
   */
  constructor(number, wires, grid) {
    Object.assign(this, { number, wires, grid, start: wires[0].start });
    this.clear();
  }

  /** Takes the trace away from the grid. */
  clear() {
    for (const state of this.#getStates()) this.grid.release(state, this.number);
    this.#ways = new Map([[this.grid.getPortState(this.start), { previous: null, length: 0 }]]);
    this.#branches = [];
    // Others should not stand in the way of its ports
    for (const port of [this.start, ...this.wires.map(({ end }) => end)]) this.grid.take(this.grid.getPortState(port), this.number);
  }

  /** The places that the ways of its wires take. A turn takes its place in both directions, or another trace would touch it there. */
  #getStates() {
    return new Set(this.#branches.flatMap(({ states }) => getTakenStates(states)));
  }

  /** How often it goes over other traces. */
  countCrossings() {
    return [...this.#getStates()].filter((state) => this.grid.isCrossed(state, this.number)).length;
  }

  /** Finds the way of a wire. It can leave the ones that are there everywhere. */
  route({ id, end }) {
    const { grid, number } = this;
    const starts = new Map([...this.#ways].map(([state, { length }]) => [state, length * BRANCH]));
    const states = grid.findWay(starts, grid.getPortState(end), number);
    states.forEach((state, i) => {
      if (this.#ways.has(state)) return;
      const previous = states[i - 1];
      const [a, b] = [previous, state].map((item) => grid.getPoint(item));
      this.#ways.set(state, { previous, length: this.#ways.get(previous).length + Math.abs(a.x - b.x) + Math.abs(a.y - b.y) });
    });
    this.#branches.push({ id, end, states });
    for (const state of getTakenStates(states)) grid.take(state, number);
  }

  /** The states from the port to this one. */
  #getWay(state) {
    const states = [];
    for (let at = state; at !== null; at = this.#ways.get(at).previous) states.push(at);
    return states.reverse();
  }

  /** @returns {[string, Point[]][]} the whole ways of its wires by their ids */
  getLines() {
    const { grid, start } = this;
    return this.#branches.map(({ id, end, states }) => {
      const points = [...this.#getWay(states[0]), ...states.slice(1)].map((state) => grid.getPoint(state));
      return [id, straighten([start, ...getExit(start, points[0]), ...points, ...getExit(end, points.at(-1)), end])];
    });
  }

  /**
   * Divides the trace into what is on the upper and on the lower side of the board: it goes below those that are drawn already.
   * @returns {{ top: Point[][], bottom: Point[][], vias: Point[] }}
   */
  draw() {
    const picture = { top: [], bottom: [], vias: [] };
    const hidden = new Set(); // states on the lower side
    for (const branch of this.#branches) {
      this.#drawBranch(branch, picture, hidden);
      for (const state of getTakenStates(branch.states)) this.grid.take(state, this.number);
    }
    return picture;
  }

  #drawBranch({ end, states }, { top, bottom, vias }, hidden) {
    const { grid, start } = this;
    // It can leave the others where they are on the lower side
    const isHidden = states.map((state, i) => (i ? grid.isCrossed(state, this.number) : hidden.has(state)));
    // Crossings that follow each other are one way below, and vias stand beside the first and the last one
    for (let i = 1; i < states.length; i++) {
      const last = isHidden.lastIndexOf(true, i - 1);
      if (isHidden[i] && last >= 0 && i - last <= 3) isHidden.fill(true, last, i);
    }
    // The part before it is drawn once more, or it would not leave the others with a turn like any other
    const trunk = isHidden[0] ? [] : this.#getWay(states[0]).slice(0, -1);
    const root = trunk.slice(trunk.findLastIndex((state) => hidden.has(state)) + 1).map((state) => grid.getPoint(state));
    const isFromPort = !isHidden[0] && root.length === trunk.length;
    let line = [...(isFromPort ? [start, ...getExit(start, root[0] ?? grid.getPoint(states[0]))] : []), ...root];
    states.forEach((state, i) => {
      if (isHidden[i]) hidden.add(state);
      const point = grid.getPoint(state);
      line.push(point);
      const [isAfter, isBefore] = [isHidden[i - 1], isHidden[i + 1]];
      if (isHidden[i] || (!isAfter && !isBefore)) return;
      (isAfter ? bottom : top).push(straighten(line));
      vias.push(point);
      line = [point];
    });
    line.push(...getExit(end, grid.getPoint(states.at(-1))), end);
    (isHidden.at(-1) ? bottom : top).push(straighten(line));
  }
}

/** States of a way, and at its turns also those in the other direction. */
const getTakenStates = (states) => states.flatMap((state, i) => {
  const isTurn = states[i + 1] !== undefined && (states[i + 1] ^ state) & 1;
  return isTurn ? [state, state ^ 1] : [state];
});

/** Two ports can be too close to have lines of their own. Then the trace turns to its line in front of the port. */
function getExit(port, { y }) {
  return y === port.y ? [] : [{ x: port.x + (STUB - Math.min(STUB - 4, Math.abs(y - port.y))) * port.direction, y: port.y }];
}

/**
 * Finds the ways of all wires of a board. The same board always gets the same ones.
 * @param {object} board
 * @param {number} board.width
 * @param {number} board.height
 * @param {Box[]} board.walls what stands on it
 * @param {TraceWire[]} board.wires
 * @returns {{ lines: Map<string, Point[]>, nets: Map<string, { top: Point[][], bottom: Point[][], vias: Point[] }> }}
 *   lines: the whole way of each wire by its id, nets: what there is to draw for each net, on the upper and on the lower side
 */
export function routeTraces({ width, height, walls, wires }) {
  if (!wires.length) return { lines: new Map(), nets: new Map() };
  const grid = new Grid({ width, height, walls, ports: wires.flatMap(({ start, end }) => [start, end]) });
  const getLength = ({ start, end }) => Math.abs(start.x - end.x) + Math.abs(start.y - end.y);
  const sorted = [...wires].sort((a, b) => getLength(a) - getLength(b));
  const nets = new Map([...Map.groupBy(sorted, ({ net }) => net)].map(([name, own], i) => [name, new Net(i + 1, own, grid)]));
  for (const wire of sorted) nets.get(wire.net).route(wire);
  // The first ones did not know where the others would go
  for (const net of nets.values()) {
    if (!net.countCrossings()) continue;
    net.clear();
    for (const wire of net.wires) net.route(wire);
  }
  // One that crosses many others goes below all of them at once
  const order = [...nets].map(([name, net]) => ({ name, net, crossings: net.countCrossings() })).sort((a, b) => a.crossings - b.crossings);
  grid.clear();
  const pictures = new Map(order.map(({ name, net }) => [name, net.draw()]));
  return { lines: new Map([...nets.values()].flatMap((net) => net.getLines())), nets: pictures };
}

const TURN_SIZE = 14; // pixels that a turn of 45 degrees cuts off

/** The path of a line for SVG, with turns of 45 degrees. */
export function drawTrace(points) {
  const format = ({ x, y }) => `${+x.toFixed(1)} ${+y.toFixed(1)}`;
  const corners = points.slice(1, -1).map((corner, i) => {
    const [before, after] = [points[i], points[i + 2]];
    const ways = [before, after].map(({ x, y }) => ({ x: x - corner.x, y: y - corner.y }));
    if (ways[0].x * ways[1].x + ways[0].y * ways[1].y) return `L${format(corner)}`; // not a right angle
    const lengths = ways.map(({ x, y }) => Math.hypot(x, y));
    const size = Math.min(TURN_SIZE, lengths[0] / 2, lengths[1] / 2);
    return ways.map(({ x, y }, k) => `L${format({ x: corner.x + (x / lengths[k]) * size, y: corner.y + (y / lengths[k]) * size })}`).join("");
  });
  return `M${format(points[0])}${corners.join("")}${points.length > 1 ? `L${format(points.at(-1))}` : ""}`;
}
