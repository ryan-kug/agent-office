import { bedPlace, chairGap, meetingSeat } from './layout.js';

// Side of a square of the map, and how far a person keeps from furniture.
const step = 0.1;
const bodySize = 0.22;
// Squares closer than this to furniture are only used when it saves a detour.
const comfortable = 0.45;
const nearCost = 1.7;

/** What stands on the floor, each as [left, back, right, front]. */
export function furnitureOf(plan) {
  const { width, depth, frontDesk, coffee, gong } = plan;
  const around = (x, z, halfWidth, halfDepth) => [
    x - halfWidth,
    z - halfDepth,
    x + halfWidth,
    z + halfDepth,
  ];
  const things = [
    // Coffee counter, water cooler, bookshelf, gong, dog bed with its bowls.
    around(coffee[0], 0.62, 1.65, 0.43),
    around(width - 1, 0.6, 0.23, 0.23),
    around(6.9, 0.42, 0.82, 0.22),
    around(gong[0], gong[1], 0.8, 0.3),
    around(bedPlace[0], bedPlace[1], 0.6, 0.45),
    around(bedPlace[0] + 1.25, bedPlace[1], 0.38, 0.16),
    // The decoration of the season, and the plants.
    around(width - 0.85, 2.2, 0.7, 0.7),
    around(0.5, depth - 0.6, 0.3, 0.3),
    around(2.35, 0.55, 0.3, 0.3),
    around(width - 0.55, depth - 0.6, 0.3, 0.3),
    [
      frontDesk.x,
      frontDesk.z + 3.57,
      frontDesk.x + frontDesk.width,
      frontDesk.z + 4.33,
    ],
  ];
  for (const { left, back } of plan.seats.values())
    things.push(
      // Back wall, side wall, desk and chair of a cubicle.
      [left, back, left + 2.8, back + 0.12],
      [left, back, left + 0.12, back + 2.2],
      [left + 0.2, back + 1.29, left + 2.2, back + 2.21],
      [left + 0.95, back + 0.55, left + 1.55, back + 1.25]
    );
  for (const room of plan.boardrooms) {
    const { x, z, chairs } = room;
    things.push(
      [x + 0.1, z + 1.4, x + 0.6, z + 3.6],
      [x + 1.1, z + 1.75, x + 1.2 + chairs * chairGap, z + 3.25]
    );
    for (let index = 0; index < chairs * 2; index += 1) {
      const chair = meetingSeat(room, index);
      things.push(around(chair.x, chair.z, 0.3, 0.33));
    }
  }
  for (const { x, z } of plan.bellSeats.values())
    things.push(around(x, z, 0.24, 0.2));
  return things;
}

/** A map of the floor. Zero is blocked, and other values are the cost to pass. */
function drawMap(plan) {
  const columns = Math.floor(plan.width / step);
  const rows = Math.floor(plan.depth / step);
  const cost = new Float32Array(columns * rows);
  const fill = ([left, back, right, front], margin, value) => {
    const from = Math.max(0, Math.ceil((left - margin) / step));
    const to = Math.min(columns - 1, Math.floor((right + margin) / step));
    const first = Math.max(0, Math.ceil((back - margin) / step));
    const last = Math.min(rows - 1, Math.floor((front + margin) / step));
    for (let row = first; row <= last; row += 1)
      if (from <= to)
        cost.fill(value, row * columns + from, row * columns + to + 1);
  };
  fill([0.7, 0.7, plan.width - 0.7, plan.depth - 0.7], 0.35, nearCost);
  fill([0.7, 0.7, plan.width - 0.7, plan.depth - 0.7], 0.15, 1);
  const furniture = furnitureOf(plan);
  for (const thing of furniture) fill(thing, comfortable, nearCost);
  // Again over the whole edge, which the line above may have opened.
  fill([-1, -1, plan.width + 1, 0.3], 0, 0);
  fill([-1, plan.depth - 0.3, plan.width + 1, plan.depth + 1], 0, 0);
  fill([-1, -1, 0.3, plan.depth + 1], 0, 0);
  fill([plan.width - 0.3, -1, plan.width + 1, plan.depth + 1], 0, 0);
  for (const thing of furniture) fill(thing, bodySize, 0);
  return { columns, rows, cost };
}

const maps = new WeakMap();

function mapOf(plan) {
  if (!maps.has(plan)) maps.set(plan, drawMap(plan));
  return maps.get(plan);
}

/** The open square nearest to a point, which can be on a chair. */
function openSquare({ columns, rows, cost }, [x, z]) {
  const column = Math.min(columns - 1, Math.max(0, Math.round(x / step)));
  const row = Math.min(rows - 1, Math.max(0, Math.round(z / step)));
  for (let reach = 0; reach < Math.max(columns, rows); reach += 1) {
    let nearest = -1;
    let least = Infinity;
    for (let down = -reach; down <= reach; down += 1) {
      const isEdge = Math.abs(down) === reach;
      for (
        let across = -reach;
        across <= reach;
        across += isEdge ? 1 : 2 * reach
      ) {
        const [c, r] = [column + across, row + down];
        const isInside = c >= 0 && r >= 0 && c < columns && r < rows;
        const gap = Math.hypot(across, down);
        if (isInside && cost[r * columns + c] > 0 && gap < least) {
          nearest = r * columns + c;
          least = gap;
        }
      }
    }
    if (nearest >= 0) return nearest;
  }
  return -1;
}

/** A heap of squares, with the most promising one on top. */
class Queue {
  squares = [];
  ranks = [];

  push(square, rank) {
    const { squares, ranks } = this;
    let at = squares.length;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (ranks[parent] <= rank) break;
      squares[at] = squares[parent];
      ranks[at] = ranks[parent];
      at = parent;
    }
    squares[at] = square;
    ranks[at] = rank;
  }

  pop() {
    const { squares, ranks } = this;
    const [top] = squares;
    const square = squares.pop();
    const rank = ranks.pop();
    const { length } = squares;
    if (length === 0) return top;
    let at = 0;
    for (;;) {
      let child = at * 2 + 1;
      if (child + 1 < length && ranks[child + 1] < ranks[child]) child += 1;
      if (child >= length || ranks[child] >= rank) break;
      squares[at] = squares[child];
      ranks[at] = ranks[child];
      at = child;
    }
    squares[at] = square;
    ranks[at] = rank;
    return top;
  }
}

/** The cheapest squares from start to end (A*), or null when there is no way. */
function findSquares({ columns, cost }, start, end) {
  const endColumn = end % columns;
  const endRow = Math.floor(end / columns);
  const left = (square) => {
    const across = Math.abs((square % columns) - endColumn);
    const down = Math.abs(Math.floor(square / columns) - endRow);
    return Math.max(across, down) + 0.414 * Math.min(across, down);
  };
  const spent = new Float32Array(cost.length).fill(Infinity);
  const before = new Int32Array(cost.length).fill(-1);
  const done = new Uint8Array(cost.length);
  const queue = new Queue();
  spent[start] = 0;
  queue.push(start, left(start));
  while (queue.squares.length > 0) {
    const square = queue.pop();
    if (square === end) break;
    if (done[square]) continue;
    done[square] = 1;
    // The edge of the map is always blocked, so no square is off the map.
    for (const [across, down] of [
      [1, 0],
      [-1, 0],
      [0, columns],
      [0, -columns],
      [1, columns],
      [1, -columns],
      [-1, columns],
      [-1, -columns],
    ]) {
      const next = square + across + down;
      if (!cost[next] || done[next]) continue;
      const isDiagonal = across !== 0 && down !== 0;
      // Nobody squeezes past a corner.
      if (isDiagonal && (!cost[square + across] || !cost[square + down]))
        continue;
      const total = spent[square] + cost[next] * (isDiagonal ? 1.414 : 1);
      if (total >= spent[next]) continue;
      spent[next] = total;
      before[next] = square;
      queue.push(next, total + left(next));
    }
  }
  if (spent[end] === Infinity) return null;
  const squares = [end];
  while (squares.at(-1) !== start) squares.push(before[squares.at(-1)]);
  return squares.reverse().map((square) => ({ square, spent: spent[square] }));
}

/** What a straight walk between two squares costs. Infinity when it is blocked. */
function straightCost({ columns, cost }, from, to) {
  const [x, z] = [from % columns, Math.floor(from / columns)];
  const across = (to % columns) - x;
  const down = Math.floor(to / columns) - z;
  const length = Math.hypot(across, down);
  const samples = Math.ceil(length * 2);
  let total = 0;
  for (let sample = 1; sample <= samples; sample += 1) {
    const share = sample / samples;
    const here =
      cost[
        Math.round(z + down * share) * columns + Math.round(x + across * share)
      ];
    if (!here) return Infinity;
    total += here * (length / samples);
  }
  return total;
}

/** Leaves out the corners between which a straight walk is as good. */
function straighten(map, squares) {
  const corners = [squares[0]];
  let at = 0;
  while (at < squares.length - 1) {
    let next = at + 1;
    for (let ahead = at + 2; ahead < squares.length; ahead += 1) {
      const along = squares[ahead].spent - squares[at].spent;
      const direct = straightCost(
        map,
        squares[at].square,
        squares[ahead].square
      );
      if (direct <= along * 1.02 + 0.5) next = ahead;
    }
    corners.push(squares[next]);
    at = next;
  }
  return corners.map(({ square }) => [
    (square % map.columns) * step,
    Math.floor(square / map.columns) * step,
  ]);
}

/**
 * The points of the shortest comfortable walk around the furniture. Both ends are
 * { x, z }, and exit where someone steps off a chair, or a dog off a counter.
 */
export function findWay(plan, from, to) {
  const map = mapOf(plan);
  const start = openSquare(map, from.exit ?? [from.x, from.z]);
  const end = openSquare(map, to.exit ?? [to.x, to.z]);
  const squares = start < 0 || end < 0 ? null : findSquares(map, start, end);
  const ways = squares ? straighten(map, squares) : [];
  return [
    ...(from.exit ? [from.exit] : []),
    ...ways,
    ...(to.exit ? [to.exit] : []),
    [to.x, to.z],
  ];
}
