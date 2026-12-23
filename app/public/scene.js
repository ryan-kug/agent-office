import { Dog } from './dog.js';
import {
  bellId,
  bellPlace,
  buildOffice,
  coffeeId,
  dogId,
  gongId,
  laptopPlace,
  monitorPlace,
  planOffice,
  whiteboardId,
} from './layout.js';
import { lookOf } from './looks.js';
import { addAura, addPerson, addScreen, walkAlong } from './people.js';
import { seasonOf } from './seasons.js';
import {
  Boxes,
  Renderer,
  material,
  move,
  origin,
  turnX,
  turnY,
  turnZ,
} from './voxels.js';
import { findWay } from './walkways.js';

const walkingSpeed = 2.6;
const mostHelpersShown = 3;
const gongTime = 3;
const confettiTime = 4.5;
const confettiColors = [
  '#ffd166',
  '#ff6f61',
  '#5fd6a4',
  '#5cb3f0',
  '#c792ea',
  '#fffaf0',
];
const nothing = () => {};
// Seconds between two people getting coffee by themselves, in the whole office.
const quietTime = () => 240 + Math.random() * 240;
const stillness = matchMedia('(prefers-reduced-motion: reduce)');

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** Column-major matrix for a camera without perspective. */
function flatView(
  { right, up, back },
  target,
  spanX,
  spanY,
  spanZ,
  shift = [0, 0]
) {
  const rows = [
    right.map((value) => value / spanX),
    up.map((value) => value / spanY),
    back.map((value) => -value / spanZ),
  ];
  const offsets = rows.map(
    (row, index) => -dot(row, target) + (shift[index] ?? 0)
  );
  return [0, 1, 2]
    .flatMap((column) => [rows[0][column], rows[1][column], rows[2][column], 0])
    .concat(offsets, 1);
}

function axesOf(yaw, pitch) {
  const back = [
    Math.cos(pitch) * Math.sin(yaw),
    Math.sin(pitch),
    Math.cos(pitch) * Math.cos(yaw),
  ];
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const up = [
    -Math.sin(pitch) * Math.sin(yaw),
    Math.cos(pitch),
    -Math.sin(pitch) * Math.cos(yaw),
  ];
  return { right, up, back };
}

const sun = (() => {
  const length = Math.hypot(-0.35, 1, 0.55);
  return [-0.35 / length, 1 / length, 0.55 / length];
})();

function lightAt(hour) {
  if (hour < 6 || hour >= 20)
    return {
      ambient: [0.5, 0.55, 0.75],
      sunColor: [0.34, 0.33, 0.4],
      background: [0.05, 0.07, 0.12],
    };
  if (hour < 8 || hour >= 17)
    return {
      ambient: [0.62, 0.56, 0.6],
      sunColor: [0.6, 0.45, 0.32],
      background: [0.14, 0.13, 0.18],
    };
  return {
    ambient: [0.66, 0.67, 0.72],
    sunColor: [0.5, 0.47, 0.4],
    background: [0.1, 0.16, 0.19],
  };
}

/**
 * The room, its people and the camera. Calls onPick with an employee id,
 * 'whiteboard' or null, onHover the same way, and onFrame after each redraw.
 * onRing gets the id of whoever just reached the bell, and onGong the cheer that
 * the gong just sounded for. onBark follows a click on Pico.
 */
export class Scene {
  constructor(
    canvas,
    {
      onPick,
      onHover,
      onFrame,
      onRing = nothing,
      onGong = nothing,
      onBark = nothing,
      background = null,
      isInPage = false,
    }
  ) {
    this.canvas = canvas;
    this.background = background;
    // Inside a longer page a plain scroll has to move the page, not the camera.
    this.isInPage = isInPage;
    this.isPaused = false;
    this.renderer = new Renderer(canvas);
    this.onPick = onPick;
    this.onHover = onHover;
    this.onFrame = onFrame;
    this.onRing = onRing;
    this.onGong = onGong;
    this.onBark = onBark;
    this.dog = new Dog();
    this.rangAt = -Infinity;
    this.gongAt = -Infinity;
    this.cheers = [];
    this.confetti = [];
    this.people = new Map();
    this.leaving = [];
    this.dismissed = null;
    this.returning = new Set();
    this.waitingUpdate = null;
    this.nextBreak = quietTime();
    this.notes = [];
    this.moving = new Boxes();
    this.auras = new Boxes();
    this.camera = {
      yaw: Math.PI / 4,
      pitch: 0.62,
      zoom: 40,
      target: [8, 0, 8],
    };
    this.goal = structuredClone(this.camera);
    this.insets = { left: 0, right: 0, top: 0, bottom: 0 };
    this.shift = [0, 0];
    this.hovered = 0;
    this.pointer = null;
    this.isFitted = true;
    this.lastTime = performance.now();
    this.listen();
    new ResizeObserver(() => this.isFitted && this.fit()).observe(canvas);
    requestAnimationFrame((time) => this.frame(time));
  }

  /**
   * Takes [{ id, mood, zone, activeHelpers, faded }] grouped as departments, and
   * the meetings as [{ name, ids }]. waiting lists who needs an answer, the
   * longest wait first.
   */
  update(departments, employees, meetings, waiting) {
    if (this.seeOut(employees)) {
      this.waitingUpdate = [departments, employees, meetings, waiting];
      for (const employee of employees) {
        const person = this.people.get(employee.id);
        if (person) this.dress(person, employee);
      }
      return;
    }
    this.waitingUpdate = null;
    const seating = JSON.stringify([departments, meetings, waiting]);
    const hour = new Date().getHours();
    if (seating !== this.seating || hour !== this.hour) {
      const isFirst = !this.plan;
      const plan = planOffice(departments, meetings, waiting);
      const before = this.people;
      this.people = new Map();
      for (const [index, employee] of employees.entries()) {
        const desk = plan.seats.get(employee.id);
        const seat =
          plan.bellSeats.get(employee.id) ??
          plan.meetingSeats.get(employee.id) ??
          desk;
        const person =
          before.get(employee.id) ??
          this.hire(employee.id, plan, seat, isFirst);
        if (!seat.isAtBell) person.hasRung = false;
        // Higher marks are taken. Anyone after these opens from the list only.
        person.mark = index < 250 ? index + 1 : 0;
        person.newSeat =
          person.seat !== undefined &&
          (person.seat.x !== seat.x || person.seat.z !== seat.z);
        person.oldSeat = person.seat;
        person.hasNewDesk =
          person.desk !== undefined &&
          (person.desk.x !== desk.x || person.desk.z !== desk.z);
        person.seat = seat;
        person.desk = desk;
        this.people.set(employee.id, person);
      }
      this.sayGoodbye(before, plan);
      const movers = [...this.people.values()].filter(
        (person) => person.newSeat
      );
      // One person changing desks walks. When the whole floor shifts, nobody does.
      const isShift = movers.filter((person) => person.hasNewDesk).length > 2;
      for (const person of movers) {
        const staysInMeeting =
          person.oldSeat.isMeeting && person.seat.isMeeting;
        const { oldSeat, seat } = person;
        if (oldSeat.isAtBell && seat.isAtBell && !stillness.matches)
          person.path = [[seat.x, seat.z]];
        else if (!isShift && !staysInMeeting && !stillness.matches)
          this.walkTo(person, seat, plan);
        else this.sit(person);
      }
      // The furniture may have moved for those who are on their way.
      for (const person of this.people.values()) {
        if (person.newSeat || person.path.length === 0) continue;
        const [x, z] = person.path.at(-1);
        const isGoingHome = x === person.seat.x && z === person.seat.z;
        person.path = findWay(
          plan,
          person,
          isGoingHome ? person.seat : { x, z }
        );
      }
      this.plan = plan;
      this.hour = hour;
      this.season = seasonOf(new Date());
      this.seating = seating;
      const marked = employees.map((employee) => ({
        ...employee,
        mark: this.people.get(employee.id).mark,
      }));
      this.office = Object.entries(
        buildOffice(plan, marked, { hour, season: this.season })
      );
      this.uploadOffice();
      if (isFirst || this.isFitted) this.fit({ isInstant: isFirst });
    }
    for (const employee of employees) {
      const person = this.people.get(employee.id);
      this.dress(person, employee);
      const mustReturn =
        employee.mood === 'working' || employee.mood === 'needs-you';
      if (person.outing && !person.outing.cheer && mustReturn)
        this.recall(person);
    }
  }

  dress(person, employee) {
    person.employee = employee;
    person.look = {
      ...lookOf(employee.id),
      ...employee.look,
      isPowered: employee.isPowered,
    };
  }

  /** Whoever is dismissed takes a box along, and brings it when they return. */
  setDismissed(ids) {
    const dismissed = new Set(ids);
    for (const id of (this.dismissed ?? dismissed).difference(dismissed))
      this.returning.add(id);
    this.dismissed = dismissed;
  }

  /** Takes the columns that whiteboard.js makes. */
  pinNotes(columns) {
    this.notes = columns;
  }

  /**
   * Sends dismissed people out with their box, and says whether anyone is still
   * on the way. Until then the desks stay, or they would walk through them.
   */
  seeOut(employees) {
    if (stillness.matches) return false;
    const staying = new Set(employees.map(({ id }) => id));
    for (const [id, person] of this.people) {
      if (staying.has(id) || !this.dismissed?.has(id)) continue;
      person.hasBox = true;
      this.people.delete(id);
      this.walkOut(person, this.plan);
      // Whoever comes back before the door closes needs a seat again.
      this.seating = null;
    }
    return this.leaving.some(({ hasBox }) => hasBox);
  }

  /** One or two people who are gone walk out. A bigger change is just made. */
  sayGoodbye(before, plan) {
    const gone = [...before].filter(([id]) => !this.people.has(id));
    if (gone.length > 2 || stillness.matches) return;
    for (const [, person] of gone) this.walkOut(person, plan);
  }

  walkOut(person, plan) {
    const start = this.placeOf(person);
    // The room may just have become smaller.
    person.x = Math.min(person.x, plan.width - 1);
    person.z = Math.min(person.z, plan.depth - 1);
    const [x, z] = plan.door;
    person.path = findWay(plan, start, { x, z });
    this.leaving.push(person);
  }

  uploadOffice() {
    for (const [name, boxes] of this.office ?? [])
      this.renderer.upload(name, boxes);
  }

  hire(id, plan, seat, isFirst) {
    const person = {
      offset: Math.random() * 20,
      path: [],
      outing: null,
      hasBox: this.returning.delete(id),
      // Those already waiting when the page opens do not ring again.
      hasRung: isFirst,
    };
    if (isFirst || stillness.matches) {
      this.sit(person, seat);
    } else {
      [person.x, person.z] = plan.door;
      person.yaw = 0;
      person.path = findWay(plan, person, seat);
    }
    return person;
  }

  sit(person, seat = person.seat) {
    Object.assign(person, {
      x: seat.x,
      z: seat.z,
      yaw: seat.yaw,
      path: [],
      outing: null,
    });
  }

  /** Where a walk starts: their seat, or the floor when they are not on it. */
  placeOf(person) {
    const seat = person.oldSeat ?? person.seat;
    const isSeated = person.x === seat.x && person.z === seat.z;
    return isSeated ? seat : { x: person.x, z: person.z };
  }

  walkTo(person, seat, plan = this.plan) {
    person.path = findWay(plan, this.placeOf(person), seat);
    person.outing = null;
  }

  recall(person) {
    if (person.outing.isReturning) return;
    person.path = findWay(this.plan, person, person.seat);
    person.outing.isReturning = true;
  }

  sendForCoffee(person) {
    const spot = [...this.people.values()].filter(
      (other) => other.outing
    ).length;
    const [x, z] = this.plan.coffee;
    const place = [x - 1.3 + (spot % 5) * 0.65, z + Math.floor(spot / 5) * 0.6];
    person.outing = { isReturning: false, waitUntil: 0 };
    person.path = findWay(this.plan, person.seat, { x: place[0], z: place[1] });
  }

  /** Those of these moods who sit still and can go. */
  freeFor(moods) {
    if (stillness.matches) return [];
    return [...this.people.values()].filter(
      ({ employee, outing, path }) =>
        moods.includes(employee.mood) && !outing && path.length === 0
    );
  }

  /** Queues { id, ... }: that person sounds the gong, or it sounds by itself. */
  cheer(cheer) {
    this.cheers.push(cheer);
  }

  startCheer(now) {
    const isBusy =
      now - this.gongAt < gongTime ||
      [...this.people.values()].some(({ outing }) => outing?.cheer);
    if (isBusy || this.cheers.length === 0) return;
    const cheer = this.cheers.shift();
    const person = this.freeFor(['working', 'resting', 'asleep']).find(
      (candidate) => candidate === this.people.get(cheer.id)
    );
    if (!person) {
      this.soundGong(cheer, now);
      return;
    }
    const [x, z] = this.plan.gong;
    person.outing = { isReturning: false, waitUntil: 0, cheer };
    person.path = findWay(this.plan, person.seat, { x: x - 0.75, z: z + 0.95 });
  }

  ring(id) {
    this.rangAt = this.lastTime / 1000;
    this.onRing(id);
  }

  soundGong(cheer, now) {
    this.gongAt = now;
    this.onGong(cheer);
    if (stillness.matches) return;
    const [x, z] = this.plan.gong;
    this.confetti = Array.from({ length: 90 }, (_, index) => ({
      from: [x, 1.6, z + 0.3],
      speed: [
        (Math.random() - 0.5) * 5,
        3 + Math.random() * 3.5,
        Math.random() * 3.6,
      ],
      spin: 2 + Math.random() * 6,
      color: confettiColors[index % confettiColors.length],
    }));
  }

  /** The gong, the bell and the confetti, which all move. */
  drawParty(boxes, now) {
    const [x, z] = this.plan.gong;
    const sinceGong = now - this.gongAt;
    const sway =
      sinceGong > 8 || stillness.matches
        ? 0
        : Math.sin(sinceGong * 14) * 0.3 * Math.exp(-sinceGong * 0.9);
    boxes.id = gongId;
    const disc = turnX(move(origin, x, 1.86, z), sway);
    for (const [width, height] of [
      [0.62, 1.1],
      [1.1, 0.62],
      [0.9, 0.9],
    ])
      boxes.add(disc, [0, -0.66, 0], [width, height, 0.07], '#d9a23a');
    boxes.add(disc, [0, -0.66, 0.05], [0.34, 0.34, 0.06], '#f6d27a');

    const sinceRing = now - this.rangAt;
    const jump =
      sinceRing < 1.6 && !stillness.matches
        ? Math.abs(Math.sin(sinceRing * 12)) * 0.12
        : 0;
    boxes.id = bellId;
    const bell = move(bellPlace(this.plan.frontDesk), 0, jump, 0);
    boxes.add(bell, [0, 0.03, 0], [0.4, 0.06, 0.4], '#3a2a20');
    boxes.add(bell, [0, 0.13, 0], [0.34, 0.14, 0.34], '#f0c659');
    boxes.add(bell, [0, 0.23, 0], [0.22, 0.08, 0.22], '#f0c659');
    boxes.add(bell, [0, 0.29, 0], [0.07, 0.06, 0.07], '#fff3cf');

    boxes.id = 0;
    if (sinceGong > confettiTime) return;
    for (const { from, speed, spin, color } of this.confetti) {
      const height = from[1] + speed[1] * sinceGong - 3.4 * sinceGong ** 2;
      const at = [
        Math.min(this.plan.width - 0.3, from[0] + speed[0] * sinceGong),
        Math.max(0.05, height),
        Math.max(0.3, from[2] + speed[2] * sinceGong),
      ];
      const turned = height > 0.05 ? sinceGong * spin : 0;
      boxes.add(
        turnX(turnY(move(origin, ...at), turned), turned),
        [0, 0, 0],
        [0.13, 0.02, 0.13],
        color,
        material.glow
      );
    }
  }

  coffeeBreak() {
    for (const person of this.freeFor(['resting', 'asleep']))
      this.sendForCoffee(person);
  }

  /** Now and then one person goes by themselves, but not out of a meeting. */
  passTime(seconds) {
    this.nextBreak -= seconds;
    if (this.nextBreak > 0) return;
    this.nextBreak = quietTime();
    const free = this.freeFor(['resting']).filter(
      ({ seat }) => !seat.isMeeting
    );
    if (free.length > 0)
      this.sendForCoffee(free[Math.floor(Math.random() * free.length)]);
  }

  step(person, seconds, now) {
    if (person.path.length > 0) {
      walkAlong(person, walkingSpeed * seconds, seconds);
      return 'walking';
    }
    person.hasBox = false;
    if (person.outing?.isReturning) person.outing = null;
    if (person.outing?.cheer) {
      const { outing } = person;
      person.yaw = 2.5;
      if (!outing.waitUntil) {
        outing.waitUntil = now + gongTime;
        this.soundGong(outing.cheer, now);
      }
      if (now > outing.waitUntil) this.recall(person);
      return 'gong';
    }
    if (person.outing) {
      person.yaw = Math.PI + Math.sin(person.offset) * 0.9;
      person.outing.waitUntil ||= now + 6 + (person.offset % 5);
      if (now > person.outing.waitUntil) this.recall(person);
      return 'break';
    }
    const { isPosing } = person.employee;
    person.yaw = isPosing
      ? // Turned a little, so that light falls on the face.
        this.camera.yaw - 0.5
      : person.seat.yaw;
    if (isPosing && !person.seat.isAtBell) return 'posing';
    if (!person.seat.isAtBell) return person.employee.mood;
    if (!person.hasRung) {
      person.hasRung = true;
      this.ring(person.employee.id);
    }
    return 'ringing';
  }

  drawPeople(seconds, now) {
    const boxes = this.moving;
    boxes.clear();
    this.auras.clear();
    const clockTime = stillness.matches ? 0.5 : now;
    for (const person of this.people.values()) {
      const pose = this.step(person, seconds, now);
      const { employee, seat, desk } = person;
      person.pose = pose;
      boxes.id = person.mark;
      boxes.faded = employee.faded ? 1 : 0;
      const time = clockTime + person.offset;
      const body = turnY(move(origin, person.x, 0, person.z), person.yaw);
      addPerson(boxes, body, person.look, {
        pose,
        time,
        turn: pose === 'working' && !seat.isMeeting ? -0.3 : 0,
        hasBox: person.hasBox,
      });
      if (employee.isPowered && !employee.faded)
        addAura(this.auras, move(origin, person.x, 0, person.z), {
          time,
          isLow: pose === 'asleep',
          cameraYaw: this.camera.yaw,
        });
      const isAway = ['walking', 'break', 'gong'].includes(pose);
      addScreen(boxes, monitorPlace(desk), {
        mood: isAway || seat.isMeeting ? 'asleep' : employee.mood,
        time,
      });
      if (seat.isMeeting && !isAway) {
        const laptop = laptopPlace(seat);
        boxes.add(laptop, [0, 0, 0.02], [0.72, 0.5, 0.04], '#c9ced1');
        boxes.add(laptop, [0, -0.22, 0.24], [0.72, 0.04, 0.44], '#c9ced1');
        addScreen(boxes, laptop, { mood: employee.mood, time });
      }
      for (
        let helper = 0;
        helper < Math.min(employee.activeHelpers, mostHelpersShown);
        helper += 1
      ) {
        const beside = turnY(
          move(origin, desk.left + 2.45, 0, desk.back + 0.6 + helper * 0.75),
          -1.2
        );
        const small = beside.map((value, index) =>
          index % 4 === 3 ? value : value * 0.68
        );
        addPerson(boxes, small, lookOf(`${employee.id} helper ${helper}`), {
          pose: 'break',
          time: time + helper,
        });
      }
    }
    boxes.id = 0;
    boxes.faded = 0;
    for (const person of this.leaving) {
      const pose = this.step(person, seconds, now);
      const body = turnY(move(origin, person.x, 0, person.z), person.yaw);
      addPerson(boxes, body, person.look, {
        pose,
        time: clockTime + person.offset,
        hasBox: person.hasBox,
      });
    }
    this.dog.step(this, seconds, now, { isStill: stillness.matches });
    this.dog.draw(boxes, { time: clockTime, now, season: this.season });
    this.drawParty(boxes, now);
    this.drawWallDetails(boxes);
  }

  /** The clock and the notes on the whiteboard hang on the back wall. */
  drawWallDetails(boxes) {
    if (Math.cos(this.camera.yaw) <= 0) return;
    const now = new Date();
    const clock = move(origin, 2.35, 2.45, 0.08);
    boxes.add(clock, [0, 0, 0], [0.62, 0.62, 0.05], '#3a2a20');
    boxes.add(clock, [0, 0, 0.03], [0.5, 0.5, 0.03], '#fffaf0');
    const hour = (now.getHours() % 12) + now.getMinutes() / 60;
    for (const [turn, length, width] of [
      [hour / 12, 0.13, 0.05],
      [now.getMinutes() / 60, 0.2, 0.035],
    ]) {
      boxes.add(
        turnZ(move(clock, 0, 0, 0.06), -turn * Math.PI * 2),
        [0, length / 2, 0],
        [width, length, 0.02],
        '#2a2523'
      );
    }
    boxes.id = whiteboardId;
    const places = [
      { left: 3.12, top: 2.5, width: 1.34, color: '#ffd84f' },
      { left: 4.54, top: 2.5, width: 1.34, color: '#8cc8ee' },
      { left: 6.27, top: 2.84, width: 1.36, height: 0.88, color: '#8fe08a' },
    ];
    for (const [side, { notes, isDone }] of this.notes.entries()) {
      // Notes get smaller when there are more of them.
      const { left, top, width, height = 1.17, color } = places[side];
      const across = Math.max(
        4,
        Math.ceil(Math.sqrt((notes.length * width) / height))
      );
      const step = width / across;
      for (const [index, { workers }] of notes.entries()) {
        const at = [
          left + (index % across) * step + step / 2,
          top - Math.floor(index / across) * step - step / 2,
          0.13,
        ];
        const isBusy =
          !isDone && workers.some(({ status }) => status !== 'done');
        boxes.add(
          origin,
          at,
          [step * 0.8, step * 0.8, 0.02],
          isBusy ? '#5fd6a4' : color,
          material.glow
        );
        // A pin shows that somebody has worked on it.
        if (workers.length > 0)
          boxes.add(
            origin,
            [at[0], at[1] + step * 0.25, 0.15],
            [step * 0.24, step * 0.24, 0.03],
            '#c2361a'
          );
      }
    }
    boxes.id = 0;
  }

  /** Where a spot in the room lands on the page, in CSS pixels. */
  project(point) {
    const { zoom, target } = this.camera;
    const { right, up } = this.axes;
    const offset = [
      point[0] - target[0],
      point[1] - target[1],
      point[2] - target[2],
    ];
    return [
      this.canvas.clientWidth / 2 + this.shift[0] + dot(offset, right) * zoom,
      this.canvas.clientHeight / 2 + this.shift[1] - dot(offset, up) * zoom,
    ];
  }

  frame(time) {
    requestAnimationFrame((next) => this.frame(next));
    const seconds = Math.min(0.1, (time - this.lastTime) / 1000);
    // 30 pictures a second suits pixel art and leaves the computer cool.
    if (seconds < 0.03 || !this.plan || this.isPaused) return;
    if (this.canvas.clientWidth === 0) return;
    this.lastTime = time;
    this.glide(seconds);
    this.axes = axesOf(this.camera.yaw, this.camera.pitch);
    this.passTime(seconds);
    this.startCheer(time / 1000);
    this.leaving = this.leaving.filter(({ path }) => path.length > 0);
    if (this.waitingUpdate) this.update(...this.waitingUpdate);
    this.drawPeople(seconds, time / 1000);
    this.renderer.upload('people', this.moving);
    this.renderer.upload('aura', this.auras);
    this.render();
    if (this.pointer && !this.drag) this.hoverAt(this.pointer);
    this.onFrame();
  }

  glide(seconds) {
    const { camera, goal } = this;
    const pull = stillness.matches ? 1 : 1 - Math.exp(-seconds * 11);
    for (const key of ['yaw', 'pitch', 'zoom'])
      camera[key] += (goal[key] - camera[key]) * pull;
    const { right, top, bottom } = this.insets;
    // Open windows matter when looking at one desk, not at the whole room.
    const left = this.isFitted ? 0 : this.insets.left;
    const center = [(left - right) / 2, (top - bottom) / 2];
    this.shift = this.shift.map(
      (value, index) => value + (center[index] - value) * pull
    );
    camera.target = camera.target.map(
      (value, index) => value + (goal.target[index] - value) * pull
    );
  }

  render() {
    const { canvas, camera, axes, plan } = this;
    const pixel = devicePixelRatio >= 2 ? 1.5 : 2;
    const width = Math.max(1, Math.round(canvas.clientWidth / pixel));
    const height = Math.max(1, Math.round(canvas.clientHeight / pixel));
    this.renderer.resize(width, height);
    // Moving in whole pixels keeps the picture from shimmering while panning.
    const unit = pixel / camera.zoom;
    const snap = (axis) =>
      Math.round(dot(camera.target, axis) / unit) * unit -
      dot(camera.target, axis);
    const [byRight, byUp] = [snap(axes.right), snap(axes.up)];
    const target = camera.target.map(
      (value, index) =>
        value + axes.right[index] * byRight + axes.up[index] * byUp
    );
    const spanX = canvas.clientWidth / 2 / camera.zoom;
    const spanY = canvas.clientHeight / 2 / camera.zoom;
    const shift = [
      (this.shift[0] / canvas.clientWidth) * 2,
      (-this.shift[1] / canvas.clientHeight) * 2,
    ];

    const sunYaw = Math.atan2(sun[0], sun[2]);
    const reach = Math.hypot(plan.width, plan.depth) / 2 + 2;
    const sunView = flatView(
      axesOf(sunYaw, Math.asin(sun[1])),
      [plan.width / 2, 0, plan.depth / 2],
      reach,
      reach,
      45
    );

    const facesCamera = {
      wallBack: Math.cos(camera.yaw),
      wallLeft: Math.sin(camera.yaw),
      wallFront: -Math.cos(camera.yaw),
      wallRight: -Math.sin(camera.yaw),
    };
    const walls = Object.keys(facesCamera).filter(
      (name) => facesCamera[name] > 0.02
    );
    this.renderer.draw({
      groups: ['room', ...walls, 'people'],
      view: flatView(axes, target, spanX, spanY, 100, shift),
      sunView,
      sun,
      hovered: this.hovered,
      // A pale page needs a bright room, whatever the time.
      ...lightAt(this.background ? 12 : this.hour),
      ...(this.background && { background: this.background }),
    });
  }

  /** Shows the whole room in the part of the page that no panel covers. */
  fit({ isInstant = false } = {}) {
    if (!this.plan || this.canvas.clientWidth === 0) return;
    const { width, depth } = this.plan;
    const { right, up } = axesOf(this.goal.yaw, this.goal.pitch);
    const corners = [0, width].flatMap((x) =>
      [0, depth].flatMap((z) => [0, 3.2].map((y) => [x, y, z]))
    );
    const range = (axis) => {
      const values = corners.map((corner) => dot(corner, axis));
      return [Math.min(...values), Math.max(...values)];
    };
    const [left, rightmost] = range(right);
    const [low, high] = range(up);
    const roomX = this.canvas.clientWidth - this.insets.right - 24;
    const roomY =
      this.canvas.clientHeight - this.insets.top - this.insets.bottom - 24;
    this.goal.zoom = clamp(
      Math.min(roomX / (rightmost - left), roomY / (high - low)),
      14,
      70
    );
    const acrossX = (left + rightmost) / 2;
    const acrossY = (low + high) / 2;
    this.goal.target = right.map(
      (value, index) => value * acrossX + up[index] * acrossY
    );
    this.isFitted = true;
    if (!isInstant) return;
    this.camera = structuredClone(this.goal);
    const { right: covered, top, bottom } = this.insets;
    this.shift = [-covered / 2, (top - bottom) / 2];
  }

  visit(id, { zoom = 62 } = {}) {
    const person = this.people.get(id);
    if (!person) return;
    this.goal.target = [person.seat.x, 0.8, person.seat.z];
    this.goal.zoom = Math.max(this.goal.zoom, zoom);
    this.isFitted = false;
  }

  rotate(byYaw, byPitch = 0) {
    this.goal.yaw += byYaw;
    this.goal.pitch = clamp(this.goal.pitch + byPitch, 0.3, 1.3);
    if (this.isFitted) this.fit();
  }

  zoomBy(factor, at = null) {
    const before = this.goal.zoom;
    this.goal.zoom = clamp(before * factor, 12, 130);
    this.isFitted = false;
    if (!at) return;
    // Keep the spot under the pointer in place.
    const x = at[0] - this.canvas.clientWidth / 2 - this.shift[0];
    const y = at[1] - this.canvas.clientHeight / 2 - this.shift[1];
    const change = 1 / before - 1 / this.goal.zoom;
    this.pan(-x * change * this.goal.zoom, -y * change * this.goal.zoom);
  }

  pan(x, y) {
    const { yaw, pitch, zoom } = this.goal;
    const across = -x / zoom;
    const along = -y / zoom / Math.sin(pitch);
    this.goal.target[0] += Math.cos(yaw) * across + Math.sin(yaw) * along;
    this.goal.target[2] += -Math.sin(yaw) * across + Math.cos(yaw) * along;
    this.isFitted = false;
  }

  thingAt([x, y]) {
    const scale = this.canvas.width / this.canvas.clientWidth;
    const mark = this.renderer.pick(
      Math.floor(x * scale),
      Math.floor(y * scale)
    );
    if (mark === whiteboardId) return { mark, thing: 'whiteboard' };
    if (mark === coffeeId) return { mark, thing: 'coffee' };
    if (mark === dogId) return { mark, thing: 'pico' };
    if (mark === gongId) return { mark, thing: 'gong' };
    if (mark === bellId) return { mark, thing: 'bell' };
    const person =
      mark > 0 &&
      [...this.people.entries()].find(
        ([, candidate]) => candidate.mark === mark
      );
    return person ? { mark, thing: person[0] } : { mark: 0, thing: null };
  }

  hoverAt(point) {
    const { mark, thing } = this.thingAt(point);
    if (mark === this.hovered) return;
    this.hovered = mark;
    this.canvas.style.cursor = thing ? 'pointer' : 'grab';
    this.onHover(thing);
  }

  listen() {
    const { canvas } = this;
    const pointers = new Map();
    let travelled = 0;
    const place = (event) => [event.offsetX, event.offsetY];

    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    // Sleep or a graphics reset empties the graphics card, so send it all again.
    canvas.addEventListener('webglcontextlost', (event) =>
      event.preventDefault()
    );
    canvas.addEventListener('webglcontextrestored', () => {
      this.renderer = new Renderer(canvas);
      this.uploadOffice();
    });
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, place(event));
      travelled = 0;
      this.drag = true;
    });
    canvas.addEventListener('pointermove', (event) => {
      this.pointer = place(event);
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const [x, y] = [this.pointer[0] - last[0], this.pointer[1] - last[1]];
      travelled += Math.abs(x) + Math.abs(y);
      if (pointers.size === 2) {
        const other = [...pointers.entries()].find(
          ([id]) => id !== event.pointerId
        )[1];
        const spread = (point) =>
          Math.hypot(point[0] - other[0], point[1] - other[1]);
        this.zoomBy(spread(this.pointer) / Math.max(1, spread(last)), other);
      } else if (event.buttons === 2 || event.shiftKey) {
        this.rotate(-x * 0.008, y * 0.006);
      } else if (travelled > 4) {
        canvas.style.cursor = 'grabbing';
        this.pan(x, y);
      }
      pointers.set(event.pointerId, this.pointer);
    });
    const release = (event) => {
      pointers.delete(event.pointerId);
      this.drag = pointers.size > 0;
      canvas.style.cursor = 'grab';
      if (event.type !== 'pointerup' || travelled > 4 || event.button !== 0)
        return;
      const { thing } = this.thingAt(place(event));
      if (thing === 'coffee') this.coffeeBreak();
      else if (thing === 'gong') this.cheer({ id: null, tickets: [] });
      else if (thing === 'bell') this.ring(null);
      else if (thing === 'pico') {
        this.dog.bark(this.lastTime / 1000);
        this.onBark();
      } else this.onPick(thing);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.hovered = 0;
      this.onHover(null);
    });
    canvas.addEventListener(
      'wheel',
      (event) => {
        if (this.isInPage && !event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        this.zoomBy(
          Math.exp(-clamp(event.deltaY, -60, 60) * 0.006),
          place(event)
        );
      },
      { passive: false }
    );
    canvas.addEventListener('keydown', (event) => {
      const actions = {
        ArrowLeft: () => this.pan(60, 0),
        ArrowRight: () => this.pan(-60, 0),
        ArrowUp: () => this.pan(0, 60),
        ArrowDown: () => this.pan(0, -60),
        q: () => this.rotate(Math.PI / 2),
        e: () => this.rotate(-Math.PI / 2),
        '+': () => this.zoomBy(1.25),
        '=': () => this.zoomBy(1.25),
        '-': () => this.zoomBy(0.8),
        0: () => this.fit(),
      };
      if (!actions[event.key]) return;
      event.preventDefault();
      actions[event.key]();
    });
  }
}
