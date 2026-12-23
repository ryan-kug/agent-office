import { execFile } from 'node:child_process';

const minute = 60_000;
const script = [
  'on run argv',
  'display notification (item 1 of argv) with title (item 2 of argv) sound name "Ping"',
  'end run',
].flatMap((line) => ['-e', line]);

// Since when each person has been waiting, as far as this server saw.
const waiting = new Map();
let isFirstLook = true;

export function notify(text, title) {
  if (process.platform !== 'darwin') return;
  // "--" keeps a title that starts with a dash from being read as an option.
  execFile('/usr/bin/osascript', [...script, '--', text, title], (error) => {
    if (error) console.error('Could not show a notification:', error.message);
  });
}

/**
 * Claude already notifies when it asks something. This reminds once more when
 * nobody has opened the chat after some minutes. Zero minutes means never.
 */
export function remind(employees, minutes) {
  const now = Date.now();
  const asking = employees.filter(({ status }) => status === 'needs-you');
  const ids = new Set(asking.map(({ id }) => id));
  for (const id of waiting.keys()) if (!ids.has(id)) waiting.delete(id);
  for (const { id, title, openedAt } of asking) {
    if (!waiting.has(id)) {
      // What was already waiting when the server started is old news.
      waiting.set(id, { since: now, isSettled: isFirstLook });
      continue;
    }
    const wait = waiting.get(id);
    if (openedAt > wait.since) wait.isSettled = true;
    if (wait.isSettled || minutes === 0 || now - wait.since < minutes * minute)
      continue;
    wait.isSettled = true;
    notify(`Has waited ${minutes} minutes for your answer.`, title);
  }
  isFirstLook = false;
}
