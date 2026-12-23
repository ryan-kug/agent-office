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

/** The first department with a phrase in the text, or undefined. */
const departmentIn = (text, rules) =>
  rules.find(({ match }) =>
    match.some((phrase) =>
      new RegExp(`\\b${escapeRegExp(phrase)}`, 'i').test(text)
    )
  )?.name;

/** A title that is only a ticket number is looked up on the whiteboard. */
function departmentFor(title, rules) {
  const ticket = title.match(/\b[A-Z][A-Z\d]{0,6}-\d+/)?.[0];
  return (
    departmentIn(title, rules) ??
    (ticket && departmentIn(titleOfTicket(ticket), rules))
  );
}

/** Seats everyone again, for when the topics themselves have changed. */
export const forgetPlaces = () => store.write({});

/**
 * Seats everyone by the topic in their title. Sessions are renamed as they go,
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
  const topicOf = ({ id, title, createdAt }) => {
    if (names.has(places[id])) return places[id];
    const name = departmentFor(title, rules);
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
