import { customizeForm } from './customize.js';
import { floorFor, groupByDepartment, meetingsOf, timeAgo } from './floor.js';
import { nameEmployees } from './people.js';
import { Scene } from './scene.js';
import { fillSettings } from './settings.js';
import { allowSound, playBark, playBell, playGong } from './sounds.js';
import { Tags } from './tags.js';
import { columnsOf, drawWhiteboard } from './whiteboard.js';
import { make, makeButton, openWindow } from './windows.js';

const minute = 60_000;

const filters = [
  ['all', 'All'],
  ['working', 'Working'],
  ['needs-you', 'Needs you'],
  ['done', 'Finished'],
  ['unread', 'Unread'],
];
const seatStore = 'agent-office:places';
const daysStore = 'agent-office:days';
const cheeredStore = 'agent-office:cheered';

const element = (id) => document.getElementById(id);

let employees = [];
let dismissed = [];
// How many people are left out because of the folder of their chat.
let elsewhere = 0;
let departmentNames = [];
let board = null;
let settings = null;
let naming = null;
let names = {};
// The unsaved look of whoever is being customized, by id.
const posing = new Map();
let filter = 'all';
let source = null;
let isFirstSnapshot = true;
let pageVersion = null;
let isOutdated = false;
let hoveredId = null;
let scene = null;
const lastStatus = new Map();
const openFiles = new Map();

const seats = () => JSON.parse(localStorage.getItem(seatStore) ?? '{}');
const departmentOf = (employee) => {
  const chosen = seats()[employee.id];
  return departmentNames.includes(chosen) ? chosen : employee.department.name;
};
const findEmployee = (id) => employees.find((employee) => employee.id === id);

const clockTime = (time) =>
  new Date(time).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

const currentLine = (employee) =>
  employee.ask || employee.doing || employee.saying || employee.recap;

const isIn = (employee, key) =>
  key === 'all' ||
  (key === 'unread' ? employee.isUnread : employee.status === key);

function matches(employee) {
  const query = element('search').value.trim().toLowerCase();
  const text = `${employee.title} ${names[employee.id]} ${departmentOf(employee)} ${employee.kind} ${currentLine(employee)}`;
  return isIn(employee, filter) && text.toLowerCase().includes(query);
}

function toast(text) {
  const note = make('p', '', text);
  element('toasts').append(note);
  setTimeout(() => note.remove(), 8000);
}

// ---------- Employee windows ----------

function drawSummaries({ said }, employee, summaries) {
  const shown =
    summaries.length > 0
      ? summaries
      : [{ text: employee.recap || 'Nothing to show yet.', at: null }];
  said.replaceChildren(
    ...shown.map(({ text, at }, index) => {
      const card = make('article', 'said');
      if (at) {
        const when = timeAgo(Date.parse(at));
        card.append(make('h3', '', index === 0 ? `Latest, ${when}` : when));
      }
      card.append(make('p', '', text));
      return card;
    })
  );
}

function drawChat({ said }, employee, entries) {
  const isAtEnd = said.scrollHeight - said.scrollTop - said.clientHeight < 60;
  const isFirst = said.querySelector('.chat') === null;
  const chat = make('div', 'chat');
  for (const { who, text, times } of entries) {
    const line = make('p', who === 'agent' ? 'them' : who);
    if (who === 'step') {
      line.textContent = `> ${text}${times ? ` (${times} times)` : ''}`;
    } else {
      const speaker = who === 'you' ? 'You' : names[employee.id];
      line.append(make('b', '', `${speaker}  `), text);
    }
    chat.append(line);
  }
  if (entries.length === 0) chat.append(make('p', 'step', 'Nothing said yet.'));
  said.replaceChildren(chat);
  if (isAtEnd || isFirst) said.scrollTop = said.scrollHeight;
}

async function refreshSaid(id) {
  const file = openFiles.get(id);
  if (!file) return;
  const { showsChat } = file;
  try {
    const response = await fetch(
      `${showsChat ? '/chat' : '/summaries'}?id=${encodeURIComponent(id)}`
    );
    const text = await response.text();
    const employee = findEmployee(id);
    if (!response.ok || !employee || file.showsChat !== showsChat) return;
    // Drawing the same again would undo a selection. The times do move on.
    const minutes = showsChat ? '' : Math.floor(Date.now() / minute);
    const version = `${showsChat} ${minutes} ${text}`;
    if (version === file.version) return;
    file.version = version;
    (showsChat ? drawChat : drawSummaries)(file, employee, JSON.parse(text));
  } catch {
    // The feed's own warning covers a stopped server.
  }
}

function toggleChat(file, id) {
  file.showsChat = !file.showsChat;
  file.node.classList.toggle('with-chat', file.showsChat);
  file.chatButton.textContent = file.showsChat ? 'Show summaries' : 'Show chat';
  closePanel(file, id);
  refreshSaid(id);
}

function drawFacts(employee) {
  const lead = findEmployee(employee.startedBy);
  const team = employees.filter((other) => other.startedBy === employee.id);
  const helpers = employee.helpers.map((helper) =>
    helper.active ? `${helper.task} (now)` : helper.task
  );
  const meeting = meetingsOf(employees, board).find(({ ids }) =>
    ids.includes(employee.id)
  );
  const others = meeting?.ids.filter((id) => id !== employee.id) ?? [];
  const facts = [
    ['Started', clockTime(employee.createdAt)],
    [
      'Last active',
      employee.status === 'working'
        ? 'Now'
        : clockTime(employee.lastActivityAt),
    ],
    [
      'Shifts',
      employee.scheduled ? `${employee.shifts} scheduled in this period` : '',
    ],
    [
      'In a meeting',
      meeting
        ? `${meeting.name}, with ${others.map((id) => names[id]).join(', ')}`
        : '',
    ],
    ['Assigned by', lead ? `${names[lead.id]}, ${lead.title}` : ''],
    ['Leads', team.map((member) => names[member.id]).join(', ')],
    ['Helpers', helpers.join('; ')],
    ['Folder', employee.folder],
    [
      'Model',
      [employee.model, employee.effort && `${employee.effort} effort`]
        .filter(Boolean)
        .join(', '),
    ],
  ];
  return facts
    .filter(([, value]) => value)
    .flatMap(([label, value]) => [
      make('dt', '', label),
      make('dd', '', value),
    ]);
}

function drawFile(id) {
  const file = openFiles.get(id);
  const employee = findEmployee(id);
  if (!file || !employee) return;
  const activity = {
    working: 'at work',
    'needs-you': employee.isSeated ? 'for later' : 'needs you',
    done: `finished ${timeAgo(employee.lastActivityAt)}${employee.isUnread ? ', unread' : ''}`,
  };
  file.title.textContent = `${names[id]}: ${employee.title}`;
  file.subtitle.textContent = `${employee.kind}, ${departmentOf(employee)}, ${activity[employee.status]}`;
  file.link.textContent =
    employee.status === 'needs-you'
      ? `Answer in ${employee.kind}`
      : `Open in ${employee.kind}`;
  file.link.href = employee.link;
  file.sitButton.hidden = employee.status !== 'needs-you';
  file.sitButton.textContent = employee.isSeated
    ? 'Call to front desk'
    : 'Sit down';
  file.ask.hidden = !employee.ask;
  file.ask.textContent = employee.ask;
  file.now.hidden = employee.status !== 'working' || !employee.doing;
  file.now.textContent = `Now: ${employee.doing}`;
  file.facts.replaceChildren(...drawFacts(employee));
  if (document.activeElement !== file.move) {
    file.move.replaceChildren(
      ...departmentNames.map((name) => new Option(`Sits in ${name}`, name))
    );
    file.move.value = departmentOf(employee);
  }
}

/** Whether the server took the change. */
async function send(address, values) {
  try {
    const response = await fetch(address, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(values),
    });
    return response.ok;
  } catch {
    return false;
  }
}

const setDismissed = (id, isDismissed) =>
  send('/dismissed', { id, isDismissed });

/** Shows the form or question under the buttons of a person's window. */
function openPanel(file, { label, isCalm = false, nodes }) {
  file.confirm.replaceChildren(...nodes);
  file.confirm.classList.toggle('calm', isCalm);
  file.confirm.setAttribute('aria-label', label);
  file.confirm.hidden = false;
}

function closePanel(file, id) {
  file.confirm.hidden = true;
  file.confirm.replaceChildren();
  if (posing.delete(id)) draw();
}

function customize(file, id) {
  posing.delete(id);
  const form = customizeForm(
    {
      id,
      name: names[id],
      ownName: naming.people[id],
      ownLook: settings.looks[id],
      isPowered: findEmployee(id).isPowered,
    },
    {
      preview: (look) => {
        posing.set(id, look);
        draw();
      },
      save: (values) => send('/person', values),
      onDone: () => closePanel(file, id),
    }
  );
  openPanel(file, { label: 'Customize', isCalm: true, nodes: [form] });
  scene?.visit(id, { zoom: 100 });
}

function confirmDismissal(file, id) {
  const { status, title, scheduled } = findEmployee(id);
  const name = names[id];
  const notes = [
    'They leave the office until you bring them back. The session itself stays as it is.',
    status === 'working' && 'It is still running, and will keep running.',
    status === 'needs-you' && 'It is still waiting for your answer.',
    scheduled && 'Later runs of this scheduled task stay hidden too.',
  ];
  const text = make('p');
  text.append(
    make('b', '', `Dismiss ${name}? `),
    notes.filter(Boolean).join(' ')
  );
  const keep = makeButton('Keep', () => {
    file.confirm.hidden = true;
  });
  const dismiss = makeButton(
    `Yes, dismiss ${name}`,
    async () => {
      dismiss.disabled = true;
      if (await setDismissed(id, true)) {
        toast(`${name} left the office: ${title}`);
        return;
      }
      dismiss.disabled = false;
      text.textContent = `${name} could not be dismissed. Check that the office server is running, then try again.`;
    },
    'danger'
  );
  return [text, keep, dismiss];
}

function openFile(id) {
  const employee = findEmployee(id);
  if (!employee) return;
  scene?.visit(id);
  const existing = openFiles.get(id);
  if (existing) {
    existing.raise();
    return;
  }
  const file = openWindow({
    label: employee.title,
    below: element('board'),
    onClose: () => {
      openFiles.delete(id);
      if (posing.delete(id)) draw();
      measurePanels();
    },
  });
  file.title = make('h2');
  file.subtitle = make('p');
  file.heading.append(file.title, file.subtitle);

  file.link = make('a', 'primary');
  file.move = make('select');
  file.move.setAttribute('aria-label', 'Department');
  file.move.addEventListener('change', () => {
    localStorage.setItem(
      seatStore,
      JSON.stringify({ ...seats(), [id]: file.move.value })
    );
    file.move.blur();
    draw();
  });
  file.showsChat = false;
  file.chatButton = makeButton('Show chat', () => toggleChat(file, id));
  file.sitButton = makeButton('Sit down', () =>
    setSeated(id, !findEmployee(id)?.isSeated)
  );
  const tools = make('div', 'tools');
  tools.append(
    file.link,
    file.sitButton,
    file.chatButton,
    makeButton('Customize', () => customize(file, id)),
    makeButton('Dismiss', () => {
      if (!findEmployee(id)) return;
      closePanel(file, id);
      openPanel(file, {
        label: 'Confirm dismissal',
        nodes: confirmDismissal(file, id),
      });
      file.confirm.querySelector('button').focus();
    }),
    file.move
  );
  file.confirm = make('div', 'confirm');
  file.confirm.hidden = true;
  file.confirm.setAttribute('role', 'group');
  file.confirm.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    closePanel(file, id);
    file.node.focus({ preventScroll: true });
  });

  file.ask = make('p', 'ask');
  file.now = make('p', 'now');
  file.said = make('div', 'said-list');
  file.said.tabIndex = 0;
  file.said.setAttribute('role', 'group');
  file.said.setAttribute('aria-label', 'What they said');
  file.facts = make('dl');
  const details = make('details');
  details.append(make('summary', '', 'Details'), file.facts);
  file.node.append(tools, file.confirm, file.ask, file.now, file.said, details);
  openFiles.set(id, file);
  drawFile(id);
  refreshSaid(id);
  measurePanels();
}

// ---------- Panels ----------

function shortTime({ status, isSeated, lastActivityAt }) {
  if (status === 'working') return 'now';
  return isSeated ? 'later' : timeAgo(lastActivityAt).replace(' ago', '');
}

function drawFront(departments) {
  const totals = Object.fromEntries(
    filters.map(([key]) => [
      key,
      employees.filter((employee) => isIn(employee, key)).length,
    ])
  );
  const waiting = employees.filter(
    ({ status, isSeated }) => status === 'needs-you' && !isSeated
  ).length;
  document.title = waiting > 0 ? `(${waiting}) Agent office` : 'Agent office';
  for (const chip of element('chips').children) {
    chip.firstChild.textContent = totals[chip.dataset.filter];
    chip.setAttribute('aria-pressed', String(filter === chip.dataset.filter));
  }

  const rows = departments.flatMap(({ name, color, members }) => {
    const shown = members.filter(matches);
    if (shown.length === 0) return [];
    const heading = make('h3', '', name);
    heading.style.setProperty('--color', color);
    return [
      heading,
      ...shown.map((employee) => {
        const row = makeButton('', () => openFile(employee.id));
        row.dataset.id = employee.id;
        const dot = make('i', 'dot');
        dot.dataset.status = employee.status;
        dot.classList.toggle('later', employee.isSeated);
        row.append(dot, make('span', '', employee.title));
        row.append(make('small', '', shortTime(employee)));
        row.title = `${names[employee.id]}: ${employee.title}`;
        if (employee.isUnread) {
          const mark = make('i', 'unread');
          mark.setAttribute('role', 'img');
          mark.setAttribute('aria-label', 'Unread');
          row.lastElementChild.append(mark);
          row.classList.add('has-unread');
        }
        return row;
      }),
    ];
  });
  if (rows.length === 0) {
    rows.push(
      make(
        'p',
        '',
        employees.length === 0
          ? 'Nobody is here for this period. Chats from the Code tab of the Claude desktop app and from Codex walk in by themselves.'
          : 'No one matches. Clear the search or choose All.'
      )
    );
  }
  if (elsewhere > 0) {
    const chats = elsewhere === 1 ? '1 chat' : `${elsewhere} chats`;
    rows.push(make('p', 'elsewhere', `${chats} from other folders hidden.`));
  }
  const focusedId = element('roster').contains(document.activeElement)
    ? document.activeElement.dataset.id
    : null;
  element('roster').replaceChildren(...rows);
  if (focusedId) rows.find((row) => row.dataset.id === focusedId)?.focus();
}

function drawDismissed() {
  const panel = element('dismissed');
  panel.hidden = dismissed.length === 0;
  panel.firstElementChild.textContent = `Dismissed (${dismissed.length})`;
  panel.lastElementChild.replaceChildren(
    ...dismissed.map(({ id, title }) => {
      const row = make('p');
      const back = makeButton('Bring back', async () => {
        back.disabled = true;
        if (await setDismissed(id, false)) return;
        back.disabled = false;
        toast('That did not work. Check that the office server is running.');
      });
      back.setAttribute('aria-label', `Bring back ${title}`);
      const label = make('span', '', title);
      label.title = title;
      row.append(label, back);
      return row;
    })
  );
}

async function setSeated(id, isSeated) {
  const name = names[id];
  if (!(await send('/seated', { id, isSeated })))
    toast(`${name} could not be sent. Is the office server running?`);
  else if (isSeated)
    toast(`${name} sits down, and comes back with the next question.`);
}

function makeNote(employee) {
  const note = make('div', 'sticky');
  const text = makeButton('', () => openFile(employee.id));
  text.append(
    make('b', '', employee.ask),
    make('span', '', `${names[employee.id]}: ${employee.title}`)
  );
  const sit = makeButton('Sit down', () => setSeated(employee.id, true), 'sit');
  sit.setAttribute('aria-label', `Let ${names[employee.id]} sit down`);
  sit.title = 'Back to their desk until they have something new';
  note.append(text, sit);
  return note;
}

function drawBoard() {
  const asking = employees
    .filter((employee) => employee.status === 'needs-you')
    .toSorted((a, b) => b.lastActivityAt - a.lastActivityAt);
  const waiting = asking.filter(({ isSeated }) => !isSeated);
  const later = asking.length - waiting.length;
  const rows =
    waiting.length === 0
      ? [make('p', '', 'Nothing is waiting on you.')]
      : waiting.map(makeNote);
  if (later > 0)
    rows.push(
      makeButton(
        `${later} for later`,
        () => {
          filter = 'needs-you';
          draw();
        },
        'later'
      )
    );
  element('notes').replaceChildren(...rows);
}

function nameEveryone() {
  names = nameEmployees(
    employees.map((employee) => ({
      id: employee.id,
      topic: departmentOf(employee),
    })),
    naming
  );
}

/**
 * Sends someone to the gong for each ticket that was completed since this
 * browser last looked. A page in the background waits until it is seen.
 */
function celebrate() {
  if (!board || document.visibilityState !== 'visible') return;
  const before = localStorage.getItem(cheeredStore);
  localStorage.setItem(
    cheeredStore,
    JSON.stringify(board.done.map(({ id }) => id))
  );
  if (before === null) return;
  const cheered = new Set(JSON.parse(before));
  const fresh = board.done.filter(({ id }) => !cheered.has(id));
  const workerOf = (ticket) =>
    employees
      .filter(
        ({ status, tickets }) =>
          status !== 'needs-you' && tickets.includes(ticket.id)
      )
      .toSorted((a, b) => b.lastActivityAt - a.lastActivityAt)[0]?.id ?? null;
  for (const [id, tickets] of Map.groupBy(fresh, workerOf)) {
    if (scene) scene.cheer({ id, tickets });
    else announce({ id, tickets });
  }
}

function announce({ id, tickets }) {
  if (tickets.length === 0) return;
  const what =
    tickets.length === 1
      ? `${tickets[0].id}: ${tickets[0].title}`
      : tickets.map((ticket) => ticket.id).join(', ');
  toast(names[id] ? `${names[id]} finished ${what}` : `Done: ${what}`);
}

function draw() {
  if (!naming) return;
  nameEveryone();
  const departments = groupByDepartment(employees, {
    departmentOf,
    departments: departmentNames,
  });
  drawFront(departments);
  drawDismissed();
  drawBoard();
  scene?.pinNotes(columnsOf(board, employees));
  drawWhiteboard(element('tickets'), {
    board,
    employees,
    names,
    onWorker: (id) => {
      element('whiteboard').close();
      openFile(id);
    },
  });
  for (const id of openFiles.keys()) drawFile(id);
  if (!scene) return;
  measurePanels();
  scene.update(
    ...floorFor(departments, {
      board,
      lineOf: currentLine,
      looks: settings.looks,
      posing,
      isFaded: (employee) => !matches(employee),
    })
  );
  celebrate();
}

function measurePanels() {
  if (!scene) return;
  const front = element('front').getBoundingClientRect();
  const questions = element('board').getBoundingClientRect();
  const isWide = innerWidth >= 1000;
  const isFrontOpen = !element('front').classList.contains('folded');
  scene.insets = {
    left: isWide && openFiles.size > 0 ? 440 : 0,
    right: isWide && isFrontOpen ? front.width + 12 : 0,
    top: isWide ? 60 : Math.min(questions.height, 200) * 0.6,
    bottom: 56,
  };
  if (scene.isFitted) scene.fit();
}

/** Loads the page of a new server version, once nothing here can be lost. */
function reloadWhenOutdated() {
  const isBusy =
    document.querySelector('dialog[open], .confirm:not([hidden])') !== null;
  if (isOutdated && !isBusy) location.reload();
}

function receive(snapshot) {
  pageVersion ??= snapshot.version;
  isOutdated = snapshot.version !== pageVersion;
  reloadWhenOutdated();
  element('update').hidden = !snapshot.hasUpdate;
  employees = snapshot.employees;
  dismissed = snapshot.dismissed;
  elsewhere = snapshot.elsewhere;
  departmentNames = snapshot.departments;
  board = snapshot.board;
  settings = snapshot.settings;
  naming = snapshot.naming;
  scene?.setDismissed(dismissed.map(({ id }) => id));
  for (const { id } of dismissed) openFiles.get(id)?.close();
  // When sessions could not be read, nobody has really left.
  if (snapshot.problems.length === 0)
    for (const [id, file] of openFiles) if (!findEmployee(id)) file.close();
  nameEveryone();
  for (const employee of employees) {
    const previous = lastStatus.get(employee.id);
    if (!isFirstSnapshot && previous === undefined) {
      toast(
        `${names[employee.id]} just joined ${departmentOf(employee)}: ${employee.title}`
      );
    }
    if (
      previous !== undefined &&
      previous !== 'needs-you' &&
      employee.status === 'needs-you'
    ) {
      toast(`${names[employee.id]} needs you: ${employee.title}`);
    }
    lastStatus.set(employee.id, employee.status);
  }
  isFirstSnapshot = false;
  element('trouble').hidden = snapshot.problems.length === 0;
  element('trouble').textContent = snapshot.problems.join(' ');
  draw();
}

function connect() {
  source?.close();
  isFirstSnapshot = true;
  source = new EventSource(`/events?days=${element('days').value}`);
  source.addEventListener('message', (event) =>
    receive(JSON.parse(event.data))
  );
  source.addEventListener('error', () => {
    element('trouble').hidden = false;
    element('trouble').textContent =
      'The office feed stopped, so this view may be out of date. It reconnects by itself once the server runs again.';
  });
}

function applyTheme() {
  const isLight = document.documentElement.dataset.theme === 'light';
  element('theme').textContent = isLight ? 'Dark mode' : 'Light mode';
  // The same color as --page in office.css.
  if (scene) scene.background = isLight ? [0.863, 0.914, 0.953] : null;
}

function setFold(panel, isFolded) {
  const button = panel.querySelector('.fold');
  panel.classList.toggle('folded', isFolded);
  element(button.getAttribute('aria-controls')).hidden = isFolded;
  button.setAttribute('aria-expanded', String(!isFolded));
  button.textContent = isFolded ? 'Show' : 'Hide';
}

for (const [key, label] of filters) {
  const chip = makeButton('', () => {
    filter = key;
    draw();
  });
  chip.append(make('b', '', '0'), label);
  chip.dataset.filter = key;
  element('chips').append(chip);
}
for (const button of document.querySelectorAll('.fold')) {
  button.addEventListener('click', () => {
    const panel = button.closest('.window');
    setFold(panel, !panel.classList.contains('folded'));
    measurePanels();
  });
}
element('search').addEventListener('input', draw);
element('days').addEventListener('change', () => {
  localStorage.setItem(daysStore, element('days').value);
  connect();
});
element('controls').addEventListener('click', (event) => {
  switch (event.target.dataset.camera) {
    case 'left':
      scene?.rotate(Math.PI / 2);
      break;
    case 'right':
      scene?.rotate(-Math.PI / 2);
      break;
    case 'in':
      scene?.zoomBy(1.3);
      break;
    case 'out':
      scene?.zoomBy(1 / 1.3);
      break;
    case 'fit':
      scene?.fit();
      break;
    default:
  }
});

element('days').value = localStorage.getItem(daysStore) ?? '4';
if (innerWidth < 760) setFold(element('front'), true);
try {
  const tags = new Tags(element('tags'));
  scene = new Scene(element('stage'), {
    onPick: (thing) => {
      if (thing === 'whiteboard') element('whiteboard').showModal();
      else if (thing) openFile(thing);
    },
    onHover: (thing) => {
      hoveredId = thing;
    },
    onRing: () => settings.isSoundOn && playBell(),
    onBark: () => settings.isSoundOn && playBark(),
    onGong: (cheer) => {
      if (settings.isSoundOn) playGong();
      announce(cheer);
    },
    onFrame: () =>
      tags.draw(
        scene,
        hoveredId,
        (id) => `${names[id]}: ${findEmployee(id)?.title}`
      ),
  });
} catch (error) {
  element('trouble').hidden = false;
  element('trouble').textContent =
    `The 3D room cannot be drawn here, but the front desk still works. ${error.message}`;
}
element('open-whiteboard').addEventListener('click', () =>
  element('whiteboard').showModal()
);
element('whiteboard').addEventListener('click', (event) => {
  // A click beside the board lands on the dialog itself.
  if (event.target === element('whiteboard')) element('whiteboard').close();
});
/** The folders that chats came from lately, as [{ path, chats }]. */
async function readFolders() {
  try {
    const response = await fetch('/folders');
    return response.ok ? await response.json() : [];
  } catch {
    return [];
  }
}

element('open-settings').addEventListener('click', async () => {
  const known = await readFolders();
  if (!settings || element('settings').open) return;
  fillSettings(element('settings-form'), settings, {
    known,
    save: (values) => send('/settings', values),
    onDone: () => element('settings').close(),
  });
  element('settings').showModal();
});
for (const type of ['pointerdown', 'keydown'])
  addEventListener(type, allowSound, { capture: true });
document.addEventListener('visibilitychange', draw);
applyTheme();
element('theme').addEventListener('click', () => {
  const { dataset } = document.documentElement;
  dataset.theme = dataset.theme === 'light' ? 'dark' : 'light';
  localStorage.setItem('agent-office-theme', dataset.theme);
  applyTheme();
});
addEventListener('resize', measurePanels);
setInterval(() => {
  reloadWhenOutdated();
  if (employees.length > 0) draw();
}, minute / 2);
setInterval(() => {
  for (const id of openFiles.keys()) refreshSaid(id);
}, 2000);
connect();
