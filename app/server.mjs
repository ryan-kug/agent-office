import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

import {
  assignDepartments,
  departmentNames,
  forgetPlaces,
} from './departments.mjs';
import { setDismissed, splitDismissed } from './dismissed.mjs';
import { splitByFolder } from './folders.mjs';
import { withPower } from './power.mjs';
import { remind, takeReminders } from './reminders.mjs';
import { seatPerson, withSeated } from './seated.mjs';
import {
  readChat,
  readEmployees,
  readFolders,
  readSummaries,
} from './sessions.mjs';
import {
  namingOf,
  readSettings,
  savePerson,
  saveSettings,
} from './settings.mjs';
import { readBoard, withTickets } from './tickets.mjs';
import { codeVersion, watchForUpdate } from './version.mjs';

const port = Number(process.env.PORT || 5199);
// Set by login.mjs. macOS then starts the office again whenever it stops.
const isLoginItem = process.env.AGENT_OFFICE_LOGIN === '1';
const version = codeVersion();
let hasUpdate = false;
const refreshEvery = 2000;
const allowedHosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
const allowedDays = new Set([1, 2, 4, 7]);

const pages = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/office.css', ['office.css', 'text/css; charset=utf-8']],
  ['/whiteboard.css', ['whiteboard.css', 'text/css; charset=utf-8']],
  ['/office.js', ['office.js', 'text/javascript; charset=utf-8']],
  ...[
    'floor',
    'layout',
    'people',
    'scene',
    'walkways',
    'looks',
    'customize',
    'dog',
    'seasons',
    'settings',
    'sounds',
    'tags',
    'theme',
    'voxels',
    'whiteboard',
    'windows',
  ].map((name) => [
    `/${name}.js`,
    [`${name}.js`, 'text/javascript; charset=utf-8'],
  ]),
]);

const readPublic = (name) =>
  readFile(new URL(`./public/${name}`, import.meta.url));

// Kept for the moment in which Git replaces the files.
const startPages = new Map(
  await Promise.all(
    [...pages.values()].map(async ([name]) => [name, await readPublic(name)])
  )
);

// version.mjs starts the office like this to see whether new code works.
if (process.argv.includes('--check')) process.exit();

const readPage = (name) => readPublic(name).catch(() => startPages.get(name));

const listeners = new Map();

function snapshot(days) {
  const { employees, problems } = readEmployees({ days });
  const settings = readSettings();
  const chosen = splitByFolder(employees, settings.folders);
  const { here, away } = splitDismissed(withTickets(chosen.here));
  let board = null;
  try {
    board = readBoard();
  } catch (error) {
    problems.push(`Tickets could not be read: ${error.message}`);
  }
  return JSON.stringify({
    employees: withPower(assignDepartments(withSeated(here)), settings.powerUp),
    elsewhere: chosen.elsewhere.length,
    departments: departmentNames(),
    dismissed: away.map(({ id, title }) => ({ id, title })),
    board,
    settings,
    naming: namingOf(settings),
    looks: settings.looks,
    problems,
    version,
    hasUpdate,
  });
}

function broadcast() {
  const snapshots = new Map();
  for (const [response, listener] of listeners) {
    try {
      if (!snapshots.has(listener.days))
        snapshots.set(listener.days, snapshot(listener.days));
    } catch (error) {
      console.error('Could not refresh the office:', error);
      continue;
    }
    const next = snapshots.get(listener.days);
    if (next === listener.sent) continue;
    listener.sent = next;
    response.write(`data: ${next}\n\n`);
  }
}

setInterval(broadcast, refreshEvery);

/** Who stands at the front desk, the longest wait first. */
function waitingNow() {
  const { employees } = readEmployees({ days: 4 });
  const { here } = splitDismissed(
    splitByFolder(employees, readSettings().folders).here
  );
  return withSeated(here)
    .filter(({ status, isSeated }) => status === 'needs-you' && !isSeated)
    .toSorted((a, b) => a.lastActivityAt - b.lastActivityAt);
}

setInterval(() => {
  try {
    remind(waitingNow(), readSettings().remindAfter);
  } catch (error) {
    console.error('Could not look for forgotten questions:', error);
  }
}, 20_000);
setInterval(() => {
  for (const response of listeners.keys()) response.write(': still here\n\n');
}, 25_000);

const topicRules = () =>
  JSON.stringify(
    readSettings().topics.map(({ name, match, folder }) => [
      name,
      match,
      folder ?? '',
    ])
  );

/** What the office page can change. Each returns false for a bad request. */
const changes = {
  '/dismissed': ({ id, isDismissed }) => {
    if (typeof id !== 'string' || typeof isDismissed !== 'boolean')
      return false;
    setDismissed(id, { isDismissed });
    return true;
  },
  '/settings': (values) => {
    const before = topicRules();
    if (!saveSettings(values)) return false;
    if (topicRules() !== before) forgetPlaces();
    return true;
  },
  '/person': savePerson,
  '/seated': ({ id, isSeated }) => {
    const employee = readEmployees({ days: 7 }).employees.find(
      (candidate) => candidate.id === id
    );
    if (employee?.status !== 'needs-you' || typeof isSeated !== 'boolean')
      return false;
    seatPerson(employee, { isSeated });
    return true;
  },
};

/** Takes JSON from the office page, and from no other website. */
async function answerChange(request, response, change) {
  if (request.headers.origin !== `http://${request.headers.host}`) {
    response.writeHead(403).end();
    return;
  }
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 100_000) {
      response.writeHead(413).end();
      return;
    }
  }
  let values;
  try {
    values = JSON.parse(body);
  } catch {
    values = null;
  }
  try {
    if (values === null || typeof values !== 'object' || !change(values)) {
      response.writeHead(400).end();
      return;
    }
  } catch (error) {
    console.error('Could not save a change:', error);
    response.writeHead(500).end();
    return;
  }
  response.writeHead(204).end();
  broadcast();
}

/** What the window of one person shows, and the folders for the settings. */
const readers = {
  '/summaries': readSummaries,
  '/chat': readChat,
  '/folders': readFolders,
};

async function answer(request, response) {
  // Session titles are private. Refusing other host names stops a website from
  // reaching this server through a domain that resolves to this machine.
  const change =
    request.method === 'POST' && Object.hasOwn(changes, request.url)
      ? changes[request.url]
      : null;
  if (
    !allowedHosts.has(request.headers.host) ||
    (request.method !== 'GET' && !change)
  ) {
    response.writeHead(403).end();
    return;
  }
  if (change) {
    await answerChange(request, response, change);
    return;
  }
  const url = new URL(request.url, `http://localhost:${port}`);

  if (url.pathname === '/events') {
    const days = Number(url.searchParams.get('days'));
    response.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
    });
    listeners.set(response, {
      days: allowedDays.has(days) ? days : 4,
      sent: '',
    });
    request.on('close', () => listeners.delete(response));
    broadcast();
    return;
  }

  // The Mac app reads this one. Another website cannot send its header.
  if (url.pathname === '/waiting') {
    const waiting = waitingNow().map(({ id, title, ask, link }) => ({
      id,
      title,
      ask,
      link,
    }));
    const reminders = request.headers['x-agent-office-app']
      ? takeReminders()
      : [];
    response
      .writeHead(200, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      })
      .end(JSON.stringify({ waiting, reminders }));
    return;
  }

  if (Object.hasOwn(readers, url.pathname)) {
    const found = readers[url.pathname](url.searchParams.get('id'));
    response
      .writeHead(found ? 200 : 404, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      })
      .end(JSON.stringify(found ?? []));
    return;
  }

  const page = pages.get(url.pathname);
  if (!page) {
    response.writeHead(404).end('Not found');
    return;
  }
  const body = await readPage(page[0]);
  response
    .writeHead(200, {
      'content-type': page[1],
      'cache-control': 'no-store',
      'content-security-policy':
        "default-src 'self'; img-src data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'",
    })
    .end(body);
}

const server = createServer((request, response) => {
  // Without this, a page that closes halfway through a change stops the office.
  answer(request, response).catch((error) => {
    console.error('Could not answer the page:', error);
    if (!response.headersSent) response.writeHead(500);
    response.end();
  });
});

watchForUpdate(version, {
  every: 5000,
  onChange: () => {
    // The login item brings it back with the new code.
    if (isLoginItem) process.exit();
    hasUpdate = true;
    broadcast();
  },
});

server.on('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? `Port ${port} is taken. The office may already be open at http://localhost:${port}. To use another port, start it with PORT=5200.`
      : error
  );
  process.exit(1);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Agent office is open at http://localhost:${port}`);
});
