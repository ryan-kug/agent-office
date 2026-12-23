import { readFileSync } from 'node:fs';

import { cleanFolder } from './folders.mjs';
import { powerChoices } from './power.mjs';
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
      (topic) => ({ names: [], folder: '', ...topic })
    );
  } catch (error) {
    console.error('Could not read departments.json:', error.message);
  }
  return lastDefaultTopics;
}

/**
 * folders has the only folders to show chats from, or nothing for all of them.
 * topics are { name, match, folder, names }: the people whose title has a phrase
 * of match, or who work in folder, sit there and take the names in order. otherNames are for everyone
 * else. people maps an id to a name of its own, and looks to the parts of a look
 * that differ from the usual one.
 */
export function readSettings() {
  return {
    isSoundOn: true,
    remindAfter: 10,
    powerUp: 'top',
    folders: [],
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
      ({ name, match, names: people, folder }) =>
        isText(name, 40) &&
        isList(match, 60) &&
        isList(people, 24) &&
        (folder === '' || cleanFolder(folder) !== null)
    )
  );
}

const topicToSave = ({ name, match, folder, names }) => ({
  name,
  match,
  folder: folder && cleanFolder(folder),
  names,
});

/** Saves what the settings window sends. False when something is not valid. */
export function saveSettings({
  isSoundOn,
  remindAfter,
  powerUp,
  folders,
  otherNames,
  topics,
}) {
  const isValid =
    typeof isSoundOn === 'boolean' &&
    reminderChoices.includes(remindAfter) &&
    powerChoices.includes(powerUp) &&
    isList(folders, 1000) &&
    folders.every((folder) => cleanFolder(folder) !== null) &&
    isList(otherNames, 24) &&
    areTopics(topics);
  if (!isValid) return false;
  const own = topics.map(topicToSave);
  const { topics: _, ...others } = store.read();
  const isChanged =
    JSON.stringify(own) !== JSON.stringify(defaultTopics().map(topicToSave));
  store.write({
    ...others,
    isSoundOn,
    remindAfter,
    powerUp,
    folders: folders.map(cleanFolder),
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
