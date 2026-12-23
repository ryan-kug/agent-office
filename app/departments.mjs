import { worksIn } from './folders.mjs';
import { everythingElse, readSettings } from './settings.mjs';
import { storeFor } from './store.mjs';
import { titleOfTicket } from './tickets.mjs';

const store = storeFor('places');
// A new session still has its first, provisional title.
const settledAfter = 5 * 60_000;

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** All departments in the order they have in the room. */
export const departmentNames = () => [
  ...readSettings().topics.map(({ name }) => name),
  everythingElse,
];

const hasPhrase = ({ match }, text) =>
  match.some((phrase) =>
    new RegExp(`\\b${escapeRegExp(phrase)}`, 'i').test(text)
  );

/**
 * The first department with a phrase in the title, or with the folder. A title
 * that is only a ticket number is looked up on the whiteboard after that.
 */
function departmentFor(employee, rules) {
  const { title } = employee;
  const direct = rules.find(
    (rule) =>
      hasPhrase(rule, title) || (rule.folder && worksIn(employee, rule.folder))
  );
  if (direct) return direct.name;
  const ticket = title.match(/\b[A-Z][A-Z\d]{0,6}-\d+/)?.[0];
  if (!ticket) return undefined;
  const ticketTitle = titleOfTicket(ticket);
  return rules.find((rule) => hasPhrase(rule, ticketTitle))?.name;
}

/** Seats everyone again, for when the topics themselves have changed. */
export const forgetPlaces = () => store.write({});

/**
 * Seats everyone by the topic of their title or folder. Sessions are renamed as they go,
 * so the first topic found is saved and kept. A session without a topic sits
 * with the one that started it.
 */
export function assignDepartments(employees) {
  const rules = readSettings().topics;
  const names = new Set(departmentNames());
  const places = store.read();
  const byId = new Map(employees.map((employee) => [employee.id, employee]));

  const rootOf = (employee) => {
    const seen = new Set();
    let current = employee;
    while (byId.has(current.startedBy) && !seen.has(current.id)) {
      seen.add(current.id);
      current = byId.get(current.startedBy);
    }
    return current;
  };

  let hasNewPlaces = false;
  const topicOf = (employee) => {
    const { id, createdAt } = employee;
    if (names.has(places[id])) return places[id];
    const name = departmentFor(employee, rules);
    if (name && Date.now() - createdAt > settledAfter) {
      places[id] = name;
      hasNewPlaces = true;
    }
    return name;
  };

  const seated = employees.map((employee) => {
    const root = rootOf(employee);
    const name = topicOf(employee) ?? topicOf(root) ?? everythingElse;
    return { ...employee, family: root.id, department: { name } };
  });
  if (hasNewPlaces) store.write(places);
  return seated;
}
