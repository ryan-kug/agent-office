import { make, makeButton } from './windows.js';

const reminders = [
  [0, 'Never'],
  [5, 'After 5 minutes'],
  [10, 'After 10 minutes'],
  [30, 'After 30 minutes'],
  [60, 'After an hour'],
];

const powers = [
  ['top', 'Fable, or max or ultra effort'],
  ['high', 'Extra high effort too'],
  ['none', 'Nobody'],
];

const listOf = (field) => [
  ...new Set(
    field.value
      .split(',')
      .map((text) => text.trim())
      .filter(Boolean)
  ),
];

function makeField(label, value, placeholder, longest) {
  const field = make('input');
  field.value = value;
  field.placeholder = placeholder;
  field.maxLength = longest;
  const wrapper = make('label', '', label);
  wrapper.append(field);
  return { field, wrapper };
}

const namesHint = 'The usual names';

/** /Users/me/Dev/app as ~/Dev/app, and a name for chats without a project. */
function folderName(folder) {
  if (/\/(Claude\/scratch-workspaces|Documents\/Codex)$/.test(folder))
    return `${folder.includes('/Claude/') ? 'Claude' : 'Codex'} chats without a project`;
  return folder.replace(/^\/Users\/[^/]+(?=\/|$)/, '~');
}

/**
 * Chooses the folders to show chats from. known is [{ path, chats }]. onAdd gets
 * a folder that was typed, so that topics can use it too.
 */
function makeFolders(chosen, known, onAdd) {
  const scope = make('select');
  scope.append(
    new Option('All folders', 'all'),
    new Option('Only these folders', 'some')
  );
  scope.value = chosen.length > 0 ? 'some' : 'all';
  const scopeLabel = make('label', 'switch', 'Show chats from');
  scopeLabel.append(scope);

  const list = make('ul', 'folders');
  const addRow = (folder, note, isChosen) => {
    const box = make('input');
    box.type = 'checkbox';
    box.checked = isChosen;
    box.value = folder;
    const label = make('label', 'switch');
    label.title = folder;
    label.append(
      box,
      make('span', '', folderName(folder)),
      make('small', '', note)
    );
    const row = make('li');
    row.append(label);
    list.append(row);
  };
  const chatsIn = new Map(known.map(({ path, chats }) => [path, chats]));
  for (const folder of new Set([...chosen, ...chatsIn.keys()])) {
    const chats = chatsIn.get(folder) ?? 0;
    const note = chats === 1 ? '1 chat' : `${chats || 'no'} chats`;
    addRow(folder, note, chosen.includes(folder));
  }

  const other = makeField('Another folder', '', '~/projects/my-app', 1000);
  const more = make('div', 'another');
  const add = makeButton('Add', () => {
    const folder = other.field.value.trim().replace(/(?<=.)\/+$/, '');
    other.field.setCustomValidity(
      /^[~/]./.test(folder) ? '' : 'Start the folder with ~/ or /.'
    );
    if (!other.field.reportValidity()) return;
    addRow(folder, 'added now', true);
    onAdd(folder);
    other.field.value = '';
  });
  other.field.addEventListener('input', () =>
    other.field.setCustomValidity('')
  );
  other.field.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    add.click();
  });
  more.append(other.wrapper, add);
  const choices = make('div');
  choices.append(list, more);
  const show = () => {
    choices.hidden = scope.value === 'all';
  };
  scope.addEventListener('change', show);
  show();
  return {
    nodes: [scopeLabel, choices],
    /** The chosen folders. Null when none is chosen, though some should be. */
    read: () => {
      if (scope.value === 'all') return [];
      const boxes = [...list.querySelectorAll('input:checked')];
      return boxes.length > 0 ? boxes.map(({ value }) => value) : null;
    },
  };
}

function makeTopic(
  { name = '', match = [], folder = '', names = [] },
  folders
) {
  const row = make('li', 'topic');
  const topic = makeField('Topic', name, 'Website', 40);
  topic.field.required = true;
  const words = makeField(
    'Chat titles with',
    match.join(', '),
    'website, homepage',
    2000
  );
  const place = make('select');
  place.append(
    new Option('No folder', ''),
    ...[...new Set([...(folder ? [folder] : []), ...folders])].map(
      (path) => new Option(folderName(path), path)
    )
  );
  place.value = folder;
  const placeLabel = make('label', '', 'Or chats from');
  placeLabel.append(place);
  const people = makeField('Agent names', names.join(', '), namesHint, 1000);
  const up = makeButton('Up', () => {
    row.previousElementSibling?.before(row);
    up.focus();
  });
  const buttons = make('div');
  buttons.append(
    up,
    makeButton('Remove', () => row.remove())
  );
  row.append(topic.wrapper, words.wrapper, placeLabel, people.wrapper, buttons);
  row.read = () => ({
    name: topic.field.value.trim(),
    match: listOf(words.field),
    folder: place.value,
    names: listOf(people.field),
  });
  row.topicField = topic.field;
  row.addFolder = (path) => place.append(new Option(folderName(path), path));
  return row;
}

/**
 * Fills the settings window. known has the folders that chats came from lately, as
 * [{ path, chats }]. save resolves to whether the server took them.
 */
export function fillSettings(form, settings, { known, save, onDone }) {
  const sound = make('input');
  sound.type = 'checkbox';
  sound.checked = settings.isSoundOn;
  const soundLabel = make('label', 'switch');
  soundLabel.append(sound, 'Play the bell, the gong and Pico');

  const reminder = make('select');
  reminder.append(...reminders.map(([value, text]) => new Option(text, value)));
  reminder.value = String(settings.remindAfter);
  const reminderLabel = make(
    'label',
    'switch',
    'Mac reminder when a question waits unopened'
  );
  reminderLabel.append(reminder);

  const power = make('select');
  power.append(...powers.map(([value, text]) => new Option(text, value)));
  power.value = settings.powerUp;
  const powerLabel = make('label', 'switch', 'Golden hair and an aura for');
  powerLabel.append(power);

  const topics = make('ol');
  const paths = [
    ...new Set([...settings.folders, ...known.map(({ path }) => path)]),
  ];
  topics.append(...settings.topics.map((topic) => makeTopic(topic, paths)));
  const folders = makeFolders(settings.folders, known, (path) => {
    paths.push(path);
    for (const row of topics.children) row.addFolder(path);
  });
  const others = makeField(
    'Agent names for everything else',
    settings.otherNames.join(', '),
    namesHint,
    1000
  );

  const problem = make('p', 'problem');
  problem.setAttribute('role', 'alert');
  const add = makeButton('Add a topic', () => {
    const row = makeTopic({}, paths);
    topics.prepend(row);
    row.topicField.focus();
  });
  const submit = make('button', 'primary', 'Save');
  const heading = make('div', 'topics-top');
  heading.append(make('h3', '', 'Topics and agent names'), add);
  const end = make('div', 'settings-end');
  end.append(problem, makeButton('Cancel', onDone), submit);

  form.replaceChildren(
    soundLabel,
    reminderLabel,
    powerLabel,
    ...folders.nodes,
    heading,
    make(
      'p',
      'hint',
      'Put commas between words and names. A chat goes to the first topic that matches its title or its folder. Agents there take your names in order, then “Uma 2” and so on. Changing topics seats everyone again.'
    ),
    topics,
    others.wrapper,
    end
  );
  form.onsubmit = async (event) => {
    event.preventDefault();
    const own = [...topics.children].map((row) => row.read());
    const used = own.map(({ name }) => name.toLowerCase());
    const twice = own.find(
      ({ name }, index) =>
        used.indexOf(name.toLowerCase()) !== index ||
        name.toLowerCase() === 'everything else'
    );
    if (twice) {
      problem.textContent = `“${twice.name}” is already a topic. Give each topic its own name.`;
      return;
    }
    if (own.some(({ names }) => names.some((name) => name.length > 24))) {
      problem.textContent = 'An agent name can have up to 24 letters.';
      return;
    }
    const chosen = folders.read();
    if (!chosen) {
      problem.textContent = 'Choose at least one folder, or show all folders.';
      return;
    }
    submit.disabled = true;
    const isSaved = await save({
      isSoundOn: sound.checked,
      remindAfter: Number(reminder.value),
      powerUp: power.value,
      folders: chosen,
      otherNames: listOf(others.field),
      topics: own,
    });
    submit.disabled = false;
    if (isSaved) onDone();
    else
      problem.textContent =
        'These could not be saved. Check that the office server is running and that names and words are short, then try again.';
  };
}
