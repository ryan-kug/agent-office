import { make, makeButton } from './windows.js';

const reminders = [
  [0, 'Never'],
  [5, 'After 5 minutes'],
  [10, 'After 10 minutes'],
  [30, 'After 30 minutes'],
  [60, 'After an hour'],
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

function makeTopic({ name = '', match = [], names = [] }) {
  const row = make('li', 'topic');
  const topic = makeField('Topic', name, 'Website', 40);
  topic.field.required = true;
  const words = makeField(
    'Chat titles with',
    match.join(', '),
    'website, homepage',
    2000
  );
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
  row.append(topic.wrapper, words.wrapper, people.wrapper, buttons);
  row.read = () => ({
    name: topic.field.value.trim(),
    match: listOf(words.field),
    names: listOf(people.field),
  });
  row.topicField = topic.field;
  return row;
}

/** Fills the settings window. save resolves to whether the server took them. */
export function fillSettings(form, settings, { save, onDone }) {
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

  const topics = make('ol');
  topics.append(...settings.topics.map(makeTopic));
  const others = makeField(
    'Agent names for everything else',
    settings.otherNames.join(', '),
    namesHint,
    1000
  );

  const problem = make('p', 'problem');
  problem.setAttribute('role', 'alert');
  const add = makeButton('Add a topic', () => {
    const row = makeTopic({});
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
    heading,
    make(
      'p',
      'hint',
      'Put commas between words and names. A chat goes to the first topic that matches its title. Agents there take your names in order, then “Uma 2” and so on. Changing topics seats everyone again.'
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
    submit.disabled = true;
    const isSaved = await save({
      isSoundOn: sound.checked,
      remindAfter: Number(reminder.value),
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
