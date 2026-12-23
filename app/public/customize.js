import {
  accessories,
  colorChoices,
  lookOf,
  randomLook,
  styleChoices,
} from './looks.js';
import { make, makeButton } from './windows.js';

const labels = {
  skin: 'Skin',
  hair: 'Hair color',
  shirt: 'Shirt',
  trousers: 'Trousers',
  hatColor: 'Hat color',
  hairstyle: 'Hair',
  outfit: 'Outfit',
  hat: 'Hat',
};

/** Only what differs from the usual look is saved. */
const changesTo = (id, look) =>
  Object.fromEntries(
    Object.entries(lookOf(id)).flatMap(([part, usual]) =>
      look[part] === usual ? [] : [[part, look[part]]]
    )
  );

function makeColors(part, change) {
  const row = make('div', 'colors');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', labels[part]);
  const swatches = colorChoices[part].map((color, index) => {
    const swatch = makeButton('', () => change({ [part]: color }), 'swatch');
    swatch.style.background = color;
    swatch.setAttribute('aria-label', `${labels[part]} ${index + 1}`);
    return swatch;
  });
  const own = make('input', 'swatch');
  own.type = 'color';
  own.title = 'Any other color';
  own.setAttribute('aria-label', `${labels[part]}, any other color`);
  own.addEventListener('input', () => change({ [part]: own.value }));
  row.append(make('span', '', labels[part]), ...swatches, own);
  const show = (look) => {
    for (const [index, swatch] of swatches.entries())
      swatch.setAttribute(
        'aria-pressed',
        String(colorChoices[part][index] === look[part])
      );
    own.value = look[part];
    own.classList.toggle('chosen', !colorChoices[part].includes(look[part]));
    if (part === 'hatColor')
      row.hidden = ['none', 'santa', 'crown'].includes(look.hat);
  };
  return { node: row, show };
}

function makeStyle(part, change) {
  const choice = make('select');
  choice.append(
    ...styleChoices[part].map(([value, text]) => new Option(text, value))
  );
  choice.addEventListener('change', () => change({ [part]: choice.value }));
  const node = make('label', '', labels[part]);
  node.append(choice);
  return {
    node,
    show: (look) => {
      choice.value = look[part];
    },
  };
}

function makeAccessory([part, text], change) {
  const box = make('input');
  box.type = 'checkbox';
  box.addEventListener('change', () => change({ [part]: box.checked }));
  const node = make('label', 'switch');
  node.append(box, text);
  return {
    node,
    show: (look) => {
      box.checked = look[part];
    },
  };
}

/**
 * The form that changes a person's name and look. preview gets the look after
 * each change, and save resolves to whether the server took { name, look },
 * where empty means the usual one.
 */
export function customizeForm(
  { id, name, ownName, ownLook, isPowered },
  { preview, save, onDone }
) {
  const form = make('form', 'customize');
  let look = { ...lookOf(id), ...ownLook };
  const field = make('input');
  field.value = name;
  field.maxLength = 24;
  field.required = true;
  const nameLabel = make('label', 'wide', 'Name');
  nameLabel.append(field);
  let usesUsualName = !ownName;
  field.addEventListener('input', () => {
    usesUsualName = false;
  });

  const parts = [];
  const show = () => {
    for (const part of parts) part.show(look);
    preview(look);
  };
  const change = (values) => {
    look = { ...look, ...values };
    show();
  };
  const styles = Object.keys(styleChoices).map((part) =>
    makeStyle(part, change)
  );
  const colors = Object.keys(colorChoices).map((part) =>
    makeColors(part, change)
  );
  const extras = accessories.map((accessory) =>
    makeAccessory(accessory, change)
  );
  parts.push(...styles, ...colors, ...extras);

  const row = (className, items) => {
    const node = make('div', className);
    node.append(...items.map((item) => item.node ?? item));
    return node;
  };
  const problem = make('p', 'problem');
  problem.setAttribute('role', 'alert');
  const submit = make('button', 'primary', 'Save');
  form.append(
    nameLabel,
    row('choices', styles),
    ...colors.map(({ node }) => node),
    row('extras', extras),
    make(
      'p',
      'hint',
      isPowered
        ? 'Their golden hair comes from a very strong model or effort. Settings can turn it off.'
        : ''
    ),
    problem,
    row('customize-end', [
      makeButton('Surprise me', () => change(randomLook())),
      makeButton('Back to usual', () => {
        usesUsualName = true;
        field.value = ownName ? '' : name;
        field.required = false;
        field.placeholder = 'Their usual name';
        change(lookOf(id));
      }),
      makeButton('Cancel', onDone),
      submit,
    ])
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const own = field.value.trim();
    submit.disabled = true;
    const isSaved = await save({
      id,
      name: usesUsualName ? '' : own,
      look: changesTo(id, look),
    });
    submit.disabled = false;
    if (isSaved) onDone();
    else
      problem.textContent =
        'This could not be saved. Check that the office server is running, then try again.';
  });
  show();
  return form;
}
