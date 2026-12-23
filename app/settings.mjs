import { readFileSync } from 'node:fs';

import { isLook } from './public/looks.js';
import { storeFor } from './store.mjs';

const defaultTopicsFile = new URL('./departments.json', import.meta.url);
const store = storeFor('settings');
export const everythingElse = 'Everything else';
const reminderChoices = [0, 5, 10, 30, 60];

let lastDefaultTopics = [];

/**
 * Read every time so that edits to departments.json apply without a restart.
 * While the file is missing or half written, the last good topics stay.
 */
function defaultTopics() {
  try {
    lastDefaultTopics = JSON.parse(readFileSync(defaultTopicsFile, 'utf8')).map(
      (topic) => ({ names: [], ...topic })
    );
  } catch (error) {
    console.error('Could not read departments.json:', error.message);
  }
  return lastDefaultTopics;
}

/**
 * topics are { name, match, names }: the people whose title has a phrase of
 * match sit there, and take the names in order. otherNames are for everyone
 * else. people maps an id to a name of its own, and looks to the parts of a look
 * that differ from the usual one.
 */
export function readSettings() {
  return {
    isSoundOn: true,
    remindAfter: 10,
    otherNames: [],
    people: {},
    looks: {},
    ...store.read(),
    topics: store.read().topics ?? defaultTopics(),
  };
}

const isText = (value, longest) =>
  typeof value === 'string' && value.trim() !== '' && value.length <= longest;

const isList = (value, longest) =>
  Array.isArray(value) &&
  value.length <= 100 &&
  value.every((text) => isText(text, longest));

function areTopics(topics) {
  if (!Array.isArray(topics) || topics.length > 60) return false;
  const names = topics.map((topic) => String(topic?.name).trim().toLowerCase());
  return (
    new Set([...names, everythingElse.toLowerCase()]).size ===
      topics.length + 1 &&
    topics.every(
      ({ name, match, names: people }) =>
        isText(name, 40) && isList(match, 60) && isList(people, 24)
    )
  );
}

/** Saves what the settings window sends. False when something is not valid. */
export function saveSettings({ isSoundOn, remindAfter, otherNames, topics }) {
  const isValid =
    typeof isSoundOn === 'boolean' &&
    reminderChoices.includes(remindAfter) &&
    isList(otherNames, 24) &&
    areTopics(topics);
  if (!isValid) return false;
  const own = topics.map(({ name, match, names }) => ({ name, match, names }));
  const { topics: _, ...others } = store.read();
  const isChanged =
    JSON.stringify(own) !==
    JSON.stringify(
      defaultTopics().map(({ name, match, names }) => ({ name, match, names }))
    );
  store.write({
    ...others,
    isSoundOn,
    remindAfter,
    otherNames,
    // Untouched topics keep following departments.json.
    ...(isChanged && { topics: own }),
  });
  return true;
}

/** Saves the name and look of one person. Empty ones bring back the usual. */
export function savePerson({ id, name, look }) {
  if (typeof id !== 'string' || id.length > 200) return false;
  if ((name !== '' && !isText(name, 24)) || !isLook(look)) return false;
  const settings = store.read();
  const { [id]: _, ...people } = settings.people ?? {};
  const { [id]: __, ...looks } = settings.looks ?? {};
  if (name !== '') people[id] = name.trim();
  if (Object.keys(look).length > 0) looks[id] = look;
  store.write({ ...settings, people, looks });
  return true;
}

/** What nameEmployees in public/people.js needs. */
export function namingOf({ topics, otherNames, people }) {
  return {
    byTopic: {
      ...Object.fromEntries(topics.map(({ name, names }) => [name, names])),
      [everythingElse]: otherNames,
    },
    people,
  };
}
