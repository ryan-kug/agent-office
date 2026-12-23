import { material, move, turnZ } from './voxels.js';

/** Which decorations are up. Each entry starts on its day, as month * 100 + day. */
const calendar = [
  [101, 'holidays'],
  [106, 'winter'],
  [207, 'valentines'],
  [215, 'winter'],
  [301, 'spring'],
  [601, 'summer'],
  [901, 'autumn'],
  [1015, 'halloween'],
  [1101, 'autumn'],
  [1201, 'holidays'],
];

export function seasonOf(date) {
  const day = (date.getMonth() + 1) * 100 + date.getDate();
  return calendar.findLast(([start]) => start <= day)[1];
}

const looks = {
  holidays: {
    string: '#2f7a45',
    colors: ['#ff5a4d', '#ffd257', '#58c7ff', '#6fe38a'],
    piece: 'light',
    wreath: ['#2f7a45', '#38905a', '#2f7a45', '#d8433a'],
  },
  winter: {
    string: '#dfeaf2',
    colors: ['#ffffff', '#a9d8f5'],
    piece: 'flake',
    wreath: ['#e9f3fa', '#bfdcee', '#ffffff', '#8fc3e6'],
  },
  valentines: {
    string: '#f3c6d0',
    colors: ['#e0476c', '#f58aa5'],
    piece: 'heart',
    wreath: ['#e0476c', '#f58aa5', '#e0476c', '#ffd3dd'],
  },
  spring: {
    string: '#5f9a4c',
    colors: ['#f7a8c4', '#fff0a8', '#b9a3ec', '#ffffff'],
    piece: 'flower',
    wreath: ['#6cab55', '#f7a8c4', '#6cab55', '#fff0a8'],
  },
  summer: {
    string: '#fff6df',
    colors: ['#ff7a59', '#ffd257', '#35b5c4', '#fff6df'],
    piece: 'flag',
    wreath: ['#ffd257', '#ff9f4a', '#ffd257', '#fff6df'],
  },
  autumn: {
    string: '#7a5530',
    colors: ['#d9642a', '#e8a531', '#a83c26', '#8f6a2c'],
    piece: 'leaf',
    wreath: ['#d9642a', '#e8a531', '#a83c26', '#8f6a2c'],
  },
  halloween: {
    string: '#2b2230',
    colors: ['#ff8a2b', '#a85ee6', '#ff8a2b', '#7fe05a'],
    piece: 'light',
    wreath: ['#2b2230', '#ff8a2b', '#2b2230', '#7a48a8'],
  },
};

const pieces = {
  light(boxes, m, color) {
    boxes.add(m, [0, -0.1, 0], [0.12, 0.15, 0.12], color, material.glow);
  },
  flake(boxes, m, color) {
    for (const angle of [0, Math.PI / 4, Math.PI / 2, -Math.PI / 4])
      boxes.add(
        turnZ(move(m, 0, -0.2, 0), angle),
        [0, 0, 0],
        [0.34, 0.05, 0.03],
        color
      );
  },
  heart(boxes, m, color) {
    boxes.add(m, [-0.07, -0.12, 0], [0.13, 0.12, 0.04], color);
    boxes.add(m, [0.07, -0.12, 0], [0.13, 0.12, 0.04], color);
    boxes.add(m, [0, -0.2, 0], [0.2, 0.08, 0.04], color);
    boxes.add(m, [0, -0.27, 0], [0.09, 0.07, 0.04], color);
  },
  flower(boxes, m, color) {
    boxes.add(m, [0, -0.12, 0], [0.26, 0.09, 0.05], color);
    boxes.add(m, [0, -0.12, 0], [0.09, 0.26, 0.05], color);
    boxes.add(m, [0, -0.12, 0.03], [0.09, 0.09, 0.05], '#f2b632');
  },
  flag(boxes, m, color) {
    for (let row = 0; row < 4; row += 1)
      boxes.add(
        m,
        [0, -0.05 - row * 0.08, 0],
        [0.32 - row * 0.09, 0.08, 0.03],
        color
      );
  },
  leaf(boxes, m, color) {
    const leaf = turnZ(move(m, 0, -0.14, 0), 0.6);
    boxes.add(leaf, [0, 0, 0], [0.24, 0.14, 0.03], color);
    boxes.add(leaf, [0, 0, 0.01], [0.12, 0.24, 0.03], color);
  },
};

/** A garland along the top of one wall, and a wreath on the door. */
export function decorateWall(boxes, m, length, { season, isBack }) {
  const { string, colors, piece, wreath } = looks[season];
  const step = 0.52;
  const count = Math.floor((length - 0.4) / step);
  for (let index = 0; index <= count; index += 1) {
    const x = 0.2 + index * step;
    // Hangs from a nail every fifth piece.
    const sag = Math.sin(((index % 5) / 5) * Math.PI) * 0.16;
    const at = move(m, x, 3.02 - sag, 0.14);
    boxes.add(at, [step / 2, 0, 0], [step, 0.035, 0.035], string);
    pieces[piece](boxes, at, colors[index % colors.length]);
  }
  if (!isBack) return;
  const door = move(m, 1.2, 1.6, 0.16);
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2;
    boxes.add(
      door,
      [Math.cos(angle) * 0.3, Math.sin(angle) * 0.3, 0],
      [0.17, 0.17, 0.1],
      wreath[index % wreath.length]
    );
  }
}

/** Snow that gathers on the lower edge of a window at x. */
export function decorateWindow(boxes, m, x, { season }) {
  if (season !== 'holidays' && season !== 'winter') return;
  boxes.add(m, [x, 1.38, 0.1], [1.7, 0.12, 0.05], '#f4fafe');
  boxes.add(m, [x - 0.5, 1.47, 0.1], [0.6, 0.08, 0.05], '#f4fafe');
}

function addPumpkin(boxes, m, size, { isCarved = false }) {
  boxes.add(m, [0, size * 0.4, 0], [size, size * 0.8, size * 0.8], '#e07a25');
  boxes.add(m, [0, size * 0.4, 0], [size * 0.7, size * 0.86, size], '#ef8f35');
  boxes.add(m, [0, size * 0.9, 0], [0.09, 0.14, 0.09], '#4f7a35');
  if (!isCarved) return;
  const face = move(m, 0, size * 0.42, size * 0.5);
  for (const side of [-1, 1])
    boxes.add(
      face,
      [side * size * 0.18, size * 0.14, 0],
      [size * 0.16, size * 0.16, 0.03],
      '#ffe27a',
      material.glow
    );
  boxes.add(
    face,
    [0, -size * 0.14, 0],
    [size * 0.48, size * 0.12, 0.03],
    '#ffe27a',
    material.glow
  );
}

function addFlower(boxes, m, height, color) {
  boxes.add(m, [0, height / 2, 0], [0.05, height, 0.05], '#4f8f45');
  const head = move(m, 0, height, 0);
  boxes.add(head, [0, 0, 0], [0.26, 0.1, 0.12], color);
  boxes.add(head, [0, 0, 0], [0.12, 0.1, 0.26], color);
  boxes.add(head, [0, 0.06, 0], [0.1, 0.06, 0.1], '#f2b632');
}

const centerpieces = {
  holidays(boxes, m) {
    boxes.add(m, [0, 0.02, 0], [1.4, 0.04, 1.4], '#b8322d', material.carpet);
    boxes.add(m, [0, 0.2, 0], [0.2, 0.4, 0.2], '#6e4426');
    for (let tier = 0; tier < 6; tier += 1) {
      const width = 1.3 - tier * 0.21;
      const y = 0.5 + tier * 0.3;
      const green = tier % 2 === 0 ? '#2c7443' : '#358650';
      boxes.add(m, [0, y, 0], [width, 0.3, width * 0.7], green);
      boxes.add(m, [0, y, 0], [width * 0.7, 0.3, width], green);
      for (let light = 0; light < 6; light += 1) {
        const angle = (light / 6) * Math.PI * 2 + tier * 0.7;
        boxes.add(
          m,
          [
            Math.cos(angle) * width * 0.44,
            y - 0.06,
            Math.sin(angle) * width * 0.44,
          ],
          [0.1, 0.1, 0.1],
          looks.holidays.colors[(light + tier) % 4],
          material.glow
        );
      }
    }
    boxes.add(m, [0, 2.32, 0], [0.3, 0.1, 0.1], '#ffdf6b', material.glow);
    boxes.add(m, [0, 2.32, 0], [0.1, 0.3, 0.1], '#ffdf6b', material.glow);
    for (const [x, z, size, color, ribbon] of [
      [-0.55, 0.62, 0.34, '#3f7fc4', '#fffaf0'],
      [0.02, 0.72, 0.28, '#d8433a', '#ffd257'],
      [-0.72, 0.1, 0.26, '#ffd257', '#b8322d'],
    ]) {
      boxes.add(m, [x, size / 2, z], [size, size, size], color);
      boxes.add(m, [x, size / 2, z], [0.07, size + 0.03, size + 0.03], ribbon);
    }
  },
  winter(boxes, m) {
    boxes.add(m, [0, 0.03, 0], [1.3, 0.06, 1.3], '#eef6fb');
    boxes.add(m, [0, 0.38, 0], [0.8, 0.66, 0.8], '#ffffff');
    boxes.add(m, [0, 0.95, 0], [0.6, 0.52, 0.6], '#ffffff');
    boxes.add(m, [0, 1.42, 0], [0.44, 0.42, 0.44], '#ffffff');
    boxes.add(m, [0, 1.2, 0.02], [0.52, 0.12, 0.52], '#d8433a');
    boxes.add(m, [0.17, 1.02, 0.31], [0.12, 0.3, 0.05], '#d8433a');
    boxes.add(m, [0, 1.4, 0.32], [0.07, 0.07, 0.24], '#ef8f35');
    for (const side of [-1, 1]) {
      boxes.add(m, [side * 0.1, 1.5, 0.225], [0.06, 0.06, 0.02], '#1d1a1a');
      const arm = turnZ(move(m, side * 0.45, 1.05, 0), side * 0.6);
      boxes.add(arm, [0, 0, 0], [0.5, 0.05, 0.05], '#6e4426');
    }
    boxes.add(m, [0, 1.66, 0], [0.62, 0.05, 0.62], '#26211f');
    boxes.add(m, [0, 1.84, 0], [0.4, 0.34, 0.4], '#26211f');
  },
  valentines(boxes, m) {
    boxes.add(m, [0, 0.35, 0], [0.5, 0.7, 0.5], '#fffaf0');
    boxes.add(m, [0, 0.55, 0], [0.53, 0.1, 0.53], '#e0476c');
    for (let rose = 0; rose < 9; rose += 1) {
      const angle = rose * 2.4;
      const reach = 0.06 + rose * 0.028;
      const at = move(m, Math.cos(angle) * reach, 0.7, Math.sin(angle) * reach);
      const height = 0.5 - rose * 0.025;
      boxes.add(at, [0, height / 2, 0], [0.04, height, 0.04], '#4f8f45');
      boxes.add(
        at,
        [0, height, 0],
        [0.17, 0.15, 0.17],
        rose % 3 === 2 ? '#f58aa5' : '#d13a5e'
      );
    }
    boxes.add(m, [0, 1.3, 0], [0.04, 1.2, 0.04], '#fffaf0');
    const sign = move(m, 0, 2.3, 0);
    pieces.heart(
      boxes,
      sign.map((v, i) => (i % 4 === 3 ? v : v * 2.6)),
      '#e0476c'
    );
  },
  spring(boxes, m) {
    boxes.add(m, [0, 0.22, 0], [1.3, 0.44, 0.9], '#a8683a', material.wood);
    boxes.add(m, [0, 0.45, 0], [1.2, 0.04, 0.8], '#4b3323');
    for (let flower = 0; flower < 12; flower += 1)
      addFlower(
        boxes,
        move(
          m,
          -0.48 + (flower % 4) * 0.32,
          0.45,
          -0.26 + Math.floor(flower / 4) * 0.26
        ),
        0.34 + ((flower * 5) % 4) * 0.12,
        looks.spring.colors[(flower * 3) % 4]
      );
  },
  summer(boxes, m) {
    boxes.add(m, [0, 0.03, 0], [1.4, 0.06, 1.4], '#f1d9a0');
    boxes.add(m, [0, 1, 0], [0.07, 2, 0.07], '#fffaf0');
    for (const [width, y, color] of [
      [1.5, 1.8, '#ff7a59'],
      [1.16, 1.88, '#fff6df'],
      [0.82, 1.96, '#ff7a59'],
      [0.48, 2.04, '#fff6df'],
    ]) {
      boxes.add(m, [0, y, 0], [width, 0.09, width * 0.62], color);
      boxes.add(m, [0, y, 0], [width * 0.62, 0.09, width], color);
      boxes.add(m, [0, y, 0], [width * 0.84, 0.09, width * 0.84], color);
    }
    const ball = move(m, -0.42, 0.26, 0.5);
    for (const [size, color] of [
      [[0.4, 0.28, 0.28], '#35b5c4'],
      [[0.28, 0.4, 0.28], '#ffffff'],
      [[0.28, 0.28, 0.4], '#ffd257'],
    ])
      boxes.add(ball, [0, 0, 0], size, color);
  },
  autumn(boxes, m) {
    boxes.add(m, [0, 0.3, -0.15], [1.1, 0.6, 0.6], '#d9b356');
    for (const x of [-0.3, 0.3])
      boxes.add(m, [x, 0.3, -0.15], [0.05, 0.62, 0.62], '#8f6a2c');
    addPumpkin(boxes, move(m, -0.2, 0.6, -0.15), 0.5, {});
    addPumpkin(boxes, move(m, 0.32, 0.6, -0.1), 0.34, {});
    addPumpkin(boxes, move(m, 0.3, 0, 0.45), 0.44, {});
    addPumpkin(boxes, move(m, -0.35, 0, 0.42), 0.3, {});
  },
  halloween(boxes, m) {
    addPumpkin(boxes, move(m, 0, 0, 0.1), 0.85, { isCarved: true });
    addPumpkin(boxes, move(m, -0.58, 0, 0.42), 0.42, { isCarved: true });
    // A ghost behind the pumpkins.
    const ghost = move(m, 0.35, 0.95, -0.35);
    boxes.add(ghost, [0, 0.3, 0], [0.5, 0.9, 0.4], '#f6f4ff');
    boxes.add(ghost, [0, 0.8, 0], [0.38, 0.16, 0.32], '#f6f4ff');
    for (const side of [-1, 1]) {
      boxes.add(ghost, [side * 0.11, 0.55, 0.2], [0.09, 0.13, 0.03], '#26211f');
      boxes.add(ghost, [side * 0.32, 0.3, 0.05], [0.16, 0.14, 0.2], '#f6f4ff');
    }
  },
};

/** Stands in the corner of the lobby, where it is in nobody's way. */
export const addCenterpiece = (boxes, m, { season }) =>
  centerpieces[season](boxes, m);
