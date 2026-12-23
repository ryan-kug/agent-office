import { hash } from './looks.js';
import { addCenterpiece, decorateWall, decorateWindow } from './seasons.js';
import {
  Boxes,
  material,
  move,
  origin,
  turnX,
  turnY,
  turnZ,
} from './voxels.js';

export const cell = { width: 2.8, depth: 3.7 };
const corridor = 2.3;
const lobby = 3.9;
const wallHeight = 3.1;
export const dogId = 251;
export const bellId = 252;
export const gongId = 253;
export const whiteboardId = 254;
export const coffeeId = 255;

export const fabrics = [
  '#c9778f',
  '#5c92bd',
  '#d99a3c',
  '#6f9c86',
  '#9777b0',
  '#c8604e',
  '#5aa7a7',
  '#b9a34a',
  '#7d93a0',
  '#7fae5a',
  '#b58261',
  '#6f7fc0',
  '#d08a6a',
  '#8f9a5f',
  '#a98fb8',
  '#a39c8e',
];

/** Rows are kept even, so the last one is never nearly empty. */
function blockOf(seatCount, widest) {
  const rows = Math.ceil(seatCount / widest);
  return { columns: Math.ceil(seatCount / rows), rows };
}

/**
 * Gives everyone a desk in the smallest room that holds all departments, which
 * is a list of { name, ids, color }. Boardrooms go in front, one for each
 * meeting { name, ids }, so that a meeting never moves a desk. The ids in waiting
 * stand at the bell, in the front corner beside the boardrooms.
 */
export function planOffice(departments, meetings, waiting) {
  const plans = [3, 4, 5, 6, 7, 8, 9, 10].map((across) =>
    planShelves(departments, across)
  );
  const plan = plans.toSorted(
    (a, b) => a.width + a.depth - b.width - b.depth
  )[0];
  addBoardrooms(plan, meetings);
  addFrontDesk(plan, waiting);
  return plan;
}

const boardroomDepth = 5;
const chairGap = 1.2;
const fewestChairs = 4;
const frontDeskWidth = 4;
const mostAtBell = 9;

/** People alternate between the two sides, so a latecomer moves nobody. */
function addBoardrooms(plan, meetings) {
  const rooms =
    meetings.length > 0 ? meetings : [{ name: 'Boardroom', ids: [] }];
  const widest = plan.width - 0.5;
  let x = corridor;
  let z = plan.depth;
  plan.frontZ = z;
  let frontX = 0;
  plan.meetingSeats = new Map();
  plan.boardrooms = rooms.map(({ name, ids }) => {
    const chairs = Math.max(fewestChairs, Math.ceil(ids.length / 2));
    const width = 1.5 + chairs * chairGap;
    // The first row shares its space with the front desk.
    const limit = z === plan.frontZ ? widest - frontDeskWidth : widest;
    if (x > corridor && x + width > limit) {
      x = corridor;
      z += boardroomDepth + 0.6;
    }
    const room = {
      name: ids.length > 0 ? `${ids.length} on ${name}` : name,
      color: '#f0c659',
      x,
      z,
      width,
      depth: boardroomDepth,
      chairs,
      people: ids.length,
    };
    for (const [index, id] of ids.entries())
      plan.meetingSeats.set(id, meetingSeat(room, index));
    x += width + 0.6;
    if (z === plan.frontZ) frontX = x;
    plan.width = Math.max(plan.width, x);
    return room;
  });
  plan.width = Math.max(plan.width, frontX + frontDeskWidth);
  plan.depth = z + boardroomDepth + 0.3;
}

/** Whoever needs an answer lines up behind the bell, three in a row. */
function addFrontDesk(plan, waiting) {
  const x = plan.width - frontDeskWidth;
  const z = plan.frontZ;
  const ids = waiting.slice(0, mostAtBell);
  plan.frontDesk = {
    name: `${waiting.length} waiting on you`,
    color: '#ff9b85',
    x,
    z,
    width: frontDeskWidth - 0.4,
    depth: boardroomDepth,
    isBusy: ids.length > 0,
  };
  plan.bellSeats = new Map(
    ids.map((id, index) => {
      const spot = [
        x + 0.7 + (index % 3) * 1.1,
        z + 3 - Math.floor(index / 3) * 1.05,
      ];
      const aisle = z - 0.35;
      return [
        id,
        {
          x: spot[0],
          z: spot[1],
          yaw: 0,
          badge: [spot[0], 2.05, spot[1]],
          isAtBell: true,
          // Only the first in line shows what they ask, or the texts overlap.
          isBehind: index > 0,
          toLobby: [
            [spot[0], aisle],
            [1.2, aisle],
            [1.2, 2.7],
          ],
        },
      ];
    })
  );
}

function meetingSeat(room, index) {
  const isFront = index % 2 === 1;
  const x = room.x + 1.75 + Math.floor(index / 2) * chairGap;
  const z = room.z + (isFront ? 3.65 : 1.35);
  const aisle = room.z + (isFront ? 4.6 : 0.4);
  return {
    x,
    z,
    yaw: isFront ? Math.PI : 0,
    badge: [x, isFront ? 0 : 0.9, z + (isFront ? 0.55 : 0.75)],
    isMeeting: true,
    toLobby: [
      [x + chairGap / 2, z],
      [x + chairGap / 2, aisle],
      [1.2, aisle],
      [1.2, 2.7],
    ],
  };
}

// Under the whiteboard.
export const bedPlace = [3.8, 0.72];
// Between the bookshelf and the coffee machine.
const gongPlace = [8.5, 0.85];

/** Puts each department on the first shelf with space for it. */
function planShelves(departments, across) {
  const shelves = [];
  for (const { name, ids, color } of departments) {
    const { columns, rows } = blockOf(ids.length, Math.min(4, across));
    const zone = {
      name,
      ids,
      color,
      columns,
      width: columns * cell.width,
      depth: rows * cell.depth,
    };
    let shelf = shelves.find(({ used }) => used + columns <= across);
    if (!shelf) {
      shelf = { used: 0, zones: [] };
      shelves.push(shelf);
    }
    shelf.used += columns;
    shelf.zones.push(zone);
  }

  const seats = new Map();
  let width = 14.4;
  let z = lobby;
  for (const { zones } of shelves) {
    let x = corridor;
    for (const zone of zones) {
      Object.assign(zone, { x, z });
      seatZone(zone, seats);
      x += zone.width + 1.1;
    }
    width = Math.max(width, x + 0.2);
    z += Math.max(...zones.map((zone) => zone.depth)) + 1.5;
  }
  return {
    zones: shelves.flatMap(({ zones }) => zones),
    seats,
    width,
    depth: z - 0.8,
    door: [1.2, 0.5],
    coffee: [width - 3.6, 1.75],
    gong: gongPlace,
  };
}

function seatZone(zone, seats) {
  for (const [index, id] of zone.ids.entries()) {
    const left = zone.x + (index % zone.columns) * cell.width;
    const back = zone.z + Math.floor(index / zone.columns) * cell.depth;
    const beside = zone.x + zone.width + 0.55;
    // The way out: past the desk, along the aisle, then behind the zone.
    const toLobby = [
      [left + 2.45, back + 0.95],
      [left + 2.45, back + 3.05],
      [beside, back + 3.05],
      [beside, zone.z - 0.7],
      [1.2, zone.z - 0.7],
      [1.2, 2.7],
    ];
    seats.set(id, {
      x: left + 1.25,
      z: back + 0.95,
      yaw: 0,
      badge: [left + 1.25, 0, back + 2.4],
      left,
      back,
      toLobby,
    });
  }
}

const cream = '#efe3c8';

function buildFloor(boxes, plan) {
  boxes.add(
    origin,
    [plan.width / 2, -0.15, plan.depth / 2],
    [plan.width, 0.3, plan.depth],
    '#e6cfa6',
    material.tiles
  );
  for (const zone of plan.zones) {
    const x = zone.x + zone.width / 2;
    const z = zone.z + zone.depth / 2 - 0.1;
    boxes.add(
      origin,
      [x, 0.01, z],
      [zone.width + 0.3, 0.03, zone.depth + 0.1],
      '#5d6b6b',
      material.carpet
    );
    boxes.add(
      origin,
      [x, 0.02, z],
      [zone.width + 0.1, 0.03, zone.depth - 0.1],
      '#75858a',
      material.carpet
    );
  }
}

function buildPlant(boxes, x, z, size = 1, y = 0) {
  const m = move(origin, x, y, z);
  boxes.add(
    m,
    [0, 0.22 * size, 0],
    [0.42 * size, 0.44 * size, 0.42 * size],
    '#b9603f'
  );
  for (let leaf = 0; leaf < 7; leaf += 1) {
    const stem = turnX(
      turnY(move(m, 0, 0.42 * size, 0), leaf * 2.4),
      0.25 + (leaf % 3) * 0.22
    );
    const height = (0.62 + (leaf % 2) * 0.28) * size;
    boxes.add(
      stem,
      [0, height / 2, 0],
      [0.17 * size, height, 0.06 * size],
      leaf % 2 ? '#3f8a4e' : '#58a75c'
    );
  }
}

function buildDeskProps(boxes, m, seed) {
  if (seed % 3 === 0) {
    boxes.add(m, [2.0, 0.9, 1.95], [0.16, 0.16, 0.16], '#b9603f');
    for (const angle of [-0.4, 0, 0.4]) {
      boxes.add(
        turnZ(move(m, 2.0, 0.96, 1.95), angle),
        [0, 0.16, 0],
        [0.08, 0.26, 0.08],
        '#4f9a55'
      );
    }
  } else if (seed % 3 === 1) {
    for (const [index, color] of ['#b8483a', '#f0e6cf', '#3d6f9e'].entries()) {
      boxes.add(
        turnY(move(m, 1.95, 0.86 + index * 0.07, 1.9), index * 0.2),
        [0, 0, 0],
        [0.36, 0.06, 0.26],
        color
      );
    }
  } else {
    boxes.add(m, [2.02, 0.92, 1.95], [0.14, 0.2, 0.14], '#2f3d44');
    for (const [index, color] of ['#e0b23c', '#c8503f', '#3f7fc4'].entries()) {
      boxes.add(
        m,
        [1.98 + index * 0.04, 1.07, 1.93 + (index % 2) * 0.05],
        [0.03, 0.16, 0.03],
        color
      );
    }
  }
  boxes.add(
    turnY(move(m, 1.62, 0.835, 1.95), 0.15),
    [0, 0, 0],
    [0.26, 0.02, 0.34],
    '#fffaf0'
  );
}

function buildChair(boxes, m) {
  boxes.add(m, [0, 0.42, 0.06], [0.6, 0.1, 0.56], '#39434d');
  boxes.add(m, [0, 0.86, -0.27], [0.58, 0.72, 0.1], '#39434d');
  boxes.add(m, [0, 0.22, 0.06], [0.08, 0.34, 0.08], '#1f262b');
  boxes.add(m, [0, 0.05, 0.06], [0.6, 0.06, 0.1], '#1f262b');
  boxes.add(m, [0, 0.05, 0.06], [0.1, 0.06, 0.6], '#1f262b');
}

function buildFrontDesk(boxes, { x, z, width }) {
  const m = move(origin, x, 0, z);
  boxes.add(
    m,
    [width / 2, 0.015, 2.7],
    [width, 0.03, 3.6],
    '#3f6f78',
    material.carpet
  );
  boxes.add(
    m,
    [width / 2, 0.45, 3.95],
    [width - 0.2, 0.9, 0.6],
    '#8a5631',
    material.wood
  );
  boxes.add(m, [width / 2, 0.93, 3.95], [width, 0.07, 0.75], '#f2ead6');
  boxes.add(m, [2.6, 1, 3.95], [0.42, 0.04, 0.32], '#fffaf0');
}

/** The bell stands in front of the first in line, and jumps when it rings. */
export const bellPlace = ({ x, z }) => move(origin, x + 0.7, 0.97, z + 3.85);

function buildGongStand(boxes, [x, z]) {
  const m = move(origin, x, 0, z);
  for (const side of [-0.66, 0.66]) {
    boxes.add(m, [side, 0.95, 0], [0.1, 1.9, 0.1], '#7a2f26');
    boxes.add(m, [side, 0.05, 0], [0.16, 0.1, 0.6], '#5c231d');
  }
  boxes.add(m, [0, 1.92, 0], [1.6, 0.12, 0.14], '#7a2f26');
}

function buildBoardroom(boxes, room) {
  const m = move(origin, room.x, 0, room.z);
  const { width, depth, chairs, people } = room;
  boxes.add(
    m,
    [width / 2, 0.01, depth / 2],
    [width + 0.2, 0.03, depth],
    '#7a5230',
    material.carpet
  );
  boxes.add(
    m,
    [width / 2, 0.02, depth / 2],
    [width - 0.1, 0.03, depth - 0.3],
    '#8f4a3f',
    material.carpet
  );

  const length = chairs * chairGap;
  const middle = 1.15 + length / 2;
  boxes.add(
    m,
    [middle, 0.8, 2.5],
    [length + 0.1, 0.1, 1.5],
    '#9a5f34',
    material.wood
  );
  boxes.add(m, [middle, 0.74, 2.5], [length - 0.1, 0.05, 1.3], '#6e4426');
  for (const x of [1.15 + 0.5, 1.15 + length - 0.5])
    boxes.add(m, [x, 0.38, 2.5], [0.3, 0.7, 0.8], '#6e4426');
  for (let index = 0; index < chairs * 2; index += 1) {
    const { x, z, yaw } = meetingSeat(room, index);
    buildChair(boxes, turnY(move(origin, x, 0, z), yaw));
  }
  buildPlant(boxes, room.x + middle, room.z + 2.5 - 0.02, 0.4, 0.85);

  // The screen at the head of the table has one bar for each person.
  const screen = turnY(move(m, 0.35, 1.5, 2.5), Math.PI / 2);
  boxes.add(screen, [0, 0, 0], [2.1, 1.2, 0.1], '#2b3238');
  boxes.add(screen, [0, -0.95, 0], [0.14, 0.8, 0.1], '#20262b');
  boxes.add(screen, [0, -1.44, 0], [1.1, 0.08, 0.5], '#20262b');
  boxes.add(
    screen,
    [0, 0, 0.06],
    [1.96, 1.06, 0.02],
    people > 0 ? '#12384a' : '#15191b',
    material.glow
  );
  const step = 1.7 / Math.max(6, people);
  for (let bar = 0; bar < people; bar += 1) {
    const height = 0.3 + ((bar * 5) % 4) * 0.14;
    boxes.add(
      screen,
      [-0.85 + step * (bar + 0.5), -0.42 + height / 2, 0.08],
      [step * 0.6, height, 0.02],
      ['#6fe3c8', '#ffd166', '#ff9b85'][bar % 3],
      material.glow
    );
  }
}

/** Where the screen of someone's laptop is while they sit in a meeting. */
export const laptopPlace = (seat) =>
  turnY(
    move(turnY(move(origin, seat.x, 0, seat.z), seat.yaw), 0, 1.08, 0.86),
    Math.PI
  );

function buildCubicle(boxes, seat, color, id) {
  const m = move(origin, seat.left, 0, seat.back);
  const seed = hash(id);
  boxes.add(m, [1.4, 0.6, 0.06], [2.8, 1.2, 0.1], color);
  boxes.add(m, [1.4, 1.23, 0.06], [2.84, 0.07, 0.15], cream);
  boxes.add(m, [0.05, 0.6, 1.15], [0.1, 1.2, 2.1], color);
  boxes.add(m, [0.05, 1.23, 1.15], [0.15, 0.07, 2.14], cream);
  for (const [index, note] of [
    '#ffe27a',
    '#fffaf0',
    '#ffb3c1',
    '#a9dbe8',
  ].entries()) {
    if ((seed >> index) % 2 === 0) continue;
    boxes.add(
      m,
      [0.45 + index * 0.52, 0.86 + ((seed >> (index + 4)) % 3) * 0.06, 0.12],
      [0.24, 0.24, 0.02],
      note
    );
  }

  boxes.add(m, [1.2, 0.79, 1.75], [2.0, 0.08, 0.92], '#c98d55', material.wood);
  boxes.add(m, [1.2, 0.42, 2.12], [1.9, 0.66, 0.06], '#9a6238', material.wood);
  boxes.add(m, [0.26, 0.38, 1.75], [0.08, 0.76, 0.8], '#8a5631');
  boxes.add(m, [1.9, 0.38, 1.75], [0.55, 0.76, 0.8], '#8a5631');
  for (const y of [0.6, 0.3])
    boxes.add(m, [1.9, y, 1.33], [0.16, 0.04, 0.04], '#e8c68f');

  buildChair(boxes, turnY(move(m, 1.25, 0, 0.85), ((seed % 5) - 2) * 0.06));

  const monitor = monitorPlace(seat);
  boxes.add(monitor, [0, 0, 0], [0.8, 0.58, 0.08], '#2b3238');
  boxes.add(monitor, [0, -0.36, -0.02], [0.1, 0.18, 0.06], '#20262b');
  boxes.add(monitor, [0, -0.43, 0], [0.36, 0.03, 0.24], '#20262b');
  boxes.add(m, [1.2, 0.85, 1.52], [0.62, 0.04, 0.22], '#e9e4d8');
  buildDeskProps(boxes, m, seed);
}

export const monitorPlace = (seat) =>
  turnY(move(origin, seat.left + 0.55, 1.27, seat.back + 1.82), 1.88);

function buildDogCorner(boxes) {
  const [x, z] = bedPlace;
  const bed = move(origin, x, 0, z);
  boxes.add(bed, [0, 0.06, 0], [1.15, 0.12, 0.9], '#5c7fa3');
  boxes.add(bed, [0, 0.13, -0.38], [1.15, 0.24, 0.14], '#476687');
  for (const side of [-0.52, 0.52])
    boxes.add(bed, [side, 0.13, 0], [0.13, 0.24, 0.9], '#476687');
  boxes.add(bed, [0, 0.125, 0.03], [0.9, 0.02, 0.7], '#f0e4cc');
  for (const [bowl, color] of [
    [1.05, '#7cc4e4'],
    [1.45, '#a8683a'],
  ]) {
    boxes.add(bed, [bowl, 0.06, 0], [0.32, 0.12, 0.32], '#d8433a');
    boxes.add(bed, [bowl, 0.125, 0], [0.22, 0.02, 0.22], color);
  }
}

function buildLobby(boxes, plan, { season }) {
  const [coffeeX] = plan.coffee;
  buildDogCorner(boxes);
  addCenterpiece(boxes, move(origin, plan.width - 0.85, 0, 2.2), { season });
  boxes.add(
    origin,
    [1.2, 0.02, 0.85],
    [1.5, 0.03, 0.9],
    '#a5493c',
    material.carpet
  );

  boxes.id = coffeeId;
  boxes.add(
    origin,
    [coffeeX, 0.45, 0.62],
    [3.2, 0.9, 0.75],
    '#8a5631',
    material.wood
  );
  boxes.add(origin, [coffeeX, 0.93, 0.62], [3.3, 0.07, 0.85], '#f2ead6');
  const machine = move(origin, coffeeX - 0.8, 0.96, 0.58);
  boxes.add(machine, [0, 0.36, 0], [0.62, 0.72, 0.5], '#c8453a');
  boxes.add(machine, [0, 0.3, 0.2], [0.42, 0.34, 0.14], '#26211f');
  boxes.add(machine, [0, 0.76, 0], [0.5, 0.1, 0.4], '#e9e4d8');
  boxes.add(
    machine,
    [0.18, 0.58, 0.26],
    [0.07, 0.07, 0.03],
    '#8ff0a4',
    material.glow
  );
  for (let cup = 0; cup < 4; cup += 1) {
    boxes.add(
      origin,
      [coffeeX - 0.1 + cup * 0.26, 1.04, 0.6 + (cup % 2) * 0.12],
      [0.15, 0.16, 0.15],
      '#fff8ea'
    );
  }
  boxes.add(origin, [coffeeX + 1.2, 1.06, 0.6], [0.4, 0.18, 0.4], '#d9a24a');
  boxes.id = 0;

  const cooler = move(origin, plan.width - 1, 0, 0.6);
  boxes.add(cooler, [0, 0.45, 0], [0.46, 0.9, 0.46], '#f2ede2');
  boxes.add(cooler, [0, 1.15, 0], [0.36, 0.5, 0.36], '#7cc4e4');
  boxes.add(cooler, [0, 0.72, 0.25], [0.2, 0.08, 0.06], '#3f7fc4');

  const shelf = move(origin, 6.9, 0, 0.42);
  boxes.add(shelf, [0, 0.85, -0.14], [1.6, 1.7, 0.08], '#6e4426');
  for (const x of [-0.78, 0.78])
    boxes.add(shelf, [x, 0.85, 0.02], [0.08, 1.7, 0.4], '#8a5631');
  for (const y of [0.05, 0.6, 1.15, 1.7])
    boxes.add(shelf, [0, y, 0.02], [1.6, 0.07, 0.4], '#8a5631');
  for (let book = 0; book < 24; book += 1) {
    const color = [
      '#b8483a',
      '#3d6f9e',
      '#d9a441',
      '#54885a',
      '#7a5a94',
      '#e6dcc4',
    ][(book * 5) % 6];
    const height = 0.3 + ((book * 7) % 4) * 0.035;
    boxes.add(
      shelf,
      [
        -0.66 + (book % 8) * 0.17,
        0.09 + Math.floor(book / 8) * 0.55 + height / 2,
        0.04,
      ],
      [0.12, height, 0.24],
      color
    );
  }

  for (const [x, z] of [
    [0.5, plan.depth - 0.6],
    [2.35, 0.55],
    [plan.width - 0.55, plan.depth - 0.6],
  ]) {
    buildPlant(boxes, x, z, 1.15);
  }
}

/** Builds one wall along its own x axis, seen from its positive z side. */
function buildWall(m, length, { sky, isNight, isBack, season }) {
  const boxes = new Boxes();
  boxes.add(
    m,
    [length / 2, wallHeight / 2, -0.12],
    [length + 0.48, wallHeight, 0.24],
    '#d8c69d'
  );
  boxes.add(
    m,
    [length / 2, 0.45, 0.02],
    [length, 0.9, 0.05],
    '#a98a5c',
    material.wood
  );
  boxes.add(m, [length / 2, 0.92, 0.04], [length, 0.07, 0.08], '#8a6a40');
  boxes.add(
    m,
    [length / 2, wallHeight + 0.04, -0.12],
    [length + 0.5, 0.1, 0.3],
    '#f3e8cc'
  );

  const windowsFrom = isBack ? 8.4 : 1.2;
  const count = Math.max(0, Math.floor((length - windowsFrom - 0.4) / 2.6));
  for (let index = 0; index < count; index += 1) {
    const x = windowsFrom + 1.1 + index * 2.6;
    boxes.add(m, [x, 1.95, 0.01], [1.9, 1.45, 0.06], '#fbf3df');
    boxes.add(m, [x, 1.95, 0.03], [1.7, 1.25, 0.05], sky, material.glow);
    for (let tower = 0; tower < 4; tower += 1) {
      const height = 0.3 + ((index * 5 + tower * 3) % 4) * 0.13;
      const at = [x - 0.62 + tower * 0.42, 1.33 + height / 2, 0.06];
      boxes.add(
        m,
        at,
        [0.36, height, 0.02],
        isNight ? '#1c2b45' : '#6d97b0',
        material.glow
      );
      boxes.add(
        m,
        [at[0] + 0.06, at[1] + 0.05, 0.075],
        [0.07, 0.07, 0.01],
        isNight ? '#ffd98a' : '#a9c9d8',
        material.glow
      );
    }
    boxes.add(m, [x, 1.95, 0.08], [0.06, 1.3, 0.05], '#fbf3df');
    boxes.add(m, [x, 1.28, 0.12], [2, 0.08, 0.2], '#fbf3df');
    decorateWindow(boxes, m, x, { season });
  }

  if (isBack) {
    boxes.add(m, [1.2, 1.1, 0.03], [1.3, 2.2, 0.08], '#6e4426');
    boxes.add(
      m,
      [1.2, 1.06, 0.07],
      [1.08, 2.06, 0.06],
      '#a8683a',
      material.wood
    );
    boxes.add(m, [1.2, 1.6, 0.1], [0.6, 0.6, 0.03], sky, material.glow);
    boxes.add(m, [1.6, 1.0, 0.13], [0.1, 0.1, 0.1], '#f0c659');
    boxes.id = whiteboardId;
    boxes.add(m, [4.5, 1.85, 0.05], [3.1, 1.6, 0.08], '#8d979b');
    boxes.add(m, [4.5, 1.85, 0.08], [2.9, 1.4, 0.06], '#fbfcf8');
    boxes.add(m, [4.5, 1.06, 0.14], [2.2, 0.05, 0.14], '#8d979b');
    // The board above the books, for what is done this week.
    boxes.add(m, [6.95, 2.4, 0.05], [1.6, 1.1, 0.08], '#6e4426');
    boxes.add(m, [6.95, 2.4, 0.08], [1.46, 0.96, 0.06], '#cfa56b');
    boxes.id = 0;
  }
  decorateWall(boxes, m, length, { season, isBack });
  return boxes;
}

export function buildOffice(plan, employees, { hour, season }) {
  const isNight = hour < 6 || hour >= 20;
  let sky = '#8fd0ee';
  if (isNight) sky = '#14213f';
  else if (hour < 8 || hour >= 17) sky = '#f4a97e';
  const setting = { sky, isNight, season };

  const room = new Boxes();
  buildFloor(room, plan);
  buildLobby(room, plan, { season });
  for (const boardroom of plan.boardrooms) buildBoardroom(room, boardroom);
  buildFrontDesk(room, plan.frontDesk);
  buildGongStand(room, plan.gong);
  for (const zone of plan.zones) {
    for (const employee of employees.filter(
      (candidate) => candidate.zone === zone.name
    )) {
      room.id = employee.mark;
      buildCubicle(room, plan.seats.get(employee.id), zone.color, employee.id);
    }
  }
  const { width, depth } = plan;
  return {
    room,
    wallBack: buildWall(origin, width, { ...setting, isBack: true }),
    wallLeft: buildWall(
      turnY(move(origin, 0, 0, depth), Math.PI / 2),
      depth,
      setting
    ),
    wallFront: buildWall(
      turnY(move(origin, width, 0, depth), Math.PI),
      width,
      setting
    ),
    wallRight: buildWall(
      turnY(move(origin, width, 0, 0), -Math.PI / 2),
      depth,
      setting
    ),
  };
}
