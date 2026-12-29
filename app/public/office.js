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
const viewStore = 'agent-office:view';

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

/** The simple view lists chats. It has no room, and nobody in it has a name. */
const isSimple = () => document.documentElement.dataset.view === 'simple';
const callOf = (employee) =>
  isSimple() ? employee.title : `${names[employee.id]}: ${employee.title}`;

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
  const name = isSimple() ? '' : names[employee.id];
  const text = `${employee.title} ${name} ${departmentOf(employee)} ${employee.kind} ${currentLine(employee)}`;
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
      const agent = isSimple() ? employee.kind : names[employee.id];
      const speaker = who === 'you' ? 'You' : agent;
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
  const meetings = isSimple() ? [] : meetingsOf(employees, board);
  const meeting = meetings.find(({ ids }) => ids.includes(employee.id));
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
      isSimple() ? 'Runs' : 'Shifts',
      employee.scheduled ? `${employee.shifts} scheduled in this period` : '',
    ],
    [
      'In a meeting',
      meeting
        ? `${meeting.name}, with ${others.map((id) => names[id]).join(', ')}`
        : '',
    ],
    [isSimple() ? 'Started by' : 'Assigned by', lead ? callOf(lead) : ''],
    [
      isSimple() ? 'Its chats' : 'Leads',
      team.map(({ id, title }) => (isSimple() ? title : names[id])).join(', '),
    ],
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
  file.title.textContent = callOf(employee);
  file.subtitle.textContent = `${employee.kind}, ${departmentOf(employee)}, ${activity[employee.status]}`;
  file.link.textContent =
    employee.status === 'needs-you'
      ? `Answer in ${employee.kind}`
      : `Open in ${employee.kind}`;
  file.link.href = employee.link;
  file.sitButton.hidden = employee.status !== 'needs-you';
  const [sit, call] = isSimple()
    ? ['Answer later', 'Back to Needs you']
    : ['Sit down', 'Call to front desk'];
  file.sitButton.textContent = employee.isSeated ? call : sit;
  file.customizeButton.hidden = isSimple();
  file.ask.hidden = !employee.ask;
  file.ask.textContent = employee.ask;
  file.now.hidden = employee.status !== 'working' || !employee.doing;
  file.now.textContent = `Now: ${employee.doing}`;
  file.facts.replaceChildren(...drawFacts(employee));
  if (document.activeElement !== file.move) {
    file.move.replaceChildren(
      ...departmentNames.map(
        (name) => new Option(`${isSimple() ? 'In' : 'Sits in'} ${name}`, name)
      )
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
  const name = isSimple() ? 'this chat' : names[id];
  const notes = [
    isSimple()
      ? 'It leaves the list until you bring it back. The chat itself stays as it is.'
      : 'They leave the office until you bring them back. The session itself stays as it is.',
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
        toast(
          isSimple()
            ? `Dismissed: ${title}`
            : `${name} left the office: ${title}`
        );
        return;
      }
      dismiss.disabled = false;
      text.textContent = `${isSimple() ? 'This chat' : name} could not be dismissed. Check that the office server is running, then try again.`;
    },
    'danger'
  );
  return [text, keep, dismiss];
}

function openFile(id) {
  const employee = findEmployee(id);
  if (!employee) return;
  if (!isSimple()) scene?.visit(id);
  const existing = openFiles.get(id);
  if (existing) {
    existing.raise();
    return;
  }
  const file = openWindow({
    label: employee.title,
    below: element('board'),
    isOnRight: isSimple,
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
  file.customizeButton = makeButton('Customize', () => customize(file, id));
  const tools = make('div', 'tools');
  tools.append(
    file.link,
    file.sitButton,
    file.chatButton,
    file.customizeButton,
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

// ---------- Simple view ----------

/** Chats that wait for you come first, then running ones, then unread ones. */
function urgencyOf({ status, isSeated, isUnread }) {
  if (status === 'needs-you') return isSeated ? 3 : 0;
  if (status === 'working') return 1;
  return isUnread ? 2 : 4;
}

/** Running chats keep their place, because their last activity always changes. */
const byUrgency = (a, b) =>
  urgencyOf(a) - urgencyOf(b) ||
  (a.status === 'working'
    ? a.createdAt - b.createdAt
    : b.lastActivityAt - a.lastActivityAt);

function stateOf({ status, isSeated, isUnread, lastActivityAt }) {
  if (status === 'working') return 'Working';
  const label = {
    'needs-you': isSeated ? 'For later' : 'Needs you',
    done: isUnread ? 'Unread' : 'Finished',
  }[status];
  return `${label}, ${timeAgo(lastActivityAt)}`;
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

/** Leaves nodes that stay where they are, so a click or the focus is not lost. */
function setChildren(parent, nodes) {
  const { children } = parent;
  if (
    children.length === nodes.length &&
    nodes.every((node, index) => children[index] === node)
  )
    return;
  const focused = parent.contains(document.activeElement)
    ? document.activeElement
    : null;
  parent.replaceChildren(...nodes);
  focused?.focus({ preventScroll: true });
}

/** The simple view: every chat as a row, under the topic it belongs to. */
class ChatList {
  /** onOpen gets the id of the chat whose row was chosen. */
  constructor(container, { onOpen }) {
    this.container = container;
    this.onOpen = onOpen;
    this.sections = new Map();
    this.rows = new Map();
    this.remark = make('p', 'remark');
  }

  /**
   * Takes the topics as [{ name, members }], and a remark for below them.
   * lineOf gives the one line that says what a chat is about right now.
   */
  draw(topics, { lineOf, remark }) {
    const drawn = topics.map((topic) => this.drawSection(topic, lineOf));
    setText(this.remark, remark);
    setChildren(this.container, remark ? [...drawn, this.remark] : drawn);
    this.forgetOthers(topics);
  }

  drawSection({ name, members }, lineOf) {
    let section = this.sections.get(name);
    if (!section) {
      section = {
        node: make('section'),
        count: make('small'),
        list: make('ul'),
      };
      const heading = make('h2', '', name);
      heading.append(section.count);
      section.node.append(heading, section.list);
      this.sections.set(name, section);
    }
    setText(section.count, String(members.length));
    setChildren(
      section.list,
      members.toSorted(byUrgency).map((chat) => this.drawRow(chat, lineOf))
    );
    return section.node;
  }

  drawRow(chat, lineOf) {
    let row = this.rows.get(chat.id);
    if (!row) {
      row = {
        node: make('li'),
        dot: make('i', 'dot'),
        title: make('b'),
        line: make('span', 'line'),
        state: make('span', 'state'),
        link: make('a'),
      };
      const about = makeButton('', () => this.onOpen(chat.id), 'about');
      about.append(row.dot, row.title, row.state, row.line);
      row.node.append(about, row.link);
      this.rows.set(chat.id, row);
    }
    const { status, isSeated, isUnread, title, kind, link } = chat;
    const line = lineOf(chat);
    row.node.dataset.status = status;
    row.node.classList.toggle('is-later', isSeated);
    row.node.classList.toggle('is-unread', isUnread);
    row.dot.dataset.status = status;
    row.dot.classList.toggle('later', isSeated);
    setText(row.title, title);
    setText(row.state, stateOf(chat));
    setText(row.line, line);
    row.line.hidden = !line;
    const action = status === 'needs-you' ? 'Answer' : 'Open';
    setText(row.link, action);
    row.link.href = link;
    row.link.title = `${action} in ${kind}`;
    row.link.setAttribute('aria-label', `${action} ${title} in ${kind}`);
    return row.node;
  }

  forgetOthers(topics) {
    const kept = new Set(topics.map(({ name }) => name));
    const ids = new Set(
      topics.flatMap(({ members }) => members.map(({ id }) => id))
    );
    for (const name of this.sections.keys())
      if (!kept.has(name)) this.sections.delete(name);
    for (const id of this.rows.keys()) if (!ids.has(id)) this.rows.delete(id);
  }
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

  const shown = departments
    .map((department) => ({
      ...department,
      members: department.members.filter(matches),
    }))
    .filter(({ members }) => members.length > 0);
  const remarks = [];
  if (shown.length === 0 && employees.length === 0)
    remarks.push(
      isSimple()
        ? 'No chats in this period. Chats from the Code tab of the Claude desktop app and from Codex show up by themselves.'
        : 'Nobody is here for this period. Chats from the Code tab of the Claude desktop app and from Codex walk in by themselves.'
    );
  else if (shown.length === 0)
    remarks.push(
      `${isSimple() ? 'No chat' : 'No one'} matches. Clear the search or choose All.`
    );
  if (elsewhere > 0) {
    const chats = elsewhere === 1 ? '1 chat' : `${elsewhere} chats`;
    remarks.push(`${chats} from other folders hidden.`);
  }
  if (isSimple())
    list.draw(shown, { lineOf: currentLine, remark: remarks.join(' ') });
  else drawRoster(shown, remarks);
}

function drawRoster(departments, remarks) {
  const rows = departments.flatMap(({ name, color, members }) => {
    const heading = make('h3', '', name);
    heading.style.setProperty('--color', color);
    return [
      heading,
      ...members.map((employee) => {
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
  rows.push(...remarks.map((remark) => make('p', 'remark', remark)));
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
  const { title } = findEmployee(id);
  const name = names[id];
  if (!(await send('/seated', { id, isSeated })))
    toast(
      isSimple()
        ? 'That did not work. Check that the office server is running.'
        : `${name} could not be sent. Is the office server running?`
    );
  else if (isSeated)
    toast(
      isSimple()
        ? `For later, until its next question: ${title}`
        : `${name} sits down, and comes back with the next question.`
    );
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
    if (isSimple()) soundGong({ id, tickets });
    else scene.cheer({ id, tickets });
  }
}

function soundGong(cheer) {
  if (settings.isSoundOn) playGong();
  announce(cheer);
}

function announce({ id, tickets }) {
  if (tickets.length === 0) return;
  const what =
    tickets.length === 1
      ? `${tickets[0].id}: ${tickets[0].title}`
      : tickets.map((ticket) => ticket.id).join(', ');
  const hasWorker = names[id] && !isSimple();
  toast(hasWorker ? `${names[id]} finished ${what}` : `Done: ${what}`);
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
    names: Object.fromEntries(
      employees.map(({ id, kind }) => [id, isSimple() ? kind : names[id]])
    ),
    onWorker: (id) => {
      element('whiteboard').close();
      openFile(id);
    },
  });
  for (const id of openFiles.keys()) drawFile(id);
  if (!isSimple()) {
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
  }
  celebrate();
}

function measurePanels() {
  if (!scene || isSimple()) return;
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
        isSimple()
          ? `New in ${departmentOf(employee)}: ${employee.title}`
          : `${names[employee.id]} just joined ${departmentOf(employee)}: ${employee.title}`
      );
    }
    if (
      previous !== undefined &&
      previous !== 'needs-you' &&
      employee.status === 'needs-you'
    ) {
      toast(
        isSimple()
          ? `Needs you: ${employee.title}`
          : `${names[employee.id]} needs you: ${employee.title}`
      );
      // In the room, whoever walks to the front desk rings it.
      if (isSimple() && settings.isSoundOn) playBell();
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
const list = new ChatList(element('list'), { onOpen: openFile });

function buildRoom() {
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
      onGong: soundGong,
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
      `The 3D room cannot be drawn here. The front desk still works, and so does the simple view. ${error.message}`;
  }
}

/** The room is built when it is first shown, and stands still while hidden. */
function applyView() {
  element('view').textContent = isSimple() ? 'Office view' : 'Simple view';
  setFold(element('front'), !isSimple() && innerWidth < 760);
  if (!isSimple() && !scene) buildRoom();
  if (scene) scene.isPaused = isSimple();
  applyTheme();
}

element('view').addEventListener('click', () => {
  for (const [id, file] of openFiles) closePanel(file, id);
  const view = isSimple() ? 'office' : 'simple';
  document.documentElement.dataset.view = view;
  localStorage.setItem(viewStore, view);
  applyView();
  draw();
  for (const [id, file] of openFiles) {
    file.version = null;
    file.settle();
    refreshSaid(id);
  }
});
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
applyView();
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
