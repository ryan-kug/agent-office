import { storeFor } from './store.mjs';

// Whoever was sent back to their desk, by id, with the end of the turn that asked.
const store = storeFor('seated');

/** Sends one person back to their desk, or calls them to the front desk again. */
export function seatPerson({ id, turnEndedAt }, { isSeated }) {
  const { [id]: _, ...others } = store.read();
  store.write(isSeated ? { ...others, [id]: turnEndedAt } : others);
}

/**
 * Marks the people whose question can wait. It ends by itself once their chat goes
 * on, so that a new question brings them to the front desk again.
 */
export function withSeated(employees) {
  const seated = store.read();
  let hasChanged = false;
  const marked = employees.map((employee) => {
    const { id, status, turnEndedAt } = employee;
    const wasSeated = Object.hasOwn(seated, id);
    const isSeated =
      wasSeated && status === 'needs-you' && seated[id] === turnEndedAt;
    if (wasSeated && !isSeated) {
      delete seated[id];
      hasChanged = true;
    }
    return { ...employee, isSeated };
  });
  if (hasChanged) store.write(seated);
  return marked;
}
