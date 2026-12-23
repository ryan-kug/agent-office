import { hash } from './looks.js';
import { material, move, turnX, turnY, turnZ } from './voxels.js';

const names =
  'Milo Dot Otis Pearl Hank Junie Walt Opal Gus Fern Rex Mabel Ike Hattie Boyd Nell Clyde Wren Artie Bea Lou Ozzie Tess Vern Ida Moe Cleo Stan Edie Roscoe Faye Burt Lottie Sid Goldie Earl Minnie Hugo Trixie Chet Poppy Enzo Ruthie Kit Dale Birdie Fitz Marge Abe Zelda Norm Tilly'.split(
    ' '
  );

const nameStore = 'agent-office:names';

const isFrom = (list, name) =>
  list.includes(name) || list.includes(name.replace(/ \d+$/, ''));

/** The first unused name from the list, then "Uma 2", "Uma 3" and so on. */
function firstFree(list, start, taken) {
  for (let round = 1; ; round += 1) {
    const free = list
      .map((_, step) => list[(start + step) % list.length])
      .map((name) => (round === 1 ? name : `${name} ${round}`))
      .find((name) => !taken.has(name));
    if (free) return free;
  }
}

/**
 * Names for [{ id, topic }], by id. Someone keeps theirs when others come and
 * go. Topics can have names of their own, see namingOf in settings.mjs.
 */
export function nameEmployees(employees, { byTopic, people }) {
  let known = {};
  try {
    known = JSON.parse(localStorage.getItem(nameStore) ?? '{}');
  } catch {
    // Names still come from the ids when the browser stores nothing.
  }
  const listFor = (topic) =>
    byTopic[topic]?.length > 0 ? byTopic[topic] : names;
  const current = {};
  const taken = new Set(Object.values(people));
  for (const { id, topic } of employees) {
    const name = known[id];
    if (people[id] || !name || taken.has(name)) continue;
    if (!isFrom(listFor(topic), name)) continue;
    current[id] = name;
    taken.add(name);
  }
  for (const { id, topic } of employees) {
    if (current[id] || people[id]) continue;
    const list = listFor(topic);
    // Your own names are given in order, the usual ones by chance.
    const start = list === names ? hash(id) % names.length : 0;
    current[id] = firstFree(list, start, taken);
    taken.add(current[id]);
  }
  try {
    localStorage.setItem(nameStore, JSON.stringify({ ...known, ...current }));
  } catch {
    // As above.
  }
  return { ...current, ...people };
}

/** Moves { x, z, yaw, path } one stride along the path, turning as it goes. */
export function walkAlong(walker, stride, seconds) {
  const [x, z] = walker.path[0];
  const gapX = x - walker.x;
  const gapZ = z - walker.z;
  const gap = Math.hypot(gapX, gapZ);
  if (gap <= stride) {
    [walker.x, walker.z] = [x, z];
    walker.path.shift();
    return;
  }
  walker.x += (gapX / gap) * stride;
  walker.z += (gapZ / gap) * stride;
  const wanted = Math.atan2(gapX, gapZ);
  const swing = Math.atan2(
    Math.sin(wanted - walker.yaw),
    Math.cos(wanted - walker.yaw)
  );
  walker.yaw += swing * Math.min(1, seconds * 12);
}

/** Hair around a head that is a 0.52 cube centred on the matrix. */
const hairstyles = {
  short(add) {
    add([0, 0.25, -0.02], [0.58, 0.16, 0.58]);
    add([0, 0.05, -0.25], [0.58, 0.36, 0.1]);
  },
  long(add) {
    add([0, 0.25, -0.02], [0.6, 0.16, 0.58]);
    add([0, -0.1, -0.25], [0.6, 0.66, 0.12]);
    add([-0.28, -0.04, -0.08], [0.09, 0.5, 0.36]);
    add([0.28, -0.04, -0.08], [0.09, 0.5, 0.36]);
  },
  bun(add) {
    add([0, 0.25, -0.02], [0.58, 0.14, 0.58]);
    add([0, 0.05, -0.25], [0.58, 0.34, 0.1]);
    add([0, 0.42, -0.14], [0.26, 0.24, 0.26]);
  },
  curly(add) {
    for (const [x, z] of [
      [-0.2, 0.16],
      [0.2, 0.16],
      [0, -0.02],
      [-0.22, -0.2],
      [0.22, -0.2],
    ]) {
      add([x, 0.3, z], [0.3, 0.28, 0.3]);
    }
    add([0, 0.06, -0.26], [0.62, 0.36, 0.14]);
  },
  balding(add) {
    add([-0.27, 0.02, -0.08], [0.07, 0.22, 0.34]);
    add([0.27, 0.02, -0.08], [0.07, 0.22, 0.34]);
    add([0, 0.02, -0.26], [0.56, 0.24, 0.07]);
  },
  mohawk(add) {
    add([0, 0.25, 0], [0.58, 0.14, 0.58]);
    for (const x of [-0.2, 0, 0.2]) add([x, 0.38, 0.02], [0.13, 0.16, 0.42]);
    add([0, 0.05, -0.25], [0.58, 0.3, 0.1]);
  },
  pigtails(add) {
    add([0, 0.25, -0.02], [0.58, 0.16, 0.58]);
    add([-0.36, -0.02, -0.12], [0.2, 0.3, 0.22]);
    add([0.36, -0.02, -0.12], [0.2, 0.3, 0.22]);
    add([0, 0.05, -0.25], [0.58, 0.3, 0.1]);
  },
  bald() {},
};

/** Hats go over a head that is a 0.52 cube centred on the matrix. */
const hats = {
  none() {},
  cap(add, color) {
    add([0, 0.31, -0.02], [0.6, 0.2, 0.6], color);
    add([0, 0.24, 0.38], [0.5, 0.05, 0.26], color);
    add([0, 0.43, -0.02], [0.1, 0.05, 0.1], '#fffaf0');
  },
  beanie(add, color) {
    add([0, 0.24, 0], [0.62, 0.14, 0.62], '#fffaf0');
    add([0, 0.38, 0], [0.56, 0.18, 0.56], color);
    add([0, 0.54, 0], [0.2, 0.18, 0.2], '#fffaf0');
  },
  cowboy(add, color) {
    add([0, 0.28, 0], [0.74, 0.06, 0.96], color);
    for (const x of [-0.42, 0.42]) add([x, 0.33, 0], [0.14, 0.08, 0.7], color);
    add([0, 0.34, 0], [0.52, 0.08, 0.54], '#26211f');
    add([0, 0.48, 0], [0.46, 0.24, 0.48], color);
  },
  hardhat(add, color) {
    add([0, 0.28, 0.04], [0.7, 0.07, 0.76], color);
    add([0, 0.38, 0], [0.58, 0.2, 0.58], color);
    add([0, 0.48, 0], [0.14, 0.08, 0.6], color);
  },
  party(add, color) {
    for (let step = 0; step < 5; step += 1)
      add(
        [0, 0.29 + step * 0.11, 0],
        [0.42 - step * 0.08, 0.11, 0.42 - step * 0.08],
        step % 2 === 0 ? color : '#fffaf0'
      );
    add([0, 0.86, 0], [0.13, 0.13, 0.13], '#f2b632');
  },
  santa(add) {
    add([0, 0.26, 0], [0.64, 0.13, 0.64], '#fffaf0');
    add([0, 0.39, 0], [0.54, 0.16, 0.54], '#c8342f');
    add([0.08, 0.52, -0.02], [0.38, 0.14, 0.38], '#c8342f');
    add([0.22, 0.6, -0.04], [0.24, 0.12, 0.24], '#c8342f');
    add([0.37, 0.56, -0.04], [0.16, 0.16, 0.16], '#fffaf0');
  },
  crown(add) {
    add([0, 0.32, 0], [0.56, 0.13, 0.56], '#f0c659');
    for (const x of [-0.22, 0, 0.22])
      for (const z of [-0.22, 0.22])
        add([x, 0.44, z], [0.1, 0.14, 0.1], '#f0c659');
    for (const x of [-0.22, 0.22])
      add([x, 0.44, 0], [0.1, 0.14, 0.1], '#f0c659');
    add([0, 0.32, 0.285], [0.1, 0.09, 0.03], '#c8342f');
  },
};

/** What goes over the front of a torso of 0.48 by 0.54 by 0.3. */
const outfits = {
  plain() {},
  striped(add) {
    for (const y of [-0.17, 0, 0.17])
      add([0, y, 0], [0.49, 0.07, 0.31], '#fffaf0');
  },
  tie(add, look) {
    add([0, 0.14, 0.145], [0.2, 0.26, 0.03], '#fffaf0');
    add([0, 0.16, 0.165], [0.09, 0.09, 0.03], look.trousers);
    add([0, -0.02, 0.165], [0.08, 0.32, 0.03], look.trousers);
  },
  overalls(add, look) {
    add([0, -0.15, 0], [0.5, 0.26, 0.32], look.trousers);
    add([0, 0.06, 0.15], [0.32, 0.2, 0.03], look.trousers);
    for (const x of [-0.13, 0.13]) {
      add([x, 0.2, 0.15], [0.07, 0.16, 0.03], look.trousers);
      add([x, 0.12, 0.17], [0.05, 0.05, 0.03], '#f0c659');
    }
  },
  scrubs(add, look) {
    add([0, 0.2, 0.145], [0.18, 0.12, 0.03], look.skin);
    add([0, 0.12, 0.145], [0.09, 0.07, 0.03], look.skin);
    for (const x of [-0.13, 0.13])
      add([x, 0.13, 0.165], [0.04, 0.26, 0.03], '#26211f');
    add([0, 0, 0.165], [0.28, 0.04, 0.03], '#26211f');
    add([0.06, -0.07, 0.17], [0.09, 0.09, 0.04], '#c9ced1');
  },
};

const gold = ['#f2b01e', '#ffcf33', '#ffe466', '#fff3a6'];
// Where each spike of the golden hair starts, points to, and its length.
const spikes = [
  [[0, 0.3, 0], [0, 1, -0.1], 5],
  [[-0.17, 0.27, 0.08], [-0.45, 0.95, 0.1], 4],
  [[0.17, 0.27, 0.08], [0.45, 0.95, 0.1], 4],
  [[-0.2, 0.22, -0.14], [-0.75, 0.75, -0.3], 4],
  [[0.2, 0.22, -0.14], [0.75, 0.75, -0.3], 4],
  [[0, 0.24, -0.2], [0, 0.75, -0.75], 4],
  [[-0.08, 0.26, 0.2], [-0.2, 0.9, 0.35], 3],
  [[0.12, 0.26, 0.2], [0.25, 0.9, 0.35], 3],
];

/** Hair of someone on the strongest model. It stands up and shines. */
function addGoldenHair(boxes, m, { hasHat }) {
  const add = (at, size, shade) =>
    boxes.add(m, at, size, gold[shade], material.glow);
  add([0, 0.05, -0.26], [0.58, 0.38, 0.1], 0);
  for (const side of [-1, 1])
    add([side * 0.28, 0.1, -0.06], [0.07, 0.24, 0.32], 0);
  if (hasHat) return;
  add([0, 0.26, -0.02], [0.58, 0.14, 0.58], 1);
  add([0.05, 0.17, 0.285], [0.12, 0.14, 0.05], 2);
  add([-0.13, 0.19, 0.285], [0.1, 0.1, 0.05], 1);
  for (const [[x, y, z], [toX, toY, toZ], length] of spikes) {
    for (let step = 0; step < length; step += 1) {
      const along = 0.05 + step * 0.115;
      const width = 0.27 - step * (0.2 / (length - 1));
      add(
        [x + toX * along, y + toY * along, z + toZ * along],
        [width, 0.15, width],
        Math.min(3, step)
      );
    }
  }
}

/**
 * A flame around somebody, and sparks that rise from it. It burns low while they
 * sleep, and on the side of the camera, where it would hide them. These boxes go in a group of their own, because they are see-through.
 */
export function addAura(boxes, ground, { time, isLow, cameraYaw }) {
  const height = isLow ? 0.55 : 1;
  const flicker = (seed, speed) =>
    0.5 + 0.5 * Math.sin(time * speed + seed * 2.4);
  for (const turn of [0, Math.PI / 4])
    boxes.add(
      turnY(ground, turn + time * 0.4),
      [0, 0.05, 0],
      [1.5, 0.02, 1.5],
      '#ffd23d',
      material.aura
    );
  for (let tongue = 0; tongue < 14; tongue += 1) {
    const angle = (tongue / 14) * Math.PI * 2;
    const around = turnY(ground, angle);
    const isInFront = Math.cos(angle - cameraYaw) > 0.3;
    const reached = isInFront
      ? 0.55 + 0.3 * flicker(tongue, 8)
      : 2.05 + 0.85 * flicker(tongue, 7 + (tongue % 3));
    const tall = reached * height;
    for (const [share, width, reach, color] of [
      [0.6, 0.42, 0.74, '#ff9d0a'],
      [0.82, 0.32, 0.67, '#ffc21a'],
      [1, 0.18, 0.6, '#fff08a'],
    ])
      boxes.add(
        around,
        [0, (tall * share) / 2, reach],
        [width, tall * share, 0.06],
        color,
        material.aura
      );
  }
  for (let spark = 0; spark < 7; spark += 1) {
    const age = (time * 0.7 + spark / 7) % 1;
    const at = turnY(ground, spark * 2.6 + Math.floor(time * 0.7 + spark / 7));
    const size = 0.14 * (1 - age);
    // Boxes in one place, so that a spark is less see-through than the flame.
    for (const scale of [1, 0.85, 0.7])
      boxes.add(
        at,
        [0, 0.2 + age * 2.9 * height, 0.8 - age * 0.25],
        [size * scale, size * scale * 1.6, size * scale],
        '#fff7c2',
        material.aura
      );
  }
}

function addHead(boxes, m, look, { eyesClosed }) {
  boxes.add(m, [0, 0, 0], [0.52, 0.5, 0.52], look.skin);
  const hasHat = look.hat !== 'none';
  if (look.isPowered) addGoldenHair(boxes, m, { hasHat });
  else
    hairstyles[look.hairstyle]((at, size) => {
      // A bun or curls on top would stick out of a hat.
      if (!hasHat || at[1] < 0.28) boxes.add(m, at, size, look.hair);
    });
  hats[look.hat]((...box) => boxes.add(m, ...box), look.hatColor);
  for (const x of [-0.12, 0.12]) {
    boxes.add(
      m,
      [x, eyesClosed ? -0.04 : 0, 0.262],
      [0.08, eyesClosed ? 0.03 : 0.12, 0.02],
      look.isPowered ? '#0e8f86' : '#241c1a'
    );
  }
  if (look.glasses) {
    for (const x of [-0.13, 0.13])
      boxes.add(m, [x, 0, 0.275], [0.2, 0.17, 0.02], '#e9f4f6');
    for (const x of [-0.13, 0.13])
      boxes.add(
        m,
        [x, 0, 0.29],
        [0.08, eyesClosed ? 0.03 : 0.11, 0.02],
        '#241c1a'
      );
    boxes.add(m, [0, 0.03, 0.28], [0.08, 0.04, 0.02], '#241c1a');
  }
  if (look.beard)
    boxes.add(
      m,
      [0, -0.19, 0.18],
      [0.5, 0.18, 0.2],
      look.isPowered ? gold[0] : look.hair
    );
  if (look.headphones) {
    if (!hasHat) boxes.add(m, [0, 0.35, 0], [0.64, 0.06, 0.12], '#23282d');
    for (const x of [-0.31, 0.31])
      boxes.add(m, [x, 0.02, 0], [0.12, 0.26, 0.24], '#23282d');
  }
}

function addArm(
  boxes,
  m,
  side,
  look,
  { lift, spread = 0, mug = false, reach = 0 }
) {
  const arm = turnZ(turnX(move(m, side * 0.32, 0.2, 0), lift), side * spread);
  boxes.add(
    arm,
    [0, -0.17 - reach / 2, 0],
    [0.16, 0.4 + reach, 0.18],
    look.shirt
  );
  boxes.add(arm, [0, -0.42 - reach, 0], [0.16, 0.16, 0.16], look.skin);
  if (mug) boxes.add(arm, [0, -0.52, 0.08], [0.16, 0.16, 0.2], '#fff8ea');
}

/** What was on the desk, in a moving box held in front. */
function addMovingBox(boxes, torso, look, time) {
  const m = move(torso, 0, -0.02 + Math.abs(Math.sin(time * 9)) * 0.02, 0.47);
  boxes.add(m, [0, 0, 0], [0.62, 0.36, 0.44], '#c08a52');
  boxes.add(m, [0, 0.03, 0.225], [0.2, 0.06, 0.02], '#6e4426');
  boxes.add(m, [0, 0.185, 0], [0.54, 0.02, 0.36], '#5c3a20');
  // A plant, a photo, a rolled-up poster and a mug.
  boxes.add(m, [-0.18, 0.24, 0.06], [0.14, 0.12, 0.14], '#b5543a');
  boxes.add(m, [-0.18, 0.38, 0.06], [0.2, 0.2, 0.2], '#3f9a54');
  boxes.add(m, [-0.14, 0.5, 0.08], [0.1, 0.12, 0.1], '#5cba6c');
  const photo = turnX(move(m, 0.05, 0.28, 0.12), -0.2);
  boxes.add(photo, [0, 0, 0], [0.2, 0.22, 0.03], '#f2ead6');
  boxes.add(photo, [0, 0, 0.02], [0.13, 0.15, 0.02], look.shirt);
  boxes.add(
    turnZ(move(m, 0.12, 0.34, -0.08), -0.35),
    [0, 0, 0],
    [0.08, 0.42, 0.08],
    '#8cc8ee'
  );
  boxes.add(m, [0.22, 0.24, 0.08], [0.13, 0.13, 0.13], '#fff8ea');
}

function addLegs(boxes, m, look, swing) {
  for (const side of [-1, 1]) {
    const leg = turnX(move(m, side * 0.13, 0.5, 0), side * swing);
    boxes.add(leg, [0, -0.2, 0], [0.2, 0.42, 0.22], look.trousers);
    boxes.add(leg, [0, -0.44, 0.05], [0.2, 0.12, 0.32], '#2a2523');
  }
}

/**
 * Poses: working, asleep, resting (all seated), needs-you (waving
 * from their chair), ringing (the same at the bell), walking, break (standing
 * with a mug), gong (swinging a mallet), and posing (standing on their chair
 * while you change their look).
 */
export function addPerson(
  boxes,
  ground,
  look,
  { pose, time, turn = 0, hasBox = false }
) {
  const isOnChair = pose === 'needs-you' || pose === 'posing';
  const base = isOnChair ? move(ground, 0, 0.47, -0.05) : ground;
  const isSeated =
    pose === 'working' || pose === 'asleep' || pose === 'resting';
  const isAsking = pose === 'needs-you' || pose === 'ringing';
  const hop = isAsking ? Math.max(0, Math.sin(time * 6)) * 0.07 : 0;
  const stride = pose === 'walking' ? Math.sin(time * 9) : 0;
  const hips = isSeated ? 0.55 : 0.5 + hop + Math.abs(stride) * 0.04;

  if (isSeated) {
    for (const x of [-0.13, 0.13]) {
      boxes.add(base, [x, 0.53, 0.18], [0.2, 0.18, 0.5], look.trousers);
      boxes.add(base, [x, 0.27, 0.4], [0.18, 0.5, 0.18], look.trousers);
    }
  } else {
    addLegs(boxes, move(base, 0, hop, 0), look, stride * 0.7);
  }

  let lean = 0;
  if (pose === 'asleep') lean = 0.85;
  if (pose === 'working') lean = 0.1;
  if (pose === 'resting') lean = -0.14;
  const torso = move(
    turnX(turnY(move(base, 0, hips, 0), turn), lean),
    0,
    0.28,
    0
  );
  boxes.add(torso, [0, 0, 0], [0.48, 0.54, 0.3], look.shirt);
  boxes.add(torso, [0, 0.24, 0.13], [0.16, 0.08, 0.08], look.skin);
  outfits[look.outfit]((...box) => boxes.add(torso, ...box), look);

  const nod = Math.sin(time * 2.4);
  if (pose === 'asleep') {
    const breath = Math.sin(time * 1.6) * 0.012;
    addHead(
      boxes,
      turnZ(turnX(move(torso, 0, 0.48 + breath, 0.1), -0.35), 0.35),
      look,
      { eyesClosed: true }
    );
    addArm(boxes, torso, -1, look, { lift: -2.1, spread: 0.5 });
    addArm(boxes, torso, 1, look, { lift: -2.1, spread: 0.5 });
    return;
  }
  const isBlinking = time % 3.7 < 0.14;
  const tilt = pose === 'working' ? 0.08 + nod * 0.03 : -lean * 0.6;
  addHead(boxes, turnX(move(torso, 0, 0.54, 0.02), tilt), look, {
    eyesClosed: isBlinking,
  });

  if (pose === 'working') {
    const beat = Math.floor(time * 9) % 2;
    addArm(boxes, torso, -1, look, {
      lift: -1.15 - beat * 0.16,
      spread: -0.12,
    });
    addArm(boxes, torso, 1, look, { lift: -1.31 + beat * 0.16, spread: -0.12 });
  } else if (pose === 'posing') {
    for (const side of [-1, 1])
      addArm(boxes, torso, side, look, { lift: 0.05, spread: 0.2 });
  } else if (pose === 'gong') {
    const arm = -1.5 + Math.sin(time * 5) * 0.5;
    addArm(boxes, torso, -1, look, { lift: 0.1, spread: 0.15 });
    addArm(boxes, torso, 1, look, { lift: arm, spread: -0.2 });
    const mallet = turnX(move(torso, 0.32, 0.2, 0), arm);
    boxes.add(mallet, [0, -0.48, 0.3], [0.06, 0.06, 0.6], '#8a5631');
    boxes.add(mallet, [0, -0.48, 0.62], [0.2, 0.2, 0.2], '#f3e8cc');
  } else if (isAsking) {
    addArm(boxes, torso, -1, look, { lift: 0.1, spread: 0.15 });
    addArm(boxes, torso, 1, look, {
      lift: -3.05,
      spread: 0.35 + Math.sin(time * 8) * 0.25,
      reach: 0.3,
    });
  } else if (hasBox) {
    for (const side of [-1, 1])
      addArm(boxes, torso, side, look, { lift: -1.15, spread: 0.04 });
    addMovingBox(boxes, torso, look, time);
  } else if (pose === 'walking') {
    addArm(boxes, torso, -1, look, { lift: stride * 0.7 });
    addArm(boxes, torso, 1, look, { lift: -stride * 0.7 });
  } else {
    const sip = Math.max(0, Math.sin(time * 0.9) - 0.75) * 3.4;
    addArm(boxes, torso, -1, look, { lift: pose === 'break' ? 0.05 : -0.9 });
    addArm(boxes, torso, 1, look, {
      lift: -1.15 - sip,
      spread: -0.25,
      mug: true,
    });
  }
}

/** A screen's glow says what its owner is doing even from across the room. */
export function addScreen(boxes, m, { mood, time }) {
  const back = {
    working: '#0f2b2b',
    resting: '#123044',
    asleep: '#15191b',
    'needs-you': '#5a1f16',
  }[mood];
  boxes.add(m, [0, 0, 0.045], [0.68, 0.46, 0.02], back, material.glow);
  if (mood === 'working') {
    const scroll = Math.floor(time * 3);
    for (let row = 0; row < 5; row += 1) {
      const line = row + scroll;
      const width = 0.16 + ((line * 37) % 11) * 0.035;
      const inset = (line % 3) * 0.05;
      const color = line % 4 === 0 ? '#ffd166' : '#6fe3c8';
      boxes.add(
        m,
        [-0.29 + inset + width / 2, 0.16 - row * 0.08, 0.06],
        [width, 0.04, 0.01],
        color,
        material.glow
      );
    }
  }
  if (mood === 'needs-you' && time % 1 < 0.65) {
    boxes.add(m, [0, 0.05, 0.06], [0.08, 0.2, 0.01], '#ffb199', material.glow);
    boxes.add(
      m,
      [0, -0.13, 0.06],
      [0.08, 0.08, 0.01],
      '#ffb199',
      material.glow
    );
  }
  if (mood === 'resting') {
    boxes.add(
      turnZ(move(m, -0.07, -0.04, 0.06), 0.8),
      [0, 0, 0],
      [0.16, 0.05, 0.01],
      '#8fe388',
      material.glow
    );
    boxes.add(
      turnZ(move(m, 0.06, 0.02, 0.06), -0.9),
      [0, 0, 0],
      [0.05, 0.3, 0.01],
      '#8fe388',
      material.glow
    );
  }
}
