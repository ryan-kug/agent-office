#!/usr/bin/env node
/**
 * Opens an office full of invented chats, to try it out or to take screenshots.
 *
 *   ./office demo
 *
 * It lives in a temporary home folder, so it never reads your own sessions.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const minute = 60_000;
const now = Date.now();
const ago = (minutes) => now - minutes * minute;
const home = mkdtempSync(path.join(tmpdir(), 'agent-office-demo-'));
const workFolder = '/Users/demo/Dev/trail-app';
const websiteFolder = '/Users/demo/Dev/website';
const dataFolder = '/Users/demo/Dev/trail-data';

function save(file, text) {
  const full = path.join(home, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, text);
}

// status is what the office should show. minutes is when it was last active.
const chats = [
  {
    title: 'DEMO-12 Add a map to the trail page',
    status: 'working',
    minutes: 0,
    doing: 'Draw the trail on the map',
    said: 'The map loads and shows the start of each trail. I am drawing the route next, and then I will try it on a phone.',
  },
  {
    title: 'DEMO-13 Add the weather to the trail page',
    status: 'working',
    minutes: 0,
    doing: 'Try a place without a forecast',
    said: 'The forecast shows for the next three days. I am checking what happens for a place that has none.',
  },
  {
    title: 'Design the new start screen',
    status: 'needs-you',
    minutes: 6,
    ask: 'Should the start screen open with the map or with the list?',
    said: 'Both versions work. The map looks better, and the list is faster on an old phone.',
  },
  {
    title: 'Draft the email for spring hikes',
    folder: websiteFolder,
    status: 'needs-you',
    minutes: 14,
    ask: 'Can I use this version of the email?',
    said: 'The new email fits on one screen. It names three hikes and links to each of them.',
  },
  {
    title: 'Weekly report on trail visits',
    folder: dataFolder,
    status: 'done',
    minutes: 12,
    isUnread: true,
    job: 'weekly-trail-report',
    said: 'The report is ready. Visits went up by a tenth, and Fern Valley was the most popular trail again.',
  },
  {
    title: 'Compare three map services',
    folder: dataFolder,
    status: 'done',
    minutes: 35,
    isUnread: true,
    said: 'Two of the three have trails in enough detail. The table lists the price, the limits and an example of each.',
  },
  {
    title: 'Fix the date filter in the calendar',
    status: 'done',
    minutes: 50,
    said: 'The filter now uses the time zone of the hike. Eight test dates gave the right days.',
  },
  {
    title: 'Migrate photos to the new storage',
    folder: dataFolder,
    model: 'claude-fable-5-2',
    status: 'working',
    minutes: 0,
    doing: 'Copy the last album',
    said: 'Four of the five albums are moved, and every photo opens. The last album is the largest one.',
  },
  {
    title: 'Fix slow search on the trail list',
    status: 'done',
    minutes: 95,
    said: 'Search now answers in under a second. It took four seconds before, because it read every trail twice.',
  },
  {
    title: 'Review the sign-up page',
    folder: websiteFolder,
    status: 'done',
    minutes: 130,
    said: 'I found two small problems and no large ones. Both are in the notes, with a picture of each.',
  },
  {
    title: 'Test the app without a connection',
    status: 'done',
    minutes: 420,
    said: 'Saved trails open without a connection. New ones show a clear message and load later.',
  },
  {
    title: 'Write the guide for new hikers',
    folder: websiteFolder,
    status: 'done',
    minutes: 600,
    said: 'The guide covers the first three hikes. It has a packing list at the end.',
  },
  {
    title: 'Plan the team picnic',
    status: 'done',
    minutes: 1500,
    said: 'Friday works for everyone. I listed three places nearby with a table for ten.',
  },
];

const codexChats = [
  { title: 'Review the photo dashboard', minutes: 1, isWorking: true },
  { title: 'Shorten the setup script', minutes: 200, isWorking: false },
];

chats.forEach((chat, index) => {
  const { folder = workFolder } = chat;
  const id = `demo-${index + 1}`;
  const at = chat.status === 'working' ? now : ago(chat.minutes);
  save(
    `Library/Application Support/Claude/claude-code-sessions/demo/demo/local_${id}.json`,
    JSON.stringify({
      sessionId: `local_${id}`,
      cliSessionId: id,
      title: chat.title,
      cwd: folder,
      model: chat.model ?? 'claude-opus-5-6',
      effort: 'high',
      createdAt: at - 90 * minute,
      lastActivityAt: at,
      lastTurnEdgeAt: at,
      lastFocusedAt: chat.isUnread ? at - minute : at + 1,
      isArchived: false,
      scheduledTaskId: chat.job,
      answerBox: { recap: chat.said, ask: chat.ask, blocked: !!chat.ask },
    })
  );
  const time = new Date(at).toISOString();
  const rows = [
    {
      type: 'user',
      origin: { kind: 'human' },
      timestamp: time,
      message: { content: `${chat.title}, please.` },
    },
    {
      type: 'call-started',
      name: 'Bash',
      timestamp: time,
      input: { description: chat.doing ?? 'Read the project' },
    },
    {
      type: 'assistant',
      timestamp: time,
      message: {
        stop_reason: chat.status === 'working' ? null : 'end_turn',
        content: [{ type: 'text', text: chat.said }],
      },
    },
  ];
  save(
    `.claude/projects/${folder.replace(/[^a-zA-Z0-9]/g, '-')}/${id}.jsonl`,
    rows.map((row) => JSON.stringify(row)).join('\n')
  );
  // The office asks macOS whether this process runs, so it has to be a real one.
  if (chat.status === 'working')
    save(
      `.claude/sessions/${id}.json`,
      JSON.stringify({ pid: process.pid, sessionId: id, status: 'busy' })
    );
});

mkdirSync(path.join(home, '.codex'));
const database = new DatabaseSync(path.join(home, '.codex/state_1.sqlite'));
database.exec(`CREATE TABLE threads (
  id TEXT, rollout_path TEXT, title TEXT, name TEXT, preview TEXT, cwd TEXT,
  model TEXT, source TEXT, thread_source TEXT, agent_nickname TEXT,
  agent_path TEXT, created_at INTEGER, updated_at INTEGER, archived INTEGER
)`);
codexChats.forEach(({ title, minutes, isWorking }, index) => {
  const id = `demo-${index + 1}`;
  save(
    `.codex/sessions/${id}.jsonl`,
    [
      {
        type: 'response_item',
        payload: {
          type: 'message',
          role: 'assistant',
          phase: 'final_answer',
          content: [
            { type: 'output_text', text: 'The change is small and works.' },
          ],
        },
      },
      {
        type: 'event_msg',
        payload: { type: isWorking ? 'task_started' : 'task_complete' },
      },
    ]
      .map((row) => JSON.stringify(row))
      .join('\n')
  );
  const at = Math.floor(ago(minutes) / 1000);
  database
    .prepare(
      `INSERT INTO threads VALUES (?, ?, ?, '', '', ?, 'gpt-5', '', '', NULL, NULL, ?, ?, 0)`
    )
    .run(
      id,
      path.join(home, `.codex/sessions/${id}.jsonl`),
      title,
      workFolder,
      at - 3600,
      at
    );
});
database.close();

const parent = { id: 'DEMO-10', title: 'A better trail page' };
const ticket = (number, title, statusType, priority, isChild = false) => ({
  id: `DEMO-${number}`,
  title,
  status: { started: 'In Progress', unstarted: 'Todo', completed: 'Done' }[
    statusType
  ],
  statusType,
  priority,
  url: `https://linear.app/demo/issue/DEMO-${number}`,
  parent: isChild ? parent : null,
});
save(
  '.claude/agent-office/tickets.json',
  JSON.stringify({
    at: ago(20),
    tickets: [
      ticket(12, 'Add a map', 'started', 'High', true),
      ticket(13, 'Add the weather', 'started', 'Urgent', true),
      ticket(18, 'Show the height of each trail', 'unstarted', 'Low'),
      ticket(21, 'Let people save a trail', 'unstarted', 'Medium'),
      ticket(9, 'Send the weekly summary on Mondays', 'completed', 'Medium'),
    ],
  })
);

const server = spawn(
  process.execPath,
  [path.join(import.meta.dirname, 'server.mjs')],
  {
    env: { ...process.env, HOME: home, PORT: process.env.PORT || '5299' },
    stdio: 'inherit',
  }
);
server.on('exit', (code) => {
  rmSync(home, { recursive: true, force: true });
  process.exit(code ?? 0);
});
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => server.kill());
