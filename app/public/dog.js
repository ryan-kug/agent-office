import { bedPlace, dogId } from './layout.js';
import { walkAlong } from './people.js';
import { move, origin, turnX, turnY, turnZ } from './voxels.js';

const speed = 2.9;
const barkTime = 1.6;
// Pico stays put for a few minutes, unless somebody comes to the bell.
const restTime = () => 150 + Math.random() * 150;

const fur = '#f8f2e7';
const shade = '#e3d6c3';
const patch = '#2c2624';
const innerEar = '#a67c72';

const scaled = (m, size) =>
  m.map((value, index) => (index % 4 === 3 ? value : value * size));

/** Black ears and eye patches with a white stripe between them. */
function addHead(boxes, m, { isAsleep, isPanting, hat }) {
  boxes.add(m, [0, 0, 0], [0.4, 0.34, 0.32], fur);
  for (const side of [-1, 1]) {
    boxes.add(m, [side * 0.14, 0.05, 0.06], [0.13, 0.24, 0.23], patch);
    boxes.add(m, [side * 0.18, -0.11, 0.03], [0.12, 0.16, 0.26], shade);
    boxes.add(m, [side * 0.15, 0.23, -0.02], [0.14, 0.14, 0.1], patch);
    boxes.add(m, [side * 0.17, 0.33, -0.02], [0.08, 0.1, 0.08], patch);
    boxes.add(m, [side * 0.15, 0.23, 0.035], [0.06, 0.11, 0.02], innerEar);
    if (isAsleep) {
      boxes.add(m, [side * 0.12, 0.03, 0.18], [0.08, 0.02, 0.02], '#8d7a70');
      continue;
    }
    boxes.add(m, [side * 0.12, 0.04, 0.18], [0.08, 0.09, 0.02], '#6e4226');
    boxes.add(m, [side * 0.12, 0.035, 0.19], [0.05, 0.06, 0.02], '#120c0a');
    boxes.add(m, [side * 0.12 + 0.02, 0.065, 0.2], [0.02, 0.025, 0.02], fur);
  }
  boxes.add(m, [0, -0.08, 0.2], [0.19, 0.15, 0.16], fur);
  boxes.add(m, [0, -0.02, 0.28], [0.09, 0.07, 0.05], '#171211');
  if (isPanting) boxes.add(m, [0, -0.17, 0.25], [0.08, 0.05, 0.1], '#e58a94');
  if (!hat) return;
  boxes.add(m, [0, 0.19, 0], [0.24, 0.06, 0.24], '#fffaf0');
  boxes.add(m, [0, 0.27, 0], [0.18, 0.12, 0.18], '#c8342f');
  boxes.add(m, [0.04, 0.36, 0], [0.11, 0.1, 0.11], '#c8342f');
  boxes.add(m, [0.09, 0.42, 0], [0.09, 0.09, 0.09], '#fffaf0');
}

function addTail(boxes, m, wag) {
  const tail = turnY(m, wag);
  boxes.add(tail, [0, 0.08, -0.05], [0.13, 0.22, 0.13], patch);
  boxes.add(tail, [0, 0.2, 0.02], [0.17, 0.12, 0.18], fur);
}

function addPico(boxes, ground, { pose, time, isBarking, season }) {
  const m = scaled(ground, 1.3);
  const isWalking = pose === 'walking';
  const wag = Math.sin(time * (isBarking || isWalking ? 16 : 5)) * 0.45;
  const hat = season === 'holidays';
  const bandana = {
    holidays: '#2f8a4c',
    winter: '#4f8fd0',
    valentines: '#e0567a',
    spring: '#f0a6c0',
    summer: '#f2b632',
    autumn: '#c8642c',
    halloween: '#7a48a8',
  }[season];

  if (pose === 'napping') {
    const breath = 1 + Math.sin(time * 1.5) * 0.04;
    boxes.add(m, [0, 0.13 * breath, 0], [0.6, 0.26 * breath, 0.44], fur);
    boxes.add(m, [-0.14, 0.25 * breath, -0.08], [0.24, 0.05, 0.22], patch);
    boxes.add(m, [-0.24, 0.1, 0.22], [0.3, 0.14, 0.14], fur);
    boxes.add(m, [-0.34, 0.1, 0.12], [0.12, 0.13, 0.16], patch);
    boxes.add(m, [0.1, 0.05, 0.28], [0.3, 0.09, 0.12], fur);
    boxes.add(m, [0.17, 0.15, 0.17], [0.38, 0.09, 0.2], bandana);
    addHead(boxes, turnZ(move(m, 0.17, 0.2, 0.24), -0.18), {
      isAsleep: true,
      hat,
    });
    return;
  }

  // Now and then Pico tilts his head.
  const tilt = time % 9 < 1.4 ? 0.3 : 0;
  const nod = isBarking ? -0.25 - Math.abs(Math.sin(time * 11)) * 0.2 : 0;
  if (isWalking) {
    const swing = Math.sin(time * 15) * 0.6;
    const bounce = Math.abs(Math.sin(time * 15)) * 0.03;
    for (const [x, z, way] of [
      [-0.11, 0.18, 1],
      [0.11, 0.18, -1],
      [-0.11, -0.2, -1],
      [0.11, -0.2, 1],
    ]) {
      const leg = turnX(move(m, x, 0.24, z), swing * way);
      boxes.add(leg, [0, -0.12, 0], [0.12, 0.25, 0.13], fur);
    }
    const body = move(m, 0, 0.34 + bounce, 0);
    boxes.add(body, [0, 0, -0.02], [0.34, 0.28, 0.56], fur);
    boxes.add(body, [0, 0.1, -0.1], [0.36, 0.13, 0.36], patch);
    boxes.add(body, [0, 0.02, 0.24], [0.38, 0.32, 0.16], fur);
    boxes.add(body, [0, 0.15, 0.27], [0.34, 0.08, 0.2], bandana);
    addTail(boxes, move(body, 0, 0.12, -0.28), wag);
    addHead(boxes, move(body, 0, 0.3, 0.36), { isPanting: true, hat });
    return;
  }

  const hop = isBarking ? Math.abs(Math.sin(time * 11)) * 0.06 : 0;
  const body = move(m, 0, hop, 0);
  boxes.add(body, [0, 0.16, -0.12], [0.44, 0.3, 0.38], fur);
  boxes.add(body, [0, 0.3, -0.18], [0.4, 0.3, 0.26], patch);
  boxes.add(body, [0, 0.36, 0.02], [0.36, 0.4, 0.28], fur);
  for (const side of [-1, 1]) {
    boxes.add(body, [side * 0.1, 0.15, 0.17], [0.12, 0.3, 0.12], fur);
    boxes.add(body, [side * 0.1, 0.04, 0.21], [0.13, 0.08, 0.18], shade);
    boxes.add(body, [side * 0.2, 0.05, 0.08], [0.13, 0.1, 0.3], fur);
  }
  boxes.add(body, [0, 0.52, 0.06], [0.36, 0.08, 0.28], bandana);
  boxes.add(body, [0, 0.45, 0.2], [0.18, 0.1, 0.04], bandana);
  addTail(boxes, move(body, 0, 0.12, -0.32), wag);
  addHead(boxes, turnX(turnZ(move(body, 0, 0.69, 0.08), tilt), nod), {
    isPanting: isBarking,
    hat,
  });
}

const bed = {
  key: 'bed',
  x: bedPlace[0],
  z: bedPlace[1],
  y: 0.12,
  yaw: 0.5,
  toLobby: [
    [bedPlace[0], 2.7],
    [1.2, 2.7],
  ],
};

/** On the floor beside someone who is asleep at their own desk. */
function besideDesk(id, { desk, seat, employee }) {
  if (employee.mood !== 'asleep' || seat !== desk) return null;
  return {
    key: `desk ${id}`,
    x: desk.left + 2.15,
    z: desk.back + 0.85,
    y: 0,
    yaw: 0.4,
    toLobby: desk.toLobby,
  };
}

/** On the front desk next to the bell, with whoever has waited longest. */
function besideBell({ bellSeats, frontDesk }) {
  const [id] = bellSeats.keys();
  if (!id) return null;
  const { x, z } = frontDesk;
  const aisle = z - 0.35;
  return {
    key: `bell ${id}`,
    x: x + 2.7,
    z: z + 3.95,
    y: 0.97,
    yaw: 0.3,
    isAtBell: true,
    // Around the people in line.
    toLobby: [
      [x + 2.7, z + 3.5],
      [x + 3.45, z + 3.5],
      [x + 3.45, aisle],
      [1.2, aisle],
      [1.2, 2.7],
    ],
  };
}

function wayBetween(from, to) {
  if (from.isAtBell && to.isAtBell) return [[to.x, to.z]];
  // Only the way to the bed goes through the lobby.
  const isInOffice = from.key !== 'bed' && to.key !== 'bed';
  const end = isInOffice ? -1 : undefined;
  return [
    ...from.toLobby.slice(0, end),
    ...to.toLobby.slice(0, end).toReversed(),
    [to.x, to.z],
  ];
}

/** Pico, the office dog. Scene moves and draws him with the people. */
export class Dog {
  path = [];
  spot = null;
  restUntil = 0;
  barkUntil = 0;
  pose = 'napping';
  y = 0;

  bark(now) {
    this.barkUntil = now + barkTime;
  }

  isBarking(now) {
    return now < this.barkUntil;
  }

  choose({ plan, people }) {
    const waiting = besideBell(plan);
    if (waiting) return waiting;
    const sleepers = [...people]
      .map(([id, person]) => besideDesk(id, person))
      .filter((spot) => spot && spot.key !== this.spot?.key);
    if (sleepers.length === 0) return bed;
    if (this.spot?.key !== 'bed' && Math.random() < 0.4) return bed;
    return sleepers[Math.floor(Math.random() * sleepers.length)];
  }

  /** His spot after the desks have moved, or null when it is gone. */
  sameSpot({ plan, people }) {
    if (this.spot.isAtBell) {
      const spot = besideBell(plan);
      return spot?.key === this.spot.key ? spot : null;
    }
    if (this.spot.key === 'bed') return besideBell(plan) ? null : bed;
    const id = this.spot.key.slice('desk '.length);
    const person = people.get(id);
    if (!person || besideBell(plan)) return null;
    return besideDesk(id, person);
  }

  goTo(spot, now, { isStill }) {
    this.path = this.spot && !isStill ? wayBetween(this.spot, spot) : [];
    this.spot = spot;
    this.restUntil = now + restTime();
  }

  step(scene, seconds, now, { isStill }) {
    if (this.path.length > 0) {
      walkAlong(this, speed * seconds, seconds);
      this.pose = 'walking';
      this.y = 0;
      return;
    }
    const same = this.spot && this.sameSpot(scene);
    if (same) this.spot = same;
    if (!same || now > this.restUntil)
      this.goTo(this.choose(scene), now, { isStill });
    if (this.path.length > 0) return;
    const { x, y, z, yaw, isAtBell } = this.spot;
    Object.assign(this, { x, y, z, yaw });
    this.pose = isAtBell || this.isBarking(now) ? 'sitting' : 'napping';
  }

  draw(boxes, { time, now, season }) {
    boxes.id = dogId;
    addPico(boxes, turnY(move(origin, this.x, this.y, this.z), this.yaw), {
      pose: this.pose,
      time,
      isBarking: this.isBarking(now),
      season,
    });
    boxes.id = 0;
  }
}
