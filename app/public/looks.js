// What a person can look like. The server checks saved looks against this too.

export const colorChoices = {
  skin: ['#fbd9bf', '#f3c9a5', '#e5ae80', '#c98d5c', '#9c6540', '#734529'],
  hair: [
    '#2b211e',
    '#5a3823',
    '#94592a',
    '#dca94c',
    '#b8492f',
    '#9aa0a6',
    '#443a63',
  ],
  shirt: [
    '#d9544a',
    '#eba834',
    '#3f7fc4',
    '#f2ede0',
    '#7f5cad',
    '#e58aa5',
    '#3c556b',
    '#4fa39b',
  ],
  trousers: ['#39424e', '#4c4238', '#2f3a5c', '#5c5f66'],
  hatColor: ['#c8342f', '#3f7fc4', '#f2b632', '#2f8a4c', '#26211f', '#fffaf0'],
};

/** [saved value, label], in the order they are offered. */
export const styleChoices = {
  hairstyle: [
    ['short', 'Short'],
    ['long', 'Long'],
    ['bun', 'Bun'],
    ['curly', 'Curly'],
    ['balding', 'Balding'],
    ['mohawk', 'Mohawk'],
    ['pigtails', 'Pigtails'],
    ['bald', 'Bald'],
  ],
  outfit: [
    ['plain', 'Plain shirt'],
    ['striped', 'Striped shirt'],
    ['tie', 'Shirt and tie'],
    ['overalls', 'Overalls'],
    ['scrubs', 'Scrubs'],
  ],
  hat: [
    ['none', 'No hat'],
    ['cap', 'Cap'],
    ['beanie', 'Beanie'],
    ['cowboy', 'Cowboy hat'],
    ['hardhat', 'Hard hat'],
    ['party', 'Party hat'],
    ['santa', 'Santa hat'],
    ['crown', 'Crown'],
  ],
};

export const accessories = [
  ['glasses', 'Glasses'],
  ['beard', 'Beard'],
  ['headphones', 'Headphones'],
];

export function hash(text) {
  let value = 2166136261;
  for (const letter of text)
    value = Math.imul(value ^ letter.codePointAt(0), 16777619);
  return value >>> 0;
}

/** The look someone has until it is changed. It follows from their id. */
export function lookOf(id) {
  const seed = hash(id);
  const pick = (list, place) =>
    list[Math.floor(seed / 7 ** place) % list.length];
  const extra = Math.floor(seed / 7 ** 5) % 5;
  return {
    skin: pick(colorChoices.skin, 0),
    hair: pick(colorChoices.hair, 1),
    shirt: pick(colorChoices.shirt, 2),
    trousers: pick(colorChoices.trousers, 3),
    hatColor: colorChoices.hatColor[0],
    // Nobody is bald by chance.
    hairstyle: pick(styleChoices.hairstyle.slice(0, 7), 4)[0],
    outfit: 'plain',
    hat: 'none',
    glasses: extra === 1,
    beard: extra === 2,
    headphones: extra === 3,
  };
}

export function randomLook() {
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  return Object.fromEntries([
    ...Object.entries(colorChoices).map(([part, list]) => [part, any(list)]),
    ...Object.entries(styleChoices).map(([part, list]) => [part, any(list)[0]]),
    ...accessories.map(([part]) => [part, Math.random() < 0.3]),
  ]);
}

/** Whether a value holds only known parts of a look, each with a fitting value. */
export function isLook(look) {
  if (look === null || typeof look !== 'object') return false;
  const isAccessory = (part) => accessories.some(([known]) => known === part);
  return Object.entries(look).every(([part, value]) => {
    if (Object.hasOwn(colorChoices, part)) return /^#[\da-f]{6}$/.test(value);
    if (Object.hasOwn(styleChoices, part))
      return styleChoices[part].some(([known]) => known === value);
    return isAccessory(part) && typeof value === 'boolean';
  });
}
