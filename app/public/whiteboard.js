import { timeAgo } from './floor.js';
import { make, makeButton } from './windows.js';

const priorities = ['Urgent', 'High', 'Medium', 'Low'];
const liveliness = ['working', 'needs-you', 'done'];
const drawn = new WeakMap();

const rank = (list, value) => {
  const index = list.indexOf(value);
  return index === -1 ? list.length : index;
};

/** Tickets with their workers: busy ones first, then by priority. */
function withWorkers(tickets, employees) {
  return tickets
    .map((ticket) => ({
      ...ticket,
      workers: employees
        .filter((employee) => employee.tickets.includes(ticket.id))
        .toSorted(
          (a, b) =>
            rank(liveliness, a.status) - rank(liveliness, b.status) ||
            b.lastActivityAt - a.lastActivityAt
        ),
    }))
    .toSorted(
      (a, b) =>
        rank(liveliness, a.workers[0]?.status) -
          rank(liveliness, b.workers[0]?.status) ||
        rank(priorities, a.priority) - rank(priorities, b.priority) ||
        b.id.localeCompare(a.id, 'en', { numeric: true })
    );
}

/** The parts of the board, for the page and for the 3D notes. */
export function columnsOf(board, employees) {
  const tickets = withWorkers(board?.tickets ?? [], employees);
  return [
    {
      name: 'In progress',
      notes: tickets.filter(({ isStarted }) => isStarted),
    },
    { name: 'To do', notes: tickets.filter(({ isStarted }) => !isStarted) },
    {
      name: 'Done this week',
      notes: withWorkers(board?.done ?? [], employees),
      isDone: true,
    },
  ];
}

function workerState({ status, isSeated, lastActivityAt }) {
  if (status === 'working') return 'on it now';
  if (status === 'needs-you') return isSeated ? 'for later' : 'needs you';
  return timeAgo(lastActivityAt);
}

function makeNote({ id, title, url, priority, workers }, names, onWorker) {
  const note = make('li', 'ticket');
  const link = make('a', '', id);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  const top = make('div');
  top.append(link);
  if (priorities.includes(priority)) top.append(make('small', '', priority));
  const text = make('p', '', title);
  text.title = title;
  note.append(top, text);
  for (const worker of workers) {
    const chip = makeButton('', () => onWorker(worker.id), 'worker');
    chip.dataset.status = worker.status;
    chip.title = worker.title;
    chip.append(
      make('b', '', names[worker.id]),
      make('small', '', workerState(worker))
    );
    note.append(chip);
  }
  return note;
}

/** Fills a container with sticky notes, and leaves it alone when nothing changed. */
export function drawWhiteboard(
  container,
  { board, employees, names, onWorker }
) {
  const columns = columnsOf(board, employees);
  const key = JSON.stringify([
    board?.at,
    columns.map(({ notes }) =>
      notes.map(({ id, workers }) => [
        id,
        workers.map((worker) => [names[worker.id], workerState(worker)]),
      ])
    ),
  ]);
  if (drawn.get(container) === key) return;
  drawn.set(container, key);
  container.replaceChildren(
    ...columns.map(({ name, notes, isDone }) => {
      const column = make('section', isDone ? 'column done' : 'column');
      const list = make('ul');
      list.append(...notes.map((note) => makeNote(note, names, onWorker)));
      column.append(
        make('h3', '', `${name} (${notes.length})`),
        notes.length > 0 ? list : make('p', '', 'No tickets here.')
      );
      return column;
    }),
    make(
      'p',
      'board-time',
      board
        ? `Tickets assigned to you in Linear, as of ${new Date(board.at).toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' })}. Workers come from session titles and recaps.`
        : 'No tickets have been saved yet. The guide says how to fill this board from Linear.'
    )
  );
}
