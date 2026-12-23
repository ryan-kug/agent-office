import { fabrics } from './layout.js';

const minute = 60_000;
// Finished employees sip coffee for a while, then nod off.
const asleepAfter = 3 * 60 * minute;

function moodOf(employee) {
  if (employee.status !== 'done' && !employee.isSeated) return employee.status;
  return Date.now() - employee.lastActivityAt > asleepAfter
    ? 'asleep'
    : 'resting';
}

export function timeAgo(time) {
  const minutes = Math.round((Date.now() - time) / minute);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / (24 * 60))}d ago`;
}

/** A ticket number says enough on a badge. Other titles are cut by the page. */
const badgeText = (employee) =>
  employee.title.match(/^[A-Z][A-Z\d]{0,6}-\d+/)?.[0] ?? employee.title;

/** Leads by start time, each followed by the sessions it started. */
function seatOrder(a, b, byId) {
  if (a.family !== b.family) {
    const leadStart = (employee) =>
      byId.get(employee.family)?.createdAt ?? employee.createdAt;
    return leadStart(a) - leadStart(b) || a.family.localeCompare(b.family);
  }
  if (a.id === a.family) return -1;
  if (b.id === b.family) return 1;
  return a.createdAt - b.createdAt;
}

/**
 * Departments that have people. Each keeps its color, and its place in the order
 * of departmentNames in departments.mjs.
 */
export function groupByDepartment(employees, { departmentOf, departments }) {
  const byId = new Map(employees.map((employee) => [employee.id, employee]));
  const groups = Map.groupBy(
    employees.toSorted((a, b) => seatOrder(a, b, byId)),
    departmentOf
  );
  return departments.flatMap((name, index) =>
    groups.has(name)
      ? [
          {
            name,
            color: fabrics[index % fabrics.length],
            members: groups.get(name),
          },
        ]
      : []
  );
}

/**
 * Finds the parent ticket at the top for any ticket in a family, and null for
 * a ticket on its own. Parents come from tickets.mjs.
 */
function topParent(ticket, parents) {
  const seen = new Set();
  let top = ticket;
  while (parents[top] && !seen.has(top)) {
    seen.add(top);
    top = parents[top].id;
  }
  const isParent = Object.values(parents).some(({ id }) => id === top);
  return isParent ? top : null;
}

/**
 * People on tickets with the same parent meet, as long as two of them are awake.
 * The largest meeting gets its people first, because nobody sits in two.
 */
export function meetingsOf(employees, board) {
  const parents = board?.parents ?? {};
  const free = new Map(
    employees
      .filter((employee) => moodOf(employee) !== 'asleep')
      .toSorted((a, b) => a.createdAt - b.createdAt)
      .map((employee) => [
        employee,
        new Set(employee.tickets.map((ticket) => topParent(ticket, parents))),
      ])
  );
  const tops = new Set([...free.values()].flatMap((set) => [...set]));
  tops.delete(null);
  const meetings = [];
  while (tops.size > 0) {
    const [largest] = [...tops]
      .map((top) => ({
        top,
        members: [...free.keys()].filter((member) => free.get(member).has(top)),
      }))
      .toSorted(
        (a, b) =>
          b.members.length - a.members.length || a.top.localeCompare(b.top)
      );
    if (largest.members.length < 2) break;
    const { top, members } = largest;
    const title = Object.values(parents).find(({ id }) => id === top)?.title;
    meetings.push({
      name: `${top} ${title}`,
      ids: members.map(({ id }) => id),
    });
    for (const member of members) free.delete(member);
    tops.delete(top);
  }
  return meetings;
}

/**
 * The arguments of Scene.update for these departments. posing has the unsaved
 * look, by id, of whoever is being customized.
 */
export function floorFor(
  departments,
  { lineOf, board, looks, posing = new Map(), isFaded = () => false }
) {
  return [
    departments.map(({ name, color, members }) => ({
      name,
      color,
      ids: members.map((member) => member.id),
    })),
    departments.flatMap(({ name, members }) =>
      members.map((employee) => ({
        id: employee.id,
        zone: name,
        mood: moodOf(employee),
        isUnread: employee.isUnread === true,
        activeHelpers: employee.helpers.filter((helper) => helper.active)
          .length,
        faded: isFaded(employee),
        badge: badgeText(employee),
        line: lineOf(employee),
        look: posing.get(employee.id) ?? looks[employee.id],
        isPosing: posing.has(employee.id),
        isSeated: employee.isSeated === true,
        isPowered: employee.isPowered === true,
      }))
    ),
    meetingsOf(
      departments.flatMap(({ members }) => members),
      board
    ),
    departments
      .flatMap(({ members }) => members)
      .filter(({ status, isSeated }) => status === 'needs-you' && !isSeated)
      .toSorted((a, b) => a.lastActivityAt - b.lastActivityAt)
      .map(({ id }) => id),
  ];
}
