import { storeFor } from './store.mjs';

// When each dismissed employee was sent home, by id. This is the office's own
// list. Sessions themselves are never changed.
const store = storeFor('dismissed');

export function setDismissed(id, { isDismissed }) {
  const { [id]: _, ...others } = store.read();
  store.write(isDismissed ? { ...others, [id]: Date.now() } : others);
}

export function splitDismissed(employees) {
  const dismissed = store.read();
  const { away = [], here = [] } = Object.groupBy(employees, ({ id }) =>
    Object.hasOwn(dismissed, id) ? 'away' : 'here'
  );
  return { here, away };
}
