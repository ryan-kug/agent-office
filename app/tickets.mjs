import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const file = path.join(homedir(), '.claude/agent-office/tickets.json');
const widestRange = 50;
// A Linear team key is up to 7 letters and digits, such as ABC or T2.
const ticketId = /^[A-Z][A-Z\d]{0,6}-\d+$/;

/** Saves Linear issues as its connector returns them. Throws on a bad one. */
export function saveTickets(issues) {
  const tickets = issues.map((issue) => {
    const { identifier, title, status, statusType, priority, url } = issue;
    const parent = issue.parentIssue ?? null;
    const isComplete =
      ticketId.test(identifier) &&
      typeof title === 'string' &&
      typeof status === 'string' &&
      ['started', 'unstarted', 'completed'].includes(statusType) &&
      /^https:\/\/linear\.app\/\S+$/.test(url) &&
      (parent === null ||
        (ticketId.test(parent.identifier) && typeof parent.title === 'string'));
    if (!isComplete)
      throw new Error(`This issue is incomplete: ${JSON.stringify(issue)}`);
    return {
      id: identifier,
      title,
      status,
      statusType,
      priority,
      url,
      parent: parent && { id: parent.identifier, title: parent.title },
    };
  });
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.new`, JSON.stringify({ at: Date.now(), tickets }));
  renameSync(`${file}.new`, file);
  return tickets.length;
}

const forBoard = ({ statusType, id, title, priority, url }) => ({
  id,
  title,
  priority,
  url,
  isStarted: statusType === 'started',
});

/**
 * The saved in-progress and to-do tickets, those done in the last 7 days, and
 * the parent of every saved ticket that has one. Null before the first save.
 */
export function readBoard() {
  if (!existsSync(file)) return null;
  const { at, tickets } = JSON.parse(readFileSync(file, 'utf8'));
  return {
    at,
    tickets: tickets
      .filter(
        ({ status, statusType }) =>
          statusType !== 'completed' && !/review/i.test(status)
      )
      .map(forBoard),
    done: tickets
      .filter(({ statusType }) => statusType === 'completed')
      .map(forBoard),
    parents: Object.fromEntries(
      tickets
        .filter(({ parent }) => parent)
        .map(({ id, parent }) => [id, parent])
    ),
  };
}

/** Every ticket a text names, with "ABC-1 to ABC-4" and "ABC-1–4" in full. */
function ticketsIn(text) {
  const found = new Set();
  for (const [, prefix, from, to] of text
    .toUpperCase()
    .matchAll(
      /\b([A-Z][A-Z\d]{0,6})-(\d+)(?:(?: TO |[–-])(?:[A-Z][A-Z\d]{0,6}-)?(\d+))?/g
    )) {
    const first = Number(from);
    const last = Number(to ?? from);
    const isRange = last > first && last - first <= widestRange;
    for (let number = first; number <= (isRange ? last : first); number += 1)
      found.add(`${prefix}-${number}`);
  }
  return [...found];
}

/** Adds the tickets each employee works on, going by title and recap. */
export const withTickets = (employees) =>
  employees.map(({ mentions, ...employee }) => ({
    ...employee,
    tickets: ticketsIn(`${employee.title}\n${mentions}`),
  }));

/** The title of a saved ticket with its parent's, or an empty text. */
export function titleOfTicket(id) {
  let tickets;
  try {
    ({ tickets } = JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    // There are none yet, or readBoard already tells what is wrong.
    return '';
  }
  const ticket = tickets.find((candidate) => candidate.id === id);
  return ticket ? `${ticket.title}\n${ticket.parent?.title ?? ''}` : '';
}
